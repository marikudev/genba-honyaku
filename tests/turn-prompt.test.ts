import { describe, expect, it } from "vitest";

import {
  buildSystemPrompt,
  buildTurnSystemPrompt,
  buildTurnUserMessage,
} from "@/lib/prompt";

// Session-turn prompts (PRD section 7): the shared prompt
// plus the session blocks — the formal-decision flag always,
// the speech-correction block only for Japanese voice turns.
describe("turn prompts (PRD section 7)", () => {
  it("adds the formal-decision block and the turn contract", () => {
    const prompt = buildTurnSystemPrompt([], false);
    expect(prompt).toContain('"formalDecision"');
    expect(prompt).toContain("performance evaluation");
    expect(prompt).toContain('"corrections"');
    // The flat 朝礼 contract is replaced, not duplicated.
    expect(prompt).not.toContain(
      '{"translations":{"<code>":"..."},"uncertain":["..."]}',
    );
  });

  it("carries the correction block only when correction applies", () => {
    const withCorrection = buildTurnSystemPrompt([], true);
    expect(withCorrection).toContain("Speech correction:");
    expect(withCorrection).toContain("工程");
    const without = buildTurnSystemPrompt([], false);
    expect(without).not.toContain("Speech correction:");
    expect(without).toContain("repeat the source text unchanged");
  });

  it("keeps the shared prompt untouched and present", () => {
    const shared = buildSystemPrompt([]);
    expect(shared).not.toContain("formalDecision");
    expect(buildTurnSystemPrompt([], true)).toContain(
      "You are a translation engine for Japanese automotive manufacturing",
    );
  });

  it("builds the turn user message with languages, context and history", () => {
    const message = buildTurnUserMessage({
      division: "組立",
      topic: "評価面談",
      history: ["前回の面談では残業の話をしました"],
      text: "皇帝の点検をします",
      sourceLang: "ja",
      targetLang: "id",
    });
    expect(message).toContain("Source language: ja=Japanese");
    expect(message).toContain("Target language: id=Indonesian");
    expect(message).toContain("<division>組立</division>");
    expect(message).toContain(
      "<turn>前回の面談では残業の話をしました</turn>",
    );
    expect(message).toContain("<input>皇帝の点検をします</input>");
  });

  it("adds the material block on the Kyouiku pop-up (KYO-11)", () => {
    const withImage = buildTurnSystemPrompt([], false, {
      hasImage: true,
    });
    expect(withImage).toContain("Material on screen:");
    expect(withImage).toContain("An image of the slide is attached");
    const withoutImage = buildTurnSystemPrompt([], false, {
      hasImage: false,
    });
    expect(withoutImage).toContain("Material on screen:");
    expect(withoutImage).not.toContain("image of the slide is attached");
    // No material: no material block at all (plain Mendan).
    expect(buildTurnSystemPrompt([], false)).not.toContain(
      "Material on screen:",
    );

    const message = buildTurnUserMessage({
      division: "",
      topic: "避難訓練",
      history: [],
      text: "このボタンは何ですか",
      sourceLang: "ja",
      targetLang: "id",
      material: {
        title: "緊急停止",
        point: "まず止める",
        body: "赤いボタンを押してください",
      },
    });
    expect(message).toContain("<material>");
    expect(message).toContain("<title>緊急停止</title>");
    expect(message).toContain("<point>まず止める</point>");
    expect(message).toContain("<body>赤いボタンを押してください</body>");
  });

  it("omits the history block when there are no previous turns", () => {
    const message = buildTurnUserMessage({
      division: "",
      topic: "",
      history: [],
      text: "Halo, apa kabar?",
      sourceLang: "id",
      targetLang: "ja",
    });
    expect(message).not.toContain("<history>");
    expect(message).toContain("Target language: ja=Japanese");
  });
});
