import type { SlideImageMediaType } from "@/lib/image";
import type { LanguageCode } from "@/lib/languages";

// The LLM layer contract (PRD sections 7 and 8). Routes only ever talk
// to this interface; the OpenRouter and mock implementations live behind
// it and are selected by LLM_MODE in lib/llm/index.ts.

export interface LlmTranslateRequest {
  text: string;
  division: string;
  topic: string;
  langs: readonly LanguageCode[];
  // Glossary prompt lines (PRD section 10), selected by the
  // glossary loader; may be empty.
  glossaryLines: string[];
}

export interface LlmTranslateResult {
  // Only languages whose output passed validation (PRD section 9) are
  // present. The route turns a missing language into a per-language
  // "bad_output" entry.
  translations: Partial<Record<LanguageCode, string>>;
  uncertain: string[];
  // True when the reply as a whole could not be used (unparseable JSON,
  // or a truncated reply with finish_reason "length"). The route then
  // marks every requested language as "bad_output".
  parseFailed: boolean;
}

// Slide translation for 教育 (PRD section 9): one slide per
// request, its parts translated separately, optionally grounded
// in the slide's image.
export interface LlmSlideRequest {
  theme: string;
  division: string;
  title: string;
  body: string;
  points: readonly string[];
  langs: readonly LanguageCode[];
  glossaryLines: string[];
  // The slide's image, when the request carries one. The route
  // has already verified the bytes and the serving model's
  // image capability (KYO-06, KYO-08).
  image?: {
    mediaType: "image/jpeg" | "image/png" | "image/webp";
    dataBase64: string;
  };
}

export interface SlideTranslationParts {
  title: string;
  body: string;
  points: string[];
}

export interface LlmSlideResult {
  translations: Partial<Record<LanguageCode, SlideTranslationParts>>;
  uncertain: string[];
  parseFailed: boolean;
}

// One turn of a conversation session (PRD section 7): a single
// source language and a single target language — Japanese on
// one side, the session's one worker language on the other.
export type TurnLanguage = LanguageCode | "ja";

// The material a session turn is about (KYO-11): on the
// Kyouiku Q&A pop-up, the active slide's text — and its
// image, carried separately on the turn request — is the
// context the turn is understood and corrected against.
export interface TurnMaterial {
  title: string;
  body: string;
  keyPoints: string[];
}

export interface LlmTurnRequest {
  text: string;
  sourceLang: TurnLanguage;
  targetLang: TurnLanguage;
  division: string;
  topic: string;
  // Previous turns of the session (source texts), oldest first:
  // the context the speech correction checks against (SES-14).
  history: string[];
  glossaryLines: string[];
  // The active slide on the Kyouiku pop-up (KYO-11); absent
  // for a plain Mendan session.
  material?: TurnMaterial | null;
  // The active slide's image, when it has one and the serving
  // model accepts images (KYO-11, KYO-08).
  image?: { mediaType: SlideImageMediaType; dataBase64: string } | null;
  // True when the speech-correction layer applies to this turn:
  // a Japanese turn captured by speech recognition whose
  // correction the speaker has not reverted (SES-14, SES-15).
  correction: boolean;
}

export interface TurnCorrection {
  from: string;
  to: string;
}

export interface LlmTurnResult {
  // The translation, or null when the reply could not be used.
  translation: string | null;
  uncertain: string[];
  // The corrected source text when the reply carried a usable
  // one; null otherwise (the route then keeps the raw source).
  correctedSource: string | null;
  corrections: TurnCorrection[];
  correctionUnresolved: string[];
  // The model's formal-decision flag (SES-03).
  formalDecision: boolean;
  parseFailed: boolean;
}

export interface LlmClient {
  readonly model: string;
  readonly isMock: boolean;
  translate(request: LlmTranslateRequest): Promise<LlmTranslateResult>;
  translateSlide(request: LlmSlideRequest): Promise<LlmSlideResult>;
  translateTurn(request: LlmTurnRequest): Promise<LlmTurnResult>;
}
