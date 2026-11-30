import type { LanguageCode } from "@/lib/languages";

// Selectable LLM models, per product. This list is the single
// definition used by both the UI picker and the server-side
// allowlist for POST /api/translate.
//
// The lineup is per product (the `products` metadata field):
// - The paid pair is shared by every product:
//   particle-ai/particle-1 and openai/gpt-6-luna.
// - Free models are per product. Chourei offers two:
//   nvidia/nemotron-3-ultra-550b-a55b:free (text only, with
//   Burmese and Filipino blocked — see its entry) and
//   particle-ai/particle-1:free (no blocked languages).
//   Kyouiku offers particle-ai/particle-1:free only, because
//   its slide translation needs a model that accepts images.
//
// No model in the lineup is a default: the picker starts with
// nothing selected and the operator always chooses. The
// FALLBACK_LLM_MODEL constant below is a technical fallback
// for requests that carry no model choice, not a lineup rank.
//
// Data policy is metadata (`dataCollection`): paid models send
// provider.data_collection "deny". The free models are not
// sent that field (their free endpoints reject it) and their
// providers may train on the text, which is why the
// always-visible warning strip shows while any free model is
// selected.
//
// Reasoning policy is metadata too (`reasoningPolicy`): the
// free Nemotron's reasoning is disabled outright (its default
// reasoning measured many times slower in evaluation);
// Particle-1 accepts reasoning controls and is capped at low
// effort; GPT-6 Luna is used as-is, with no reasoning
// parameter sent.
//
// Every model receives the same system prompt, byte-identical;
// no per-model prompt addendum exists.

export type ProductId = "chourei" | "mendan" | "kyouiku";

export interface LlmModelOption {
  id: string;
  paid: boolean;
  // The cheaper of the paid pair, marked （有料・割安） in the
  // picker so a lay operator can see it costs less than the
  // other paid model.
  value?: boolean;
  // Picker display: the provider drives the logo shown next to
  // the model, displayName is the friendly name the picker
  // lists (the slug stays visible as small print), and
  // recommended drives the おすすめ badge. An optional one-line
  // description under a model's name lives in lib/i18n/ja.ts
  // (modelPickerNotes, keyed by model id) like every other UI
  // sentence.
  provider: "particle" | "openai" | "nvidia";
  displayName: string;
  // Optional picker-icon override: the file stem in
  // public/logos/ when the model's own mark differs from its
  // provider's. Absent = the provider's icon.
  icon?: string;
  recommended?: boolean;
  // Data policy for requests to this model. "deny": the request
  // carries provider.data_collection "deny", so the provider
  // may neither keep the text nor train on it — the rule for
  // every paid model. "allow": the field is not sent at all
  // and the provider may train on the text; only for a model
  // whose endpoints refuse "deny" (proven in evaluation) and
  // only ever together with the always-visible warning on the
  // main screen.
  dataCollection: "deny" | "allow";
  // Languages this model failed evaluation for. They are never
  // translated with it: the picker disables them, a panel set
  // to one shows a blocking notice instead of a translate
  // action, and the server rejects a request that still
  // contains one.
  unsupportedLanguages: readonly LanguageCode[];
  // How requests to this model treat reasoning:
  // - "disabled": send reasoning {enabled:false} (the free
  //   Nemotron: its default reasoning measured 10–48 seconds
  //   per request in testing, versus about 1.4 seconds
  //   disabled).
  // - "low": send reasoning {effort:"low"} — the model accepts
  //   reasoning controls but is never left at its full default
  //   (Particle-1, both variants).
  // - "default": send no reasoning parameter; the model is
  //   used as-is (GPT-6 Luna, the standing decision).
  reasoningPolicy: "disabled" | "low" | "default";
  // Products this model is offered in. The picker lists only
  // the models for its product; the paid pair is shared, the
  // free models differ per product.
  products: readonly ProductId[];
  // Whether the model accepts image input, as listed in the
  // provider catalogue and confirmed by the evaluation image
  // cases. Kyouiku slide translation with an image is offered
  // only on models with this set. This flag records the
  // capability only: how well a model uses image context is
  // graded separately by the quality ritual's image-context
  // battery and never changes this flag.
  supportsImages: boolean;
}

export const LLM_MODELS: readonly LlmModelOption[] = [
  // Picker order: free models first, then the paid model. This
  // order is display only — the server fallback below is
  // pinned by id and must not follow the array.
  {
    id: "nvidia/nemotron-3-ultra-550b-a55b:free",
    provider: "nvidia",
    displayName: "Nemotron 3 Ultra",
    paid: false,
    dataCollection: "allow",
    // Burmese is blocked: its output was garbled in evaluation.
    // Filipino is blocked too: its hazard vocabulary was
    // unstable across evaluation runs (挟む rendered as
    // "masugatan" = injured, then "masaksak" = stabbed, where
    // the paid models consistently produce "maipit" =
    // pinched). The block is revisited only after a verified
    // glossary exists and a with/without-glossary test on
    // those terms passes.
    unsupportedLanguages: ["my", "fil"],
    reasoningPolicy: "disabled",
    // It accepts no images: in Kyouiku it serves slide
    // translation text-only — the editor shows a notice that
    // the model does not analyse images, and a slide's image
    // is never sent to it.
    products: ["chourei", "mendan", "kyouiku"],
    supportsImages: false,
  },
  {
    id: "particle-ai/particle-1:free",
    provider: "particle",
    displayName: "Particle-1",
    paid: false,
    dataCollection: "allow",
    // No blocked languages: its Burmese and Filipino output
    // held up in evaluation, so in Chourei it covers the two
    // languages the other free model cannot serve.
    unsupportedLanguages: [],
    reasoningPolicy: "low",
    // The free model shared by all three products — and
    // Kyouiku's free VISION model, because it accepts images.
    products: ["chourei", "mendan", "kyouiku"],
    supportsImages: true,
  },
  {
    id: "openai/gpt-6-luna",
    provider: "openai",
    displayName: "GPT-6 Luna",
    recommended: true,
    paid: true,
    dataCollection: "deny",
    unsupportedLanguages: [],
    reasoningPolicy: "default",
    products: ["chourei", "mendan", "kyouiku"],
    // Accepts image input: its catalogue modality is
    // text+image+file, and its evaluation image cases (OCR
    // transcription and image-only translation) passed in
    // full. Whether a model USES image context well is a
    // separate question, graded by the quality ritual's
    // image-context battery — it is not part of this
    // capability flag.
    supportsImages: true,
  },
];

// The picker starts with NO model selected (the operator must
// choose before anything can be translated), so this constant
// is not a UI default and not a lineup rank: every listed
// model is equal. It is the server-side fallback used when a
// request carries no model choice (lib/llm/index.ts validates
// the OPENROUTER_MODEL env value against the allowlist and
// falls back to this id) and the eval script's model.
// Pinned by id, NOT taken from the array: the picker's
// display order (free models first) must never move it.
export const FALLBACK_LLM_MODEL: string = "openai/gpt-6-luna";

export function isLlmModelId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    LLM_MODELS.some((model) => model.id === value)
  );
}

// The full option for an allowlisted id, or undefined for
// anything else. This is how the LLM client, the page, and the
// translate route read a model's data policy, unsupported
// languages, and reasoning behaviour — the metadata above is
// the single source, so no caller hard-codes a per-model
// special case.
export function getLlmModel(id: string): LlmModelOption | undefined {
  return LLM_MODELS.find((model) => model.id === id);
}

// The models offered in one product, in picker order. The
// picker lists only its own product's models.
export function modelsForProduct(
  product: ProductId,
): readonly LlmModelOption[] {
  return LLM_MODELS.filter((model) => model.products.includes(product));
}
