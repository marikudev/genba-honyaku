"use client";

import { useEffect, useState } from "react";

import { SpeakButton } from "@/components/SpeakButton";
import type { Deck } from "@/lib/decks";
import { ja } from "@/lib/i18n/ja";
import { LANGUAGES, type LanguageCode } from "@/lib/languages";

// Presentation mode (KYO-10): one slide at a time, full
// screen, large high-contrast text. The display language
// switches freely among the languages that already have
// results for the slide — switching never calls a model —
// and the Japanese source is always one tap away. The slide
// shown here is the deck's active slide (KYO-11): closing
// returns to the editor on this same slide.
export function KyouikuPresentation({
  deck,
  initialSlideIndex,
  onClose,
  onQaOpen,
}: {
  deck: Deck;
  initialSlideIndex: number;
  onClose: (slideIndex: number) => void;
  // Opens the Q&A interpretation pop-up over the slide being
  // shown (KYO-12); the presentation stays mounted underneath
  // and resumes on this same slide when the pop-up closes
  // (KYO-13).
  onQaOpen?: (slideIndex: number) => void;
}) {
  const [slideIndex, setSlideIndex] = useState(
    Math.min(Math.max(initialSlideIndex, 0), deck.slides.length - 1),
  );
  const [displayLang, setDisplayLang] = useState<LanguageCode | "ja">("ja");
  const slide = deck.slides[slideIndex];
  const availableLangs = LANGUAGES.filter(
    (language) => slide?.results[language.code] !== undefined,
  );
  const effectiveLang: LanguageCode | "ja" =
    displayLang !== "ja" && slide?.results[displayLang] === undefined
      ? "ja"
      : displayLang;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose(slideIndex);
      } else if (event.key === "ArrowRight") {
        setSlideIndex((index) => Math.min(index + 1, deck.slides.length - 1));
      } else if (event.key === "ArrowLeft") {
        setSlideIndex((index) => Math.max(index - 1, 0));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [deck.slides.length, onClose, slideIndex]);

  if (!slide) {
    return null;
  }
  const translated =
    effectiveLang !== "ja" ? slide.results[effectiveLang] : undefined;
  const title = translated ? translated.title : slide.title;
  const body = translated ? translated.body : slide.body;
  const points = translated ? translated.points : slide.points;
  const spokenText = [title, body, ...points].join("\n");

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink text-white">
      <header className="flex flex-wrap items-center gap-2 px-5 py-3">
        <p className="text-sm font-semibold text-mist">
          {deck.title} — {slideIndex + 1} / {deck.slides.length}
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setDisplayLang("ja");
            }}
            className={`min-h-10 rounded px-3 py-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-white ${
              effectiveLang === "ja"
                ? "bg-white text-ink"
                : "border border-white/50 text-white"
            }`}
          >
            {ja.kyouikuPresentJapaneseLabel}
          </button>
          {availableLangs.map((language) => (
            <button
              key={language.code}
              type="button"
              onClick={() => {
                setDisplayLang(language.code);
              }}
              className={`min-h-10 rounded px-3 py-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-white ${
                effectiveLang === language.code
                  ? "bg-white text-ink"
                  : "border border-white/50 text-white"
              }`}
            >
              {language.panelLabel}
            </button>
          ))}
          {effectiveLang !== "ja" ? (
            <span className="[&_button]:border-white/60 [&_button]:text-white">
              <SpeakButton code={effectiveLang} text={spokenText} />
            </span>
          ) : null}
          {onQaOpen ? (
            <button
              type="button"
              onClick={() => {
                onQaOpen(slideIndex);
              }}
              className="min-h-10 rounded border border-white/50 px-3 py-1.5 text-sm font-semibold text-white"
            >
              {ja.kyouikuQaOpenButton}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              onClose(slideIndex);
            }}
            className="min-h-10 rounded border border-white/50 px-3 py-1.5 text-sm font-semibold text-white"
          >
            {ja.kyouikuPresentCloseButton}
          </button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-8 py-6">
        {slide.image ? (
          <img
            src={`data:${slide.image.mediaType};base64,${slide.image.dataBase64}`}
            alt={slide.title !== "" ? slide.title : deck.title}
            className="mb-6 max-h-[45%] rounded-lg object-contain"
          />
        ) : null}
        <div lang={effectiveLang} className="w-full max-w-4xl">
          {title !== "" ? (
            <h2 className="text-4xl leading-snug font-bold">{title}</h2>
          ) : null}
          {body !== "" ? (
            <p
              className={`mt-5 text-2xl leading-relaxed whitespace-pre-wrap ${
                effectiveLang === "my" ? "font-output-my" : ""
              }`}
            >
              {body}
            </p>
          ) : null}
          {points.length > 0 ? (
            <ul
              className={`mt-5 list-disc space-y-2 pl-8 text-2xl leading-relaxed ${
                effectiveLang === "my" ? "font-output-my" : ""
              }`}
            >
              {points.map((point, index) => (
                <li key={index}>{point}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </main>

      <footer className="flex items-center gap-2 px-5 py-3">
        <button
          type="button"
          disabled={slideIndex === 0}
          onClick={() => {
            setSlideIndex((index) => Math.max(index - 1, 0));
          }}
          className="rounded border border-white/50 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-white disabled:opacity-30"
        >
          {ja.kyouikuPresentPrevButton}
        </button>
        <div className="flex flex-1 flex-wrap justify-center gap-1">
          {deck.slides.map((item, index) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSlideIndex(index);
              }}
              className={`rounded px-2.5 py-1 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-white ${
                index === slideIndex
                  ? "bg-white text-ink"
                  : "border border-white/40 text-white"
              }`}
            >
              {index + 1}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={slideIndex === deck.slides.length - 1}
          onClick={() => {
            setSlideIndex((index) =>
              Math.min(index + 1, deck.slides.length - 1),
            );
          }}
          className="rounded border border-white/50 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-white disabled:opacity-30"
        >
          {ja.kyouikuPresentNextButton}
        </button>
      </footer>
    </div>
  );
}
