import { describe, expect, it } from "vitest";

import {
  buildCardsExportJson,
  cardsExportFileName,
  parseCardsImport,
} from "@/lib/card-transfer";
import { createEmptyCards, type CardData } from "@/lib/cards";

const sampleCard: CardData = {
  id: "card-sample",
  title: "朝礼1",
  text: "本日は安全確認を行います。",
  division: "組立",
  topic: "安全",
  results: { en: "Today we will do a safety check.", id: "Hari ini kita akan melakukan pemeriksaan keselamatan." },
  translatedSource: {
    text: "本日は安全確認を行います。",
    division: "組立",
    topic: "安全",
  },
};

function setWith(card: CardData): CardData[] {
  return [card];
}

describe("card transfer (CHO-14)", () => {
  it("round-trips an export envelope back into the same cards", () => {
    const json = buildCardsExportJson(
      setWith(sampleCard),
      new Date("2026-11-27T00:00:00.000Z"),
    );
    const envelope = JSON.parse(json) as {
      app: string;
      kind: string;
      version: number;
    };
    expect(envelope.app).toBe("genba-honyaku");
    expect(envelope.kind).toBe("chourei-cards");
    expect(envelope.version).toBe(1);

    const result = parseCardsImport(json);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.cards).toHaveLength(1);
      expect(result.cards[0]).toEqual(sampleCard);
    }
  });


  it("imports a legacy fixed-slot export: nulls drop out, cards keep order and gain ids", () => {
    const legacyCard = {
      title: "旧カード",
      text: "旧形式の文",
      division: "組立",
      topic: "安全",
      results: {},
      translatedSource: null,
    };
    const slots: unknown[] = Array.from({ length: 20 }, () => null);
    slots[3] = legacyCard;
    slots[7] = { ...legacyCard, title: "二枚目" };
    const result = parseCardsImport(
      JSON.stringify({ kind: "chourei-cards", version: 1, cards: slots }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.cards.map((card) => card.title)).toEqual([
        "旧カード",
        "二枚目",
      ]);
      expect(result.cards[0].id).not.toBe("");
      expect(result.cards[0].id).not.toBe(result.cards[1].id);
    }
  });

  it("also accepts a bare card array (the storage format)", () => {
    const result = parseCardsImport(JSON.stringify(setWith(sampleCard)));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.cards[0]).toEqual(sampleCard);
    }
  });

  it("rejects unparseable and wrong-shaped files", () => {
    expect(parseCardsImport("not json").ok).toBe(false);
    expect(parseCardsImport("{}").ok).toBe(false);
    expect(parseCardsImport('{"cards": "nope"}').ok).toBe(false);
    expect(parseCardsImport("42").ok).toBe(false);
  });

  it("rejects a file whose entries sanitize to no card at all", () => {
    // A junk array must never "succeed" as an empty set: the
    // import replaces every card, so this is the wipe guard.
    expect(parseCardsImport("[]").ok).toBe(false);
    expect(parseCardsImport('[{"nope": true}]').ok).toBe(false);
    expect(
      parseCardsImport(
        JSON.stringify({ kind: "chourei-cards", cards: createEmptyCards() }),
      ).ok,
    ).toBe(false);
  });

  it("drops results in unknown languages during import sanitization", () => {
    const dirty = setWith({
      ...sampleCard,
      results: { en: "ok", xx: "bogus" } as CardData["results"],
    });
    const result = parseCardsImport(JSON.stringify(dirty));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.cards[0]?.results).toEqual({ en: "ok" });
    }
  });

  it("names the export file with the local date", () => {
    expect(cardsExportFileName(new Date(2026, 10, 27))).toBe(
      "chourei-cards-2026-11-27.json",
    );
    expect(cardsExportFileName(new Date(2026, 0, 5))).toBe(
      "chourei-cards-2026-01-05.json",
    );
  });
});
