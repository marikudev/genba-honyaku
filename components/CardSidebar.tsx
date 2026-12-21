import Link from "next/link";
import {
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import {
  deriveCardStatus,
  type CardData,
  type CardList,
  type CardStatus,
  type PanelCount,
} from "@/lib/cards";
import { ja } from "@/lib/i18n/ja";

// The card list and its actions. Cards are a dynamic list —
// saved with the カードに保存 button, renamed or deleted from
// each card's own 編集 dialog, and reordered by dragging —
// exactly the way the 教育 slide list works, so the two
// products share one mental model. Clicking a card loads it
// into the editor without any network call. The status is
// derived from the card's own stored data and shown as an
// icon plus text, never by colour alone.
//
// Tahap C2 laid the full variant out as Malik's reference:
// one row with カードに保存 left and 翻訳パネル数 right, the
// card list filling the middle, and one anchored bottom row
// — the page's delete-session control on the left (passed
// in as bottomLeft), アップロード/ダウンロード on the right.
// White palette throughout: #ECECEC primary surfaces, white
// secondary surfaces with #ECECEC rings and soft shadows,
// #6B6B6B text; the rail variant got the same
// treatment in C4.
const STATUS_PRESENTATION: Record<CardStatus, { icon: string; label: string }> = {
  empty: { icon: "○", label: ja.statusEmpty },
  saved: { icon: "●", label: ja.statusSaved },
  translated: { icon: "✓", label: ja.statusTranslated },
  stale: { icon: "⚠", label: ja.statusStale },
};

interface CardSidebarProps {
  cards: CardList;
  activeCardId: string | null;
  onLoadCard: (cardId: string) => void;
  onReorderCard: (cardId: string, insertIndex: number) => void;
  onMoveCard: (cardId: string, direction: -1 | 1) => void;
  // Saves the current editor content as a new card at once.
  onSaveCard: () => void;
  // False while the editor holds nothing saveable (empty or
  // invalid text): the full variant's save button disables.
  canSave: boolean;
  // False at the list cap: the save button disables and the
  // full variant shows why.
  canAdd: boolean;
  // Full variant only: opens the card's edit dialog (title
  // and delete).
  onEditCard: (cardId: string) => void;
  // Card transfer (CHO-14): the handlers live on the page,
  // which owns the cards. Download is disabled while the card
  // list is empty (there is nothing to write out); upload is
  // always available and confirms before replacing the set.
  onExportJson: () => void;
  onExportPdf: () => void;
  onImportFile: (file: File) => void;
  exportDisabled?: boolean;
  // The panel-count dropdown lives under the save button —
  // the page owns the value, so loading a card can resize the
  // panel area and this dropdown follows.
  panelCount: PanelCount;
  onPanelCountChange: (count: PanelCount) => void;
  // The input-column hide button sits in the same block. The
  // way back lives at the top of the card rail (see the rail
  // variant below): hiding the column must never hide it.
  onHideSidebar: () => void;
  // Tahap C1: the Chourei sidebar header carries the
  // collapse icon, so the page hides this older in-column
  // hide button to avoid two controls for one action. The
  // default keeps the button for any other caller.
  showHideControl?: boolean;
  // Full variant only: rendered at the left of the anchored
  // bottom row, opposite アップロード/ダウンロード. The page
  // passes its delete-session control so the row stays one
  // line, as in the reference.
  bottomLeft?: ReactNode;
  // "rail": the narrow number-only strip shown while the
  // input column is hidden (display mode) — the operator
  // can still load, reorder, and save cards there.
  variant?: "full" | "rail";
  // Rail only: the way back from display mode. The hide
  // button lives inside the input column it hides, so the
  // show button sits at the top of this always-visible rail,
  // in the same two-line style the toggle always had.
  onShowInput?: () => void;
}

export function CardSidebar({
  cards,
  activeCardId,
  onLoadCard,
  onReorderCard,
  onMoveCard,
  onSaveCard,
  canSave,
  canAdd,
  onEditCard,
  onExportJson,
  onExportPdf,
  onImportFile,
  exportDisabled = false,
  panelCount,
  onPanelCountChange,
  onHideSidebar,
  showHideControl = true,
  bottomLeft,
  variant = "full",
  onShowInput,
}: CardSidebarProps) {
  const [exportOpen, setExportOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  // --- Drag and drop ordering ----------------------------
  // The same insertion-index pattern as the 教育 slide
  // list: while a drag is in flight the component tracks
  // which card is moving and the insertion index it would
  // land at (the pointer's half of the hovered row decides
  // before/after); the drop hands both to the page, and
  // lib/cards reorderCards does the index maths.
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [dropInsertIndex, setDropInsertIndex] = useState<number | null>(
    null,
  );

  const endDrag = () => {
    setDraggedCardId(null);
    setDropInsertIndex(null);
  };

  const rowDragProps = (card: CardData, index: number) => ({
    draggable: true,
    onDragStart: (event: DragEvent) => {
      setDraggedCardId(card.id);
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", card.id);
    },
    onDragOver: (event: DragEvent) => {
      // preventDefault is what allows a drop here at all.
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const rect = event.currentTarget.getBoundingClientRect();
      const after = event.clientY > rect.top + rect.height / 2;
      setDropInsertIndex(index + (after ? 1 : 0));
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      if (draggedCardId !== null && dropInsertIndex !== null) {
        onReorderCard(draggedCardId, dropInsertIndex);
      }
      endDrag();
    },
    onDragEnd: endDrag,
  });

  // Literal class strings only: Tailwind scans source text,
  // so a colour interpolated into an arbitrary value would
  // never be generated.
  const insertionLine = (index: number, sidebar = false) =>
    dropInsertIndex === index
      ? sidebar
        ? "shadow-[inset_0_2px_0_0_#6B6B6B]"
        : "shadow-[inset_0_2px_0_0_#3f3f3f]"
      : dropInsertIndex === index + 1
        ? sidebar
          ? "shadow-[inset_0_-2px_0_0_#6B6B6B]"
          : "shadow-[inset_0_-2px_0_0_#3f3f3f]"
        : "";

  // The keyboard path for the same move: with a card row
  // focused, ArrowUp / ArrowDown swaps it with its
  // neighbour, and focus follows the card to its new
  // position.
  const onRowKeyDown = (event: KeyboardEvent, card: CardData) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") {
      return;
    }
    event.preventDefault();
    onMoveCard(card.id, event.key === "ArrowUp" ? -1 : 1);
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(`[data-card-button="${card.id}"]`)
        ?.focus();
    });
  };

  if (variant === "rail") {
    // Tahap C4 collapsed rail (68px shell in the page): a
    // compact "G" wordmark, the expand control, the three
    // products as single-kanji icons in the corrected
    // 朝礼・教育・面談 order with grey pill tooltips, then
    // the card-number rail, and the save button anchored at
    // the bottom. White palette throughout; the collapsed
    // state itself is remembered in the session draft, so a
    // refresh keeps display mode and a new session starts
    // expanded.
    const tooltip =
      "pointer-events-none absolute top-1/2 left-full z-30 ml-2 -translate-y-1/2 rounded-full bg-[#6B6B6B] px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-white opacity-0 shadow-[0_4px_12px_rgb(89_89_89/0.18)] transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100";
    const products = [
      { name: ja.appTitle, icon: "朝", href: "/chourei", active: true },
      { name: ja.kyouikuName, icon: "教", href: "/kyouiku", active: false },
      { name: ja.mendanName, icon: "面", href: "/mendan", active: false },
    ];
    return (
      <aside
        aria-label={ja.cardsTitle}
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
        <nav aria-label={ja.appTitle} className="mt-2 flex flex-col gap-1">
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
          {cards.map((card, index) => {
            const presentation = STATUS_PRESENTATION[deriveCardStatus(card)];
            const isActive = card.id === activeCardId;
            const number = String(index + 1).padStart(2, "0");
            return (
              <li key={card.id} {...rowDragProps(card, index)}>
                <button
                  type="button"
                  data-card-button={card.id}
                  onClick={() => {
                    onLoadCard(card.id);
                  }}
                  onKeyDown={(event) => {
                    onRowKeyDown(event, card);
                  }}
                  aria-current={isActive ? "true" : undefined}
                  aria-label={`${number} ${presentation.label}${
                    card.title ? ` ${card.title}` : ""
                  }`}
                  title={card.title !== "" ? card.title : undefined}
                  className={`flex w-full cursor-grab flex-col items-center gap-0.5 rounded-sm px-1 py-1.5 text-xs text-[#6B6B6B] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#6B6B6B] ${
                    isActive
                      ? "bg-[#ECECEC] font-semibold shadow-[0_1px_2px_rgb(89_89_89/0.08),0_0_0_1px_#D0D0D0]"
                      : "bg-white shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6]"
                  } ${draggedCardId === card.id ? "opacity-50" : ""} ${insertionLine(index, true)}`}
                >
                  <span className="font-mono">{number}</span>
                  <span aria-hidden="true">{presentation.icon}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </aside>
    );
  }

  return (
    // No visible heading; the aside keeps the name for
    // assistive tech. This list is the only part of the
    // fixed page that scrolls.
    <aside
      aria-label={ja.cardsTitle}
      className="flex min-h-0 w-full flex-1 flex-col"
    >
      {/* One row, as in the reference: カードに保存 on the
          left, 翻訳パネル数 with its dropdown on the right.
          The old guide line is gone — the reference has no
          such row, and the save button names itself. */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={!canSave || !canAdd}
          onClick={onSaveCard}
          className="inline-flex min-h-10 items-center justify-center rounded-sm bg-[#ECECEC] px-3 text-sm font-semibold whitespace-nowrap text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.08),0_0_0_1px_#E1E1E1] transition hover:shadow-[0_2px_6px_rgb(89_89_89/0.14),0_0_0_1px_#D0D0D0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {ja.saveToCardButton}
        </button>
        <span className="ml-auto flex items-center gap-1.5">
          {showHideControl ? (
            <button
              type="button"
              onClick={onHideSidebar}
              aria-label={ja.sidebarHideLabel}
              className="inline-flex min-h-10 items-center justify-center btn-compact rounded-sm bg-white px-2 text-[14px] font-semibold whitespace-nowrap text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
            >
              {ja.sidebarHideLabel}
            </button>
          ) : null}
          <label className="flex items-center gap-1.5 text-[14px]">
            <span className="font-semibold whitespace-nowrap text-[#6B6B6B]">
              {ja.displayLabel}
            </span>
            <select
              aria-label={ja.displayLabel}
              value={String(panelCount)}
              onChange={(event) => {
                onPanelCountChange(
                  Number(event.target.value) as PanelCount,
                );
              }}
              className="min-h-10 rounded-[12px] bg-white px-2 text-[#6B6B6B] shadow-[0_1px_3px_rgb(89_89_89/0.10),0_0_0_1px_#D0D0D0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
            >
              <option value="1">{ja.panelCount1}</option>
              <option value="2">{ja.panelCount2}</option>
              <option value="3">{ja.panelCount3}</option>
              <option value="4">{ja.panelCount4}</option>
            </select>
          </label>
        </span>
      </div>
      {!canAdd ? (
        <p className="mt-1 text-xs text-graphite">
          {ja.cardsLimitMessage}
        </p>
      ) : null}
      {cards.length === 0 ? (
        <p className="flex min-h-0 flex-1 items-center justify-center px-2 text-center text-[14px] text-[#6B6B6B]">
          {ja.cardsEmptyText}
        </p>
      ) : (
        <ol className="-mx-1 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-1 pt-2 pb-1">
          {cards.map((card, index) => {
            // The status is judged from this card's OWN
            // stored fields only (lib/cards
            // deriveCardStatus) — never from what the
            // editor currently shows.
            const presentation =
              STATUS_PRESENTATION[deriveCardStatus(card)];
            const isActive = card.id === activeCardId;
            return (
              <li
                key={card.id}
                {...rowDragProps(card, index)}
                className="flex items-stretch gap-1.5"
              >
                <button
                  type="button"
                  data-card-button={card.id}
                  onClick={() => {
                    onLoadCard(card.id);
                  }}
                  onKeyDown={(event) => {
                    onRowKeyDown(event, card);
                  }}
                  aria-current={isActive ? "true" : undefined}
                  className={`flex min-w-0 flex-1 cursor-grab items-center gap-2 rounded-sm px-2 py-1.5 text-left text-[14px] text-[#6B6B6B] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#6B6B6B] ${
                    isActive
                      ? "bg-[#ECECEC] font-semibold shadow-[0_1px_2px_rgb(89_89_89/0.08),0_0_0_1px_#D0D0D0]"
                      : "bg-white shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6]"
                  } ${draggedCardId === card.id ? "opacity-50" : ""} ${insertionLine(index, true)}`}
                >
                  <span
                    aria-hidden="true"
                    className="px-0.5 text-graphite"
                  >
                    ⋮⋮
                  </span>
                  <span className="font-semibold">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      {card.title !== "" ? card.title : ja.cardUntitled}
                    </span>
                    <span
                      className="mt-0.5 flex items-center gap-1 text-xs font-normal text-graphite"
                    >
                      <span aria-hidden="true">{presentation.icon}</span>
                      <span>{presentation.label}</span>
                    </span>
                  </span>
                </button>
                {/* The card's own edit action: title and
                    delete, in the card's edit dialog. */}
                <button
                  type="button"
                  onClick={() => {
                    onEditCard(card.id);
                  }}
                  aria-label={`${ja.cardEditButton} ${card.title !== "" ? card.title : ja.cardUntitled}`}
                  className="shrink-0 self-center rounded-sm bg-white px-2 py-1 text-xs font-semibold text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#6B6B6B]"
                >
                  {ja.cardEditButton}
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {/* The anchored bottom row: the page's delete-session
          control on the left, transfer controls (CHO-14) on
          the right — one line, as in the reference. */}
      <div className="flex items-center gap-1.5 pt-2">
        {bottomLeft}
        <span className="ml-auto flex items-center gap-1.5">
        {/* Card upload (CHO-14): JSON files only; the page
            validates, confirms, then replaces the set. */}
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
        {/* Card download (CHO-14): one button, a small menu
            with the two formats — JSON (uploadable again) and
            PDF (the print sheet). The menu opens upward:
            this row sits at the bottom of the sidebar. */}
        <div className="relative">
          <button
            type="button"
            disabled={exportDisabled}
            aria-haspopup="menu"
            aria-expanded={exportOpen}
            onClick={() => {
              setExportOpen((open) => !open);
            }}
            aria-label={ja.exportButton}
            title={ja.exportButton}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true"><path d="M12 4v12m0 0 4-4m-4 4-4-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
          </button>
          {exportOpen ? (
            <>
              <button
                type="button"
                aria-hidden="true"
                tabIndex={-1}
                className="fixed inset-0 z-10 cursor-default"
                onClick={() => {
                  setExportOpen(false);
                }}
              />
              <div
                role="menu"
                className="absolute right-0 bottom-full z-20 mb-1 w-44 rounded-md bg-white py-1 text-[#6B6B6B] shadow-[0_8px_24px_rgb(89_89_89/0.12),0_0_0_1px_#ECECEC]"
              >
                <button
                  type="button"
                  role="menuitem"
                  className="block w-full px-3 py-1.5 text-left text-[14px] hover:bg-[#F6F6F6]"
                  onClick={() => {
                    setExportOpen(false);
                    onExportJson();
                  }}
                >
                  {ja.exportJsonLabel}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="block w-full px-3 py-1.5 text-left text-[14px] hover:bg-[#F6F6F6]"
                  onClick={() => {
                    setExportOpen(false);
                    onExportPdf();
                  }}
                >
                  {ja.exportPdfLabel}
                </button>
              </div>
            </>
          ) : null}
        </div>
        </span>
      </div>
    </aside>
  );
}
