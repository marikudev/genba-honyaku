import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// POST /api/translate with "session": true (PRD sections 7
// and 11), in mock LLM mode: one source language, one target
// language, the corrected-source fields in the response.
const USER_KEY = `sk-or-v1-${"0".repeat(64)}`;

function sessionRequest(body: unknown, withKey = true): Request {
  return new Request("http://localhost/api/translate", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(withKey ? { cookie: `chourei_session=${USER_KEY}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

const baseTurn = {
  session: true,
  text: "皇帝の点検を明日から始めます",
  sourceLang: "ja",
  targetLang: "id",
  division: "組立",
  topic: "評価面談",
  model: "particle-ai/particle-1:free",
  fromVoice: true,
  history: [],
};

describe("POST /api/translate session turns (mock LLM)", () => {
  beforeEach(() => {
    vi.stubEnv("LLM_MODE", "mock");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("translates a Japanese voice turn and returns the correction", async () => {
    const { POST } = await import("@/app/api/translate/route");
    const response = await POST(sessionRequest(baseTurn));
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      session: boolean;
      result: { ok: boolean; text?: string };
      correctedSource: string | null;
      corrections: { from: string; to: string }[];
      formalDecision: boolean;
    };
    expect(body.session).toBe(true);
    expect(body.result.ok).toBe(true);
    expect(body.result.text).toBe("[MOCK id] 工程の点検を明日から始めます");
    expect(body.correctedSource).toBe("工程の点検を明日から始めます");
    expect(body.corrections).toEqual([{ from: "皇帝", to: "工程" }]);
    expect(body.formalDecision).toBe(false);
  });

  it("translates a worker-language turn into Japanese", async () => {
    const { POST } = await import("@/app/api/translate/route");
    const response = await POST(
      sessionRequest({
        ...baseTurn,
        text: "Saya mengerti, terima kasih",
        sourceLang: "id",
        targetLang: "ja",
        fromVoice: true,
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      result: { ok: boolean; text?: string };
      correctedSource: string | null;
    };
    expect(body.result.ok).toBe(true);
    expect(body.result.text).toContain("[MOCK ja]");
    // Correction never applies to a non-Japanese source.
    expect(body.correctedSource).toBeNull();
  });

  it("discards correction fields when the turn is a revert", async () => {
    const { POST } = await import("@/app/api/translate/route");
    const response = await POST(
      sessionRequest({ ...baseTurn, noCorrection: true }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      result: { ok: boolean; text?: string };
      correctedSource: string | null;
      corrections: unknown[];
    };
    expect(body.result.text).toBe("[MOCK id] 皇帝の点検を明日から始めます");
    expect(body.correctedSource).toBeNull();
    expect(body.corrections).toEqual([]);
  });

  it("accepts the active slide's material and image (KYO-11)", async () => {
    const { POST } = await import("@/app/api/translate/route");
    const png1x1 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";
    const response = await POST(
      sessionRequest({
        ...baseTurn,
        material: {
          title: "緊急停止",
          body: "赤いボタンを押してください",
          keyPoints: ["押す前に声をかける"],
        },
        image: { mediaType: "image/png", dataBase64: png1x1 },
      }),
    );
    expect(response.status).toBe(200);

    // The same image on a model that does not accept images.
    const rejected = await POST(
      sessionRequest({
        ...baseTurn,
        image: { mediaType: "image/png", dataBase64: png1x1 },
        model: "nvidia/nemotron-3-ultra-550b-a55b:free",
      }),
    );
    expect(rejected.status).toBe(400);

    // Material beyond the slide caps.
    const oversized = await POST(
      sessionRequest({
        ...baseTurn,
        material: {
          title: "緊急停止",
          body: "あ".repeat(1001),
          keyPoints: [],
        },
      }),
    );
    expect(oversized.status).toBe(400);
  });

  it("rejects malformed session turns", async () => {
    const { POST } = await import("@/app/api/translate/route");
    // Both sides Japanese.
    expect(
      (await POST(sessionRequest({ ...baseTurn, targetLang: "ja" })))
        .status,
    ).toBe(400);
    // A Japanese source without Japanese letters.
    expect(
      (
        await POST(
          sessionRequest({ ...baseTurn, text: "hello everyone" }),
        )
      ).status,
    ).toBe(400);
    // A model that blocks the session's language (Ultra, my).
    expect(
      (
        await POST(
          sessionRequest({
            ...baseTurn,
            targetLang: "my",
            model: "nvidia/nemotron-3-ultra-550b-a55b:free",
          }),
        )
      ).status,
    ).toBe(400);
    // No key at all.
    expect((await POST(sessionRequest(baseTurn, false))).status).toBe(
      401,
    );
  });
});
