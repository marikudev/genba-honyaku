import { isLanguageCode, type LanguageCode } from "@/lib/languages";
import { isLlmModelId } from "@/lib/models";

// Card model, status derivation, and Web Storage persistence.
// The cards live in localStorage so prepared cards survive
// closing the tab or the browser; the input draft and the gate
// ack remain in sessionStorage (per-tab, per-session by design). All functions
// here are pure or take a Storage object, so they can be unit tested
// without a browser.

// The card list is dynamic — cards are added and deleted
// like the 教育 slides — with one safety cap: each card can
// hold results in seven languages, so an unbounded list
// could outgrow the browser's local storage quota.
export const MAX_CARDS = 50;
export const MAX_CARD_TITLE_LENGTH = 20;

export const STORAGE_KEYS = {
  cards: "chourei:v1:cards",
  session: "chourei:v1:session",
  ack: "chourei:v1:ack",
  sessionStart: "chourei:v1:session-start",
} as const;

const STORAGE_PREFIX = "chourei:";

export interface CardSource {
  text: string;
  division: string;
  topic: string;
}

export interface CardData extends CardSource {
  // A stable identity, assigned when the card is created
  // and never changed afterwards. The editor's "active
  // card" pointer, the sidebar selection, and drag-and-drop
  // all refer to cards by id, so reordering or deleting a
  // NEIGHBOURING card can never shift the pointer onto the
  // wrong card (the way a list index would).
  id: string;
  title: string;
  // Translation results by language code. M2 has no translation yet, so
  // results stay empty until M3/M4 fill them; the status logic already
  // handles partial results, so those milestones do not change it.
  results: Partial<Record<LanguageCode, string>>;
  // The source exactly as it was when `results` were produced. Editing
  // the source afterwards is what makes a translated card stale.
  translatedSource: CardSource | null;
}

export type CardList = ReadonlyArray<CardData>;

export type CardStatus = "empty" | "saved" | "translated" | "stale";

// A fresh card set is simply an empty list: cards exist
// only because the operator added them.
export function createEmptyCards(): CardData[] {
  return [];
}

// Ids come from the platform's UUID generator; the
// fallback (an old browser without it) combines the time
// with a counter, which is unique enough for one browser's
// local list.
let cardIdCounter = 0;
export function createCardId(): string {
  cardIdCounter += 1;
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `card-${Date.now()}-${cardIdCounter}`;
}

export function hasResults(card: CardData): boolean {
  return Object.keys(card.results).length > 0;
}

export function isSameSource(a: CardSource, b: CardSource): boolean {
  return (
    a.text === b.text && a.division === b.division && a.topic === b.topic
  );
}

// the status is derived from the stored data, never stored
// itself — and it judges ONLY the card's own stored
// fields. A card is storage (sentence + its translation, shown again
// at chourei without re-translating), so what the operator is
// currently typing in the editor must never change a card's badge:
// earlier, the active card dropped to stale as soon as the next
// sentence was typed, which made a safely stored translation look
// lost. "stale" now means the card's own stored source no longer
// matches the source its stored results were translated from (only
// possible for data saved by older builds; new saves are consistent
// by construction — see handleSaveCard in app/page.tsx).
export function deriveCardStatus(card: CardData): CardStatus {
  // A just-added card — no text, no title, no results yet —
  // reads as empty; everything else follows the same rules
  // as before.
  if (card.text === "" && card.title === "" && !hasResults(card)) {
    return "empty";
  }
  if (!hasResults(card)) {
    return "saved";
  }
  if (!card.translatedSource || !isSameSource(card, card.translatedSource)) {
    return "stale";
  }
  return "translated";
}

// Append a new card at the end of the list. At the cap
// the list is returned unchanged — the sidebar disables
// its add button there, so this is only a backstop.
export function addCard(cards: CardList, data: CardData): CardData[] {
  if (cards.length >= MAX_CARDS) {
    return [...cards];
  }
  return [...cards, data];
}

// Replace the card with the same id (an edit-save). An
// unknown id changes nothing.
export function updateCard(
  cards: CardList,
  id: string,
  data: CardData,
): CardData[] {
  return cards.map((card) => (card.id === id ? data : card));
}

// Remove one card from the list (the delete action).
export function removeCard(cards: CardList, id: string): CardData[] {
  return cards.filter((card) => card.id !== id);
}

// Reordering by drag and drop — the same insertion-index
// pattern as the 教育 slide list (lib/decks reorderSlides):
// the drop position is counted on the list BEFORE the
// dragged card is taken out, and an insertion index past
// the dragged card is lowered by one to correct for the
// shift its removal causes.
export function reorderCards(
  cards: CardList,
  fromIndex: number,
  insertIndex: number,
): CardData[] {
  if (
    fromIndex < 0 ||
    fromIndex >= cards.length ||
    insertIndex < 0 ||
    insertIndex > cards.length ||
    insertIndex === fromIndex ||
    insertIndex === fromIndex + 1
  ) {
    return [...cards];
  }
  const next = [...cards];
  const [moved] = next.splice(fromIndex, 1);
  const insertAt = insertIndex > fromIndex ? insertIndex - 1 : insertIndex;
  next.splice(insertAt, 0, moved);
  return next;
}

export function getCard(cards: CardList, id: string): CardData | null {
  return cards.find((card) => card.id === id) ?? null;
}

// the session draft holds the input draft, the active slot, and
// the panel choices. The consent status lives under its own
// key (AckData below); the user's API key is never in web
// storage at all — it sits in the httpOnly cookie.
export type PanelCount = 1 | 2 | 3 | 4;

// A panel's language selection: one of the seven codes, or "" when
// the operator has not chosen a language for that panel yet
// .
export type PanelLangSelection = LanguageCode | "";

export type PanelLangs = [
  PanelLangSelection,
  PanelLangSelection,
  PanelLangSelection,
  PanelLangSelection,
];

// no language is chosen by default, and the panel count
// defaults to 2 (since ; it was 1 from );
// the operator picks the count (1–4) and each panel's language
// deliberately.
export const DEFAULT_PANEL_LANGS: PanelLangs = ["", "", "", ""];

export interface SessionDraft extends CardSource {
  // The card the editor is working on, by id (see CardData).
  // Drafts stored by the fixed-slot build carried a slot
  // NUMBER instead; that field is ignored on parse — the
  // draft is per-tab session state, so the pointer simply
  // starts unset once after the upgrade.
  activeCardId: string | null;
  panelCount: PanelCount;
  panelLangs: PanelLangs;
  // The LLM model choice: an allowlisted id
  // from lib/models.ts — or "" when the operator has not chosen one
  // yet .
  model: string;
  // Display mode for the main screen: true hides the input
  // column (source text, translate/save buttons)
  // and leaves only the narrow card rail beside the panels, so
  // the big chourei monitor shows translations and card numbers
  // and nothing else. It is a per-tab draft preference like the
  // panel choices; drafts stored by older builds carry no such
  // field and parse as false (input column shown).
  sidebarHidden: boolean;
}

export const EMPTY_SESSION_DRAFT: SessionDraft = {
  text: "",
  division: "",
  topic: "",
  activeCardId: null,
  // Two panels by default .
  panelCount: 2,
  panelLangs: [...DEFAULT_PANEL_LANGS],
  model: "",
  sidebarHidden: false,
};

// --- Serialization -----------------------------------------------------
// Stored data is never trusted: anything malformed falls back to empty,
// so a corrupted entry can never crash the app.

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function sanitizeSource(value: unknown): CardSource | null {
  // `text` is the one field a real card or draft always has; an entry
  // without a string text is treated as corruption, not as an empty card.
  if (!isRecord(value) || typeof value.text !== "string") {
    return null;
  }
  return {
    text: value.text,
    division: asString(value.division),
    topic: asString(value.topic),
  };
}

function sanitizeCard(value: unknown, makeId: () => string): CardData | null {
  if (!isRecord(value)) {
    return null;
  }
  const source = sanitizeSource(value);
  if (!source) {
    return null;
  }
  const results: Partial<Record<LanguageCode, string>> = {};
  if (isRecord(value.results)) {
    for (const [code, text] of Object.entries(value.results)) {
      if (isLanguageCode(code) && typeof text === "string") {
        results[code] = text;
      }
    }
  }
  return {
    ...source,
    // A card stored before ids existed (the fixed-slot
    // build) has no id; it is given one here, once — the
    // migrated list is what gets stored back, so the id is
    // stable from then on.
    id:
      typeof value.id === "string" && value.id !== "" ? value.id : makeId(),
    title: asString(value.title),
    results,
    translatedSource: sanitizeSource(value.translatedSource),
  };
}

// Parse the stored card list. Two generations of data meet
// here: the current list of card objects, and the old
// fixed-slot array whose entries were card objects or null
// (an empty slot). Nulls are dropped and the surviving
// cards keep their order — that is the whole migration:
// the first read of an old set turns it into a list, and
// the next write stores the list shape. Duplicate ids
// (a hand-edited file, a collision) are re-issued so every
// card keeps a unique identity.
export function parseCards(
  raw: string | null,
  makeId: () => string = createCardId,
): CardData[] {
  if (!raw) {
    return createEmptyCards();
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return createEmptyCards();
    }
    const cards: CardData[] = [];
    const seenIds = new Set<string>();
    for (const entry of parsed) {
      const card = sanitizeCard(entry, makeId);
      if (card === null) {
        continue;
      }
      if (seenIds.has(card.id)) {
        card.id = makeId();
      }
      seenIds.add(card.id);
      cards.push(card);
      if (cards.length >= MAX_CARDS) {
        break;
      }
    }
    return cards;
  } catch {
    return createEmptyCards();
  }
}

// Panel languages are stored as four slots, each either a distinct
// language code or "" (not chosen yet — duplicates are forbidden
// among chosen languages). Invalid entries and duplicates drop to
// "", and missing slots stay "" (drafts stored when
// only three slots existed simply gain an unselected fourth).
export function sanitizePanelLangs(value: unknown): PanelLangs {
  const picked: PanelLangSelection[] = [];
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 4)) {
      if (
        typeof item === "string" &&
        isLanguageCode(item) &&
        !picked.includes(item)
      ) {
        picked.push(item);
      } else {
        picked.push("");
      }
    }
  }
  while (picked.length < 4) {
    picked.push("");
  }
  return [picked[0], picked[1], picked[2], picked[3]];
}

export function parseSessionDraft(raw: string | null): SessionDraft | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return null;
    }
    const source = sanitizeSource(parsed);
    if (!source) {
      return null;
    }
    const activeCardId =
      typeof parsed.activeCardId === "string" && parsed.activeCardId !== ""
        ? parsed.activeCardId
        : null;
    return {
      ...source,
      activeCardId,
      // A stored 1, 3 or 4 is a deliberate earlier choice and is
      // honoured; anything else (missing, corrupt) falls back to
      // the fresh default of 2 .
      panelCount:
        parsed.panelCount === 1
          ? 1
          : parsed.panelCount === 3
            ? 3
            : parsed.panelCount === 4
              ? 4
              : 2,
      panelLangs: sanitizePanelLangs(parsed.panelLangs),
      // A stored choice survives only while it is still allowlisted;
      // anything else (a removed model, a corrupt value) falls back
      // to "not chosen yet" — never to a silent substitute model.
      model: isLlmModelId(parsed.model) ? parsed.model : "",
      // Only an explicit true hides the input column; anything
      // else (including drafts stored before the field existed)
      // keeps it shown.
      sidebarHidden: parsed.sidebarHidden === true,
    };
  } catch {
    return null;
  }
}

// --- Storage -----------------------------------------------------------
// The store helpers return false instead of throwing when the storage
// quota is exceeded, so the UI can warn instead of crashing.

export function loadCards(storage: Storage): CardData[] {
  try {
    return parseCards(storage.getItem(STORAGE_KEYS.cards));
  } catch {
    return createEmptyCards();
  }
}

export function storeCards(storage: Storage, cards: CardList): boolean {
  try {
    storage.setItem(STORAGE_KEYS.cards, JSON.stringify(cards));
    return true;
  } catch {
    return false;
  }
}

// Cross-tab synchronisation : interprets a
// "storage" event fired because ANOTHER tab changed Web Storage.
// Returns the sanitized cards when the event concerns the cards key
// (a null newValue means the key was removed there, e.g. by that
// tab's session delete), the empty card set when the whole storage
// area was cleared (a null key), and null when the event is about
// anything else and must be ignored.
export function cardsFromStorageEvent(
  key: string | null,
  newValue: string | null,
): CardData[] | null {
  if (key === STORAGE_KEYS.cards) {
    return parseCards(newValue);
  }
  if (key === null) {
    return createEmptyCards();
  }
  return null;
}


export function loadSessionDraft(storage: Storage): SessionDraft | null {
  try {
    return parseSessionDraft(storage.getItem(STORAGE_KEYS.session));
  } catch {
    return null;
  }
}

export function storeSessionDraft(
  storage: Storage,
  draft: SessionDraft,
): boolean {
  try {
    storage.setItem(STORAGE_KEYS.session, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

// The gate state — only the consent timestamp. No
// credential is stored anywhere client-side: /api/verify
// holds the user's own API key in an httpOnly session cookie
// and the browser authenticates with that. Unknown fields in
// a stored ack are ignored when it is parsed.
export interface AckData {
  acknowledgedAt: string;
}

export function parseAck(raw: string | null): AckData | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || typeof parsed.acknowledgedAt !== "string") {
      return null;
    }
    if (parsed.acknowledgedAt === "") {
      return null;
    }
    return { acknowledgedAt: parsed.acknowledgedAt };
  } catch {
    return null;
  }
}

export function loadAck(storage: Storage): AckData | null {
  try {
    return parseAck(storage.getItem(STORAGE_KEYS.ack));
  } catch {
    return null;
  }
}

export function storeAck(storage: Storage, ack: AckData): boolean {
  try {
    storage.setItem(STORAGE_KEYS.ack, JSON.stringify(ack));
    return true;
  } catch {
    return false;
  }
}

// Session start bookkeeping for the expiry reminder . The session cookie holds the raw API key and nothing
// else — no timestamp — and it is httpOnly, so the page cannot read
// its Max-Age either. The only moment the client knows a session
// began is the fresh key verification, so that timestamp is kept in
// localStorage (shared by every tab, like the cookie itself) purely
// to warn before the session runs out. Resuming a stored key does
// NOT move the start: the server never re-issues the cookie on
// resume, so the expiry stays where the fresh verification put it.
export function storeSessionStart(
  storage: Storage,
  startedAtMs: number,
): boolean {
  try {
    storage.setItem(STORAGE_KEYS.sessionStart, String(startedAtMs));
    return true;
  } catch {
    return false;
  }
}

export function loadSessionStart(storage: Storage): number | null {
  try {
    const raw = storage.getItem(STORAGE_KEYS.sessionStart);
    if (raw === null) {
      return null;
    }
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

// Milliseconds left in the session, or null when no start was ever
// recorded in this browser (a cookie set by an older build, or the
// record was cleared with the site data) — the reminder then simply
// stays hidden rather than guessing. Never negative.
export function sessionRemainingMs(
  startedAtMs: number | null,
  nowMs: number,
  ttlMs: number,
): number | null {
  if (startedAtMs === null) {
    return null;
  }
  return Math.max(0, startedAtMs + ttlMs - nowMs);
}

// delete every key owned by this app, and nothing else.
export function clearAllChoureiData(storage: Storage): void {
  try {
    storage.removeItem("custom-model");
  } catch {
    // best-effort
  }
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key !== null && key.startsWith(STORAGE_PREFIX)) {
      keys.push(key);
    }
  }
  for (const key of keys) {
    storage.removeItem(key);
  }
}
