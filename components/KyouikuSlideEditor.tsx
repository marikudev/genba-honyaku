"use client";

import { useRef } from "react";

import { useConfirmDialog } from "@/components/ConfirmDialog";
import { SpeakButton } from "@/components/SpeakButton";
import { hasNumberMismatch, isProhibitionMissing } from "@/lib/checks";
import {
  MAX_SLIDE_BODY_LENGTH,
  MAX_SLIDE_POINTS,
  MAX_SLIDE_POINT_LENGTH,
  MAX_SLIDE_TITLE_LENGTH,
  slideHasText,
  slideStatus,
  type SlideData,
} from "@/lib/decks";
import { ja } from "@/lib/i18n/ja";
import { LANGUAGES, type LanguageCode } from "@/lib/languages";
import { getLlmModel } from "@/lib/models";

// The 教育 slide editor: the slide's own fields (KYO-02),
// its image (KYO-06), the translation controls — model,
// languages, the image-capability rule (KYO-08), the
// no-retranslate rule (KYO-09), the free-model disclosure
// covering images (KYO-14) — and the stored results with the
// deterministic checks run over them (KYO-07).
export function KyouikuSlideEditor({
  slide,
  onSlideChange,
  onDeleteSlide,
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
  onDeleteSlide: () => void;
  onImageFile: (file: File) => void;
  onRemoveImage: () => void;
  imageError: string | null;
  // The selected model id: the picker itself lives in the
  // page navbar (the 朝礼 format); the editor only reads
  // which model it is, for capability and status logic.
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
  const { askConfirm, confirmDialog } = useConfirmDialog();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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
    "field";
  const primaryButtonClass =
    "btn-primary";
  const borderButtonClass =
    "btn-secondary";

  const toggleLang = (code: LanguageCode) => {
    onLangsChange(
      langs.includes(code)
        ? langs.filter((item) => item !== code)
        : [...langs, code],
    );
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      <section className="flex flex-col gap-3">
        <label className="text-xs font-semibold text-coal">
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
        <label className="text-xs font-semibold text-coal">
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
          <p className="text-xs font-semibold text-coal">
            {ja.kyouikuSlidePointsLabel}
          </p>
          <div className="mt-1 flex flex-col gap-1.5">
            {slide.points.map((point, index) => (
              <div key={index} className="flex items-center gap-2">
                <input
                  type="text"
                  value={point}
                  maxLength={MAX_SLIDE_POINT_LENGTH}
                  onChange={(event) => {
                    const points = [...slide.points];
                    points[index] = event.target.value;
                    onSlideChange({ points });
                  }}
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => {
                    onSlideChange({
                      points: slide.points.filter((_, i) => i !== index),
                    });
                  }}
                  className="shrink-0 px-1 text-xs font-semibold text-red-700 focus-visible:outline-2 focus-visible:outline-red-700"
                >
                  {ja.kyouikuRemovePointButton}
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            disabled={slide.points.length >= MAX_SLIDE_POINTS}
            onClick={() => {
              onSlideChange({ points: [...slide.points, ""] });
            }}
            className="mt-1.5 rounded border border-ink px-2.5 py-1 text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            {ja.kyouikuAddPointButton}
          </button>
        </div>

        <div>
          <p className="text-xs font-semibold text-coal">
            {ja.kyouikuImageLabel}
          </p>
          {slide.image ? (
            <div className="mt-1.5 flex items-start gap-3">
              {/* The preview renders from the locally stored
                  copy only (KYO-06). */}
              <img
                src={`data:${slide.image.mediaType};base64,${slide.image.dataBase64}`}
                alt=""
                className="max-h-40 rounded border border-mist"
              />
              <div className="text-xs text-coal">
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
          ) : (
            <button
              type="button"
              onClick={() => {
                fileInputRef.current?.click();
              }}
              className="mt-1.5 rounded border border-ink px-2.5 py-1 text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-ink"
            >
              {ja.kyouikuImageAddButton}
            </button>
          )}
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

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void (async () => {
                if (
                  await askConfirm({
                    message: ja.kyouikuDeleteSlideConfirm,
                    confirmLabel: ja.kyouikuDeleteSlideButton,
                    danger: true,
                  })
                ) {
                  onDeleteSlide();
                }
              })();
            }}
            className="btn-danger"
          >
            {ja.kyouikuDeleteSlideButton}
          </button>
          {onQaOpen ? (
            <button
              type="button"
              onClick={onQaOpen}
              className={borderButtonClass}
            >
              {ja.kyouikuQaOpenButton}
            </button>
          ) : null}
          <button
            type="button"
            disabled={Object.keys(slide.results).length === 0}
            onClick={onPresent}
            className={borderButtonClass}
          >
            {ja.kyouikuPresentButton}
          </button>
        </div>
      </section>

      <section className="flex flex-col gap-3 border-t border-mist pt-4">
        <fieldset>
          <legend className="text-xs font-semibold text-coal">
            {ja.kyouikuLangsLabel}
          </legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {LANGUAGES.map((language) => {
              // A language the selected model blocks cannot be
              // newly checked; one already checked stays
              // toggleable so it can be unchecked again.
              const blocked =
                modelOption?.unsupportedLanguages.includes(
                  language.code,
                ) ?? false;
              const checked = langs.includes(language.code);
              return (
                <label
                  key={language.code}
                  className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded border border-graphite bg-white px-3 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={blocked && !checked}
                    onChange={() => {
                      toggleLang(language.code);
                    }}
                  />
                  {language.uiNameJa}（{language.panelLabel}）
                </label>
              );
            })}
          </div>
        </fieldset>

        {blockedSelected.map((code) => {
          const language = LANGUAGES.find((item) => item.code === code);
          return language ? (
            <p
              key={code}
              className="rounded border border-mist bg-white px-3 py-2 text-sm text-coal"
            >
              {ja.unsupportedLanguageNotice.replace(
                "{language}",
                language.uiNameJa,
              )}
            </p>
          ) : null;
        })}

        {modelOption && !modelOption.supportsImages && !slide.image ? (
          <p className="rounded border border-mist bg-white px-3 py-2 text-sm text-coal">
            {ja.kyouikuTextOnlyModelNotice}
          </p>
        ) : null}

        {isFreeModel ? (
          <p className="rounded bg-paper px-3 py-2 text-xs font-semibold text-red-700">
            ⚠{" "}
            {slide.image
              ? ja.kyouikuFreeModelImageWarning
              : ja.freeModelWarning}
          </p>
        ) : null}

        {imageBlocked ? (
          <div className="rounded border border-mist bg-white px-3 py-2">
            <p className="text-sm text-coal">
              {ja.kyouikuImageUnsupportedNotice}
            </p>
            <button
              type="button"
              disabled={translateDisabled}
              onClick={() => {
                onTranslate(false);
              }}
              className={`${borderButtonClass} mt-2`}
            >
              {ja.kyouikuTextOnlyButton}
            </button>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          {!imageBlocked ? (
            <button
              type="button"
              disabled={translateDisabled}
              onClick={() => {
                onTranslate(true);
              }}
              className={primaryButtonClass}
            >
              {translateLabel}
            </button>
          ) : null}
          {translateError ? (
            <p role="alert" className="text-sm font-semibold text-red-700">
              {translateError}
            </p>
          ) : null}
        </div>

        {uncertain.length > 0 ? (
          <div className="rounded border border-red-300 bg-white px-3 py-2">
            <p className="text-sm font-bold text-red-700">
              {ja.uncertainTitle}
            </p>
            <ul className="mt-1 list-disc pl-5 text-sm text-coal">
              {uncertain.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {Object.keys(slide.results).length > 0 ? (
        <section className="border-t border-mist pt-4">
          <h3 className="text-sm font-bold">{ja.kyouikuResultsTitle}</h3>
          <div className="mt-2 flex flex-col gap-3">
            {LANGUAGES.filter(
              (language) => slide.results[language.code] !== undefined,
            ).map((language) => {
              const result = slide.results[language.code];
              if (!result) {
                return null;
              }
              const sourceText = [slide.title, slide.body, ...slide.points].join(
                "\n",
              );
              const resultText = [result.title, result.body, ...result.points].join(
                "\n",
              );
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
                  className="rounded-2xl border border-mist bg-white shadow-sm p-4"
                >
                  <header className="flex items-center gap-2">
                    <h4 className="text-sm font-bold">
                      {language.uiNameJa}（{language.panelLabel}）
                    </h4>
                    <SpeakButton
                      code={language.code}
                      text={resultText}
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
                    <p className="mt-2 font-bold whitespace-pre-wrap">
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
                  {result.points.length > 0 ? (
                    <ul
                      className={`mt-1 list-disc pl-5 leading-relaxed ${
                        language.code === "my" ? "font-output-my" : ""
                      }`}
                    >
                      {result.points.map((point, index) => (
                        <li key={index} className="whitespace-pre-wrap">
                          {point}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
      {confirmDialog}
    </div>
  );
}
