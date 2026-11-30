import {
  MAX_IMAGE_BYTES,
  MAX_IMAGE_DIMENSION,
  sniffImage,
  base64ToBytes,
  type SlideImageMediaType,
} from "@/lib/image";
import { isLanguageCode, type LanguageCode } from "@/lib/languages";
import { countCharacters, MAX_DIVISION_LENGTH } from "@/lib/validate";

// Decks and slides for 教育 (PRD section 9). A deck is an
// ordered set of slides with one deck-level context (training
// theme + division) that rides along with every slide
// translation in it (KYO-01). A slide holds a title, a body,
// key points, and at most one image (KYO-02), plus the
// translations produced for it. Decks live only in the
// operator's browser (KYO-03); the storage mechanics are in
// lib/deck-store.ts — this module is the pure data layer:
// shapes, caps, sanitization, and the per-slide status
// derivation (KYO-04).

export const MAX_DECK_TITLE_LENGTH = 100;
export const MAX_DECK_THEME_LENGTH = 100;
export const MAX_SLIDE_TITLE_LENGTH = 100;
export const MAX_SLIDE_BODY_LENGTH = 1000;
export const MAX_SLIDE_POINTS = 10;
export const MAX_SLIDE_POINT_LENGTH = 200;

export interface SlideImage {
  mediaType: SlideImageMediaType;
  dataBase64: string;
  width: number;
  height: number;
}

export interface SlideTranslation {
  title: string;
  body: string;
  points: string[];
}

// The source snapshot a slide's stored results were produced
// from (KYO-04): the slide's own texts plus a fingerprint of
// its image. The image bytes themselves are not duplicated
// into the snapshot; the fingerprint is enough to know the
// image changed.
export interface SlideSource {
  title: string;
  body: string;
  points: string[];
  imageHash: string | null;
}

export interface SlideData {
  id: string;
  title: string;
  body: string;
  points: string[];
  image: SlideImage | null;
  results: Partial<Record<LanguageCode, SlideTranslation>>;
  translatedSource: SlideSource | null;
  translatedModel: string | null;
}

export interface Deck {
  id: string;
  title: string;
  theme: string;
  division: string;
  slides: SlideData[];
  updatedAt: number;
}

// A cheap fingerprint of the stored image bytes (djb2 over
// the base64 text): any change to the image changes the
// fingerprint, which is all the status derivation needs.
export function imageHash(image: SlideImage | null): string | null {
  if (image === null) {
    return null;
  }
  const data = image.dataBase64;
  let hash = 5381;
  for (let i = 0; i < data.length; i += 1) {
    hash = ((hash << 5) + hash + data.charCodeAt(i)) | 0;
  }
  return `${image.mediaType}:${data.length}:${(hash >>> 0).toString(36)}`;
}

export function slideSource(slide: SlideData): SlideSource {
  return {
    title: slide.title,
    body: slide.body,
    points: [...slide.points],
    imageHash: imageHash(slide.image),
  };
}

function samePoints(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((point, i) => point === b[i]);
}

export function sameSlideSource(a: SlideSource, b: SlideSource): boolean {
  return (
    a.title === b.title &&
    a.body === b.body &&
    a.imageHash === b.imageHash &&
    samePoints(a.points, b.points)
  );
}

// Per-slide translation status (KYO-04), derived ONLY from
// the slide's own stored data, mirroring the card statuses:
// untranslated (no results), translated (results exist and
// the current source — texts and image — is exactly the
// source they were made from), or stale (results exist but
// the source has since changed, text or image alike).
export type SlideStatus = "untranslated" | "translated" | "stale";

export function slideStatus(slide: SlideData): SlideStatus {
  if (slide.translatedSource === null) {
    return "untranslated";
  }
  return sameSlideSource(slideSource(slide), slide.translatedSource)
    ? "translated"
    : "stale";
}

// Reordering slides by drag and drop. The drop position is
// an INSERTION index — "the dragged slide lands in front of
// the slide currently at this index" — counted on the list
// BEFORE the dragged slide is taken out. The logic:
//   1. copy the list (the stored deck is never mutated);
//   2. splice(fromIndex, 1) takes the dragged slide out —
//      every slide after it shifts one position earlier;
//   3. because of that shift, an insertion index that was
//      past the dragged slide must be lowered by one, or
//      the slide would land one position too far;
//   4. splice(insertAt, 0, slide) puts it back at the
//      corrected index.
// An out-of-range position, or dropping the slide back onto
// its own place, returns the list unchanged.
export function reorderSlides(
  slides: SlideData[],
  fromIndex: number,
  insertIndex: number,
): SlideData[] {
  if (
    fromIndex < 0 ||
    fromIndex >= slides.length ||
    insertIndex < 0 ||
    insertIndex > slides.length ||
    insertIndex === fromIndex ||
    insertIndex === fromIndex + 1
  ) {
    return slides;
  }
  const next = [...slides];
  const [moved] = next.splice(fromIndex, 1);
  const insertAt = insertIndex > fromIndex ? insertIndex - 1 : insertIndex;
  next.splice(insertAt, 0, moved);
  return next;
}

// Whether the slide has anything translatable: at least one
// of title, body, or points carries text.
export function slideHasText(slide: SlideData): boolean {
  return (
    slide.title.trim() !== "" ||
    slide.body.trim() !== "" ||
    slide.points.some((point) => point.trim() !== "")
  );
}

export function createSlide(id: string): SlideData {
  return {
    id,
    title: "",
    body: "",
    points: [],
    image: null,
    results: {},
    translatedSource: null,
    translatedModel: null,
  };
}

export function createDeck(id: string, now: number): Deck {
  return {
    id,
    title: "",
    theme: "",
    division: "",
    slides: [createSlide(`${id}-s1`)],
    updatedAt: now,
  };
}

// --- Sanitization (storage reads and imports) ---------------
// Everything that comes back from storage or from an import
// file passes through here before it is trusted: wrong shapes
// are dropped, overlong strings are cut to the caps, results
// in unknown languages are discarded, and an image is kept
// only when its bytes verify as a real JPEG/PNG/WebP within
// the size and dimension caps (KYO-06).

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function clampText(value: unknown, max: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  return countCharacters(value) > max
    ? Array.from(value).slice(0, max).join("")
    : value;
}

function sanitizeImage(value: unknown): SlideImage | null {
  if (!isRecord(value)) {
    return null;
  }
  const { mediaType, dataBase64 } = value;
  if (
    (mediaType !== "image/jpeg" &&
      mediaType !== "image/png" &&
      mediaType !== "image/webp") ||
    typeof dataBase64 !== "string"
  ) {
    return null;
  }
  const bytes = base64ToBytes(dataBase64);
  if (bytes === null || bytes.length > MAX_IMAGE_BYTES) {
    return null;
  }
  const sniffed = sniffImage(bytes);
  if (
    sniffed === null ||
    sniffed.mediaType !== mediaType ||
    sniffed.width > MAX_IMAGE_DIMENSION ||
    sniffed.height > MAX_IMAGE_DIMENSION
  ) {
    return null;
  }
  return {
    mediaType,
    dataBase64,
    width: sniffed.width,
    height: sniffed.height,
  };
}

function sanitizePoints(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const points: string[] = [];
  for (const item of value) {
    const point = clampText(item, MAX_SLIDE_POINT_LENGTH);
    if (point !== null) {
      points.push(point);
    }
    if (points.length >= MAX_SLIDE_POINTS) {
      break;
    }
  }
  return points;
}

function sanitizeTranslation(value: unknown): SlideTranslation | null {
  if (!isRecord(value)) {
    return null;
  }
  const title = clampText(value.title, 3000);
  const body = clampText(value.body, 3000);
  if (title === null || body === null || !Array.isArray(value.points)) {
    return null;
  }
  const points: string[] = [];
  for (const item of value.points) {
    const point = clampText(item, 3000);
    if (point === null) {
      return null;
    }
    points.push(point);
  }
  return { title, body, points };
}

function sanitizeSlide(value: unknown): SlideData | null {
  if (!isRecord(value) || typeof value.id !== "string" || value.id === "") {
    return null;
  }
  const title = clampText(value.title, MAX_SLIDE_TITLE_LENGTH);
  const body = clampText(value.body, MAX_SLIDE_BODY_LENGTH);
  if (title === null || body === null) {
    return null;
  }
  const image = sanitizeImage(value.image);
  const results: Partial<Record<LanguageCode, SlideTranslation>> = {};
  if (isRecord(value.results)) {
    for (const [code, translation] of Object.entries(value.results)) {
      if (!isLanguageCode(code)) {
        continue;
      }
      const clean = sanitizeTranslation(translation);
      if (clean !== null) {
        results[code] = clean;
      }
    }
  }
  let translatedSource: SlideSource | null = null;
  if (isRecord(value.translatedSource)) {
    const sourceTitle = clampText(
      value.translatedSource.title,
      MAX_SLIDE_TITLE_LENGTH,
    );
    const sourceBody = clampText(
      value.translatedSource.body,
      MAX_SLIDE_BODY_LENGTH,
    );
    if (sourceTitle !== null && sourceBody !== null) {
      translatedSource = {
        title: sourceTitle,
        body: sourceBody,
        points: sanitizePoints(value.translatedSource.points),
        imageHash:
          typeof value.translatedSource.imageHash === "string"
            ? value.translatedSource.imageHash
            : null,
      };
    }
  }
  return {
    id: value.id,
    title,
    body,
    points: sanitizePoints(value.points),
    image,
    results,
    translatedSource,
    translatedModel:
      typeof value.translatedModel === "string"
        ? value.translatedModel
        : null,
  };
}

export function sanitizeDeck(value: unknown): Deck | null {
  if (!isRecord(value) || typeof value.id !== "string" || value.id === "") {
    return null;
  }
  const title = clampText(value.title, MAX_DECK_TITLE_LENGTH);
  const theme = clampText(value.theme, MAX_DECK_THEME_LENGTH);
  const division = clampText(value.division, MAX_DIVISION_LENGTH);
  if (title === null || theme === null || division === null) {
    return null;
  }
  const slides: SlideData[] = [];
  if (Array.isArray(value.slides)) {
    for (const item of value.slides) {
      const slide = sanitizeSlide(item);
      if (slide !== null) {
        slides.push(slide);
      }
    }
  }
  return {
    id: value.id,
    title,
    theme,
    division,
    slides,
    updatedAt:
      typeof value.updatedAt === "number" && Number.isFinite(value.updatedAt)
        ? value.updatedAt
        : 0,
  };
}

export function sanitizeDecks(value: unknown): Deck[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const decks: Deck[] = [];
  for (const item of value) {
    const deck = sanitizeDeck(item);
    if (deck !== null) {
      decks.push(deck);
    }
  }
  return decks;
}
