import { describe, expect, it } from "vitest";

import { MockLlmClient } from "@/lib/llm/mock";
import { parseSlideModelContent } from "@/lib/llm/openrouter";

describe("parseSlideModelContent (KYO-05 output validation)", () => {
  const reply = JSON.stringify({
    translations: {
      en: {
        title: "Evacuation drill",
        body: "Held tomorrow at 10:00.",
        points: ["Gather at the main gate"],
      },
      id: {
        title: "Latihan evakuasi",
        body: "Diadakan besok pukul 10:00.",
        points: ["Berkumpul di gerbang utama"],
      },
    },
    uncertain: [],
  });

  it("keeps well-formed per-part translations", () => {
    const result = parseSlideModelContent(reply, ["en", "id"], 1);
    expect(result.parseFailed).toBe(false);
    expect(result.translations.en?.points).toEqual([
      "Gather at the main gate",
    ]);
    expect(result.translations.id?.title).toBe("Latihan evakuasi");
  });

  it("drops a language whose points do not match the source count", () => {
    const mismatched = JSON.stringify({
      translations: {
        en: { title: "T", body: "B", points: ["one", "extra"] },
        id: { title: "T", body: "B", points: ["satu"] },
      },
      uncertain: [],
    });
    const result = parseSlideModelContent(mismatched, ["en", "id"], 1);
    expect(result.translations.en).toBeUndefined();
    expect(result.translations.id).toBeDefined();
  });

  it("marks unparseable replies as failed", () => {
    const result = parseSlideModelContent("no json here", ["en"], 0);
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
      body: "明日行います。",
      points: ["正門前に集合"],
      langs: ["en"],
      glossaryLines: [],
    });
    expect(result.translations.en).toEqual({
      title: "[MOCK en] 避難訓練",
      body: "[MOCK en] 明日行います。",
      points: ["[MOCK en] 正門前に集合"],
    });
  });
});
