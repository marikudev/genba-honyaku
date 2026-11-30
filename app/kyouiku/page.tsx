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

function messageForErrorCode(code: unknown): string {
  if (
    typeof code === "string" &&
    Object.prototype.hasOwnProperty.call(ja.errors, code)
  ) {
    return ja.errors[code as ApiErrorCode];
  }
  return ja.errors.llm_failed;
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
    } catch {
      // Preferences are a convenience; defaults apply.
    }
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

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
    // Empty point rows are editor scaffolding, not content:
    // the request — and the stored source snapshot — use the
    // trimmed list, so the status derivation compares like
    // with like.
    const points = activeSlide.points
      .map((point) => point.trim())
      .filter((point) => point !== "");
    const normalized: SlideData = { ...activeSlide, points };
    if (points.length !== activeSlide.points.length) {
      updateSlide(activeSlide.id, { points });
    }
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
          body: normalized.body,
          points,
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
        setTranslateError(messageForErrorCode(code));
        return;
      }
      const payload = data as {
        results: Record<
          string,
          | { ok: true; title: string; body: string; points: string[] }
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
            body: result.body,
            points: result.points,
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
            confirmLabel: ja.kyouikuDeckImportButton,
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

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-start gap-3 border-b border-mist bg-white px-3 py-2">
        {/* The navbar follows the 朝礼 format: product
            switcher, model picker, usage meter. */}
        <div className="mr-2">
          <ProductSwitcher current="kyouiku" />
        </div>
        <div className="flex items-start gap-2">
          <label
            htmlFor="kyouiku-navbar-model"
            className="pt-1.5 text-[13px] font-semibold"
          >
            {ja.llmLabel}
          </label>
          <div className="w-64">
            <ModelPicker
              id="kyouiku-navbar-model"
              product="kyouiku"
              value={model}
              onChange={handleModelChange}
              paidDisabled={paidDisabled}
            />
          </div>
        </div>
        <UsageMeter parts={meter.usageParts} />
        {session.sessionWarning ? (
          <p className="pt-1.5 text-sm font-semibold text-coal">
            {session.sessionWarning}
          </p>
        ) : null}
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
          className="btn-danger ml-auto"
        >
          {ja.deleteSessionButton}
        </button>
      </header>

      {!decksState.ready ? (
        <div className="flex flex-1 flex-col" />
      ) : (
        <div className="flex min-h-0 flex-1">
          <KyouikuDeckPanel
            decks={decks}
            activeDeck={activeDeck}
            activeSlideId={activeSlide?.id ?? null}
            onSelectDeck={(deckId) => {
              setActiveDeckId(deckId);
              const deck = decks.find((item) => item.id === deckId);
              setActiveSlideId(deck?.slides[0]?.id ?? null);
            }}
            onAddDeck={handleAddDeck}
            onDeleteDeck={handleDeleteDeck}
            onDeckChange={(patch) => {
              if (activeDeck) {
                commitDeck({ ...activeDeck, ...patch });
              }
            }}
            onSelectSlide={setActiveSlideId}
            onAddSlide={handleAddSlide}
            onMoveSlide={handleMoveSlide}
            onReorderSlide={handleReorderSlide}
            onExportDecks={handleExportDecks}
            onImportFile={handleImportFile}
            storageError={decksState.storageError}
          />
          {activeDeck && activeSlide ? (
            <KyouikuSlideEditor
              slide={activeSlide}
              onSlideChange={(patch) => {
                updateSlide(activeSlide.id, patch);
              }}
              onDeleteSlide={() => {
                handleDeleteSlide(activeSlide.id);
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
              <p className="text-sm text-coal">{ja.kyouikuNoDeckMessage}</p>
            </div>
          )}
        </div>
      )}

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
