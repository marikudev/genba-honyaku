import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import KyouikuPage from "@/app/kyouiku/page";
import { storeAck } from "@/lib/cards";
import { ja } from "@/lib/i18n/ja";

// The 教育 workspace behind the shared gate. IndexedDB does
// not exist in jsdom, so the deck store runs on its in-memory
// fallback — enough to exercise the deck/slide flow end to
// end. The usage meter's fetch is stubbed to an empty account.
describe("KyouikuPage", () => {
  beforeEach(() => {
    storeAck(window.sessionStorage, {
      acknowledgedAt: "2025-06-01T00:00:00.000Z",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const url = typeof input === "string" ? input : "";
        if (url.includes("/api/usage")) {
          return Response.json({});
        }
        return new Response(null, { status: 401 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it("creates a deck and edits its first slide", async () => {
    render(<KyouikuPage />);

    expect(
      await screen.findByRole("button", { name: ja.kyouikuName }),
    ).toBeInTheDocument();
    fireEvent.click(
      await screen.findByRole("button", { name: ja.kyouikuNewDeckButton }),
    );

    // The new deck opens with one empty slide in the editor.
    const titleInput = await screen.findByLabelText(
      ja.kyouikuSlideTitleLabel,
    );
    fireEvent.change(titleInput, { target: { value: "避難訓練の流れ" } });
    expect(
      await screen.findByRole("button", {
        name: new RegExp("避難訓練の流れ"),
      }),
    ).toBeInTheDocument();

    // Deck-level context fields are present (KYO-01).
    expect(screen.getByLabelText(ja.kyouikuDeckTitleLabel)).toBeInTheDocument();
    expect(screen.getByLabelText(ja.kyouikuDeckThemeLabel)).toBeInTheDocument();

    // The 教育 model picker offers the 教育 lineup,
    // including the text-only Nemotron.
    fireEvent.click(screen.getByRole("combobox"));
    const options = screen.getAllByRole("option");
    const optionTexts = options.map((option) => option.textContent ?? "");
    expect(optionTexts.join(" ")).toContain("Nemotron");
    expect(optionTexts.join(" ")).toContain("Particle");

    // Choosing the text-only model shows its notice up front:
    // it translates text only and never analyses images (this
    // fresh slide has no image yet).
    const nemotronOption = options.find((option) =>
      (option.textContent ?? "").includes("Nemotron"),
    );
    if (!nemotronOption) {
      throw new Error("Nemotron option not found");
    }
    fireEvent.click(nemotronOption);
    expect(
      await screen.findByText(ja.kyouikuTextOnlyModelNotice),
    ).toBeInTheDocument();
  });

  it("shows the gate without a consent record", async () => {
    window.sessionStorage.clear();
    render(<KyouikuPage />);
    expect(
      await screen.findByRole("button", { name: ja.homeStartButton }),
    ).toBeInTheDocument();
  });
});
