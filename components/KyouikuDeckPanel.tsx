"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";

import { useConfirmDialog } from "@/components/ConfirmDialog";
import { slideStatus, type Deck } from "@/lib/decks";
import { ja } from "@/lib/i18n/ja";

// The 教育 deck panel: deck switching and deck-level
// context (KYO-01), the slide list with per-slide status
// (KYO-04), slide ordering (KYO-02), and deck export/import
// (KYO-03). All state lives on the page; this component only
// renders and reports.
//
// Tahap K1 moved it into the white sidebar shell: deck and
// slide rows carry their own small soft-destructive 「削除」
// button (the confirm dialogs stay), deck fields use inline
// labels, and the anchored bottom row carries the page's
// delete-session control on the left and アップロード /
// ダウンロード on the right. The rail variant is the
// collapsed display mode, mirroring the Chourei rail.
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
  onDeleteSlide,
  onMoveSlide,
  onReorderSlide,
  onExportDecks,
  onImportFile,
  storageError,
  variant = "full",
  bottomLeft,
  onShowInput,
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
  onDeleteSlide: (slideId: string) => void;
  onMoveSlide: (slideId: string, direction: -1 | 1) => void;
  onReorderSlide: (slideId: string, insertIndex: number) => void;
  onExportDecks: () => void;
  onImportFile: (file: File) => void;
  storageError: boolean;
  variant?: "full" | "rail";
  bottomLeft?: ReactNode;
  onShowInput?: () => void;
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

  const primaryButtonClass =
    "inline-flex min-h-10 items-center justify-center rounded-sm bg-[#ECECEC] px-3 text-xs font-semibold text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.08),0_0_0_1px_#E1E1E1] transition hover:shadow-[0_2px_6px_rgb(89_89_89/0.14),0_0_0_1px_#D0D0D0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B] disabled:cursor-not-allowed disabled:opacity-40";
  // Row delete is a trash icon; the confirm dialog is
  // the real safeguard.
  const rowDeleteClass =
    "inline-flex min-h-8 shrink-0 items-center justify-center rounded-sm bg-red-50 px-2.5 text-xs font-semibold text-red-700 shadow-[0_0_0_1px_#FECACA] hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]";

  const confirmDeleteDeck = () => {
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
  };

  const confirmDeleteSlide = (slideId: string) => {
    void (async () => {
      if (
        await askConfirm({
          message: ja.kyouikuDeleteSlideConfirm,
          confirmLabel: ja.kyouikuDeleteSlideButton,
          danger: true,
        })
      ) {
        onDeleteSlide(slideId);
      }
    })();
  };

  if (variant === "rail") {
    const tooltip =
      "pointer-events-none absolute top-1/2 left-full z-30 ml-2 -translate-y-1/2 rounded-full bg-[#6B6B6B] px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-white opacity-0 shadow-[0_4px_12px_rgb(89_89_89/0.18)] transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100";
    const products = [
      { name: ja.appTitle, icon: "朝", href: "/chourei", active: false },
      { name: ja.kyouikuName, icon: "教", href: "/kyouiku", active: true },
      { name: ja.mendanName, icon: "面", href: "/mendan", active: false },
    ];
    return (
      <aside
        aria-label={ja.kyouikuSlideListTitle}
        className="flex min-h-0 w-full flex-1 flex-col items-center"
      >
        <div
          aria-label="Genba 翻訳"
          className="group relative flex h-10 w-10 items-center justify-center leading-none font-[686] text-[#6B6B6B]"
        >
          {/* Project logo, same asset as the favicon. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icon.png"
            alt=""
            aria-hidden="true"
            className="h-8 w-8 rounded-lg object-contain"
          />
          <span aria-hidden="true" className={tooltip}>
            Genba 翻訳
          </span>
        </div>
        {onShowInput ? (
          <button
            type="button"
            onClick={onShowInput}
            aria-label={ja.sidebarShowLabel}
            className="group relative mt-1 flex h-10 w-10 items-center justify-center rounded-sm text-[#6B6B6B] hover:bg-[#ECECEC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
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
            <span aria-hidden="true" className={tooltip}>
              {ja.sidebarShowLabel}
            </span>
          </button>
        ) : null}
        <nav aria-label={ja.kyouikuName} className="mt-2 flex flex-col gap-1">
          {products.map((product) => (
            <Link
              key={product.href}
              href={product.href}
              aria-label={product.name}
              aria-current={product.active ? "page" : undefined}
              className={`group relative grid h-10 w-10 place-items-center rounded-sm text-sm font-semibold text-[#6B6B6B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B] ${
                product.active
                  ? "bg-[#ECECEC] shadow-[0_0_0_1px_#E1E1E1]"
                  : "bg-white hover:bg-[#F6F6F6]"
              }`}
            >
              <span aria-hidden="true">{product.icon}</span>
              <span aria-hidden="true" className={tooltip}>
                {product.name}
              </span>
            </Link>
          ))}
        </nav>
        <div aria-hidden="true" className="mx-1 my-2 h-px w-9 bg-[#ECECEC]" />
        <ol className="-mx-1 flex min-h-0 w-full flex-1 flex-col gap-1 overflow-y-auto px-1 py-1">
          {(activeDeck?.slides ?? []).map((slide, index) => {
            const mark = statusMark(slide);
            const isActive = slide.id === activeSlideId;
            const number = String(index + 1).padStart(2, "0");
            return (
              <li key={slide.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectSlide(slide.id);
                  }}
                  aria-current={isActive ? "true" : undefined}
                  aria-label={`${number} ${mark.label}${
                    slide.title ? ` ${slide.title}` : ""
                  }`}
                  title={slide.title !== "" ? slide.title : undefined}
                  className={`btn-keep-shape flex w-full flex-col items-center gap-0.5 rounded-sm px-1 py-1.5 text-xs text-[#6B6B6B] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#6B6B6B] ${
                    isActive
                      ? "bg-[#ECECEC] font-semibold shadow-[0_1px_2px_rgb(89_89_89/0.08),0_0_0_1px_#D0D0D0]"
                      : "bg-white shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6]"
                  }`}
                >
                  <span className="font-mono">{number}</span>
                  <span aria-hidden="true">{mark.icon}</span>
                </button>
              </li>
            );
          })}
        </ol>
        {confirmDialog}
      </aside>
    );
  }

  const fieldRow = (
    label: string,
    value: string,
    maxLength: number,
    onChange: (value: string) => void,
  ) => (
    <label className="flex items-center gap-2">
      <span className="w-[88px] shrink-0 text-[14px] font-semibold whitespace-nowrap text-[#6B6B6B]">
        {label}
      </span>
      <input
        type="text"
        value={value}
        maxLength={maxLength}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className="min-h-10 min-w-0 flex-1 rounded-[12px] bg-white px-2.5 text-sm text-[#6B6B6B] shadow-[0_1px_3px_rgb(89_89_89/0.10),0_0_0_1px_#D0D0D0] placeholder:text-graphite focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#6B6B6B]"
      />
    </label>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Two independent scroll areas (Malik 2026-12-18):
          the deck list scrolls on its own (capped at about
          40% of the middle area) and the deck inputs +
          slide list scroll separately below the divider,
          so neither pushes the other. */}
      <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 px-1 py-1">
        <section className="flex max-h-[42%] min-h-0 shrink flex-col">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-[#6B6B6B]">
              {ja.kyouikuDeckListTitle}
            </h2>
            <button
              type="button"
              onClick={onAddDeck}
              className={`${primaryButtonClass} ml-auto`}
            >
              {ja.kyouikuNewDeckButton}
            </button>
          </div>
          <div className="-mx-1 mt-3 flex min-h-0 flex-col gap-2 overflow-y-auto px-1 py-1">
            {decks.map((deck) => {
              const isActive = activeDeck?.id === deck.id;
              return (
                <div
                  key={deck.id}
                  className={`flex items-center gap-1 rounded-sm px-2 py-1.5 text-sm text-[#6B6B6B] ${
                    isActive
                      ? "bg-[#ECECEC] font-semibold shadow-[0_1px_2px_rgb(89_89_89/0.08),0_0_0_1px_#D0D0D0]"
                      : "bg-white shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectDeck(deck.id);
                    }}
                    aria-current={isActive ? "true" : undefined}
                    className="btn-keep-shape min-w-0 flex-1 px-0 text-left focus-visible:outline-2 focus-visible:outline-[#6B6B6B]"
                  >
                    {deck.title.trim() !== ""
                      ? deck.title
                      : ja.kyouikuUntitledSlide}
                    <span className="ml-2 text-xs text-graphite">
                      {deck.slides.length}
                    </span>
                  </button>
                  {isActive ? (
                    <button
                      type="button"
                      onClick={confirmDeleteDeck}
                      aria-label={ja.kyouikuDeleteDeckButton}
                      className={rowDeleteClass}
                    >
                      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    </button>
                  ) : null}
                </div>
              );
            })}
            {decks.length === 0 ? (
              <p className="text-sm text-graphite">
                {ja.kyouikuNoDeckMessage}
              </p>
            ) : null}
          </div>
          {storageError ? (
            <p className="mt-2 text-xs font-semibold text-red-700">
              {ja.kyouikuStorageError}
            </p>
          ) : null}
        </section>

        {activeDeck ? (
          <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto border-t-2 border-[#D0D0D0] px-1 pt-4 pb-1">
            <section className="flex flex-col gap-4">
              {fieldRow(
                ja.kyouikuDeckTitleLabel,
                activeDeck.title,
                100,
                (value) => {
                  onDeckChange({ title: value });
                },
              )}
              {fieldRow(
                ja.kyouikuDeckThemeLabel,
                activeDeck.theme,
                100,
                (value) => {
                  onDeckChange({ theme: value });
                },
              )}
              {fieldRow(
                ja.divisionLabel,
                activeDeck.division,
                50,
                (value) => {
                  onDeckChange({ division: value });
                },
              )}
            </section>

            <section>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <h3 className="text-sm font-semibold text-[#6B6B6B]">
                  {ja.kyouikuSlideListTitle}
                </h3>
                <p className="text-xs text-graphite">
                  {ja.kyouikuSlideDragHint}
                </p>
              </div>
              <div className="mt-2 flex flex-col gap-1.5">
                {activeDeck.slides.map((slide, index) => {
                  const mark = statusMark(slide);
                  const isActive = slide.id === activeSlideId;
                  return (
                    <div
                      key={slide.id}
                      draggable
                      onDragStart={(event) => {
                        setDraggedSlideId(slide.id);
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", slide.id);
                      }}
                      onDragOver={(event) => {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "move";
                        const rect =
                          event.currentTarget.getBoundingClientRect();
                        const after =
                          event.clientY > rect.top + rect.height / 2;
                        setDropInsertIndex(index + (after ? 1 : 0));
                      }}
                      onDrop={(event) => {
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
                      className={`flex items-center gap-1 rounded-sm px-2 py-1.5 text-[#6B6B6B] ${
                        isActive
                          ? "bg-[#ECECEC] shadow-[0_1px_2px_rgb(89_89_89/0.08),0_0_0_1px_#D0D0D0]"
                          : "bg-white shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6]"
                      } ${draggedSlideId === slide.id ? "opacity-50" : ""} ${
                        dropInsertIndex === index
                          ? "shadow-[inset_0_2px_0_0_#6B6B6B]"
                          : dropInsertIndex === index + 1
                            ? "shadow-[inset_0_-2px_0_0_#6B6B6B]"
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
                        aria-current={isActive ? "true" : undefined}
                        className="min-w-0 flex-1 cursor-grab text-left text-sm focus-visible:outline-2 focus-visible:outline-[#6B6B6B]"
                      >
                        <span className="font-semibold">
                          {String(index + 1).padStart(2, "0")}
                        </span>{" "}
                        <span className="break-words">
                          {slide.title.trim() !== ""
                            ? slide.title
                            : ja.kyouikuUntitledSlide}
                        </span>
                        <span className="mt-0.5 block text-xs text-graphite">
                          {mark.icon} {mark.label}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          confirmDeleteSlide(slide.id);
                        }}
                        aria-label={ja.kyouikuDeleteSlideButton}
                        className={rowDeleteClass}
                      >
                        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                      </button>
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={onAddSlide}
                className={`${primaryButtonClass} mt-2`}
              >
                {ja.kyouikuAddSlideButton}
              </button>
            </section>
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-1.5 pt-3">
        {bottomLeft}
        <div className="ml-auto flex gap-1.5">
          <button
            type="button"
            onClick={() => {
              fileInputRef.current?.click();
            }}
            aria-label={ja.importButton}
            title={ja.importButton}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4L8 8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
          </button>
          <button
            type="button"
            disabled={decks.length === 0}
            onClick={onExportDecks}
            aria-label={ja.exportButton}
            title={ja.exportButton}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true"><path d="M12 4v12m0 0 4-4m-4 4-4-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
          </button>
        </div>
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
      {confirmDialog}
    </div>
  );
}
