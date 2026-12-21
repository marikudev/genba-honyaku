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
  const point = translated ? translated.point : slide.point;
  const body = translated ? translated.body : slide.body;
  const spokenText = [title, body, point]
    .filter((part) => part !== "")
    .join("\n");

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#F6F6F6] text-[#6B6B6B]">
      <header className="flex flex-wrap items-center gap-2 px-5 py-3">
        <p className="text-sm font-semibold text-[#6B6B6B]">
          {deck.title} — {slideIndex + 1} / {deck.slides.length}
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setDisplayLang("ja");
            }}
            className={`min-h-10 rounded px-3 py-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#6B6B6B] ${
              effectiveLang === "ja"
                ? "bg-[#ECECEC] text-[#6B6B6B] shadow-[0_0_0_1px_#D0D0D0]"
                : "bg-white text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6]"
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
              className={`min-h-10 rounded px-3 py-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#6B6B6B] ${
                effectiveLang === language.code
                  ? "bg-[#ECECEC] text-[#6B6B6B] shadow-[0_0_0_1px_#D0D0D0]"
                  : "bg-white text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6]"
              }`}
            >
              {language.uiNameJa}
            </button>
          ))}
          {effectiveLang !== "ja" ? (
            <SpeakButton code={effectiveLang} text={spokenText} variant="panel" />
          ) : null}
          {onQaOpen ? (
            <button
              type="button"
              onClick={() => {
                onQaOpen(slideIndex);
              }}
              className="min-h-10 rounded bg-white shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] px-3 py-1.5 text-sm font-semibold text-[#6B6B6B] hover:bg-[#F6F6F6]"
            >
              {ja.kyouikuQaOpenButton}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              onClose(slideIndex);
            }}
            className="min-h-10 rounded bg-red-50 text-red-700 shadow-[0_0_0_1px_#FECACA] hover:bg-red-100 px-3 py-1.5 text-sm font-semibold"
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
          {point !== "" ? (
            <p className="mt-6 text-2xl leading-relaxed whitespace-pre-wrap">
              <span className="font-bold text-red-700">
                {effectiveLang === "ja"
                  ? ja.kyouikuSlidePointLabel
                  : (LANGUAGES.find((l) => l.code === effectiveLang)
                      ?.keyPointLabel ?? "")}
                :
              </span>{" "}
              {point}
            </p>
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
          className="rounded bg-white shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] px-4 py-2 text-sm font-semibold text-[#6B6B6B] hover:bg-[#F6F6F6] focus-visible:outline-2 focus-visible:outline-[#6B6B6B] disabled:opacity-30"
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
              className={`rounded px-2.5 py-1 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#6B6B6B] ${
                index === slideIndex
                  ? "bg-[#ECECEC] text-[#6B6B6B] shadow-[0_0_0_1px_#D0D0D0]"
                  : "bg-white text-[#6B6B6B] shadow-[0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6]"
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
          className="rounded bg-white shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] px-4 py-2 text-sm font-semibold text-[#6B6B6B] hover:bg-[#F6F6F6] focus-visible:outline-2 focus-visible:outline-[#6B6B6B] disabled:opacity-30"
        >
          {ja.kyouikuPresentNextButton}
        </button>
      </footer>
    </div>
  );
}
