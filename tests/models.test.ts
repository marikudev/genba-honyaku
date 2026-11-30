import { describe, expect, it } from "vitest";

import {
  FALLBACK_LLM_MODEL,
  getLlmModel,
  isLlmModelId,
  LLM_MODELS,
  modelsForProduct,
} from "@/lib/models";

// The lineup is per product: Chourei offers two free models
// (Nemotron Ultra, then Particle-1 free) and the one shared
// paid model (GPT-6 Luna); Kyouiku offers Particle-1 free
// plus the same paid model. No model is a default.
describe("LLM model list", () => {
  it("lists the full lineup in picker order: free models, then the paid model", () => {
    expect(LLM_MODELS.map((model) => model.id)).toEqual([
      "nvidia/nemotron-3-ultra-550b-a55b:free",
      "particle-ai/particle-1:free",
      "openai/gpt-6-luna",
    ]);
    expect(LLM_MODELS.map((model) => model.paid)).toEqual([
      false,
      false,
      true,
    ]);
    // GPT-6 Luna is the only paid model; the paid Particle-1
    // was removed from the lineup and no longer resolves.
    expect(getLlmModel("openai/gpt-6-luna")?.value).toBeUndefined();
    expect(getLlmModel("particle-ai/particle-1")).toBeUndefined();
  });

  it("carries the rich picker's display metadata", () => {
    expect(LLM_MODELS.map((model) => model.provider)).toEqual([
      "nvidia",
      "particle",
      "openai",
    ]);
    expect(LLM_MODELS.map((model) => model.displayName)).toEqual([
      "Nemotron 3 Ultra",
      "Particle-1",
      "GPT-6 Luna",
    ]);
    // Only GPT-6 Luna wears the おすすめ badge.
    expect(LLM_MODELS.map((model) => model.recommended === true)).toEqual([
      false,
      false,
      true,
    ]);
    // No model overrides its provider's picker icon.
    expect(LLM_MODELS.map((model) => model.icon)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("scopes the free models per product and shares the paid model", () => {
    expect(modelsForProduct("chourei").map((model) => model.id)).toEqual([
      "nvidia/nemotron-3-ultra-550b-a55b:free",
      "particle-ai/particle-1:free",
      "openai/gpt-6-luna",
    ]);
    // Kyouiku offers the text-only Nemotron too: it translates
    // slide text without analysing images (the editor says so
    // and never sends it an image).
    expect(modelsForProduct("kyouiku").map((model) => model.id)).toEqual([
      "nvidia/nemotron-3-ultra-550b-a55b:free",
      "particle-ai/particle-1:free",
      "openai/gpt-6-luna",
    ]);
  });

  it("keeps the paid model on the strict policy metadata", () => {
    const model = getLlmModel("openai/gpt-6-luna");
    // "deny" always sent, no language blocked.
    expect(model?.dataCollection).toBe("deny");
    expect(model?.unsupportedLanguages).toEqual([]);
    // GPT-6 Luna is used as-is: its reasoning policy is the
    // default, no parameter sent.
    expect(model?.reasoningPolicy).toBe("default");
  });

  it("records the free models' proven limitations as metadata", () => {
    const ultra = getLlmModel("nvidia/nemotron-3-ultra-550b-a55b:free");
    expect(ultra?.paid).toBe(false);
    // Its endpoint refuses "deny" (HTTP 404 in evaluation), so
    // the field is not sent for this model.
    expect(ultra?.dataCollection).toBe("allow");
    // Its Burmese output was garbled in evaluation: blocked, not
    // warned. Filipino is blocked too: its hazard vocabulary
    // was unstable across evaluation runs.
    expect(ultra?.unsupportedLanguages).toEqual(["my", "fil"]);
    // Default reasoning measured 10–48 s per request; disabled.
    expect(ultra?.reasoningPolicy).toBe("disabled");
    // Text only: it accepts no images.
    expect(ultra?.supportsImages).toBe(false);

    const particleFree = getLlmModel("particle-ai/particle-1:free");
    expect(particleFree?.paid).toBe(false);
    // Its free path may train on the text, so the field is not
    // sent for this model either.
    expect(particleFree?.dataCollection).toBe("allow");
    // No blocked languages: it covers the two languages the
    // other free model cannot serve.
    expect(particleFree?.unsupportedLanguages).toEqual([]);
    expect(particleFree?.reasoningPolicy).toBe("low");
    expect(particleFree?.supportsImages).toBe(true);
    expect(getLlmModel("openai/gpt-4o")).toBeUndefined();
  });

  it("records image support where it is verified", () => {
    // GPT-6 Luna accepts image input (catalogue modality
    // text+image+file; its evaluation OCR and image-only
    // translation cases passed in full).
    expect(getLlmModel("openai/gpt-6-luna")?.supportsImages).toBe(true);
    // The text-only free Nemotron is the one model recorded as
    // not supporting images (asserted in the free-model test
    // above).
  });

  it("carries no per-model prompt addendum", () => {
    // No metadata field can switch a prompt addendum on:
    // every model is served the shared prompt alone, and only
    // the allowlisted models resolve.
    for (const model of LLM_MODELS) {
      expect(model).not.toHaveProperty("uncertainSelfCheck");
    }
    expect(getLlmModel("openai/not-a-listed-model")).toBeUndefined();
  });

  it("pins the server fallback to GPT-6 Luna", () => {
    // A technical fallback for model-less requests, not a
    // lineup default: the picker starts unselected.
    expect(FALLBACK_LLM_MODEL).toBe("openai/gpt-6-luna");
  });

  it("accepts only allowlisted ids", () => {
    expect(isLlmModelId("openai/gpt-6-luna")).toBe(true);
    expect(isLlmModelId("particle-ai/particle-1")).toBe(false);
    expect(isLlmModelId("particle-ai/particle-1:free")).toBe(true);
    expect(isLlmModelId("nvidia/nemotron-3-ultra-550b-a55b:free")).toBe(
      true,
    );
    // Retired models stay rejected.
    expect(isLlmModelId("google/gemma-4-31b-it")).toBe(false);
    expect(isLlmModelId("google/gemma-3-27b-it")).toBe(false);
    expect(isLlmModelId("google/gemma-4-31b-it:free")).toBe(false);
    expect(isLlmModelId("thinkingmachines/inkling:free")).toBe(false);
    expect(isLlmModelId("google/gemma-4-26b-a4b-it:free")).toBe(false);
    expect(isLlmModelId("openai/gpt-4o")).toBe(false);
    expect(isLlmModelId("")).toBe(false);
    expect(isLlmModelId(undefined)).toBe(false);
    expect(isLlmModelId(42)).toBe(false);
  });
});
