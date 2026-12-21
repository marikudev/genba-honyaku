"use client";

import { useEffect, useState } from "react";

import { AccessGate } from "@/components/AccessGate";
import { KyouikuDeckPanel } from "@/components/KyouikuDeckPanel";
import { KyouikuPresentation } from "@/components/KyouikuPresentation";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import { KyouikuQaPopup } from "@/components/KyouikuQaPopup";
import { KyouikuSlideEditor } from "@/components/KyouikuSlideEditor";
import { ModelPicker } from "@/components/ModelPicker";
import { ProductSwitcher } from "@/components/ProductSwitcher";
import { UsageMeter } from "@/components/UsageMeter";
import { useDecks } from "@/hooks/useDecks";
import { useGateSession } from "@/hooks/useGateSession";
import { paidModelsBlocked, useUsageMeter } from "@/hooks/useUsageMeter";
import { clearAllChoureiData } from "@/lib/cards";
import {
  buildDecksExportJson,
  decksExportFileName,
  parseDecksImport,
} from "@/lib/deck-transfer";
import {
  createDeck,
  createSlide,
  reorderSlides,
  slideSource,
  type Deck,
  type SlideData,
} from "@/lib/decks";
import type { ApiErrorCode } from "@/lib/errors";
import { ja } from "@/lib/i18n/ja";
import {
  bytesToBase64,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_DIMENSION,
  sniffImage,
} from "@/lib/image";
import { isLanguageCode, type LanguageCode } from "@/lib/languages";
import { getLlmModel } from "@/lib/models";

// The 教育 workspace (PRD section 9): decks and slides on
// the left, the slide editor and translation on the right,
// presentation mode as a full-screen layer. The gate is the
// shared one — same key, same session as every product.

const MODEL_STORAGE_KEY = "kyouiku:v1:model";
const LANGS_STORAGE_KEY = "kyouiku:v1:langs";
// Collapsed-sidebar display mode, remembered for the
// browser session only (Tahap K1), like Chourei's draft.
const SIDEBAR_HIDDEN_KEY = "kyouiku:v1:sidebar-hidden";

function messageForErrorCode(code: unknown, _freeModel = false): string {
  if (
    typeof code === "string" &&
    Object.prototype.hasOwnProperty.call(ja.errors, code)
  ) {
    const message = ja.errors[code as ApiErrorCode];
    return code === "llm_failed" || code === "bad_output"
      ? `${message}。${ja.llmFailedFreeHint}`
      : message;
  }
  return `${ja.errors.llm_failed}。${ja.llmFailedFreeHint}`;
}

export default function KyouikuPage() {
  const session = useGateSession();
  const { askConfirm, askNotify, confirmDialog } = useConfirmDialog();
  const decksState = useDecks();
  const meter = useUsageMeter(session.ack !== null, () => {
    session.clear();
  });
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [activeSlideId, setActiveSlideId] = useState<string | null>(null);
  const [model, setModel] = useState("");
  const [langs, setLangs] = useState<LanguageCode[]>(["id"]);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [uncertainBySlide, setUncertainBySlide] = useState<
    Record<string, string[]>
  >({});
  const [paidLocked, setPaidLocked] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [qaSlideId, setQaSlideId] = useState<string | null>(null);
  const [sidebarHidden, setSidebarHidden] = useState(false);

  // The operator's model and language choices persist across
  // visits (they are preferences, not session data).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    try {
      const storedModel = window.localStorage.getItem(MODEL_STORAGE_KEY);
      if (storedModel !== null && getLlmModel(storedModel) !== undefined) {
        setModel(storedModel);
      }
      const storedLangs = window.localStorage.getItem(LANGS_STORAGE_KEY);
      if (storedLangs !== null) {
        const parsed: unknown = JSON.parse(storedLangs);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(
            (code): code is LanguageCode =>
              typeof code === "string" && isLanguageCode(code),
          );
          if (valid.length > 0) {
            setLangs(valid);
          }
        }
      }
      if (
        window.sessionStorage.getItem(SIDEBAR_HIDDEN_KEY) === "true"
      ) {
        setSidebarHidden(true);
      }
    } catch {
      // Preferences are a convenience; defaults apply.
    }
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  const handleSidebarHiddenChange = (hidden: boolean) => {
    setSidebarHidden(hidden);
    try {
      window.sessionStorage.setItem(SIDEBAR_HIDDEN_KEY, String(hidden));
    } catch {
      // Display mode still applies for this view.
    }
  };

  const handleModelChange = (modelId: string) => {
    setModel(modelId);
    setPaidLocked(false);
    try {
      window.localStorage.setItem(MODEL_STORAGE_KEY, modelId);
    } catch {
      // Preference persistence is best-effort.
    }
  };

  const handleLangsChange = (next: LanguageCode[]) => {
    setLangs(next);
    try {
      window.localStorage.setItem(LANGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Preference persistence is best-effort.
    }
  };

  if (!session.ready) {
    return <div className="flex flex-1 flex-col" />;
  }

  if (!session.ack) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <AccessGate
          initialError={session.gateError}
          onVerified={session.handleVerified}
        />
      </div>
    );
  }

  const decks = decksState.decks;
  const activeDeck =
    decks.find((deck) => deck.id === activeDeckId) ?? decks[0] ?? null;
  const activeSlide =
    activeDeck?.slides.find((slide) => slide.id === activeSlideId) ??
    activeDeck?.slides[0] ??
    null;
  const qaSlide =
    qaSlideId !== null
      ? (activeDeck?.slides.find((slide) => slide.id === qaSlideId) ??
        null)
      : null;

  const commitDeck = (next: Deck) => {
    decksState.replaceAll(
      decks.map((deck) =>
        deck.id === next.id ? { ...next, updatedAt: Date.now() } : deck,
      ),
    );
  };

  const updateSlide = (slideId: string, patch: Partial<SlideData>) => {
    if (!activeDeck) {
      return;
    }
    commitDeck({
      ...activeDeck,
      slides: activeDeck.slides.map((slide) =>
        slide.id === slideId ? { ...slide, ...patch } : slide,
      ),
    });
  };

  const handleAddDeck = () => {
    const deck = createDeck(crypto.randomUUID(), Date.now());
    decksState.replaceAll([...decks, deck]);
    setActiveDeckId(deck.id);
    setActiveSlideId(deck.slides[0]?.id ?? null);
  };

  const handleDeleteDeck = () => {
    if (!activeDeck) {
      return;
    }
    const next = decks.filter((deck) => deck.id !== activeDeck.id);
    decksState.replaceAll(next);
    setActiveDeckId(next[0]?.id ?? null);
    setActiveSlideId(next[0]?.slides[0]?.id ?? null);
  };

  const handleAddSlide = () => {
    if (!activeDeck) {
      return;
    }
    const slide = createSlide(crypto.randomUUID());
    commitDeck({ ...activeDeck, slides: [...activeDeck.slides, slide] });
    setActiveSlideId(slide.id);
  };

  const handleDeleteSlide = (slideId: string) => {
    if (!activeDeck) {
      return;
    }
    const slides = activeDeck.slides.filter((slide) => slide.id !== slideId);
    commitDeck({ ...activeDeck, slides });
    if (activeSlideId === slideId) {
      setActiveSlideId(slides[0]?.id ?? null);
    }
  };

  const handleMoveSlide = (slideId: string, direction: -1 | 1) => {
    if (!activeDeck) {
      return;
    }
    const index = activeDeck.slides.findIndex((slide) => slide.id === slideId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= activeDeck.slides.length) {
      return;
    }
    const slides = [...activeDeck.slides];
    const [moved] = slides.splice(index, 1);
    slides.splice(target, 0, moved);
    commitDeck({ ...activeDeck, slides });
  };

  // The drag-and-drop counterpart: the panel reports the
  // dragged slide and the insertion index it was dropped
  // at; reorderSlides (lib/decks) does the index maths and
  // returns the same array when the drop changes nothing.
  const handleReorderSlide = (slideId: string, insertIndex: number) => {
    if (!activeDeck) {
      return;
    }
    const index = activeDeck.slides.findIndex(
      (slide) => slide.id === slideId,
    );
    if (index < 0) {
      return;
    }
    const slides = reorderSlides(activeDeck.slides, index, insertIndex);
    if (slides !== activeDeck.slides) {
      commitDeck({ ...activeDeck, slides });
    }
  };

  const handleImageFile = async (file: File) => {
    if (!activeSlide) {
      return;
    }
    setImageError(null);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const sniffed =
      bytes.length <= MAX_IMAGE_BYTES ? sniffImage(bytes) : null;
    if (
      sniffed === null ||
      sniffed.width > MAX_IMAGE_DIMENSION ||
      sniffed.height > MAX_IMAGE_DIMENSION
    ) {
      setImageError(ja.kyouikuImageError);
      return;
    }
    updateSlide(activeSlide.id, {
      image: {
        mediaType: sniffed.mediaType,
        dataBase64: bytesToBase64(bytes),
        width: sniffed.width,
        height: sniffed.height,
      },
    });
  };

  const handleTranslate = async (withImage: boolean) => {
    if (!activeDeck || !activeSlide || model === "") {
      return;
    }
    const normalized: SlideData = activeSlide;
    setTranslating(true);
    setTranslateError(null);
    try {
      const response = await fetch("/api/translate-slide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          theme: activeDeck.theme,
          division: activeDeck.division,
          title: normalized.title,
          point: normalized.point,
          body: normalized.body,
          langs,
          model,
          ...(withImage && normalized.image
            ? {
                image: {
                  mediaType: normalized.image.mediaType,
                  dataBase64: normalized.image.dataBase64,
                },
              }
            : {}),
        }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const code =
          typeof data === "object" && data !== null
            ? (data as { error?: unknown }).error
            : undefined;
        if (code === "unauthorized") {
          session.clear();
          return;
        }
        if (code === "credits_or_quota" && getLlmModel(model)?.paid) {
          setPaidLocked(true);
        }
        setTranslateError(messageForErrorCode(code, getLlmModel(model)?.paid === false));
        return;
      }
      const payload = data as {
        results: Record<
          string,
          | { ok: true; title: string; point: string; body: string }
          | { ok: false }
        >;
        uncertain?: string[];
      };
      const results = { ...normalized.results };
      let succeeded = 0;
      for (const code of langs) {
        const result = payload.results[code];
        if (result && result.ok) {
          results[code] = {
            title: result.title,
            point: result.point ?? "",
            body: result.body,
          };
          succeeded += 1;
        }
      }
      if (succeeded === 0) {
        setTranslateError(ja.errors.bad_output);
        return;
      }
      updateSlide(activeSlide.id, {
        results,
        translatedSource: slideSource(normalized),
        translatedModel: model,
      });
      setUncertainBySlide((previous) => ({
        ...previous,
        [activeSlide.id]: payload.uncertain ?? [],
      }));
      if (succeeded < langs.length) {
        setTranslateError(ja.errors.bad_output);
      }
      meter.refreshUsage();
    } catch {
      setTranslateError(ja.errors.llm_failed);
    } finally {
      setTranslating(false);
    }
  };

  const handleExportDecks = () => {
    const now = new Date();
    const blob = new Blob([buildDecksExportJson(decks, now)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = decksExportFileName(now);
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (file: File) => {
    void file
      .text()
      .then(async (text) => {
        const result = parseDecksImport(text);
        if (!result.ok) {
          await askNotify(ja.kyouikuImportErrorMessage);
          return;
        }
        if (
          !(await askConfirm({
            message: ja.kyouikuImportConfirmMessage,
            confirmLabel: ja.importButton,
          }))
        ) {
          return;
        }
        decksState.replaceAll(result.decks);
        setActiveDeckId(result.decks[0]?.id ?? null);
        setActiveSlideId(result.decks[0]?.slides[0]?.id ?? null);
      })
      .catch(() => {
        void askNotify(ja.kyouikuImportErrorMessage);
      });
  };

  // Session delete (GC-04): the cookie, every chourei:*
  // storage key, this product's preferences, and every deck
  // in the browser database.
  const handleDeleteSession = async () => {
    try {
      await fetch("/api/logout", { method: "POST" });
    } catch {
      // The local wipe below still applies.
    }
    clearAllChoureiData(window.sessionStorage);
    clearAllChoureiData(window.localStorage);
    try {
      window.localStorage.removeItem(MODEL_STORAGE_KEY);
      window.localStorage.removeItem(LANGS_STORAGE_KEY);
      window.sessionStorage.removeItem(SIDEBAR_HIDDEN_KEY);
    } catch {
      // Nothing else to clear.
    }
    decksState.reset();
    session.clear();
    window.location.assign("/");
  };

  // GC-06, the same three layers as 朝礼: free-tier gate,
  // $1 floor on a capped key, and this session's 402 lock.
  const paidDisabled = paidModelsBlocked({
    isFreeTier: meter.usage?.account?.isFreeTier ?? null,
    limitRemaining: meter.usage?.account?.limitRemaining ?? null,
    paidLocked,
  });

  const deleteSessionButton = (
    <button
      type="button"
      onClick={() => {
        void (async () => {
          if (
            await askConfirm({
              message: ja.deleteSessionConfirmMessage,
              confirmLabel: ja.deleteSessionButton,
              danger: true,
            })
          ) {
            await handleDeleteSession();
          }
        })();
      }}
      className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-sm bg-red-700 px-3 text-xs whitespace-nowrap font-semibold text-white shadow-[0_1px_2px_rgb(89_89_89/0.12)] hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
    >
      {ja.deleteSessionButton}
    </button>
  );

  const deckPanelProps = {
    decks,
    activeDeck,
    activeSlideId: activeSlide?.id ?? null,
    onSelectDeck: (deckId: string) => {
      setActiveDeckId(deckId);
      const deck = decks.find((item) => item.id === deckId);
      setActiveSlideId(deck?.slides[0]?.id ?? null);
    },
    onAddDeck: handleAddDeck,
    onDeleteDeck: handleDeleteDeck,
    onDeckChange: (patch: Partial<Deck>) => {
      if (activeDeck) {
        commitDeck({ ...activeDeck, ...patch });
      }
    },
    onSelectSlide: setActiveSlideId,
    onAddSlide: handleAddSlide,
    onDeleteSlide: handleDeleteSlide,
    onMoveSlide: handleMoveSlide,
    onReorderSlide: handleReorderSlide,
    onExportDecks: handleExportDecks,
    onImportFile: handleImportFile,
    storageError: decksState.storageError,
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Tahap K1 shell: the old top navbar is gone. The
          sidebar is a white surface on the #F6F6F6 workspace,
          header one row (Genba wordmark, 教育 dropdown,
          collapse icon), model inline with usage below it,
          then the deck panel, delete-session anchored in the
          bottom row. Collapsed, it becomes the 68px rail. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#F6F6F6] lg:flex-row lg:overflow-hidden">
        {sidebarHidden ? (
          <div className="flex w-[68px] shrink-0 bg-white px-2 py-3 shadow-[0_0_0_1px_#ECECEC,4px_0_16px_rgb(89_89_89/0.05)] lg:min-h-0">
            <KyouikuDeckPanel
              {...deckPanelProps}
              variant="rail"
              onShowInput={() => {
                handleSidebarHiddenChange(false);
              }}
            />
          </div>
        ) : (
          <div className="flex shrink-0 flex-col gap-4 bg-white px-6 py-4 shadow-[0_0_0_1px_#ECECEC,4px_0_16px_rgb(89_89_89/0.05)] lg:min-h-0 lg:w-[clamp(320px,31vw,380px)]">
            <header className="flex items-center gap-2">
              <div
                aria-label="Genba 翻訳"
                className="flex shrink-0 items-baseline gap-1.5 leading-none font-[686] text-[#6B6B6B]"
              >
                <span
                  aria-hidden="true"
                  className="text-[20px]"
                  style={{
                    fontFamily:
                      "var(--font-google-sans), var(--font-noto-jp), sans-serif",
                  }}
                >
                  Genba
                </span>
                <span aria-hidden="true" className="text-[20px]">
                  翻訳
                </span>
              </div>
              <ProductSwitcher current="kyouiku" variant="sidebar" />
              <button
                type="button"
                onClick={() => {
                  handleSidebarHiddenChange(true);
                }}
                aria-label={ja.sidebarHideLabel}
                title={ja.sidebarHideLabel}
                className="ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-sm text-[#6B6B6B] hover:bg-[#ECECEC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <path d="M9.5 4v16" />
                </svg>
              </button>
            </header>
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="kyouiku-navbar-model"
                  className="w-[88px] shrink-0 text-[14px] font-semibold whitespace-nowrap text-[#6B6B6B]"
                >
                  {ja.llmLabel}
                </label>
                <div className="min-w-0 flex-1">
                  <ModelPicker
                    id="kyouiku-navbar-model"
                    product="kyouiku"
                    value={model}
                    onChange={handleModelChange}
                    paidDisabled={paidDisabled}
                    variant="sidebar"
                  />
                </div>
              </div>
              <div className="pl-24">
                <UsageMeter parts={meter.usageParts} variant="inline" />
              </div>
              {session.sessionWarning ? (
                <p className="text-sm font-semibold text-graphite">
                  {session.sessionWarning}
                </p>
              ) : null}
            </div>
            {!decksState.ready ? (
              <div className="flex flex-1 flex-col" />
            ) : (
              <KyouikuDeckPanel
                {...deckPanelProps}
                bottomLeft={deleteSessionButton}
              />
            )}
          </div>
        )}

        {!decksState.ready ? (
          <div className="flex flex-1 flex-col" />
        ) : activeDeck && activeSlide ? (
          <KyouikuSlideEditor
            slide={activeSlide}
            onSlideChange={(patch) => {
              updateSlide(activeSlide.id, patch);
            }}
            onImageFile={handleImageFile}
            onRemoveImage={() => {
              updateSlide(activeSlide.id, { image: null });
            }}
            imageError={imageError}
            model={model}
            langs={langs}
            onLangsChange={handleLangsChange}
            translating={translating}
            onTranslate={handleTranslate}
            translateError={translateError}
            uncertain={uncertainBySlide[activeSlide.id] ?? []}
            onPresent={() => {
              setPresenting(true);
            }}
            onQaOpen={() => {
              setQaSlideId(activeSlide.id);
            }}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center p-6">
            <p className="text-sm text-graphite">
              {ja.kyouikuNoDeckMessage}
            </p>
          </div>
        )}
      </div>

      {presenting && activeDeck && activeSlide ? (
        <KyouikuPresentation
          deck={activeDeck}
          initialSlideIndex={activeDeck.slides.findIndex(
            (slide) => slide.id === activeSlide.id,
          )}
          onClose={(slideIndex) => {
            setPresenting(false);
            const slide = activeDeck.slides[slideIndex];
            if (slide) {
              setActiveSlideId(slide.id);
            }
          }}
          onQaOpen={(slideIndex) => {
            const slide = activeDeck.slides[slideIndex];
            if (slide) {
              setQaSlideId(slide.id);
            }
          }}
        />
      ) : null}

      {qaSlide && activeDeck ? (
        <KyouikuQaPopup
          sessionActive={session.ack !== null}
          onUnauthorized={() => {
            session.clear();
          }}
          deck={activeDeck}
          slide={qaSlide}
          onClose={() => {
            setQaSlideId(null);
          }}
        />
      ) : null}

      {confirmDialog}
    </div>
  );
}
