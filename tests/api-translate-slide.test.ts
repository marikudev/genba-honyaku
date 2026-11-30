import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { POST } from "@/app/api/translate-slide/route";

// Exercised with LLM_MODE=mock, like the translate route
// tests: no real request ever leaves the process. The model
// metadata checks (lineup, image capability) run against the
// real lib/models.ts table, which is the point of several
// cases below.
const USER_KEY = `sk-or-v1-${"0".repeat(64)}`;

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function slideRequest(body: unknown, key: string | null = USER_KEY): Request {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (key !== null) {
    headers.set("x-api-key", key);
  }
  return new Request("http://localhost/api/translate-slide", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const validBody = {
  theme: "避難訓練",
  division: "総務課",
  title: "避難訓練のお知らせ",
  body: "明日10時から避難訓練を行います。",
  points: ["集合場所は正門前です"],
  langs: ["id", "en"],
  model: "particle-ai/particle-1:free",
};

describe("POST /api/translate-slide (mock LLM)", () => {
  beforeEach(() => {
    process.env.LLM_MODE = "mock";
  });

  afterEach(() => {
    delete process.env.LLM_MODE;
  });

  it("translates a slide into per-part results for up to seven languages", async () => {
    const response = await POST(
      slideRequest({
        ...validBody,
        langs: ["id", "my", "pt", "en", "vi", "fil", "zh"],
      }),
    );
    expect(response.status).toBe(200);
    const data = (await response.json()) as {
      results: Record<string, { ok: boolean; title?: string; points?: string[] }>;
      imageGrounded: boolean;
    };
    expect(Object.keys(data.results)).toHaveLength(7);
    expect(data.results.id.ok).toBe(true);
    expect(data.results.id.title).toContain("[MOCK id]");
    expect(data.results.id.points).toHaveLength(1);
    expect(data.imageGrounded).toBe(false);
  });

  it("rejects a missing key, a non-Japanese slide, and eight languages", async () => {
    expect((await POST(slideRequest(validBody, null))).status).toBe(401);
    expect(
      (await POST(slideRequest({ ...validBody, title: "Notice", body: "Tomorrow", points: [] }))).status,
    ).toBe(400);
    expect(
      (
        await POST(
          slideRequest({
            ...validBody,
            langs: ["id", "my", "pt", "en", "vi", "fil", "zh", "id"],
          }),
        )
      ).status,
    ).toBe(400);
  });

  it("rejects a model outside the 教育 lineup", async () => {
    // An unlisted model id is not a 教育 model (every listed
    // model now serves 教育, so the outside case is an
    // unknown id).
    const response = await POST(
      slideRequest({
        ...validBody,
        model: "google/gemma-4-31b-it",
      }),
    );
    expect(response.status).toBe(400);
  });

  it("serves the text-only Nemotron for slide text, but refuses its blocked languages", async () => {
    const ok = await POST(
      slideRequest({
        ...validBody,
        model: "nvidia/nemotron-3-ultra-550b-a55b:free",
        langs: ["id"],
      }),
    );
    expect(ok.status).toBe(200);
    // Burmese is blocked for this model in every product.
    const blocked = await POST(
      slideRequest({
        ...validBody,
        model: "nvidia/nemotron-3-ultra-550b-a55b:free",
        langs: ["my"],
      }),
    );
    expect(blocked.status).toBe(400);
  });

  it("grounds a verified image on an image-capable model", async () => {
    const response = await POST(
      slideRequest({
        ...validBody,
        image: { mediaType: "image/png", dataBase64: PNG_1X1_BASE64 },
      }),
    );
    expect(response.status).toBe(200);
    const data = (await response.json()) as { imageGrounded: boolean };
    expect(data.imageGrounded).toBe(true);
  });

  it("rejects an image whose bytes do not match its declared type", async () => {
    const response = await POST(
      slideRequest({
        ...validBody,
        image: { mediaType: "image/jpeg", dataBase64: PNG_1X1_BASE64 },
      }),
    );
    expect(response.status).toBe(400);
  });

  it("rejects slide fields beyond the section 11 caps", async () => {
    const response = await POST(
      slideRequest({
        ...validBody,
        points: Array.from({ length: 11 }, (_, i) => `ポイント${i}`),
      }),
    );
    expect(response.status).toBe(400);
  });
});
