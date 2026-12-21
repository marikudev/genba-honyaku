import { describe, expect, it} from "vitest";

import {
buildSlideSystemPrompt,
buildSlideUserMessage,
buildSystemPrompt,
SLIDE_IMAGE_INSTRUCTION,
} from "@/lib/prompt";

describe("slide prompts (PRD section 9)", () => {
it("reuses the shared prompt with the structured output contract", () => {
const prompt = buildSlideSystemPrompt([], false);
// The shared rules ride along unchanged...
expect(prompt).toContain("You are a translation engine");
expect(prompt).toContain('Glossary (mandatory):\n(none)');
//...with the slide structure note and the per-part
// output contract in place of the flat one.
expect(prompt).toContain('{"title":"...","point":"...","body":"..."}');
expect(prompt).not.toContain('{"translations":{"<code>":"..."}');
// No image, no image instruction.
expect(prompt).not.toContain(SLIDE_IMAGE_INSTRUCTION);
});

it("appends the frozen image-use block only when an image rides along", () => {
const prompt = buildSlideSystemPrompt([], true);
expect(prompt.endsWith(SLIDE_IMAGE_INSTRUCTION)).toBe(true);
expect(SLIDE_IMAGE_INSTRUCTION.startsWith("")).toBe(true);
// The block names the deictic-resolution duty that the
// evaluation validated.
expect(SLIDE_IMAGE_INSTRUCTION).toContain("このボタン");
expect(SLIDE_IMAGE_INSTRUCTION).toContain("対象の名称を用いて訳してください");
});

it("keeps the shared prompt itself untouched", () => {
expect(buildSystemPrompt([])).not.toContain("画像の使い方");
});

it("builds the structured slide user message with sanitized fields", () => {
const message = buildSlideUserMessage({
theme: "避難訓練",
division: "総務課",
title: "避難<訓練>",
point: "正門前に集合",
body: "明日行います。",
langs: ["en", "id"],
});
expect(message).toContain("<theme>避難訓練</theme>");
expect(message).toContain("<division>総務課</division>");
// Angle brackets in user fields are defused to fullwidth.
expect(message).toContain("<title>避難＜訓練＞</title>");
expect(message).toContain("<body>明日行います。</body>");
expect(message).toContain("<point>正門前に集合</point>");
expect(message).toContain("en=American English");
});
});
