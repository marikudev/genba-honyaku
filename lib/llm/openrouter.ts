import { ApiError } from "@/lib/errors";
import { isLanguageCode, type LanguageCode } from "@/lib/languages";
import { getLlmModel, type LlmModelOption } from "@/lib/models";
import {
  buildSlideSystemPrompt,
  buildSlideUserMessage,
  buildSystemPrompt,
  buildTurnSystemPrompt,
  buildTurnUserMessage,
  buildUserMessage,
} from "@/lib/prompt";
import { sanitizeUncertainEntries } from "@/lib/uncertain";
import type {
  LlmClient,
  LlmSlideRequest,
  LlmSlideResult,
  LlmTranslateRequest,
  LlmTranslateResult,
  LlmTurnRequest,
  LlmTurnResult,
  SlideTranslationParts,
  TurnCorrection,
  TurnLanguage,
} from "@/lib/llm/types";

// OpenRouter client (PRD section 11). One request per translate call, no
// automatic retries. Parameter decisions, measured in the
// project's model evaluation:
// - max_tokens starts at 4000 (the largest observed completion
//   across the evaluation runs was 663 tokens including
//   reasoning — ample headroom).
// - provider.data_collection follows the model's metadata
//   (lib/models.ts): "deny" for the paid models — every evaluation deny probe
//   was served for every paid model, so the privacy rule costs
//   no availability. The free models are the exception: their
//   free endpoints refuse the field, so for them it is not
//   sent at all.
// - reasoning parameter follows the model's metadata too:
//   disabled outright for the free Nemotron (its default
//   reasoning measured 10–48 seconds per request in testing),
//   capped at low effort for Particle-1, and none sent for
//   GPT-6 Luna, which is used as-is.
// response_format json_object is part of the PRD section 11 request body.

export const OPENROUTER_CHAT_URL =
  "https://openrouter.ai/api/v1/chat/completions";
export const MAX_TOKENS = 4000;
export const TEMPERATURE = 0.1;
export const LLM_TIMEOUT_MS = 100_000;

const MAX_TRANSLATION_CODE_POINTS = 3000;
const MAX_UNCERTAIN_ITEMS = 5;
const MAX_UNCERTAIN_CODE_POINTS = 200;

function codePointLength(text: string): number {
  return Array.from(text).length;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

// Extracts and validates the model's JSON reply (PRD section 9): take
// the first JSON object in the text (code fences or extra prose around
// it are tolerated), keep only requested languages with a non-empty
// string of at most 3000 code points, and cap the uncertain list at
// five entries, each truncated to 200 code points.
export function parseModelContent(
  content: string,
  langs: readonly LanguageCode[],
): LlmTranslateResult {
  const failed: LlmTranslateResult = {
    translations: {},
    uncertain: [],
    parseFailed: true,
  };
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end <= start) {
    return failed;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(content.slice(start, end + 1));
  } catch {
    return failed;
  }
  if (!isRecord(parsed) || !isRecord(parsed.translations)) {
    return failed;
  }
  const translations: Partial<Record<LanguageCode, string>> = {};
  for (const code of langs) {
    const value = parsed.translations[code];
    if (typeof value !== "string") {
      continue;
    }
    const trimmed = value.trim();
    if (
      trimmed !== "" &&
      codePointLength(trimmed) <= MAX_TRANSLATION_CODE_POINTS
    ) {
      translations[code] = trimmed;
    }
  }
  const uncertain: string[] = [];
  if (Array.isArray(parsed.uncertain)) {
    for (const item of parsed.uncertain) {
      if (typeof item !== "string") {
        continue;
      }
      const trimmed = item.trim();
      if (trimmed !== "") {
        // An over-long entry is truncated to the cap, never dropped:
        // dropping it would silently erase an ambiguity flag the
        // operator is supposed to see .
        uncertain.push(
          Array.from(trimmed)
            .slice(0, MAX_UNCERTAIN_CODE_POINTS)
            .join(""),
        );
      }
      if (uncertain.length >= MAX_UNCERTAIN_ITEMS) {
        break;
      }
    }
  }
  // Japanese-only guard: an entry the model wrote in
  // a target language instead of Japanese (rule 9 violation, seen
  // live with Chinese entries) is replaced by a Japanese fallback
  // before it can reach the operator — see lib/uncertain.ts.
  return {
    translations,
    uncertain: sanitizeUncertainEntries(uncertain),
    parseFailed: false,
  };
}

const MAX_SLIDE_TITLE_CODE_POINTS = 1000;
const MAX_SLIDE_BODY_CODE_POINTS = 3000;
const MAX_SLIDE_POINT_CODE_POINTS = 1000;

// Extracts and validates a slide reply (PRD section 9, KYO-05):
// the same discipline as parseModelContent, shaped per slide
// part. A language is kept only when its title/body are strings
// within the caps (at least one of them non-empty) and its
// points are exactly as many non-empty strings as the source
// has points — a part-count mismatch means the structure was
// not followed, and a half-structured slide must not render.
export function parseSlideModelContent(
  content: string,
  langs: readonly LanguageCode[],
  pointCount: number,
): LlmSlideResult {
  const failed: LlmSlideResult = {
    translations: {},
    uncertain: [],
    parseFailed: true,
  };
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end <= start) {
    return failed;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(content.slice(start, end + 1));
  } catch {
    return failed;
  }
  if (!isRecord(parsed) || !isRecord(parsed.translations)) {
    return failed;
  }
  const translations: Partial<Record<LanguageCode, SlideTranslationParts>> =
    {};
  for (const code of langs) {
    const value = parsed.translations[code];
    if (!isRecord(value)) {
      continue;
    }
    const title =
      typeof value.title === "string" ? value.title.trim() : null;
    const body = typeof value.body === "string" ? value.body.trim() : null;
    if (
      title === null ||
      body === null ||
      (title === "" && body === "") ||
      codePointLength(title) > MAX_SLIDE_TITLE_CODE_POINTS ||
      codePointLength(body) > MAX_SLIDE_BODY_CODE_POINTS ||
      !Array.isArray(value.points) ||
      value.points.length !== pointCount
    ) {
      continue;
    }
    const points: string[] = [];
    let pointsOk = true;
    for (const point of value.points) {
      if (typeof point !== "string") {
        pointsOk = false;
        break;
      }
      const trimmed = point.trim();
      if (
        trimmed === "" ||
        codePointLength(trimmed) > MAX_SLIDE_POINT_CODE_POINTS
      ) {
        pointsOk = false;
        break;
      }
      points.push(trimmed);
    }
    if (!pointsOk) {
      continue;
    }
    translations[code] = { title, body, points };
  }
  const uncertain: string[] = [];
  if (Array.isArray(parsed.uncertain)) {
    for (const item of parsed.uncertain) {
      if (typeof item !== "string") {
        continue;
      }
      const trimmed = item.trim();
      if (trimmed !== "") {
        uncertain.push(
          Array.from(trimmed)
            .slice(0, MAX_UNCERTAIN_CODE_POINTS)
            .join(""),
        );
      }
      if (uncertain.length >= MAX_UNCERTAIN_ITEMS) {
        break;
      }
    }
  }
  return {
    translations,
    uncertain: sanitizeUncertainEntries(uncertain),
    parseFailed: false,
  };
}

// Maps an OpenRouter failure (HTTP status or an error code inside a 200
// body) to the app taxonomy (PRD section 11). The raw provider message is
// never surfaced to the client and never logged with user text (SEC-06).
const MAX_CORRECTED_SOURCE_CODE_POINTS = 1000;
const MAX_CORRECTION_ITEMS = 10;
const MAX_CORRECTION_CODE_POINTS = 100;
const MAX_UNRESOLVED_ITEMS = 5;
const MAX_UNRESOLVED_CODE_POINTS = 100;

function cappedStrings(
  value: unknown,
  maxItems: number,
  maxCodePoints: number,
): string[] {
  const out: string[] = [];
  if (!Array.isArray(value)) {
    return out;
  }
  for (const item of value) {
    if (typeof item !== "string") {
      continue;
    }
    const trimmed = item.trim();
    if (trimmed !== "") {
      out.push(
        Array.from(trimmed).slice(0, maxCodePoints).join(""),
      );
    }
    if (out.length >= maxItems) {
      break;
    }
  }
  return out;
}

// Extracts and validates a conversation-turn reply (PRD
// section 7): one target language, the session fields validated
// as strictly as the translation itself. A correction entry is
// kept only when its "from" really occurs in the raw source and
// its "to" in the corrected source — a correction the texts do
// not support is dropped, never rendered (SES-15). The
// corrected source itself is kept only when it is a non-empty
// string within the cap; otherwise the turn falls back to the
// raw source with no corrections.
export function parseTurnModelContent(
  content: string,
  targetLang: TurnLanguage,
  sourceText: string,
): LlmTurnResult {
  const failed: LlmTurnResult = {
    translation: null,
    uncertain: [],
    correctedSource: null,
    corrections: [],
    correctionUnresolved: [],
    formalDecision: false,
    parseFailed: true,
  };
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end <= start) {
    return failed;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(content.slice(start, end + 1));
  } catch {
    return failed;
  }
  if (!isRecord(parsed) || !isRecord(parsed.translations)) {
    return failed;
  }
  const rawTranslation = parsed.translations[targetLang];
  if (typeof rawTranslation !== "string") {
    return failed;
  }
  const translation = rawTranslation.trim();
  if (
    translation === "" ||
    codePointLength(translation) > MAX_TRANSLATION_CODE_POINTS
  ) {
    return failed;
  }
  const uncertain = cappedStrings(
    parsed.uncertain,
    MAX_UNCERTAIN_ITEMS,
    MAX_UNCERTAIN_CODE_POINTS,
  );
  let correctedSource: string | null = null;
  if (typeof parsed.correctedSource === "string") {
    const trimmed = parsed.correctedSource.trim();
    if (
      trimmed !== "" &&
      codePointLength(trimmed) <= MAX_CORRECTED_SOURCE_CODE_POINTS
    ) {
      correctedSource = trimmed;
    }
  }
  const corrections: TurnCorrection[] = [];
  if (correctedSource !== null && Array.isArray(parsed.corrections)) {
    for (const item of parsed.corrections) {
      if (!isRecord(item)) {
        continue;
      }
      const from = typeof item.from === "string" ? item.from.trim() : "";
      const to = typeof item.to === "string" ? item.to.trim() : "";
      if (
        from !== "" &&
        to !== "" &&
        from !== to &&
        codePointLength(from) <= MAX_CORRECTION_CODE_POINTS &&
        codePointLength(to) <= MAX_CORRECTION_CODE_POINTS &&
        sourceText.includes(from) &&
        correctedSource.includes(to)
      ) {
        corrections.push({ from, to });
      }
      if (corrections.length >= MAX_CORRECTION_ITEMS) {
        break;
      }
    }
  }
  if (corrections.length === 0 && correctedSource === sourceText) {
    // A "corrected" source identical to the raw one carries no
    // correction; normalize it away so the UI never marks a
    // change that did not happen.
    correctedSource = null;
  }
  return {
    translation,
    uncertain: sanitizeUncertainEntries(uncertain),
    correctedSource: corrections.length > 0 ? correctedSource : null,
    corrections,
    correctionUnresolved: cappedStrings(
      parsed.correctionUnresolved,
      MAX_UNRESOLVED_ITEMS,
      MAX_UNRESOLVED_CODE_POINTS,
    ),
    formalDecision: parsed.formalDecision === true,
    parseFailed: false,
  };
}

function mapOpenRouterError(
  status: number,
  retryAfterHeader: string | null,
  modelId: string,
): ApiError {
  switch (status) {
    case 404:
      // For a free model, a 404 is how its endpoint says
      // "no provider will serve this key": the key owner's own
      // OpenRouter account data policy can refuse the free endpoint
      // even though the app itself sends no "deny" for free models.
      // That is a configuration the operator can fix, so it gets
      // its own error. Any other model's 404 stays a plain failure.
      return new ApiError(
        getLlmModel(modelId)?.paid === false
          ? "model_unavailable"
          : "llm_failed",
      );
    case 402:
      return new ApiError("credits_or_quota");
    case 429: {
      const seconds =
        retryAfterHeader === null ? Number.NaN : Number(retryAfterHeader);
      return new ApiError(
        "rate_limited",
        Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null,
      );
    }
    case 408:
    case 504:
      return new ApiError("timeout");
    case 401:
    case 403:
      // The session's own key is invalid or revoked (BYOK, ):
      // reported as unauthorized so the client ends the session and
      // returns to the key gate instead of retrying a dead key.
      return new ApiError("unauthorized");
    default:
      // 502, 503, and anything unexpected are reported as llm_failed.
      return new ApiError("llm_failed");
  }
}

export interface OpenRouterClientOptions {
  apiKey: string;
  model: string;
  timeoutMs?: number;
}

export class OpenRouterClient implements LlmClient {
  readonly isMock = false;
  readonly model: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;

  constructor(options: OpenRouterClientOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.timeoutMs = options.timeoutMs ?? LLM_TIMEOUT_MS;
  }

  async translate(
    request: LlmTranslateRequest,
  ): Promise<LlmTranslateResult> {
    if (this.apiKey === "") {
      // Missing server configuration must look like any other upstream
      // failure to the client; the key itself is never reported.
      throw new ApiError("llm_failed");
    }
    // The model's request policy (data collection, reasoning) is
    // read from the single metadata table in lib/models.ts; an id
    // the table does not know falls back to the paid models'
    // strict defaults, so an unlisted model can never silently
    // lose the privacy rule.
    const modelOption: Pick<
      LlmModelOption,
      "dataCollection" | "reasoningPolicy"
    > = getLlmModel(this.model) ?? {
      dataCollection: "deny",
      reasoningPolicy: "default",
    };
    const body = {
      model: this.model,
      messages: [
        {
          role: "system",
          // Every model receives the same shared prompt,
          // byte-identical; no model gets an addendum
          // (see lib/models.ts).
          content: buildSystemPrompt(request.glossaryLines),
        },
        {
          role: "user",
          content: buildUserMessage({
            text: request.text,
            division: request.division,
            topic: request.topic,
            langs: request.langs,
          }),
        },
      ],
      temperature: TEMPERATURE,
      max_tokens: MAX_TOKENS,
      response_format: { type: "json_object" },
      // Per-model request policy, from the metadata in
      // lib/models.ts. An id the metadata does not know
      // keeps the strictest behaviour: "deny" sent, no reasoning
      // parameter.
      ...(modelOption.dataCollection === "deny"
        ? { provider: { data_collection: "deny" } }
        : {}),
      ...(modelOption.reasoningPolicy === "disabled"
        ? { reasoning: { enabled: false } }
        : modelOption.reasoningPolicy === "low"
          ? { reasoning: { effort: "low" } }
          : {}),
    };

    const { content, truncated } = await this.postChatCompletion(body);
    if (content === null || truncated) {
      return { translations: {}, uncertain: [], parseFailed: true };
    }
    const requested = request.langs.filter((code) => isLanguageCode(code));
    return parseModelContent(content, requested);
  }

  // Slide translation (PRD section 9): same request policy and
  // plumbing as translate(); the differences are the slide
  // system prompt (with the frozen image-use block when an
  // image rides along, KYO-07), the structured slide user
  // message, the image as a second content part, and the
  // per-part output validation.
  async translateSlide(
    request: LlmSlideRequest,
  ): Promise<LlmSlideResult> {
    if (this.apiKey === "") {
      throw new ApiError("llm_failed");
    }
    const modelOption: Pick<
      LlmModelOption,
      "dataCollection" | "reasoningPolicy"
    > = getLlmModel(this.model) ?? {
      dataCollection: "deny",
      reasoningPolicy: "default",
    };
    const userText = buildSlideUserMessage({
      theme: request.theme,
      division: request.division,
      title: request.title,
      body: request.body,
      points: request.points,
      langs: request.langs,
    });
    const body = {
      model: this.model,
      messages: [
        {
          role: "system",
          content: buildSlideSystemPrompt(
            request.glossaryLines,
            request.image !== undefined,
          ),
        },
        {
          role: "user",
          content:
            request.image === undefined
              ? userText
              : [
                  { type: "text", text: userText },
                  {
                    type: "image_url",
                    image_url: {
                      url: `data:${request.image.mediaType};base64,${request.image.dataBase64}`,
                    },
                  },
                ],
        },
      ],
      temperature: TEMPERATURE,
      max_tokens: MAX_TOKENS,
      response_format: { type: "json_object" },
      ...(modelOption.dataCollection === "deny"
        ? { provider: { data_collection: "deny" } }
        : {}),
      ...(modelOption.reasoningPolicy === "disabled"
        ? { reasoning: { enabled: false } }
        : modelOption.reasoningPolicy === "low"
          ? { reasoning: { effort: "low" } }
          : {}),
    };

    const { content, truncated } = await this.postChatCompletion(body);
    if (content === null || truncated) {
      return { translations: {}, uncertain: [], parseFailed: true };
    }
    const requested = request.langs.filter((code) => isLanguageCode(code));
    return parseSlideModelContent(content, requested, request.points.length);
  }

  // One conversation-session turn (PRD section 7): same
  // request policy and plumbing; the differences are the turn
  // system prompt (shared prompt + session blocks), the turn
  // user message (languages, context, history), and the turn
  // output validation.
  async translateTurn(
    request: LlmTurnRequest,
  ): Promise<LlmTurnResult> {
    if (this.apiKey === "") {
      throw new ApiError("llm_failed");
    }
    const modelOption: Pick<
      LlmModelOption,
      "dataCollection" | "reasoningPolicy"
    > = getLlmModel(this.model) ?? {
      dataCollection: "deny",
      reasoningPolicy: "default",
    };
    const userText = buildTurnUserMessage({
      division: request.division,
      topic: request.topic,
      history: request.history,
      text: request.text,
      sourceLang: request.sourceLang,
      targetLang: request.targetLang,
      material: request.material,
    });
    const body = {
      model: this.model,
      messages: [
        {
          role: "system",
          content: buildTurnSystemPrompt(
            request.glossaryLines,
            request.correction,
            request.material != null
              ? { hasImage: request.image != null }
              : null,
          ),
        },
        {
          role: "user",
          content:
            request.image == null
              ? userText
              : [
                  { type: "text", text: userText },
                  {
                    type: "image_url",
                    image_url: {
                      url: `data:${request.image.mediaType};base64,${request.image.dataBase64}`,
                    },
                  },
                ],
        },
      ],
      temperature: TEMPERATURE,
      max_tokens: MAX_TOKENS,
      response_format: { type: "json_object" },
      ...(modelOption.dataCollection === "deny"
        ? { provider: { data_collection: "deny" } }
        : {}),
      ...(modelOption.reasoningPolicy === "disabled"
        ? { reasoning: { enabled: false } }
        : modelOption.reasoningPolicy === "low"
          ? { reasoning: { effort: "low" } }
          : {}),
    };

    const { content, truncated } = await this.postChatCompletion(body);
    if (content === null || truncated) {
      return {
        translation: null,
        uncertain: [],
        correctedSource: null,
        corrections: [],
        correctionUnresolved: [],
        formalDecision: false,
        parseFailed: true,
      };
    }
    return parseTurnModelContent(content, request.targetLang, request.text);
  }

  // The shared HTTP plumbing for both translations: one POST,
  // no retries, the app error taxonomy for failures, and the
  // first choice's text content (null when the payload carries
  // nothing usable; truncated when finish_reason is "length",
  // which makes a reply unusable even if it happens to parse).
  private async postChatCompletion(
    body: unknown,
  ): Promise<{ content: string | null; truncated: boolean }> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);
    let response: Response;
    try {
      response = await fetch(OPENROUTER_CHAT_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "name" in error &&
        (error as { name: unknown }).name === "AbortError"
      ) {
        throw new ApiError("timeout");
      }
      throw new ApiError("llm_failed");
    } finally {
      clearTimeout(timer);
    }

    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    // Errors can arrive with a non-200 status or inside a 200 body
    // (PRD section 8); both are mapped the same way.
    const bodyError =
      isRecord(payload) && isRecord(payload.error) ? payload.error : null;
    if (!response.ok || bodyError !== null) {
      const status =
        bodyError !== null && typeof bodyError.code === "number"
          ? bodyError.code
          : response.status;
      throw mapOpenRouterError(
        status,
        response.headers.get("Retry-After"),
        this.model,
      );
    }

    if (!isRecord(payload) || !Array.isArray(payload.choices)) {
      return { content: null, truncated: false };
    }
    const firstChoice: unknown = payload.choices[0];
    if (!isRecord(firstChoice)) {
      return { content: null, truncated: false };
    }
    if (firstChoice.finish_reason === "length") {
      return { content: null, truncated: true };
    }
    const message = isRecord(firstChoice.message)
      ? firstChoice.message
      : null;
    const content = message?.content;
    // Only choices[0].message.content is read; any reasoning field is
    // ignored (PRD section 8).
    if (typeof content !== "string") {
      return { content: null, truncated: false };
    }
    return { content, truncated: false };
  }
}
