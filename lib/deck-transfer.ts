import { sanitizeDeck, type Deck } from "@/lib/decks";

// Deck export/import (KYO-03), following the card pattern
// (CHO-14): the JSON export is the backup and device-move
// format — an envelope around the deck list, slide images
// included as the base64 they are already stored as — and
// the import restores it on any device. All functions are
// pure and unit-tested.

export interface DecksExportEnvelope {
  app: "shokuba-connect";
  kind: "kyouiku-decks";
  version: 1;
  exportedAt: string;
  decks: Deck[];
}

export function buildDecksExportJson(decks: Deck[], exportedAt: Date): string {
  const envelope: DecksExportEnvelope = {
    app: "shokuba-connect",
    kind: "kyouiku-decks",
    version: 1,
    exportedAt: exportedAt.toISOString(),
    decks,
  };
  return JSON.stringify(envelope, null, 2);
}

// Local-date file name, e.g. kyouiku-decks-2026-11-27.json.
export function decksExportFileName(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `kyouiku-decks-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

export type DecksImportResult = { ok: true; decks: Deck[] } | { ok: false };

// Parse an import file. Two shapes are accepted: this app's
// export envelope, and a bare deck array. Every deck passes
// the same sanitization as a storage read (images verified
// from their bytes). A file that yields no deck at all is
// rejected whole: the import replaces the deck list, so a
// junk file must never be able to wipe it by "succeeding"
// empty.
export function parseDecksImport(text: string): DecksImportResult {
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
    Array.isArray((parsed as { decks?: unknown }).decks)
  ) {
    candidate = (parsed as { decks: unknown[] }).decks;
  }
  if (!Array.isArray(candidate)) {
    return { ok: false };
  }
  const decks: Deck[] = [];
  for (const item of candidate) {
    const deck = sanitizeDeck(item);
    if (deck !== null) {
      decks.push(deck);
    }
  }
  if (decks.length === 0) {
    return { ok: false };
  }
  return { ok: true, decks };
}
