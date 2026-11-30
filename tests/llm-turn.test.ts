import { describe, expect, it } from "vitest";

import { MockLlmClient } from "@/lib/llm/mock";
import { parseTurnModelContent } from "@/lib/llm/openrouter";

// Turn reply validation (PRD section 7): a correction is kept
// only when the texts support it — the "from" must occur in
// the raw source and the "to" in the corrected source.
describe("parseTurnModelContent", () => {
  const source = "皇帝の点検を明日から始めます";

  it("keeps a supported correction and the formal flag", () => {
    const result = parseTurnModelContent(
      JSON.stringify({
        translations: { id: "Mulai besok, inspeksi proses dimulai." },
        uncertain: [],
        correctedSource: "工程の点検を明日から始めます",
        corrections: [{ from: "皇帝", to: "工程" }],
        correctionUnresolved: [],
        formalDecision: false,
      }),
      "id",
      source,
    );
    expect(result.parseFailed).toBe(false);
    expect(result.translation).toContain("inspeksi");
    expect(result.correctedSource).toBe("工程の点検を明日から始めます");
    expect(result.corrections).toEqual([{ from: "皇帝", to: "工程" }]);
  });

  it("drops a correction the texts do not support", () => {
    const result = parseTurnModelContent(
      JSON.stringify({
        translations: { id: "teks" },
        uncertain: [],
        correctedSource: "工程の点検を明日から始めます",
        corrections: [{ from: "存在しない語", to: "工程" }],
        correctionUnresolved: [],
        formalDecision: true,
      }),
      "id",
      source,
    );
    expect(result.corrections).toEqual([]);
    // No supported correction: the corrected source is not
    // shown as a correction at all.
    expect(result.correctedSource).toBeNull();
    expect(result.formalDecision).toBe(true);
  });

  it("normalizes an identical corrected source away", () => {
    const result = parseTurnModelContent(
      JSON.stringify({
        translations: { ja: "分かりました" },
        uncertain: [],
        correctedSource: source,
        corrections: [],
        correctionUnresolved: ["点検"],
        formalDecision: false,
      }),
      "ja",
      source,
    );
    expect(result.correctedSource).toBeNull();
    expect(result.correctionUnresolved).toEqual(["点検"]);
  });

  it("fails closed on garbage and on a missing translation", () => {
    expect(parseTurnModelContent("not json", "id", source).parseFailed).toBe(
      true,
    );
    expect(
      parseTurnModelContent(
        JSON.stringify({ translations: { en: "wrong language" } }),
        "id",
        source,
      ).parseFailed,
    ).toBe(true);
  });
});

describe("MockLlmClient.translateTurn", () => {
  const client = new MockLlmClient();
  const base = {
    division: "組立",
    topic: "評価面談",
    history: [],
    glossaryLines: [],
  };

  it("echoes the turn and applies the canned homophone correction", async () => {
    const result = await client.translateTurn({
      ...base,
      text: "皇帝の点検をします",
      sourceLang: "ja",
      targetLang: "id",
      correction: true,
    });
    expect(result.correctedSource).toBe("工程の点検をします");
    expect(result.corrections).toEqual([{ from: "皇帝", to: "工程" }]);
    expect(result.translation).toBe("[MOCK id] 工程の点検をします");
  });

  it("does not correct when correction is off, and flags formal turns", async () => {
    const result = await client.translateTurn({
      ...base,
      text: "来月で解雇となります",
      sourceLang: "ja",
      targetLang: "id",
      correction: false,
    });
    expect(result.correctedSource).toBeNull();
    expect(result.formalDecision).toBe(true);
  });
});
