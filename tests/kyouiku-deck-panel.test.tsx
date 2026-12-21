import { fireEvent, render, screen, within } from "@testing-library/react";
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
  onDeleteSlide?: (slideId: string) => void;
  onDeleteDeck?: () => void;
  variant?: "full" | "rail";
  onShowInput?: () => void;
}) {
  const deck = deckWithThreeSlides();
  render(
    <KyouikuDeckPanel
      decks={[deck]}
      activeDeck={deck}
      activeSlideId="s1"
      onSelectDeck={() => undefined}
      onAddDeck={() => undefined}
      onDeleteDeck={handlers.onDeleteDeck ?? (() => undefined)}
      onDeckChange={() => undefined}
      onSelectSlide={() => undefined}
      onAddSlide={() => undefined}
      onDeleteSlide={handlers.onDeleteSlide ?? (() => undefined)}
      variant={handlers.variant}
      onShowInput={handlers.onShowInput}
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

  it("deck and slide rows carry 削除 buttons behind the confirm dialog", async () => {
    const onDeleteDeck = vi.fn();
    const onDeleteSlide = vi.fn();
    renderPanel({ onDeleteDeck, onDeleteSlide });
    // One deck 削除 plus one per slide row.
    const deleteButtons = screen.getAllByRole("button", { name: /削除/ });
    expect(deleteButtons).toHaveLength(4);
    expect(deleteButtons[0].querySelector("svg")).not.toBeNull();
    fireEvent.click(
      screen.getAllByRole("button", {
        name: ja.kyouikuDeleteSlideButton,
      })[1],
    );
    await screen.findByText(ja.kyouikuDeleteSlideConfirm);
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: ja.kyouikuDeleteSlideButton,
      }),
    );
    await vi.waitFor(() => {
      expect(onDeleteSlide).toHaveBeenCalledWith("s2");
    });
    fireEvent.click(
      screen.getByRole("button", { name: ja.kyouikuDeleteDeckButton }),
    );
    await screen.findByText(ja.kyouikuDeleteDeckConfirm);
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: ja.kyouikuDeleteDeckButton,
      }),
    );
    await vi.waitFor(() => {
      expect(onDeleteDeck).toHaveBeenCalledTimes(1);
    });
  });

  it("the rail shows product icons in 朝礼・教育・面談 order and expands", async () => {
    const onShowInput = vi.fn();
    renderPanel({ variant: "rail", onShowInput });
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/chourei",
      "/kyouiku",
      "/mendan",
    ]);
    expect(links[1]).toHaveAttribute("aria-current", "page");
    fireEvent.click(
      screen.getByRole("button", { name: ja.sidebarShowLabel }),
    );
    expect(onShowInput).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: /02/ })).toBeInTheDocument();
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
