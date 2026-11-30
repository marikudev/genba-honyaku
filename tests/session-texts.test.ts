import { describe, expect, it } from "vitest";

import { LANGUAGES } from "@/lib/languages";
import { SESSION_TEXTS, type SessionTextLang } from "@/lib/session-texts";

// The session texts reach both parties (PRD SES-01, SES-03,
// SES-06): every session language must carry every text, with
// nothing left empty.
describe("session texts", () => {
  it("covers Japanese and all seven worker languages completely", () => {
    const langs: SessionTextLang[] = [
      "ja",
      ...LANGUAGES.map((language) => language.code),
    ];
    for (const lang of langs) {
      const texts = SESSION_TEXTS[lang];
      expect(texts, lang).toBeDefined();
      for (const [key, value] of Object.entries(texts)) {
        expect(typeof value, `${lang}.${key}`).toBe("string");
        expect(value.trim(), `${lang}.${key}`).not.toBe("");
      }
    }
  });

  it("states the three consent facts in Japanese", () => {
    const ja = SESSION_TEXTS.ja;
    expect(ja.consentBody).toContain("AI");
    expect(ja.consentBody).toContain("Microsoft");
    expect(ja.consentBody).toContain("録音・保存しません");
  });
});
