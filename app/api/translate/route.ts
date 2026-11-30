import { getRequestApiKey } from "@/lib/auth-guard";
import {
  hasNumberMismatch,
  hasProhibition,
  isProhibitionMissing,
} from "@/lib/checks";
import {
  MAX_SLIDE_BODY_LENGTH,
  MAX_SLIDE_POINTS,
  MAX_SLIDE_POINT_LENGTH,
  MAX_SLIDE_TITLE_LENGTH,
} from "@/lib/decks";
import { ApiError, apiErrorResponse } from "@/lib/errors";
import {
  base64ToBytes,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_DIMENSION,
  sniffImage,
  type SlideImageMediaType,
} from "@/lib/image";
import { loadGlossaryTerms, selectGlossaryLines } from "@/lib/glossary";
import { isLanguageCode, type LanguageCode } from "@/lib/languages";
import {
  getLlmClient,
  isMockMode,
  resolveEffectiveModelId,
} from "@/lib/llm/index";
import type { TurnLanguage } from "@/lib/llm/types";
import { getLlmModel, isLlmModelId } from "@/lib/models";
import {
  containsControlCharacter,
  containsJapaneseLetter,
  countCharacters,
  MAX_DIVISION_LENGTH,
  MAX_TEXT_LENGTH,
  MAX_TOPIC_LENGTH,
} from "@/lib/validate";

// POST /api/translate (PRD section 11). Pipeline: body size (413), access
// code (401), JSON and field validation (400, SEC-03), glossary
// selection (section 10), one LLM call for all requested languages,
// per-language results with the deterministic number check and
// the source prohibition flag. A body carrying "session": true
// is a conversation-session turn (section 7) and takes the
// session branch below: one source language, one target
// language, and the corrected-source fields in the response.
// Error responses never contain the input text, and nothing
// about the request is logged (SEC-06).
// No runtime segment export: the Node.js runtime is the
// default and the only one the Workers adapter serves.
// maxDuration stays as the PRD section 7 route budget.
export const maxDuration = 120;

// Body caps: the 朝礼 contract is 4096 bytes — ample for its
// validated fields, which remain the real validation. A
// session turn may additionally carry the active slide's
// material text (16 KB) and, on the Kyouiku pop-up, the
// slide's image (8 MB hard ceiling, KYO-11); the session
// branch enforces its own caps after dispatch.
const MAX_BODY_BYTES = 4096;
const MAX_SESSION_BODY_BYTES = 16 * 1024;
const MAX_SESSION_IMAGE_BODY_BYTES = 8 * 1024 * 1024;

type LanguageResult =
  | {
      ok: true;
      text: string;
      numberMismatch: boolean;
      prohibitionMissing: boolean;
    }
  | { ok: false; error: "bad_output" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function optionalField(
  value: unknown,
  maxLength: number,
): string | null {
  if (value === undefined) {
    return "";
  }
  if (typeof value !== "string" || countCharacters(value) > maxLength) {
    return null;
  }
  return value;
}

const OPENROUTER_KEY_URL = "https://openrouter.ai/api/v1/key";
const KEY_CHECK_TIMEOUT_MS = 10_000;

// GC-06 layer 1 helper: read is_free_tier for the request's key.
// Returns the boolean when the endpoint states one, and null
// for every other outcome (network failure, non-200, malformed
// body, non-boolean field) — null means "not proven", and the
// caller lets the request through.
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
  const bodyBytes = new TextEncoder().encode(rawBody).length;
  if (bodyBytes > MAX_SESSION_IMAGE_BODY_BYTES) {
    return apiErrorResponse(new ApiError("too_large"));
  }
  // BYOK : the request must carry the user's own
  // OpenRouter key (httpOnly cookie, or the x-api-key header for the
  // eval script); there is no app-owned key to fall back to.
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

  // Conversation-session turns (PRD section 7) share this
  // route, marked by "session": true (section 11).
  if (body.session === true) {
    return handleSessionTurn(body, apiKey, bodyBytes);
  }
  if (bodyBytes > MAX_BODY_BYTES) {
    return apiErrorResponse(new ApiError("too_large"));
  }

  // SEC-03 server validation. Note the deliberate difference from the
  // client: the server requires Japanese letters in the text, while the
  // client only reports their absence.
  const text = body.text;
  if (
    typeof text !== "string" ||
    countCharacters(text) < 1 ||
    countCharacters(text) > MAX_TEXT_LENGTH ||
    !containsJapaneseLetter(text) ||
    containsControlCharacter(text)
  ) {
    return apiErrorResponse(new ApiError("invalid_input"));
  }
  const division = optionalField(body.division, MAX_DIVISION_LENGTH);
  const topic = optionalField(body.topic, MAX_TOPIC_LENGTH);
  if (division === null || topic === null) {
    return apiErrorResponse(new ApiError("invalid_input"));
  }
  const langsRaw = body.langs;
  if (
    !Array.isArray(langsRaw) ||
    langsRaw.length < 1 ||
    langsRaw.length > 4 ||
    langsRaw.some(
      (code) => typeof code !== "string" || !isLanguageCode(code),
    ) ||
    new Set(langsRaw).size !== langsRaw.length
  ) {
    return apiErrorResponse(new ApiError("invalid_input"));
  }
  const langs = langsRaw as LanguageCode[];

  // Model choice : optional, but when present it
  // must be one of the allowlisted models from lib/models.ts.
  const modelRaw = body.model;
  if (modelRaw !== undefined && !isLlmModelId(modelRaw)) {
    return apiErrorResponse(new ApiError("invalid_input"));
  }
  const model = modelRaw as string | undefined;

  // A language the serving model does not
  // support is rejected before any call is made. The free model's
  // Burmese output was garbled in evaluation, so that combination must never
  // produce a translation that looks official; the client already
  // blocks it in the UI, and this is the server-side guarantee that
  // no other caller can bypass. The check runs against the model
  // that will actually serve (the request's choice, else the env
  // fallback), read from the same metadata table as everything
  // else — there is no per-model special case here.
  const servingModel = getLlmModel(resolveEffectiveModelId(model));
  if (
    servingModel &&
    langs.some((code) => servingModel.unsupportedLanguages.includes(code))
  ) {
    return apiErrorResponse(new ApiError("invalid_input"));
  }

  // GC-06 layer 1, server side (the guarantee behind the UI):
  // a free-tier account has provably never bought credit, so a
  // paid model must never serve it — whatever the client claims.
  // The key endpoint is re-read with the request's own key; the
  // answer 402 (credits_or_quota) is the same one OpenRouter
  // itself would give. A failed or ambiguous check does NOT
  // block: the LLM call remains the final word, so a paying
  // operator is never stopped by a check that could not run.
  if (servingModel?.paid && !isMockMode()) {
    const freeTier = await fetchIsFreeTier(apiKey);
    if (freeTier === true) {
      return apiErrorResponse(new ApiError("credits_or_quota"));
    }
  }

  const glossary = selectGlossaryLines(
    loadGlossaryTerms(),
    { text, division, topic },
    langs,
  );

  let llmResult;
  try {
    llmResult = await getLlmClient(model, apiKey).translate({
      text,
      division,
      topic,
      langs,
      glossaryLines: glossary.lines,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      return apiErrorResponse(error);
    }
    return apiErrorResponse(new ApiError("llm_failed"));
  }

  const results: Record<string, LanguageResult> = {};
  for (const code of langs) {
    const translated = llmResult.parseFailed
      ? undefined
      : llmResult.translations[code];
    results[code] =
      translated === undefined
        ? { ok: false, error: "bad_output" }
        : {
            ok: true,
            text: translated,
            numberMismatch: hasNumberMismatch(text, translated),
            prohibitionMissing: isProhibitionMissing(text, translated, code),
          };
  }

  return Response.json({
    results,
    uncertain: llmResult.parseFailed ? [] : llmResult.uncertain,
    sourceFlags: { prohibition: hasProhibition(text) },
    glossarySkipped: glossary.skipped,
  });
}

// --- Conversation-session turns (PRD section 7) ------------------

// The correction context is the recent turns of the session:
// at most five, each clamped, so a session body stays inside
// this route's 4 KB cap alongside the turn text itself.
const MAX_HISTORY_TURNS = 5;
const MAX_HISTORY_CODE_POINTS = 120;

type SessionTurnResult =
  | {
      ok: true;
      text: string;
      numberMismatch: boolean;
      prohibitionMissing: boolean;
    }
  | { ok: false; error: "bad_output" };

async function handleSessionTurn(
  body: Record<string, unknown>,
  apiKey: string,
  bodyBytes: number,
): Promise<Response> {
  const invalid = () => apiErrorResponse(new ApiError("invalid_input"));

  const text = body.text;
  if (
    typeof text !== "string" ||
    countCharacters(text) < 1 ||
    countCharacters(text) > MAX_TEXT_LENGTH ||
    containsControlCharacter(text)
  ) {
    return invalid();
  }
  // Exactly one side of the turn is Japanese; the other side
  // is the session's one worker language (SES-04).
  const sourceLang = body.sourceLang;
  const targetLang = body.targetLang;
  const sourceIsJa = sourceLang === "ja";
  const targetIsJa = targetLang === "ja";
  if (sourceIsJa === targetIsJa) {
    return invalid();
  }
  const workerRaw = sourceIsJa ? targetLang : sourceLang;
  if (typeof workerRaw !== "string" || !isLanguageCode(workerRaw)) {
    return invalid();
  }
  const workerLang: LanguageCode = workerRaw;
  if (sourceIsJa && !containsJapaneseLetter(text)) {
    return invalid();
  }
  const division = optionalField(body.division, MAX_DIVISION_LENGTH);
  const topic = optionalField(body.topic, MAX_TOPIC_LENGTH);
  if (division === null || topic === null) {
    return invalid();
  }
  const modelRaw = body.model;
  if (modelRaw !== undefined && !isLlmModelId(modelRaw)) {
    return invalid();
  }
  const model = modelRaw as string | undefined;
  const servingModel = getLlmModel(resolveEffectiveModelId(model));
  if (servingModel?.unsupportedLanguages.includes(workerLang)) {
    return invalid();
  }

  // The active slide's material (KYO-11), on the Kyouiku
  // pop-up only: the slide's text within the slide caps, and
  // its image validated exactly like the slide route's
  // (KYO-06, KYO-08, SEC-12). A session body without an image
  // stays under the session text cap.
  let material: {
    title: string;
    body: string;
    keyPoints: string[];
  } | null = null;
  if (body.material !== undefined && body.material !== null) {
    if (!isRecord(body.material)) {
      return invalid();
    }
    const mTitle = body.material.title;
    const mBody = body.material.body;
    const mPoints = body.material.keyPoints;
    if (
      typeof mTitle !== "string" ||
      countCharacters(mTitle) > MAX_SLIDE_TITLE_LENGTH ||
      containsControlCharacter(mTitle) ||
      typeof mBody !== "string" ||
      countCharacters(mBody) > MAX_SLIDE_BODY_LENGTH ||
      containsControlCharacter(mBody) ||
      !Array.isArray(mPoints) ||
      mPoints.length > MAX_SLIDE_POINTS ||
      mPoints.some(
        (point) =>
          typeof point !== "string" ||
          countCharacters(point) > MAX_SLIDE_POINT_LENGTH ||
          containsControlCharacter(point),
      )
    ) {
      return invalid();
    }
    material = {
      title: mTitle,
      body: mBody,
      keyPoints: mPoints as string[],
    };
  }
  let image: {
    mediaType: SlideImageMediaType;
    dataBase64: string;
  } | null = null;
  if (body.image !== undefined && body.image !== null) {
    if (!isRecord(body.image)) {
      return invalid();
    }
    const mediaType = body.image.mediaType;
    const dataBase64 = body.image.dataBase64;
    if (
      (mediaType !== "image/jpeg" &&
        mediaType !== "image/png" &&
        mediaType !== "image/webp") ||
      typeof dataBase64 !== "string"
    ) {
      return invalid();
    }
    const bytes = base64ToBytes(dataBase64);
    if (bytes === null || bytes.length > MAX_IMAGE_BYTES) {
      return invalid();
    }
    const sniffed = sniffImage(bytes);
    if (
      sniffed === null ||
      sniffed.mediaType !== mediaType ||
      sniffed.width > MAX_IMAGE_DIMENSION ||
      sniffed.height > MAX_IMAGE_DIMENSION ||
      servingModel === undefined ||
      !servingModel.supportsImages
    ) {
      return invalid();
    }
    image = { mediaType, dataBase64 };
  }
  if (image === null && bodyBytes > MAX_SESSION_BODY_BYTES) {
    return apiErrorResponse(new ApiError("too_large"));
  }

  // GC-06 layer 1, exactly as the 朝礼 flow: a free-tier key
  // never reaches a paid model.
  if (servingModel?.paid && !isMockMode()) {
    const freeTier = await fetchIsFreeTier(apiKey);
    if (freeTier === true) {
      return apiErrorResponse(new ApiError("credits_or_quota"));
    }
  }

  // History is context, not input: unusable entries are
  // dropped and long ones clamped rather than rejecting the
  // turn over them.
  const history: string[] = [];
  if (Array.isArray(body.history)) {
    for (const entry of body.history) {
      if (
        typeof entry === "string" &&
        entry.trim() !== "" &&
        !containsControlCharacter(entry)
      ) {
        history.push(
          Array.from(entry.trim())
            .slice(0, MAX_HISTORY_CODE_POINTS)
            .join(""),
        );
      }
    }
  }
  const recentHistory = history.slice(-MAX_HISTORY_TURNS);

  // The correction layer applies only to a Japanese turn that
  // came from speech recognition and whose correction the
  // speaker has not reverted (SES-14, SES-15).
  const correction =
    sourceIsJa && body.fromVoice === true && body.noCorrection !== true;

  const glossary = selectGlossaryLines(
    loadGlossaryTerms(),
    { text, division, topic },
    [workerLang],
  );

  let turn;
  try {
    turn = await getLlmClient(model, apiKey).translateTurn({
      text,
      sourceLang: sourceLang as TurnLanguage,
      targetLang: targetLang as TurnLanguage,
      division,
      topic,
      history: recentHistory,
      glossaryLines: glossary.lines,
      correction,
      material,
      image,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      return apiErrorResponse(error);
    }
    return apiErrorResponse(new ApiError("llm_failed"));
  }

  // When correction did not apply to this turn, any correction
  // fields a model still returned are not the app's to show:
  // the layer is off, and its output is discarded whole.
  const correctedSource = correction ? turn.correctedSource : null;
  const corrections = correction ? turn.corrections : [];
  const correctionUnresolved = correction
    ? turn.correctionUnresolved
    : [];
  const effectiveSource = correctedSource ?? text;

  const result: SessionTurnResult =
    turn.parseFailed || turn.translation === null
      ? { ok: false, error: "bad_output" }
      : {
          ok: true,
          text: turn.translation,
          numberMismatch: hasNumberMismatch(
            effectiveSource,
            turn.translation,
          ),
          prohibitionMissing: targetIsJa
            ? false
            : isProhibitionMissing(
                effectiveSource,
                turn.translation,
                workerLang,
              ),
        };

  return Response.json({
    session: true,
    result,
    uncertain: turn.parseFailed ? [] : turn.uncertain,
    correctedSource,
    corrections,
    correctionUnresolved,
    formalDecision: turn.parseFailed ? false : turn.formalDecision,
    sourceFlags: {
      prohibition: sourceIsJa ? hasProhibition(effectiveSource) : false,
    },
    glossarySkipped: glossary.skipped,
  });
}
