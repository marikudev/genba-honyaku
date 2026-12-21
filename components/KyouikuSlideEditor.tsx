"use client";

import { useEffect, useRef, useState } from "react";

import { SpeakButton } from "@/components/SpeakButton";
import { hasNumberMismatch, isProhibitionMissing } from "@/lib/checks";
import {
  MAX_SLIDE_BODY_LENGTH,
  MAX_SLIDE_POINT_LENGTH,
  MAX_SLIDE_TITLE_LENGTH,
  slideHasText,
  slideStatus,
  type SlideData,
} from "@/lib/decks";
import { ja } from "@/lib/i18n/ja";
import { LANGUAGES, type LanguageCode } from "@/lib/languages";
import { getLlmModel } from "@/lib/models";

// The 教育 slide editor: the slide's own fields (KYO-02 —
// title, body, and at most one image; the key-points
// section was removed entirely on 2026-12-17), its image
// (KYO-06), the translation controls — languages as a
// multi-select dropdown, the image-capability rule
// (KYO-08), the no-retranslate rule (KYO-09), the
// free-model disclosure covering images (KYO-14) — and the
// stored results with the deterministic checks run over
// them (KYO-07). Tahap K2 layout: 発表モード and
// 通訳ポップアップ sit on the image row, and the language
// dropdown and 翻訳 share one row.
export function KyouikuSlideEditor({
  slide,
  onSlideChange,
  onImageFile,
  onRemoveImage,
  imageError,
  model,
  langs,
  onLangsChange,
  translating,
  onTranslate,
  translateError,
  uncertain,
  onPresent,
  onQaOpen,
}: {
  slide: SlideData;
  onSlideChange: (patch: Partial<SlideData>) => void;
  onImageFile: (file: File) => void;
  onRemoveImage: () => void;
  imageError: string | null;
  // The selected model id: the picker itself lives in the
  // sidebar; the editor only reads which model it is, for
  // capability and status logic.
  model: string;
  langs: LanguageCode[];
  onLangsChange: (langs: LanguageCode[]) => void;
  translating: boolean;
  onTranslate: (withImage: boolean) => void;
  translateError: string | null;
  uncertain: string[];
  onPresent: () => void;
  // Opens the Q&A interpretation pop-up over this slide
  // (KYO-12).
  onQaOpen?: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const modelOption = model !== "" ? getLlmModel(model) : undefined;
  const imageBlocked =
    slide.image !== null &&
    modelOption !== undefined &&
    !modelOption.supportsImages;
  const isFreeModel = modelOption?.paid === false;
  // Languages the selected model cannot serve (the text-only
  // free model's Burmese and Tagalog): a checked one blocks
  // translation until it is unchecked — the slide route
  // refuses such a request, so the editor names the problem
  // instead of letting it fail remotely.
  const blockedSelected = langs.filter((code) =>
    modelOption?.unsupportedLanguages.includes(code),
  );
  const status = slideStatus(slide);
  const alreadyTranslated =
    status === "translated" && slide.translatedModel === model && model !== "";
  const translateDisabled =
    translating ||
    model === "" ||
    langs.length === 0 ||
    blockedSelected.length > 0 ||
    !slideHasText(slide) ||
    alreadyTranslated;
  const translateLabel = alreadyTranslated
    ? ja.translatedButton
    : status !== "untranslated"
      ? ja.kyouikuRetranslateButton
      : ja.kyouikuTranslateButton;

  const inputClass =
    "mt-1 w-full rounded-[12px] bg-white px-3 py-2 text-sm text-[#6B6B6B] shadow-[0_1px_3px_rgb(89_89_89/0.10),0_0_0_1px_#D0D0D0] placeholder:text-graphite focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#6B6B6B]";
  const primaryButtonClass =
    "inline-flex min-h-10 items-center justify-center rounded-sm bg-[#ECECEC] px-4 text-sm font-semibold text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.08),0_0_0_1px_#E1E1E1] transition hover:shadow-[0_2px_6px_rgb(89_89_89/0.14),0_0_0_1px_#D0D0D0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B] disabled:cursor-not-allowed disabled:opacity-40";
  const whiteButtonClass =
    "inline-flex min-h-10 items-center justify-center rounded-sm bg-white px-4 text-sm font-semibold text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B] disabled:cursor-not-allowed disabled:opacity-40";
  const noticeClass =
    "rounded-sm bg-white px-3 py-2 text-sm text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC]";

  const toggleLang = (code: LanguageCode) => {
    onLangsChange(
      langs.includes(code)
        ? langs.filter((item) => item !== code)
        : [...langs, code],
    );
  };

  // Close the language menu on an outside click or Escape.
  useEffect(() => {
    if (!langMenuOpen) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (
        langMenuRef.current !== null &&
        !langMenuRef.current.contains(event.target as Node)
      ) {
        setLangMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setLangMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [langMenuOpen]);

  const selectedSummary =
    langs.length === 0
      ? ja.panelLangSelectPrompt
      : LANGUAGES.filter((language) => langs.includes(language.code))
          .map((language) => language.uiNameJa)
          .join("、");

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      <section className="flex flex-col gap-3">
        <div className="flex gap-4">
          <label className="min-w-0 flex-1 text-xs font-semibold text-[#6B6B6B]">
            {ja.kyouikuSlideTitleLabel}
            <input
              type="text"
              value={slide.title}
              maxLength={MAX_SLIDE_TITLE_LENGTH}
              onChange={(event) => {
                onSlideChange({ title: event.target.value });
              }}
              className={inputClass}
            />
          </label>
          <label className="min-w-0 flex-1 text-xs font-semibold text-[#6B6B6B]">
            {ja.kyouikuSlidePointLabel}
            <input
              type="text"
              value={slide.point}
              maxLength={MAX_SLIDE_POINT_LENGTH}
              onChange={(event) => {
                onSlideChange({ point: event.target.value });
              }}
              className={inputClass}
            />
          </label>
        </div>
        <label className="text-xs font-semibold text-[#6B6B6B]">
          {ja.kyouikuSlideBodyLabel}
          <textarea
            value={slide.body}
            rows={5}
            maxLength={MAX_SLIDE_BODY_LENGTH}
            onChange={(event) => {
              onSlideChange({ body: event.target.value });
            }}
            className={inputClass}
          />
        </label>

        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold text-[#6B6B6B]">
              {ja.kyouikuImageLabel}
            </p>
            {!slide.image ? (
              <button
                type="button"
                onClick={() => {
                  fileInputRef.current?.click();
                }}
                className={whiteButtonClass}
              >
                {ja.kyouikuImageAddButton}
              </button>
            ) : null}
            <div className="ml-auto flex flex-wrap gap-2">
              <button
                type="button"
                disabled={Object.keys(slide.results).length === 0}
                onClick={onPresent}
                className={whiteButtonClass}
              >
                {ja.kyouikuPresentButton}
              </button>
              {onQaOpen ? (
                <button
                  type="button"
                  onClick={onQaOpen}
                  className={whiteButtonClass}
                >
                  {ja.kyouikuQaOpenButton}
                </button>
              ) : null}
            </div>
          </div>
          {slide.image ? (
            <div className="mt-1.5 flex items-start gap-3">
              {/* The preview renders from the locally stored
                  copy only (KYO-06). */}
              <img
                src={`data:${slide.image.mediaType};base64,${slide.image.dataBase64}`}
                alt=""
                className="max-h-40 rounded-sm shadow-[0_0_0_1px_#ECECEC]"
              />
              <div className="text-xs text-graphite">
                <p>
                  {slide.image.width} × {slide.image.height}
                </p>
                <button
                  type="button"
                  onClick={onRemoveImage}
                  className="mt-1 font-semibold text-red-700 focus-visible:outline-2 focus-visible:outline-red-700"
                >
                  {ja.kyouikuImageRemoveButton}
                </button>
              </div>
            </div>
          ) : null}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) {
                onImageFile(file);
              }
            }}
          />
          {imageError ? (
            <p className="mt-1 text-xs font-semibold text-red-700">
              {imageError}
            </p>
          ) : null}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div ref={langMenuRef} className="relative">
            <button
              type="button"
              aria-haspopup="true"
              aria-expanded={langMenuOpen}
              aria-label={ja.kyouikuLangsLabel}
              onClick={() => {
                setLangMenuOpen((open) => !open);
              }}
              className="btn-keep-shape flex min-h-10 items-center gap-2 rounded-[12px] bg-white px-3 text-sm text-[#6B6B6B] shadow-[0_1px_3px_rgb(89_89_89/0.10),0_0_0_1px_#D0D0D0] hover:bg-[#F6F6F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
            >
              <span className="font-semibold">{ja.kyouikuLangsLabel}</span>
              <span>{selectedSummary}</span>
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4 shrink-0"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            {langMenuOpen ? (
              <div className="absolute top-full left-0 z-30 mt-1 flex w-64 flex-col gap-0.5 rounded-sm bg-white p-1.5 shadow-[0_8px_24px_rgb(89_89_89/0.14),0_0_0_1px_#ECECEC]">
                {LANGUAGES.map((language) => {
                  // A language the selected model blocks cannot
                  // be newly checked; one already checked stays
                  // toggleable so it can be unchecked again.
                  const blocked =
                    modelOption?.unsupportedLanguages.includes(
                      language.code,
                    ) ?? false;
                  const checked = langs.includes(language.code);
                  return (
                    <label
                      key={language.code}
                      className={`flex min-h-10 items-center gap-2 rounded-sm px-2 text-sm text-[#6B6B6B] ${
                        blocked && !checked
                          ? "cursor-not-allowed opacity-40"
                          : "cursor-pointer hover:bg-[#F6F6F6]"
                      } ${checked ? "bg-[#ECECEC] font-semibold" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={blocked && !checked}
                        onChange={() => {
                          toggleLang(language.code);
                        }}
                        className="accent-[#6B6B6B]"
                      />
                      {language.uiNameJa}（{language.panelLabel}）
                    </label>
                  );
                })}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            disabled={translateDisabled}
            onClick={() => {
              onTranslate(!imageBlocked);
            }}
            className={primaryButtonClass}
          >
            {imageBlocked ? ja.kyouikuTextOnlyButton : translateLabel}
          </button>
          {translateError ? (
            <p role="alert" className="text-sm font-semibold text-red-700">
              {translateError}
            </p>
          ) : null}
        </div>

        {blockedSelected.map((code) => {
          const language = LANGUAGES.find((item) => item.code === code);
          return language ? (
            <p key={code} className={noticeClass}>
              {ja.unsupportedLanguageNotice.replace(
                "{language}",
                language.uiNameJa,
              )}
            </p>
          ) : null;
        })}

        {modelOption && !modelOption.supportsImages && !slide.image ? (
          <p className={noticeClass}>{ja.kyouikuTextOnlyModelNotice}</p>
        ) : null}

        {isFreeModel ? (
          <p className="rounded-sm bg-[#ECECEC] px-3 py-2 text-xs font-semibold text-red-700 shadow-[0_0_0_1px_#E1E1E1]">
            ⚠{" "}
            {slide.image
              ? ja.kyouikuFreeModelImageWarning
              : ja.freeModelWarning}
          </p>
        ) : null}

        {imageBlocked ? (
          <p className={noticeClass}>{ja.kyouikuImageUnsupportedNotice}</p>
        ) : null}

        {uncertain.length > 0 ? (
          <div className="rounded-sm bg-white px-3 py-2 shadow-[0_0_0_1px_#FECACA]">
            <p className="text-sm font-bold text-red-700">
              {ja.uncertainTitle}
            </p>
            <ul className="mt-1 list-disc pl-5 text-sm text-[#6B6B6B]">
              {uncertain.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {Object.keys(slide.results).length > 0 ? (
        <section>
          <h3 className="text-sm font-semibold text-[#6B6B6B]">
            {ja.kyouikuResultsTitle}
          </h3>
          <div className="mt-2 flex flex-col gap-3">
            {LANGUAGES.filter(
              (language) => slide.results[language.code] !== undefined,
            ).map((language) => {
              const result = slide.results[language.code];
              if (!result) {
                return null;
              }
              const sourceText = [slide.title, slide.point, slide.body].join("\n");
              const resultText = [result.title, result.body, result.point !== "" ? `${language.keyPointLabel}: ${result.point}` : ""].filter(Boolean).join("\n");
              const numberMismatch = hasNumberMismatch(sourceText, resultText);
              const prohibitionMissing = isProhibitionMissing(
                sourceText,
                resultText,
                language.code,
              );
              return (
                <article
                  key={language.code}
                  lang={language.code}
                  className="rounded-2xl bg-white p-4 text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC]"
                >
                  <header className="flex items-center gap-2">
                    <h4 className="text-sm font-semibold">
                      {language.uiNameJa}（{language.panelLabel}）
                    </h4>
                    <SpeakButton
                      code={language.code}
                      text={resultText}
                      variant="panel"
                    />
                  </header>
                  {numberMismatch ? (
                    <p className="mt-1 text-xs font-semibold text-red-700">
                      ⚠ {ja.numberMismatchWarning}
                    </p>
                  ) : null}
                  {prohibitionMissing ? (
                    <p className="mt-1 text-xs font-semibold text-red-700">
                      ⚠ {ja.prohibitionMissingWarning}
                    </p>
                  ) : null}
                  {result.title !== "" ? (
                    <p className="mt-2 font-semibold whitespace-pre-wrap">
                      {result.title}
                    </p>
                  ) : null}
                  {result.body !== "" ? (
                    <p
                      className={`mt-1 leading-relaxed whitespace-pre-wrap ${
                        language.code === "my" ? "font-output-my" : ""
                      }`}
                    >
                      {result.body}
                    </p>
                  ) : null}
                  {result.point !== "" ? (
                    <p className="mt-3 leading-relaxed whitespace-pre-wrap">
                      <span className="font-bold text-red-700">
                        {language.keyPointLabel}:
                      </span>{" "}
                      {result.point}
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
