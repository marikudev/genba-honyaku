import { ApiError } from "@/lib/errors";
import type {
  LlmClient,
  LlmSlideRequest,
  LlmSlideResult,
  LlmTranslateRequest,
  LlmTranslateResult,
  LlmTurnRequest,
  LlmTurnResult,
} from "@/lib/llm/types";

// Deterministic fake client for development and tests (LLM_MODE=mock).
// It never touches the network. The output is deliberately obvious: the
// source text echoed back per language with a [MOCK <code>] prefix, so
// nobody can mistake it for a real translation (the UI shows a badge too).
//
// Error simulation triggers (PRD section 14; only ever active here):
//   text contains "#timeout" -> throws ApiError "timeout"
//   text contains "#429"     -> throws ApiError "rate_limited"
//   text contains "#badjson" -> returns an unparseable-result marker
export class MockLlmClient implements LlmClient {
  readonly model = "mock";
  readonly isMock = true;

  async translate(
    request: LlmTranslateRequest,
  ): Promise<LlmTranslateResult> {
    if (request.text.includes("#timeout")) {
      throw new ApiError("timeout");
    }
    if (request.text.includes("#429")) {
      throw new ApiError("rate_limited", 30);
    }
    if (request.text.includes("#badjson")) {
      return { translations: {}, uncertain: [], parseFailed: true };
    }
    const translations: LlmTranslateResult["translations"] = {};
    for (const code of request.langs) {
      translations[code] = `[MOCK ${code}] ${request.text}`;
    }
    return { translations, uncertain: [], parseFailed: false };
  }

  async translateSlide(
    request: LlmSlideRequest,
  ): Promise<LlmSlideResult> {
    const combined = [request.title, request.point, request.body].join(
      "\n",
    );
    if (combined.includes("#timeout")) {
      throw new ApiError("timeout");
    }
    if (combined.includes("#429")) {
      throw new ApiError("rate_limited", 30);
    }
    if (combined.includes("#badjson")) {
      return { translations: {}, uncertain: [], parseFailed: true };
    }
    const translations: LlmSlideResult["translations"] = {};
    for (const code of request.langs) {
      translations[code] = {
        title: `[MOCK ${code}] ${request.title}`,
        point:
          request.point === "" ? "" : `[MOCK ${code}] ${request.point}`,
        body: `[MOCK ${code}] ${request.body}`,
      };
    }
    return { translations, uncertain: [], parseFailed: false };
  }

  async translateTurn(
    request: LlmTurnRequest,
  ): Promise<LlmTurnResult> {
    if (request.text.includes("#timeout")) {
      throw new ApiError("timeout");
    }
    if (request.text.includes("#429")) {
      throw new ApiError("rate_limited", 30);
    }
    if (request.text.includes("#badjson")) {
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
    // One canned correction, so the correction layer (SES-14,
    // SES-15) is visible in local development: the classic
    // homophone 皇帝 (emperor) corrected to 工程 (process)
    // when correction applies to the turn.
    let correctedSource: string | null = null;
    const corrections: LlmTurnResult["corrections"] = [];
    if (request.correction && request.text.includes("皇帝")) {
      correctedSource = request.text.replaceAll("皇帝", "工程");
      corrections.push({ from: "皇帝", to: "工程" });
    }
    const effectiveSource = correctedSource ?? request.text;
    return {
      translation: `[MOCK ${request.targetLang}] ${effectiveSource}`,
      uncertain: [],
      correctedSource,
      corrections,
      correctionUnresolved: [],
      formalDecision:
        request.text.includes("解雇") ||
        request.text.includes("契約終了") ||
        request.text.includes("懲戒"),
      parseFailed: false,
    };
  }
}
