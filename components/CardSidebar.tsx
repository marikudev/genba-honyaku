import {
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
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
// The full variant also carries the card utility controls
// under the save button: download, JSON upload, the panel
// count, and the input-column hide button.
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

  const insertionLine = (index: number) =>
    dropInsertIndex === index
      ? "shadow-[inset_0_2px_0_0_#3f3f3f]"
      : dropInsertIndex === index + 1
        ? "shadow-[inset_0_-2px_0_0_#3f3f3f]"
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
    return (
      <aside
        aria-label={ja.cardsTitle}
        className="flex min-h-0 w-16 shrink-0 flex-col"
      >
        {onShowInput ? (
          <button
            type="button"
            onClick={onShowInput}
            aria-label={ja.sidebarShowLabel}
            className="mb-1 flex flex-col items-center rounded-lg bg-mist px-1 py-1.5 leading-tight text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink"
          >
            <span className="text-xs font-bold">{ja.sidebarToggleLine1}</span>
            <span className="text-xs font-bold">{ja.sidebarShowLine2}</span>
          </button>
        ) : null}
        <ol className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5">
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
                  className={`flex w-full cursor-grab flex-col items-center gap-0.5 rounded px-1 py-1.5 text-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink ${
                    isActive
                      ? "bg-ink text-white"
                      : "border border-mist bg-white text-coal"
                  } ${draggedCardId === card.id ? "opacity-50" : ""} ${insertionLine(index)}`}
                >
                  <span className="font-mono">{number}</span>
                  <span aria-hidden="true">{presentation.icon}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          disabled={!canAdd}
          onClick={onSaveCard}
          aria-label={ja.saveToCardButton}
          title={ja.saveToCardButton}
          className="mt-1 min-h-9 rounded border border-ink bg-white text-base font-bold text-ink disabled:cursor-not-allowed disabled:opacity-40"
        >
          ＋
        </button>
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
      {/* View controls at the very top of the sidebar,
          directly under the input panel: hide the input
          column, and how many translation panels to show.
          The padding gives the row real breathing room
          below the input panel and above the guide line,
          and keeps the controls clear of the sidebar's
          right edge, toward the output panels. */}
      <div className="flex flex-wrap items-center gap-1.5 pt-3 pr-5 pb-4">
        <button
          type="button"
          onClick={onHideSidebar}
          aria-label={ja.sidebarHideLabel}
          className="btn-secondary"
        >
          {ja.sidebarHideLabel}
        </button>
        <label className="flex items-center gap-1.5 text-[13px]">
          <span className="font-bold">{ja.displayLabel}</span>
          <select
            aria-label={ja.displayLabel}
            value={String(panelCount)}
            onChange={(event) => {
              onPanelCountChange(
                Number(event.target.value) as PanelCount,
              );
            }}
            className="min-h-9 rounded border border-graphite px-2"
          >
            <option value="1">{ja.panelCount1}</option>
            <option value="2">{ja.panelCount2}</option>
            <option value="3">{ja.panelCount3}</option>
            <option value="4">{ja.panelCount4}</option>
          </select>
        </label>
      </div>
      {/* Guidance line above the save button: the editor
          content is saved into the cards below. */}
      <p className="pb-1.5 text-[13px] font-bold text-graphite">
        {ja.cardsGuideText}
      </p>
      <button
        type="button"
        disabled={!canSave || !canAdd}
        onClick={onSaveCard}
        className="btn-primary w-full"
      >
        {ja.saveToCardButton}
      </button>
      {!canAdd ? (
        <p className="mt-1 text-xs text-graphite">
          {ja.cardsLimitMessage}
        </p>
      ) : null}
      {cards.length === 0 ? (
        <p className="pt-2 text-[13px] text-graphite">
          {ja.cardsEmptyText}
        </p>
      ) : (
        <ol className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pt-2 pr-1">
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
                  className={`flex min-w-0 flex-1 cursor-grab items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink ${
                    isActive
                      ? "bg-ink text-white"
                      : "border border-mist bg-white text-coal"
                  } ${draggedCardId === card.id ? "opacity-50" : ""} ${insertionLine(index)}`}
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
                      className={`mt-0.5 flex items-center gap-1 text-xs ${isActive ? "text-mist" : "text-coal"}`}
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
                  className="shrink-0 self-center rounded border border-mist bg-white px-2 py-1 text-xs font-semibold text-coal focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink"
                >
                  {ja.cardEditButton}
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {/* Transfer controls under the saved cards: upload a
          JSON file, or download the set (CHO-14). */}
      <div className="flex flex-wrap gap-1.5 pt-2">
        {/* Card upload (CHO-14): JSON files only; the page
            validates, confirms, then replaces the set. */}
        <button
          type="button"
          onClick={() => {
            fileInputRef.current?.click();
          }}
          className="btn-secondary"
        >
          {ja.importButton}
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
            className="btn-secondary"
          >
            {ja.exportButton}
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
                className="absolute bottom-full left-0 z-20 mb-1 w-44 rounded border border-mist bg-white py-1 shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  className="block w-full px-3 py-1.5 text-left text-[13px] hover:bg-paper"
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
                  className="block w-full px-3 py-1.5 text-left text-[13px] hover:bg-paper"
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
      </div>
    </aside>
  );
}
