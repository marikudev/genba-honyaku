"use client";

import { useRef, useState } from "react";

import { useConfirmDialog } from "@/components/ConfirmDialog";
import { slideStatus, type Deck } from "@/lib/decks";
import { ja } from "@/lib/i18n/ja";

// The 教育 deck panel: deck switching and deck-level
// context (KYO-01), the slide list with per-slide status
// (KYO-04), slide ordering (KYO-02), and deck export/import
// (KYO-03). All state lives on the page; this component only
// renders and reports.
export function KyouikuDeckPanel({
  decks,
  activeDeck,
  activeSlideId,
  onSelectDeck,
  onAddDeck,
  onDeleteDeck,
  onDeckChange,
  onSelectSlide,
  onAddSlide,
  onMoveSlide,
  onReorderSlide,
  onExportDecks,
  onImportFile,
  storageError,
}: {
  decks: Deck[];
  activeDeck: Deck | null;
  activeSlideId: string | null;
  onSelectDeck: (deckId: string) => void;
  onAddDeck: () => void;
  onDeleteDeck: () => void;
  onDeckChange: (patch: Partial<Deck>) => void;
  onSelectSlide: (slideId: string) => void;
  onAddSlide: () => void;
  onMoveSlide: (slideId: string, direction: -1 | 1) => void;
  onReorderSlide: (slideId: string, insertIndex: number) => void;
  onExportDecks: () => void;
  onImportFile: (file: File) => void;
  storageError: boolean;
}) {
  const { askConfirm, confirmDialog } = useConfirmDialog();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // --- Drag and drop ordering for the slide list ---------
  // The browser's HTML5 drag events do the heavy lifting;
  // the panel only tracks two pieces of state while a drag
  // is in flight:
  //   draggedSlideId — which slide is being dragged;
  //   dropInsertIndex — where it would land if dropped now,
  //     as an insertion index (0 = before the first slide,
  //     list length = after the last one).
  // The drop itself is the page's job (it owns the deck);
  // the maths of the move lives in lib/decks reorderSlides.
  const [draggedSlideId, setDraggedSlideId] = useState<string | null>(null);
  const [dropInsertIndex, setDropInsertIndex] = useState<number | null>(null);

  const endDrag = () => {
    setDraggedSlideId(null);
    setDropInsertIndex(null);
  };
  const inputClass =
    "field";
  const smallButtonClass =
    "min-h-9 rounded border border-ink px-3 text-xs font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-40";

  const statusMark = (slide: Deck["slides"][number]) => {
    switch (slideStatus(slide)) {
      case "translated":
        return { icon: "✓", label: ja.statusTranslated };
      case "stale":
        return { icon: "⚠", label: ja.statusStale };
      default:
        return { icon: "○", label: ja.untranslatedLabel };
    }
  };

  return (
    <div className="flex w-80 shrink-0 flex-col gap-4 overflow-y-auto border-r border-mist bg-paper p-4">
      <section>
        <h2 className="text-sm font-bold">{ja.kyouikuDeckListTitle}</h2>
        <div className="mt-2 flex flex-col gap-1.5">
          {decks.map((deck) => (
            <button
              key={deck.id}
              type="button"
              onClick={() => {
                onSelectDeck(deck.id);
              }}
              className={`rounded px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-ink ${
                activeDeck?.id === deck.id
                  ? "bg-ink font-semibold text-white"
                  : "border border-mist bg-white text-ink"
              }`}
            >
              {deck.title.trim() !== ""
                ? deck.title
                : ja.kyouikuUntitledSlide}
              <span className="ml-2 text-xs opacity-70">
                {deck.slides.length}
              </span>
            </button>
          ))}
          {decks.length === 0 ? (
            <p className="text-sm text-coal">{ja.kyouikuNoDeckMessage}</p>
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={onAddDeck} className={smallButtonClass}>
            {ja.kyouikuNewDeckButton}
          </button>
          <button
            type="button"
            disabled={decks.length === 0}
            onClick={onExportDecks}
            className={smallButtonClass}
          >
            {ja.kyouikuDeckExportButton}
          </button>
          <button
            type="button"
            onClick={() => {
              fileInputRef.current?.click();
            }}
            className={smallButtonClass}
          >
            {ja.kyouikuDeckImportButton}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) {
                onImportFile(file);
              }
            }}
          />
        </div>
        {storageError ? (
          <p className="mt-2 text-xs font-semibold text-red-700">
            {ja.kyouikuStorageError}
          </p>
        ) : null}
      </section>

      {activeDeck ? (
        <>
          <section className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-coal">
              {ja.kyouikuDeckTitleLabel}
              <input
                type="text"
                value={activeDeck.title}
                maxLength={100}
                onChange={(event) => {
                  onDeckChange({ title: event.target.value });
                }}
                className={inputClass}
              />
            </label>
            <label className="text-xs font-semibold text-coal">
              {ja.kyouikuDeckThemeLabel}
              <input
                type="text"
                value={activeDeck.theme}
                maxLength={100}
                onChange={(event) => {
                  onDeckChange({ theme: event.target.value });
                }}
                className={inputClass}
              />
            </label>
            <label className="text-xs font-semibold text-coal">
              {ja.divisionLabel}
              <input
                type="text"
                value={activeDeck.division}
                maxLength={50}
                onChange={(event) => {
                  onDeckChange({ division: event.target.value });
                }}
                className={inputClass}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                void (async () => {
                  if (
                    await askConfirm({
                      message: ja.kyouikuDeleteDeckConfirm,
                      confirmLabel: ja.kyouikuDeleteDeckButton,
                      danger: true,
                    })
                  ) {
                    onDeleteDeck();
                  }
                })();
              }}
              className="min-h-9 self-start rounded bg-red-600 px-3 text-xs font-bold text-white"
            >
              {ja.kyouikuDeleteDeckButton}
            </button>
          </section>

          <section>
            <h3 className="text-sm font-bold">{ja.kyouikuSlideListTitle}</h3>
            <p className="mt-0.5 text-xs text-graphite">
              {ja.kyouikuSlideDragHint}
            </p>
            <div className="mt-2 flex flex-col gap-1.5">
              {activeDeck.slides.map((slide, index) => {
                const mark = statusMark(slide);
                return (
                  <div
                    key={slide.id}
                    draggable
                    onDragStart={(event) => {
                      // dragstart: remember which slide is
                      // moving. setData is required by some
                      // browsers before a drag may begin at
                      // all; its value is never read back —
                      // the component state carries the id.
                      setDraggedSlideId(slide.id);
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", slide.id);
                    }}
                    onDragOver={(event) => {
                      // dragover fires continuously over a
                      // row. preventDefault is what allows a
                      // drop here at all. Which half of the
                      // row the pointer is in picks the
                      // insertion index: top half = before
                      // this slide, bottom half = after it.
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      const rect =
                        event.currentTarget.getBoundingClientRect();
                      const after =
                        event.clientY > rect.top + rect.height / 2;
                      setDropInsertIndex(index + (after ? 1 : 0));
                    }}
                    onDrop={(event) => {
                      // drop: hand the finished gesture to
                      // the page, which rewrites the deck's
                      // slide order.
                      event.preventDefault();
                      if (
                        draggedSlideId !== null &&
                        dropInsertIndex !== null
                      ) {
                        onReorderSlide(draggedSlideId, dropInsertIndex);
                      }
                      endDrag();
                    }}
                    onDragEnd={endDrag}
                    className={`flex items-center gap-1 rounded px-2 py-1.5 ${
                      slide.id === activeSlideId
                        ? "bg-mist"
                        : "border border-mist bg-white"
                    } ${draggedSlideId === slide.id ? "opacity-50" : ""} ${
                      dropInsertIndex === index
                        ? "shadow-[inset_0_2px_0_0_#3f3f3f]"
                        : dropInsertIndex === index + 1
                          ? "shadow-[inset_0_-2px_0_0_#3f3f3f]"
                          : ""
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="cursor-grab px-0.5 text-graphite"
                    >
                      ⋮⋮
                    </span>
                    <button
                      type="button"
                      data-slide-button={slide.id}
                      onClick={() => {
                        onSelectSlide(slide.id);
                      }}
                      onKeyDown={(event) => {
                        // The keyboard path for the same
                        // move: with a slide row focused,
                        // ArrowUp / ArrowDown swaps it with
                        // its neighbour. Focus is returned
                        // to the moved row afterwards, or a
                        // keyboard user loses their place on
                        // every single move.
                        if (
                          event.key !== "ArrowUp" &&
                          event.key !== "ArrowDown"
                        ) {
                          return;
                        }
                        event.preventDefault();
                        onMoveSlide(
                          slide.id,
                          event.key === "ArrowUp" ? -1 : 1,
                        );
                        requestAnimationFrame(() => {
                          document
                            .querySelector<HTMLElement>(
                              `[data-slide-button="${slide.id}"]`,
                            )
                            ?.focus();
                        });
                      }}
                      className="min-w-0 flex-1 cursor-grab text-left text-sm focus-visible:outline-2 focus-visible:outline-ink"
                    >
                      <span className="font-semibold">
                        {String(index + 1).padStart(2, "0")}
                      </span>{" "}
                      <span className="break-words">
                        {slide.title.trim() !== ""
                          ? slide.title
                          : ja.kyouikuUntitledSlide}
                      </span>
                      <span className="mt-0.5 block text-xs text-coal">
                        {mark.icon} {mark.label}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={onAddSlide}
              className={`${smallButtonClass} mt-2`}
            >
              {ja.kyouikuAddSlideButton}
            </button>
          </section>
        </>
      ) : null}
      {confirmDialog}
    </div>
  );
}
