import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { KyouikuQaPopup } from "@/components/KyouikuQaPopup";
import type { Deck } from "@/lib/decks";
import { ja } from "@/lib/i18n/ja";
import { SESSION_TEXTS } from "@/lib/session-texts";

// The Kyouiku Q&A pop-up (KYO-12, KYO-13): the shared session
// core over the active slide. The setup needs no division or
// topic — the slide is the context — the picker offers the
// Kyouiku lineup only, and a turn carries the slide's
// material to the session branch.
const deck: Deck = {
  id: "deck-1",
  title: "避難訓練",
  theme: "",
  division: "",
  updatedAt: 0,
  slides: [
    {
      id: "slide-1",
      title: "避難経路",
      point: "階段を使う",
      body: "階段を使ってください",
      image: null,
      results: {},
      translatedSource: null,
      translatedModel: null,
    },
  ],
};

describe("KyouikuQaPopup", () => {
  let translateBodies: Record<string, unknown>[] = [];

  beforeEach(() => {
    translateBodies = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown, init?: { body?: string }) => {
        const url = typeof input === "string" ? input : "";
        if (url.includes("/api/usage")) {
          return Response.json({});
        }
        if (url.includes("/api/translate")) {
          if (typeof init?.body === "string") {
            translateBodies.push(
              JSON.parse(init.body) as Record<string, unknown>,
            );
          }
          return Response.json({
            session: true,
            result: {
              ok: true,
              text: "Jawaban untuk peserta",
              numberMismatch: false,
              prohibitionMissing: false,
            },
            uncertain: [],
            correctedSource: null,
            corrections: [],
            correctionUnresolved: [],
            formalDecision: false,
          });
        }
        return new Response(null, { status: 401 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("runs a session against the slide, with the material in the turn", async () => {
    const onClose = vi.fn();
    render(
      <KyouikuQaPopup
        sessionActive
        onUnauthorized={() => {}}
        deck={deck}
        slide={deck.slides[0]}
        onClose={onClose}
      />,
    );

    expect(
      await screen.findByText(ja.kyouikuQaTitle),
    ).toBeInTheDocument();
    // Material mode: no division/topic fields to fill.
    expect(screen.queryByLabelText(ja.divisionLabel)).toBeNull();
    expect(screen.queryByLabelText(ja.topicLabel)).toBeNull();

    fireEvent.click(
      screen.getByLabelText(SESSION_TEXTS.ja.agreeLabel, {
        selector: "input",
      }),
    );
    fireEvent.click(
      screen.getByLabelText(SESSION_TEXTS.id.agreeLabel, {
        selector: "input",
      }),
    );
    const picker = screen
      .getAllByRole("combobox")
      .find((element) => element.tagName === "BUTTON");
    if (!picker) {
      throw new Error("model picker not found");
    }
    fireEvent.click(picker);
    // The Kyouiku lineup, including the text-only Nemotron.
    expect(
      screen.queryByRole("option", { name: /Nemotron 3 Ultra/i }),
    ).not.toBeNull();
    fireEvent.click(
      screen.getByRole("option", {
        name: /nvidia\/nemotron-3-ultra-550b-a55b:free/,
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: ja.sessionStartButton }),
    );

    const jaInput = (
      await screen.findAllByPlaceholderText(ja.sessionInputPlaceholder)
    )[0];
    fireEvent.change(jaInput, {
      target: { value: "この経路はどこへ行きますか" },
    });
    fireEvent.click(
      screen.getAllByRole("button", { name: ja.translateButton })[0],
    );
    expect(
      await screen.findByText("Jawaban untuk peserta"),
    ).toBeInTheDocument();

    expect(translateBodies).toHaveLength(1);
    const body = translateBodies[0];
    expect(body.session).toBe(true);
    expect(body.topic).toBe("避難訓練");
    expect(body.material).toEqual({
      title: "避難経路",
      point: "階段を使う",
      body: "階段を使ってください",
    });

    // Live: the header button is セッションを終了, not 閉じる.
    fireEvent.click(
      screen.getByRole("button", { name: ja.kyouikuQaEndButton }),
    );
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: ja.kyouikuQaEndButton,
      }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: ja.kyouikuQaCloseButton }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
