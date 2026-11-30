import { getRequestApiKey } from "@/lib/auth-guard";
import {
  hasNumberMismatch,
  hasProhibition,
  isProhibitionMissing,
} from "@/lib/checks";
import {
  MAX_SLIDE_BODY_LENGTH,
  MAX_SLIDE_POINT_LENGTH,
  MAX_SLIDE_POINTS,
  MAX_SLIDE_TITLE_LENGTH,
  MAX_DECK_THEME_LENGTH,
} from "@/lib/decks";
import { ApiError, apiErrorResponse } from "@/lib/errors";
import { loadGlossaryTerms, selectGlossaryLines } from "@/lib/glossary";
import {
  base64ToBytes,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_DIMENSION,
  sniffImage,
  type SlideImageMediaType,
} from "@/lib/image";
import { isLanguageCode, type LanguageCode } from "@/lib/languages";
import {
  getLlmClient,
  isMockMode,
  resolveEffectiveModelId,
} from "@/lib/llm/index";
import type { SlideTranslationParts } from "@/lib/llm/types";
import { getLlmModel, isLlmModelId, modelsForProduct } from "@/lib/models";
import {
  containsControlCharacter,
  containsJapaneseLetter,
  countCharacters,
  MAX_DIVISION_LENGTH,
} from "@/lib/validate";

// POST /api/translate-slide (PRD sections 9 and 11). One slide
// per request: deck context (theme, division), the slide's
// title, body and key points, one to seven languages, and the
// slide's image when it has one. The image is verified from
// its bytes (SEC-12) and is only ever sent to a model whose
// metadata accepts images (KYO-08); a request carrying an
// image for a text-only model is rejected, never silently
// stripped. The response mirrors /api/translate, with the
// per-language value shaped as the slide's parts, plus
// imageGrounded: whether an image rode along and was used.
// No runtime segment export: the Node.js runtime is the
// default and the only one the Workers adapter serves.
export const maxDuration = 120;

// Body cap: 8 MB — sized by the image allowance below; the
// field validations remain the real limits.
const MAX_BODY_BYTES = 8 * 1024 * 1024;

type LanguageResult =
  | {
      ok: true;
      title: string;
      body: string;
      points: string[];
      numberMismatch: boolean;
      prohibitionMissing: boolean;
    }
  | { ok: false; error: "bad_output" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function textField(
  value: unknown,
  maxLength: number,
  allowEmpty: boolean,
): string | null {
  if (
    typeof value !== "string" ||
    countCharacters(value) > maxLength ||
    containsControlCharacter(value) ||
    (!allowEmpty && value.trim() === "")
  ) {
    return null;
  }
  return value;
}

const OPENROUTER_KEY_URL = "https://openrouter.ai/api/v1/key";
const KEY_CHECK_TIMEOUT_MS = 10_000;

// GC-06 layer 1 helper, same contract as the translate route:
// the key's is_free_tier when the endpoint states one, else
// null ("not proven" — the request proceeds).
async function fetchIsFreeTier(apiKey: string): Promise<boolean | null> {
  try {
    const response = await fetch(OPENROUTER_KEY_URL, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(KEY_CHECK_TIMEOUT_MS),
    });
    if (!response.ok) {
      return null;
    }
    const body: unknown = await response.json().catch(() => null);
    if (!isRecord(body) || !isRecord(body.data)) {
      return null;
    }
    return typeof body.data.is_free_tier === "boolean"
      ? body.data.is_free_tier
      : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return apiErrorResponse(new ApiError("too_large"));
  }
  const apiKey = getRequestApiKey(request);
  if (apiKey === null) {
    return apiErrorResponse(new ApiError("unauthorized"));
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return apiErrorResponse(new ApiError("invalid_input"));
  }
  if (!isRecord(body)) {
    return apiErrorResponse(new ApiError("invalid_input"));
  }

  // SEC-03 server validation, slide-shaped (PRD section 11).
  const theme = textField(body.theme, MAX_DECK_THEME_LENGTH, true);
  const division = textField(body.division, MAX_DIVISION_LENGTH, true);
  const title = textField(body.title, MAX_SLIDE_TITLE_LENGTH, true);
  const slideBody = textField(body.body, MAX_SLIDE_BODY_LENGTH, true);
  if (theme === null || division === null || title === null || slideBody === null) {
    return apiErrorResponse(new ApiError("invalid_input"));
  }
  if (!Array.isArray(body.points) || body.points.length > MAX_SLIDE_POINTS) {
    return apiErrorResponse(new ApiError("invalid_input"));
  }
  const points: string[] = [];
  for (const point of body.points) {
    const clean = textField(point, MAX_SLIDE_POINT_LENGTH, false);
    if (clean === null) {
      return apiErrorResponse(new ApiError("invalid_input"));
    }
    points.push(clean);
  }
  const combinedText = [title, slideBody, ...points].join("\n");
  if (
    combinedText.trim() === "" ||
    !containsJapaneseLetter(combinedText)
  ) {
    return apiErrorResponse(new ApiError("invalid_input"));
  }

  const langsRaw = body.langs;
  if (
    !Array.isArray(langsRaw) ||
    langsRaw.length < 1 ||
    langsRaw.length > 7 ||
    langsRaw.some(
      (code) => typeof code !== "string" || !isLanguageCode(code),
    ) ||
    new Set(langsRaw).size !== langsRaw.length
  ) {
    return apiErrorResponse(new ApiError("invalid_input"));
  }
  const langs = langsRaw as LanguageCode[];

  const modelRaw = body.model;
  if (modelRaw !== undefined && !isLlmModelId(modelRaw)) {
    return apiErrorResponse(new ApiError("invalid_input"));
  }
  const model = modelRaw as string | undefined;

  // The serving model must belong to the 教育 lineup, and —
  // as on the translate route — a language it does not
  // support is rejected before any call.
  const servingModel = getLlmModel(resolveEffectiveModelId(model));
  if (
    !servingModel ||
    !modelsForProduct("kyouiku").some((option) => option.id === servingModel.id) ||
    langs.some((code) => servingModel.unsupportedLanguages.includes(code))
  ) {
    return apiErrorResponse(new ApiError("invalid_input"));
  }

  // The image, when present: an object with a declared type
  // and base64 data whose BYTES must verify as that type,
  // within the size and dimension caps (KYO-06, SEC-12) —
  // and the serving model must accept images (KYO-08).
  let image: { mediaType: SlideImageMediaType; dataBase64: string } | undefined;
  if (body.image !== undefined && body.image !== null) {
    if (!isRecord(body.image)) {
      return apiErrorResponse(new ApiError("invalid_input"));
    }
    const mediaType = body.image.mediaType;
    const dataBase64 = body.image.dataBase64;
    if (
      (mediaType !== "image/jpeg" &&
        mediaType !== "image/png" &&
        mediaType !== "image/webp") ||
      typeof dataBase64 !== "string"
    ) {
      return apiErrorResponse(new ApiError("invalid_input"));
    }
    const bytes = base64ToBytes(dataBase64);
    if (bytes === null || bytes.length > MAX_IMAGE_BYTES) {
      return apiErrorResponse(new ApiError("invalid_input"));
    }
    const sniffed = sniffImage(bytes);
    if (
      sniffed === null ||
      sniffed.mediaType !== mediaType ||
      sniffed.width > MAX_IMAGE_DIMENSION ||
      sniffed.height > MAX_IMAGE_DIMENSION
    ) {
      return apiErrorResponse(new ApiError("invalid_input"));
    }
    if (!servingModel.supportsImages) {
      return apiErrorResponse(new ApiError("invalid_input"));
    }
    image = { mediaType, dataBase64 };
  }

  // GC-06 layer 1, server side — identical rule to the
  // translate route: a provably free-tier key never reaches a
  // paid model; an ambiguous check does not block.
  if (servingModel.paid && !isMockMode()) {
    const freeTier = await fetchIsFreeTier(apiKey);
    if (freeTier === true) {
      return apiErrorResponse(new ApiError("credits_or_quota"));
    }
  }

  const glossary = selectGlossaryLines(
    loadGlossaryTerms(),
    { text: combinedText, division, topic: theme },
    langs,
  );

  let llmResult;
  try {
    llmResult = await getLlmClient(model, apiKey).translateSlide({
      theme,
      division,
      title,
      body: slideBody,
      points,
      langs,
      glossaryLines: glossary.lines,
      ...(image !== undefined ? { image } : {}),
    });
  } catch (error) {
    if (error instanceof ApiError) {
      return apiErrorResponse(error);
    }
    return apiErrorResponse(new ApiError("llm_failed"));
  }

  const results: Record<string, LanguageResult> = {};
  for (const code of langs) {
    const translated: SlideTranslationParts | undefined =
      llmResult.parseFailed ? undefined : llmResult.translations[code];
    if (translated === undefined) {
      results[code] = { ok: false, error: "bad_output" };
      continue;
    }
    const translatedText = [
      translated.title,
      translated.body,
      ...translated.points,
    ].join("\n");
    results[code] = {
      ok: true,
      title: translated.title,
      body: translated.body,
      points: translated.points,
      numberMismatch: hasNumberMismatch(combinedText, translatedText),
      prohibitionMissing: isProhibitionMissing(
        combinedText,
        translatedText,
        code,
      ),
    };
  }

  return Response.json({
    results,
    uncertain: llmResult.parseFailed ? [] : llmResult.uncertain,
    sourceFlags: { prohibition: hasProhibition(combinedText) },
    glossarySkipped: glossary.skipped,
    imageGrounded: image !== undefined,
  });
}
