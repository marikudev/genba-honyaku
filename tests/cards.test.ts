import { describe, expect, it } from "vitest";

import {
  EMPTY_SESSION_DRAFT,
  MAX_CARDS,
  STORAGE_KEYS,
  addCard,
  cardsFromStorageEvent,
  clearAllChoureiData,
  createEmptyCards,
  deriveCardStatus,
  getCard,
  loadCards,
  loadSessionDraft,
  loadSessionStart,
  parseAck,
  parseCards,
  parseSessionDraft,
  removeCard,
  reorderCards,
  sanitizePanelLangs,
  sessionRemainingMs,
  storeAck,
  storeCards,
  storeSessionDraft,
  storeSessionStart,
  updateCard,
  type CardData,
} from "@/lib/cards";

class MemoryStorage implements Storage {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

class QuotaStorage extends MemoryStorage {
  override setItem(): void {
    throw new DOMException("quota exceeded", "QuotaExceededError");
  }
}

const source = { text: "本日はテストです", division: "組立課", topic: "不具合" };

const savedCard: CardData = {
  ...source,
  id: "card-saved",
  title: "朝礼1",
  results: {},
  translatedSource: null,
};

const translatedCard: CardData = {
  ...source,
  id: "card-translated",
  title: "",
  results: { id: "Hari ini adalah tes", my: "မြန်မာ" },
  translatedSource: { ...source },
};

describe("card status derivation", () => {
  it("a fresh card set is an empty list, and a brand-new card reads as empty", () => {
    expect(createEmptyCards()).toEqual([]);
    const blank: CardData = {
      id: "card-blank",
      text: "",
      division: "",
      topic: "",
      title: "",
      results: {},
      translatedSource: null,
    };
    expect(deriveCardStatus(blank)).toBe("empty");
  });

  it("a saved card without results is saved-untranslated", () => {
    expect(deriveCardStatus(savedCard)).toBe("saved");
  });

  it("a card with results for its current source is translated, even with partial languages", () => {
    expect(Object.keys(translatedCard.results)).toEqual(["id", "my"]);
    expect(deriveCardStatus(translatedCard)).toBe("translated");
  });

  it("a card whose own stored source no longer matches its results is stale", () => {
    // Only reachable with data saved by older builds: the stored text
    // was changed while the old results and their source snapshot
    // were carried over .
    const cards = addCard(createEmptyCards(), {
      ...translatedCard,
      text: "本日はテストでした",
    });
    expect(deriveCardStatus(cards[0])).toBe("stale");

    const contextEdited = addCard(createEmptyCards(), {
      ...translatedCard,
      topic: "安全",
    });
    expect(deriveCardStatus(contextEdited[0])).toBe("stale");
  });
});

describe("card list operations", () => {
  const cardA: CardData = { ...savedCard, id: "card-a", title: "A" };
  const cardB: CardData = { ...savedCard, id: "card-b", title: "B" };
  const cardC: CardData = { ...savedCard, id: "card-c", title: "C" };
  const titles = (cards: CardData[]) => cards.map((card) => card.title);

  it("adds a card at the end without mutating the original array", () => {
    const before = createEmptyCards();
    const after = addCard(before, savedCard);
    expect(before).toEqual([]);
    expect(after).toEqual([savedCard]);
    expect(getCard(after, savedCard.id)).toEqual(savedCard);
  });

  it("refuses to grow past the cap", () => {
    const full = Array.from({ length: MAX_CARDS }, (_, i) => ({
      ...savedCard,
      id: `card-${i}`,
    }));
    expect(addCard(full, cardA)).toHaveLength(MAX_CARDS);
  });

  it("updating replaces the card with the same id and leaves the others", () => {
    const cards = [cardA, cardB];
    const replacement: CardData = { ...cardA, title: "差し替え", text: "別の文" };
    const after = updateCard(cards, cardA.id, replacement);
    expect(after).toEqual([replacement, cardB]);
    // An unknown id changes nothing.
    expect(updateCard(cards, "card-missing", replacement)).toEqual(cards);
  });

  it("removing deletes only the card with that id", () => {
    const after = removeCard([cardA, cardB], cardA.id);
    expect(after).toEqual([cardB]);
    expect(getCard(after, cardA.id)).toBeNull();
  });

  it("reorders by insertion index, like the slide list", () => {
    const cards = [cardA, cardB, cardC];
    // Drop A below B (insertion index 2 counts the list before removal).
    expect(titles(reorderCards(cards, 0, 2))).toEqual(["B", "A", "C"]);
    // Drop C at the very top.
    expect(titles(reorderCards(cards, 2, 0))).toEqual(["C", "A", "B"]);
    // Drop A at the very end (insertion index = length).
    expect(titles(reorderCards(cards, 0, 3))).toEqual(["B", "C", "A"]);
  });

  it("dropping a card onto its own place changes nothing", () => {
    const cards = [cardA, cardB, cardC];
    expect(reorderCards(cards, 1, 1)).toEqual(cards);
    expect(reorderCards(cards, 1, 2)).toEqual(cards);
    expect(reorderCards(cards, 9, 0)).toEqual(cards);
  });
});

describe("card storage", () => {
  it("round-trips cards through storage, keeping partial results", () => {
    const storage = new MemoryStorage();
    const cards = addCard(createEmptyCards(), translatedCard);
    expect(storeCards(storage, cards)).toBe(true);
    expect(loadCards(storage)).toEqual(cards);
    expect(getCard(loadCards(storage), translatedCard.id)?.results).toEqual({
      id: "Hari ini adalah tes",
      my: "မြန်မာ",
    });
  });

  it("migrates a stored fixed-slot set: nulls drop out, order and data survive, ids are issued", () => {
    // The old build stored exactly 20 entries, cards or null,
    // and its cards carried no id.
    const legacyCard = {
      text: "旧形式の文",
      division: "組立課",
      topic: "安全",
      title: "旧カード",
      results: {},
      translatedSource: null,
    };
    const slots: unknown[] = Array.from({ length: 20 }, () => null);
    slots[2] = legacyCard;
    slots[5] = { ...legacyCard, title: "二枚目" };
    let n = 0;
    const parsed = parseCards(JSON.stringify(slots), () => `mig-${++n}`);
    expect(parsed.map((card) => card.title)).toEqual(["旧カード", "二枚目"]);
    expect(parsed.map((card) => card.id)).toEqual(["mig-1", "mig-2"]);
    expect(parsed[0].text).toBe("旧形式の文");
  });

  it("falls back to empty cards when stored data is corrupted", () => {
    expect(parseCards("{not json")).toEqual(createEmptyCards());
    expect(parseCards('"just a string"')).toEqual(createEmptyCards());
    expect(parseCards(null)).toEqual(createEmptyCards());

    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEYS.cards, "[null, 42, {}]");
    expect(loadCards(storage)).toEqual([]);
  });

  it("reports quota failures instead of throwing", () => {
    const storage = new QuotaStorage();
    expect(storeCards(storage, createEmptyCards())).toBe(false);
    expect(storeSessionDraft(storage, EMPTY_SESSION_DRAFT)).toBe(false);
  });

  it("round-trips the session draft and rejects malformed drafts", () => {
    const storage = new MemoryStorage();
    const draft = {
      ...EMPTY_SESSION_DRAFT,
      ...source,
      activeCardId: "card-9",
      panelCount: 3 as const,
      panelLangs: ["vi", "en", "pt", ""] as ["vi", "en", "pt", ""],
    };
    expect(storeSessionDraft(storage, draft)).toBe(true);
    expect(loadSessionDraft(storage)).toEqual(draft);

    storage.setItem(STORAGE_KEYS.session, "{broken");
    expect(loadSessionDraft(storage)).toBeNull();
  });

  it("honours a stored panel count of 4 and the sidebar display mode", () => {
    const parsed = parseSessionDraft(
      JSON.stringify({ ...source, panelCount: 4, sidebarHidden: true }),
    );
    expect(parsed?.panelCount).toBe(4);
    expect(parsed?.sidebarHidden).toBe(true);
    // Drafts stored before the field existed keep the column shown.
    const legacy = parseSessionDraft(JSON.stringify({ ...source }));
    expect(legacy?.sidebarHidden).toBe(false);
  });

  it("applies panel defaults to drafts stored before M4", () => {
    const legacy = JSON.stringify({ ...source, activeSlot: 1 });
    const parsed = parseSessionDraft(legacy);
    // Panel defaults: a draft without a stored
    // count falls back to two panels (it was one before that).
    expect(parsed?.panelCount).toBe(2);
    expect(parsed?.panelLangs).toEqual(["", "", "", ""]);
    // The old slot-number pointer is ignored: the active
    // card starts unset after the upgrade.
    expect(parsed?.activeCardId).toBeNull();
  });

  it("sanitizes panel languages: valid codes kept distinct, everything else stays unselected ", () => {
    expect(sanitizePanelLangs(["vi", "vi", "en"])).toEqual([
      "vi",
      "",
      "en",
      "",
    ]);
    expect(sanitizePanelLangs(["xx"])).toEqual(["", "", "", ""]);
    expect(sanitizePanelLangs(undefined)).toEqual(["", "", "", ""]);
    expect(sanitizePanelLangs(["pt", "my", "id"])).toEqual([
      "pt",
      "my",
      "id",
      "",
    ]);
    expect(sanitizePanelLangs(["id"])).toEqual(["id", "", "", ""]);
    expect(sanitizePanelLangs(["", "my", ""])).toEqual(["", "my", "", ""]);
  });

  it("clears only the chourei:* keys on session delete", () => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEYS.cards, "[]");
    storage.setItem(STORAGE_KEYS.session, "{}");
    storage.setItem(STORAGE_KEYS.ack, "true");
    storage.setItem("unrelated:key", "keep me");

    clearAllChoureiData(storage);

    expect(storage.getItem(STORAGE_KEYS.cards)).toBeNull();
    expect(storage.getItem(STORAGE_KEYS.session)).toBeNull();
    expect(storage.getItem(STORAGE_KEYS.ack)).toBeNull();
    expect(storage.getItem("unrelated:key")).toBe("keep me");
  });
});

describe("cross-tab card synchronisation ", () => {
  const card: CardData = {
    id: "card-x",
    text: "明日の朝礼は7時からです",
    division: "",
    topic: "",
    title: "朝礼1",
    results: {},
    translatedSource: null,
  };

  it("adopts the cards another tab stored", () => {
    const external = addCard(createEmptyCards(), card);
    const next = cardsFromStorageEvent(
      STORAGE_KEYS.cards,
      JSON.stringify(external),
    );
    expect(next).toHaveLength(1);
    expect(next?.[0]?.title).toBe("朝礼1");
  });

  it("empties the cards when another tab removed the key (session delete)", () => {
    expect(cardsFromStorageEvent(STORAGE_KEYS.cards, null)).toEqual(
      createEmptyCards(),
    );
  });

  it("empties the cards when the whole storage area was cleared", () => {
    expect(cardsFromStorageEvent(null, null)).toEqual(createEmptyCards());
  });

  it("ignores events about any other key", () => {
    expect(cardsFromStorageEvent(STORAGE_KEYS.session, "{}")).toBeNull();
    expect(cardsFromStorageEvent(STORAGE_KEYS.ack, "{}")).toBeNull();
    expect(cardsFromStorageEvent("unrelated:key", "x")).toBeNull();
  });

  it("sanitizes a damaged payload instead of adopting it raw", () => {
    expect(cardsFromStorageEvent(STORAGE_KEYS.cards, "{not json")).toEqual(
      createEmptyCards(),
    );
  });
});

describe("gate ack (no stored code)", () => {
  it("parses the current shape: a consent timestamp only", () => {
    expect(
      parseAck('{"acknowledgedAt":"T00:00:00.000Z"}'),
    ).toEqual({ acknowledgedAt: "T00:00:00.000Z" });
  });

  it("ignores unknown fields in a stored ack", () => {
    const parsed = parseAck(
      '{"code":"legacy-secret","acknowledgedAt":"T00:00:00.000Z"}',
    );
    expect(parsed).toEqual({ acknowledgedAt: "T00:00:00.000Z" });
    expect(JSON.stringify(parsed)).not.toContain("legacy-secret");
  });

  it("rejects missing or malformed values", () => {
    expect(parseAck(null)).toBeNull();
    expect(parseAck("{}")).toBeNull();
    expect(parseAck('{"acknowledgedAt":""}')).toBeNull();
    expect(parseAck("not json")).toBeNull();
  });

  it("storeAck never writes a code field", () => {
    const storage = new MemoryStorage();
    storeAck(storage, { acknowledgedAt: "T00:00:00.000Z" });
    const raw = storage.getItem(STORAGE_KEYS.ack) ?? "";
    expect(raw).toContain("acknowledgedAt");
    expect(raw).not.toContain("code");
  });
});

describe("session start bookkeeping (expiry reminder, )", () => {
  const TTL = 24 * 60 * 60 * 1000;

  it("round-trips the recorded start and rejects junk", () => {
    const storage = new MemoryStorage();
    expect(loadSessionStart(storage)).toBeNull();
    expect(storeSessionStart(storage, 1_700_000_000_000)).toBe(true);
    expect(loadSessionStart(storage)).toBe(1_700_000_000_000);
    storage.setItem(STORAGE_KEYS.sessionStart, "not a number");
    expect(loadSessionStart(storage)).toBeNull();
    storage.setItem(STORAGE_KEYS.sessionStart, "-5");
    expect(loadSessionStart(storage)).toBeNull();
  });

  it("is removed by the session-delete sweep like every chourei key", () => {
    const storage = new MemoryStorage();
    storeSessionStart(storage, 1_700_000_000_000);
    clearAllChoureiData(storage);
    expect(loadSessionStart(storage)).toBeNull();
  });

  it("computes the remaining time and clamps it at zero", () => {
    const start = 1_700_000_000_000;
    expect(sessionRemainingMs(null, start, TTL)).toBeNull();
    expect(sessionRemainingMs(start, start, TTL)).toBe(TTL);
    expect(sessionRemainingMs(start, start + TTL - 30 * 60_000, TTL)).toBe(
      30 * 60_000,
    );
    expect(sessionRemainingMs(start, start + TTL + 1, TTL)).toBe(0);
  });
});
