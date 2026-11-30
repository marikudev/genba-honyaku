import { parseCards, type CardData, type CardList } from "@/lib/cards";

// Card import/export (CHO-14). The JSON export is the backup
// and device-move format: an envelope around the same card
// array the storage layer keeps, so an exported file can be
// imported again on any device. The PDF export is one-way and
// lives in the print sheet component; only the JSON side
// needs code here. All functions are pure and unit-tested.

export interface CardsExportEnvelope {
  app: "shokuba-connect";
  kind: "chourei-cards";
  version: 1;
  exportedAt: string;
  cards: CardList;
}

export function buildCardsExportJson(
  cards: CardList,
  exportedAt: Date,
): string {
  const envelope: CardsExportEnvelope = {
    app: "shokuba-connect",
    kind: "chourei-cards",
    version: 1,
    exportedAt: exportedAt.toISOString(),
    cards,
  };
  return JSON.stringify(envelope, null, 2);
}

// Local-date file name, e.g. chourei-cards-2026-11-27.json.
export function cardsExportFileName(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `chourei-cards-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

export type CardsImportResult =
  | { ok: true; cards: CardData[] }
  | { ok: false };

// Parse an import file. Two shapes are accepted: this app's
// export envelope, and a bare card array (the storage format),
// so a file produced by either path restores. Files exported
// by the old fixed-slot build restore too: their null slots
// drop out in parseCards and the surviving cards keep their
// order. Anything else — unparseable JSON, a wrong shape, or
// a file whose entries sanitize to no card at all — is
// rejected whole: an import replaces every card, so a junk
// file must never be able to wipe the set by "succeeding"
// empty.
export function parseCardsImport(text: string): CardsImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false };
  }
  let candidate: unknown = null;
  if (Array.isArray(parsed)) {
    candidate = parsed;
  } else if (
    typeof parsed === "object" &&
    parsed !== null &&
    Array.isArray((parsed as { cards?: unknown }).cards)
  ) {
    candidate = (parsed as { cards: unknown[] }).cards;
  }
  if (candidate === null) {
    return { ok: false };
  }
  const cards = parseCards(JSON.stringify(candidate));
  if (cards.length === 0) {
    return { ok: false };
  }
  return { ok: true, cards };
}
