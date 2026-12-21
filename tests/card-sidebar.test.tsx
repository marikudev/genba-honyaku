import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CardSidebar } from "@/components/CardSidebar";
import type { CardData } from "@/lib/cards";
import { ja } from "@/lib/i18n/ja";

const source = { text: "本日はテストです", division: "組立課", topic: "不具合" };

const savedCard: CardData = {
  ...source,
  id: "card-saved",
  title: "朝礼1",
  results: {},
  translatedSource: null,
};

const translatedCard: CardData = {
  ...source,
  id: "card-translated",
  title: "二枚目",
  results: { id: "Hari ini adalah tes" },
  translatedSource: { ...source },
};

const blankCard: CardData = {
  id: "card-blank",
  text: "",
  division: "",
  topic: "",
  title: "",
  results: {},
  translatedSource: null,
};

function renderSidebar(
  cards: CardData[],
  overrides: Partial<React.ComponentProps<typeof CardSidebar>> = {},
) {
  return render(
    <CardSidebar
      cards={cards}
      activeCardId={null}
      onLoadCard={() => undefined}
      onReorderCard={() => undefined}
      onMoveCard={() => undefined}
      onSaveCard={() => undefined}
      canSave
      canAdd
      onEditCard={() => undefined}
      onExportJson={() => undefined}
      onExportPdf={() => undefined}
      onImportFile={() => undefined}
      panelCount={2}
      onPanelCountChange={() => undefined}
      onHideSidebar={() => undefined}
      {...overrides}
    />,
  );
}

describe("CardSidebar", () => {
  it("shows each status as icon plus text, never colour alone", () => {
    renderSidebar([
      blankCard,
      savedCard,
      translatedCard,
      { ...translatedCard, id: "card-stale", title: "古いカード", text: "編集された文" },
    ]);

    // The status line renders icon + label in one element.
    expect(screen.getByText(new RegExp(ja.statusEmpty))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(ja.statusSaved))).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(ja.statusTranslated)),
    ).toBeInTheDocument();
    expect(screen.getByText(new RegExp(ja.statusStale))).toBeInTheDocument();
    expect(screen.getByText("朝礼1")).toBeInTheDocument();
    expect(screen.getByText(ja.cardUntitled)).toBeInTheDocument();
  });

  it("a stored translated card keeps its check mark even as the active card", () => {
    // The badge describes what is stored on the card;
    // nothing about the editor can change it.
    renderSidebar([translatedCard], { activeCardId: translatedCard.id });
    expect(
      screen.getByText(new RegExp(ja.statusTranslated)),
    ).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(ja.statusStale))).toBeNull();
  });

  it("loads a card on click, by id", () => {
    const onLoadCard = vi.fn();
    renderSidebar([savedCard], { onLoadCard });
    // The row's load button (its name starts with the row
    // number) — not the card's 編集 button beside it.
    fireEvent.click(screen.getByRole("button", { name: /01朝礼1/ }));
    expect(onLoadCard).toHaveBeenCalledWith(savedCard.id);
  });

  it("an empty list shows the empty state and the save button saves", () => {
    const onSaveCard = vi.fn();
    renderSidebar([], { onSaveCard });
    expect(screen.getByText(ja.cardsEmptyText)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: ja.saveToCardButton }),
    );
    expect(onSaveCard).toHaveBeenCalledTimes(1);
  });

  it("at the cap the save button is disabled and the limit is explained", () => {
    renderSidebar([savedCard], { canAdd: false });
    expect(
      screen.getByRole("button", { name: ja.saveToCardButton }),
    ).toBeDisabled();
    expect(screen.getByText(ja.cardsLimitMessage)).toBeInTheDocument();
  });

  it("with nothing saveable in the editor the save button is disabled", () => {
    renderSidebar([savedCard], { canSave: false });
    expect(
      screen.getByRole("button", { name: ja.saveToCardButton }),
    ).toBeDisabled();
  });

  it("each card's edit button reports that card's id", () => {
    const onEditCard = vi.fn();
    renderSidebar([savedCard, translatedCard], { onEditCard });
    fireEvent.click(
      screen.getByRole("button", {
        name: `${ja.cardEditButton} 二枚目`,
      }),
    );
    expect(onEditCard).toHaveBeenCalledWith(translatedCard.id);
  });

  it("the utility controls under the save button fire their handlers", () => {
    const onExportJson = vi.fn();
    const onPanelCountChange = vi.fn();
    const onHideSidebar = vi.fn();
    renderSidebar([savedCard], {
      onExportJson,
      onPanelCountChange,
      onHideSidebar,
    });
    fireEvent.click(screen.getByRole("button", { name: ja.exportButton }));
    fireEvent.click(
      screen.getByRole("menuitem", { name: ja.exportJsonLabel }),
    );
    expect(onExportJson).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText(ja.displayLabel), {
      target: { value: "4" },
    });
    expect(onPanelCountChange).toHaveBeenCalledWith(4);
    fireEvent.click(
      screen.getByRole("button", { name: ja.sidebarHideLabel }),
    );
    expect(onHideSidebar).toHaveBeenCalledTimes(1);
  });

  it("showHideControl=false leaves collapsing to the sidebar header", () => {
    renderSidebar([savedCard], { showHideControl: false });
    expect(
      screen.queryByRole("button", { name: ja.sidebarHideLabel }),
    ).toBeNull();
    // The panel-count control beside it stays.
    expect(screen.getByLabelText(ja.displayLabel)).toBeInTheDocument();
  });

  it("the bottom row carries bottomLeft and the shortened upload label", () => {
    renderSidebar([savedCard], {
      showHideControl: false,
      bottomLeft: <button type="button">{ja.deleteSessionButton}</button>,
    });
    expect(
      screen.getByRole("button", { name: ja.deleteSessionButton }),
    ).toBeInTheDocument();
    // Malik 2026-12-17: JSONをアップロード shortened to
    // アップロード so the bottom row stays one line.
    expect(ja.importButton).toBe("アップロード");
    expect(
      screen.getByRole("button", { name: "アップロード" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: ja.exportButton }),
    ).toBeInTheDocument();
    // The old guide line row is gone (reference layout).
    expect(screen.queryByText(ja.cardsGuideText)).toBeNull();
  });

  it("the rail shows product icons in 朝礼・教育・面談 order and expands", () => {
    const onShowInput = vi.fn();
    renderSidebar([savedCard], { variant: "rail", onShowInput });
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/chourei",
      "/kyouiku",
      "/mendan",
    ]);
    expect(links.map((link) => link.getAttribute("aria-label"))).toEqual([
      ja.appTitle,
      ja.kyouikuName,
      ja.mendanName,
    ]);
    expect(links[0]).toHaveAttribute("aria-current", "page");
    fireEvent.click(
      screen.getByRole("button", { name: ja.sidebarShowLabel }),
    );
    expect(onShowInput).toHaveBeenCalledTimes(1);
    // Card numbers and the save button stay on the rail.
    expect(screen.getByRole("button", { name: /01/ })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: ja.saveToCardButton }),
    ).toBeInTheDocument();
  });

  it("dropping on the bottom half of a row reports the insertion index after it", () => {
    const onReorderCard = vi.fn();
    const third: CardData = { ...savedCard, id: "card-third", title: "三枚目" };
    renderSidebar([savedCard, translatedCard, third], { onReorderCard });
    const rowOf = (cardId: string) =>
      document
        .querySelector(`[data-card-button="${cardId}"]`)
        ?.closest("li");
    const dataTransfer = {
      setData: vi.fn(),
      effectAllowed: "",
      dropEffect: "",
    };
    fireEvent.dragStart(rowOf(savedCard.id) as HTMLElement, { dataTransfer });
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
    fireEvent(rowOf(third.id) as HTMLElement, over);
    fireEvent.drop(rowOf(third.id) as HTMLElement, { dataTransfer });
    expect(onReorderCard).toHaveBeenCalledWith(savedCard.id, 3);
  });

  it("arrow keys on a focused row move the card and keep focus on it", () => {
    const onMoveCard = vi.fn();
    renderSidebar([savedCard, translatedCard], { onMoveCard });
    const button = document.querySelector(
      `[data-card-button="${savedCard.id}"]`,
    ) as HTMLElement;
    button.focus();
    fireEvent.keyDown(button, { key: "ArrowDown" });
    expect(onMoveCard).toHaveBeenCalledWith(savedCard.id, 1);
    fireEvent.keyDown(button, { key: "ArrowUp" });
    expect(onMoveCard).toHaveBeenCalledWith(savedCard.id, -1);
  });
});
