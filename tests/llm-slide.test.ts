import { describe, expect, it } from "vitest";

import { MockLlmClient } from "@/lib/llm/mock";
import { parseSlideModelContent } from "@/lib/llm/openrouter";

describe("parseSlideModelContent (KYO-05 output validation)", () => {
  const reply = JSON.stringify({
    translations: {
      en: {
        title: "Evacuation drill",
        body: "Held tomorrow at 10:00.",
      },
      id: {
        title: "Latihan evakuasi",
        body: "Diadakan besok pukul 10:00.",
      },
    },
    uncertain: [],
  });

  it("keeps well-formed per-part translations", () => {
    const result = parseSlideModelContent(reply, ["en", "id"]);
    expect(result.parseFailed).toBe(false);
    expect(result.translations.en?.body).toBe("Held tomorrow at 10:00.");
    expect(result.translations.id?.title).toBe("Latihan evakuasi");
  });

  it("drops a language whose title and body are both empty", () => {
    const mismatched = JSON.stringify({
      translations: {
        en: { title: "", body: "" },
        id: { title: "T", body: "B" },
      },
      uncertain: [],
    });
    const result = parseSlideModelContent(mismatched, ["en", "id"]);
    expect(result.translations.en).toBeUndefined();
    expect(result.translations.id).toBeDefined();
  });

  it("marks unparseable replies as failed", () => {
    const result = parseSlideModelContent("no json here", ["en"]);
    expect(result.parseFailed).toBe(true);
  });
});

describe("MockLlmClient.translateSlide", () => {
  it("echoes each part per language with the mock prefix", async () => {
    const client = new MockLlmClient();
    const result = await client.translateSlide({
      theme: "避難",
      division: "総務課",
      title: "避難訓練",
      point: "正門前に集合",
      body: "明日行います。",
      langs: ["en"],
      glossaryLines: [],
    });
    expect(result.translations.en).toEqual({
      title: "[MOCK en] 避難訓練",
      point: "[MOCK en] 正門前に集合",
      body: "[MOCK en] 明日行います。",
    });
  });
});
