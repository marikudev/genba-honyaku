import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CardsPrintSheet } from "@/components/CardsPrintSheet";
import { createEmptyCards, type CardData } from "@/lib/cards";
import { ja } from "@/lib/i18n/ja";

const card: CardData = {
  id: "card-print",
  title: "避難訓練のお知らせ",
  text: "明日10時から避難訓練を行います。",
  division: "総務",
  topic: "避難訓練",
  results: {
    en: "An evacuation drill will be held tomorrow at 10:00.",
    id: "Latihan evakuasi akan diadakan besok pukul 10:00.",
  },
  translatedSource: {
    text: "明日10時から避難訓練を行います。",
    division: "総務",
    topic: "避難訓練",
  },
};

describe("CardsPrintSheet (PDF export layout)", () => {
  it("renders each filled card with source and translations in language order", () => {
    const cards: CardData[] = [
      { ...card, id: "card-p1", title: "一枚目", text: "別の文一。", results: {} },
      { ...card, id: "card-p2", title: "二枚目", text: "別の文二。", results: {} },
      card,
    ];
    render(<CardsPrintSheet cards={cards} />);

    expect(
      screen.getByRole("heading", { name: new RegExp(ja.printSheetTitle) }),
    ).toBeInTheDocument();
    // The number is the card's own position in the list (03),
    // not a running count of printed cards; it leads the
    // card's heading, ahead of the title.
    const cardHeading = screen.getByRole("heading", {
      name: /避難訓練のお知らせ/,
    });
    expect(cardHeading.textContent).toContain("03");
    expect(screen.getByText(card.text)).toBeInTheDocument();
    expect(screen.getByText(card.results.en as string)).toBeInTheDocument();
    expect(screen.getByText(card.results.id as string)).toBeInTheDocument();
  });

  it("renders only the heading when the list is empty", () => {
    render(<CardsPrintSheet cards={createEmptyCards()} />);
    expect(
      screen.getByRole("heading", { name: new RegExp(ja.printSheetTitle) }),
    ).toBeInTheDocument();
    expect(screen.queryByText(card.title)).toBeNull();
  });
});
