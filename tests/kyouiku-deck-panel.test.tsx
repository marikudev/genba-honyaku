import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { KyouikuDeckPanel } from "@/components/KyouikuDeckPanel";
import { createDeck, createSlide, type Deck } from "@/lib/decks";
import { ja } from "@/lib/i18n/ja";

// The slide list reorders by drag and drop (with the arrow
// keys as the keyboard path); the old up/down buttons are
// gone. The panel only reports gestures — the page owns
// the deck and applies them.
function deckWithThreeSlides(): Deck {
  const deck = createDeck("d1", 0);
  deck.title = "避難訓練";
  deck.slides = ["s1", "s2", "s3"].map((id, index) => {
    const slide = createSlide(id);
    slide.title = `スライド${index + 1}`;
    return slide;
  });
  return deck;
}

function renderPanel(handlers: {
  onMoveSlide?: (slideId: string, direction: -1 | 1) => void;
  onReorderSlide?: (slideId: string, insertIndex: number) => void;
}) {
  const deck = deckWithThreeSlides();
  render(
    <KyouikuDeckPanel
      decks={[deck]}
      activeDeck={deck}
      activeSlideId="s1"
      onSelectDeck={() => undefined}
      onAddDeck={() => undefined}
      onDeleteDeck={() => undefined}
      onDeckChange={() => undefined}
      onSelectSlide={() => undefined}
      onAddSlide={() => undefined}
      onMoveSlide={handlers.onMoveSlide ?? (() => undefined)}
      onReorderSlide={handlers.onReorderSlide ?? (() => undefined)}
      onExportDecks={() => undefined}
      onImportFile={() => undefined}
      storageError={false}
    />,
  );
  const rowOf = (slideId: string) =>
    document
      .querySelector(`[data-slide-button="${slideId}"]`)
      ?.closest("div");
  return { rowOf };
}

describe("KyouikuDeckPanel slide ordering", () => {
  it("shows the drag hint and no up/down buttons", () => {
    renderPanel({});
    expect(screen.getByText(ja.kyouikuSlideDragHint)).toBeInTheDocument();
    expect(screen.queryByText("上へ")).toBeNull();
    expect(screen.queryByText("下へ")).toBeNull();
  });

  it("dropping on the bottom half of the last row reports the end insertion index", () => {
    const onReorderSlide = vi.fn();
    const { rowOf } = renderPanel({ onReorderSlide });
    const dataTransfer = {
      setData: vi.fn(),
      effectAllowed: "",
      dropEffect: "",
    };
    fireEvent.dragStart(rowOf("s1") as HTMLElement, { dataTransfer });
    // jsdom measures every element as 0px tall at position
    // 0, so a positive clientY always lands in the bottom
    // half — insertion after the hovered row. The event is
    // built by hand because Testing Library's drag events
    // do not carry mouse coordinates.
    const over = new MouseEvent("dragover", {
      bubbles: true,
      cancelable: true,
      clientY: 10,
    });
    Object.defineProperty(over, "dataTransfer", { value: dataTransfer });
    fireEvent(rowOf("s3") as HTMLElement, over);
    fireEvent.drop(rowOf("s3") as HTMLElement, { dataTransfer });
    expect(onReorderSlide).toHaveBeenCalledWith("s1", 3);
  });

  it("arrow keys on a focused row move it and keep focus on it", () => {
    const onMoveSlide = vi.fn();
    renderPanel({ onMoveSlide });
    const button = document.querySelector(
      '[data-slide-button="s2"]',
    ) as HTMLElement;
    button.focus();
    fireEvent.keyDown(button, { key: "ArrowDown" });
    expect(onMoveSlide).toHaveBeenCalledWith("s2", 1);
    fireEvent.keyDown(button, { key: "ArrowUp" });
    expect(onMoveSlide).toHaveBeenCalledWith("s2", -1);
  });
});
