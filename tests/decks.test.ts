import { describe, expect, it } from "vitest";

import {
  buildDecksExportJson,
  decksExportFileName,
  parseDecksImport,
} from "@/lib/deck-transfer";
import {
  createDeck,
  createSlide,
  reorderSlides,
  sanitizeDecks,
  slideSource,
  slideStatus,
  type Deck,
  type SlideData,
} from "@/lib/decks";

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function translatedSlide(): SlideData {
  const slide = createSlide("s1");
  slide.title = "避難訓練";
  slide.point = "正門前に集合";
  slide.body = "明日10時から行います。";
  slide.results = {
    en: {
      title: "Evacuation drill",
      point: "Gather at the main gate",
      body: "Held tomorrow at 10:00.",
    },
  };
  slide.translatedSource = slideSource(slide);
  slide.translatedModel = "particle-ai/particle-1";
  return slide;
}

describe("slideStatus (KYO-04)", () => {
  it("derives untranslated / translated / stale from the slide's own data", () => {
    const slide = createSlide("s1");
    expect(slideStatus(slide)).toBe("untranslated");

    const done = translatedSlide();
    expect(slideStatus(done)).toBe("translated");

    // Any text change after the results makes it stale...
    expect(slideStatus({ ...done, body: "明後日に変更。" })).toBe("stale");
    expect(slideStatus({ ...done, title: "火災訓練" })).toBe("stale");
    expect(slideStatus({ ...done, point: "裏門前に集合" })).toBe("stale");
    // ...and so does adding an image (KYO-04: image changes
    // count exactly like text changes).
    expect(
      slideStatus({
        ...done,
        image: {
          mediaType: "image/png",
          dataBase64: PNG_1X1_BASE64,
          width: 1,
          height: 1,
        },
      }),
    ).toBe("stale");
  });
});

describe("sanitizeDecks", () => {
  it("keeps well-formed decks and drops junk and unknown languages", () => {
    const deck = createDeck("d1", 123);
    deck.title = "火災訓練";
    deck.slides = [translatedSlide()];
    const dirty = JSON.parse(JSON.stringify(deck)) as Record<string, unknown>;
    (dirty.slides as Record<string, unknown>[])[0] = {
      ...(dirty.slides as Record<string, unknown>[])[0],
      results: {
        en: { title: "x", body: "y", points: ["z"] },
        xx: { title: "bogus", body: "bogus", points: [] },
      },
    };
    const clean = sanitizeDecks([dirty, { nope: true }, "junk"]);
    expect(clean).toHaveLength(1);
    expect(clean[0].title).toBe("火災訓練");
    expect(Object.keys(clean[0].slides[0].results)).toEqual(["en"]);
    // Old points data is stripped on load (2026-12-17
    // removal): neither the slide nor its results keep it.
    expect(clean[0].slides[0]).not.toHaveProperty("points");
    expect(clean[0].slides[0].results.en).toEqual({
      title: "x",
      point: "",
      body: "y",
    });
  });

  it("strips points from an old deck with points everywhere", () => {
    const old = {
      id: "d-old",
      title: "旧デッキ",
      theme: "",
      division: "",
      updatedAt: 1,
      slides: [
        {
          id: "s-old",
          title: "避難訓練",
          body: "明日行います。",
          points: ["正門前に集合"],
          image: null,
          results: {
            en: { title: "Drill", body: "Tomorrow.", points: ["Gate"] },
          },
          translatedSource: {
            title: "避難訓練",
            body: "明日行います。",
            points: ["正門前に集合"],
            imageHash: null,
          },
          translatedModel: "particle-ai/particle-1",
        },
      ],
    };
    const clean = sanitizeDecks([old]);
    expect(clean).toHaveLength(1);
    expect(JSON.stringify(clean)).not.toContain("points");
    expect(JSON.stringify(clean)).not.toContain("正門前に集合");
    expect(slideStatus(clean[0].slides[0])).toBe("translated");
  });

  it("drops an image whose bytes do not verify", () => {
    const deck = createDeck("d1", 0);
    const slide = createSlide("s1");
    slide.image = {
      mediaType: "image/png",
      dataBase64: "AAAA", // decodes, but is not a PNG
      width: 1,
      height: 1,
    };
    deck.slides = [slide];
    const clean = sanitizeDecks([JSON.parse(JSON.stringify(deck))]);
    expect(clean[0].slides[0].image).toBeNull();
  });
});

describe("deck transfer (KYO-03)", () => {
  const deck: Deck = (() => {
    const d = createDeck("d1", 42);
    d.title = "避難訓練";
    d.theme = "避難";
    d.slides = [translatedSlide()];
    return d;
  })();

  it("round-trips through the export envelope, image included", () => {
    const withImage: Deck = {
      ...deck,
      slides: [
        {
          ...translatedSlide(),
          image: {
            mediaType: "image/png",
            dataBase64: PNG_1X1_BASE64,
            width: 1,
            height: 1,
          },
        },
      ],
    };
    const json = buildDecksExportJson([withImage], new Date("2026-11-27T00:00:00.000Z"));
    const result = parseDecksImport(json);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.decks).toHaveLength(1);
      expect(result.decks[0].title).toBe("避難訓練");
      expect(result.decks[0].slides[0].image?.dataBase64).toBe(PNG_1X1_BASE64);
    }
  });

  it("accepts a bare deck array and rejects junk whole", () => {
    expect(parseDecksImport(JSON.stringify([deck])).ok).toBe(true);
    expect(parseDecksImport("not json").ok).toBe(false);
    expect(parseDecksImport("[]").ok).toBe(false);
    expect(parseDecksImport('[{"nope": true}]').ok).toBe(false);
  });

  it("names the export file with the local date", () => {
    expect(decksExportFileName(new Date(2026, 10, 27))).toBe(
      "kyouiku-decks-2026-11-27.json",
    );
  });
});

describe("reorderSlides (drag and drop)", () => {
  const ids = (slides: SlideData[]) => slides.map((slide) => slide.id);
  const three = () => [createSlide("a"), createSlide("b"), createSlide("c")];

  it("dropping past the last slide moves the first slide to the end", () => {
    expect(ids(reorderSlides(three(), 0, 3))).toEqual(["b", "c", "a"]);
  });

  it("dropping before the first slide moves the last slide to the front", () => {
    expect(ids(reorderSlides(three(), 2, 0))).toEqual(["c", "a", "b"]);
  });

  it("an insertion index just past the dragged slide is its own place: no change", () => {
    const slides = three();
    expect(reorderSlides(slides, 1, 1)).toBe(slides);
    expect(reorderSlides(slides, 1, 2)).toBe(slides);
  });

  it("moving down by one insertion step swaps with the next slide", () => {
    expect(ids(reorderSlides(three(), 0, 2))).toEqual(["b", "a", "c"]);
  });
});
