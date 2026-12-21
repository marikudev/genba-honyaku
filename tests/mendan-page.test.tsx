import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import MendanPage from "@/app/mendan/page";
import { storeAck } from "@/lib/cards";
import { ja } from "@/lib/i18n/ja";
import { SESSION_TEXTS } from "@/lib/session-texts";

// The 面談 page behind the shared gate: the setup phase
// (context, model, both parties' consent) and the start of a
// session with one typed turn. Speech recognition does not
// exist in jsdom, so the mic stays disabled and the typed
// path is exercised; /api/translate is stubbed with a session
// response.
describe("MendanPage", () => {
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
        if (url.includes("/api/translate")) {
          return Response.json({
            session: true,
            result: {
              ok: true,
              text: "Hasil terjemahan sesi",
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
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it("requires both consents, then runs a session turn", async () => {
    render(<MendanPage />);

    // The page title is the navbar's product switcher, in
    // the same format as the other products.
    expect(
      await screen.findByRole("button", { name: ja.mendanName }),
    ).toBeInTheDocument();

    const startButton = screen.getByRole("button", {
      name: ja.sessionStartButton,
    });
    expect(startButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText(new RegExp(ja.contextDivisionLabel)), {
      target: { value: "組立" },
    });
    fireEvent.change(screen.getByLabelText(new RegExp(ja.topicLabel)), {
      target: { value: "評価面談" },
    });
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
    // The model picker is the button combobox; the language
    // picker is a native select (also a combobox role).
    const picker = screen
      .getAllByRole("combobox")
      .find((element) => element.tagName === "BUTTON");
    if (!picker) {
      throw new Error("model picker not found");
    }
    fireEvent.click(picker);
    fireEvent.click(
      screen.getByRole("option", {
        name: /nvidia\/nemotron-3-ultra-550b-a55b:free/,
      }),
    );
    expect(startButton).not.toBeDisabled();
    fireEvent.click(startButton);

    // The active session: both mirrored columns and the end
    // button; model and language are locked (SES-04).
    expect(
      await screen.findByRole("button", { name: ja.sessionEndButton }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`${ja.sessionJapaneseLabel} → Indonesia`),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Indonesia → ${ja.sessionJapaneseLabel}`),
    ).toBeInTheDocument();

    // One typed Japanese turn lands in the left column.
    const jaInput = screen.getAllByPlaceholderText(
      ja.sessionInputPlaceholder,
    )[0];
    fireEvent.change(jaInput, {
      target: { value: "明日から工程の点検を始めます" },
    });
    fireEvent.click(
      screen.getAllByRole("button", { name: ja.translateButton })[0],
    );
    expect(
      await screen.findByText("Hasil terjemahan sesi"),
    ).toBeInTheDocument();
  });

  it("renders the sidebar shell without upload/download", async () => {
    render(<MendanPage />);
    expect(
      await screen.findByRole("button", { name: ja.mendanName }),
    ).toBeInTheDocument();
    // Context fields live in the sidebar with inline labels.
    expect(
      screen.getByLabelText(new RegExp(ja.contextDivisionLabel)),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(ja.sessionWorkerLangLabel),
    ).toBeInTheDocument();
    // Bottom row is delete-session only (Malik 2026-12-17):
    // Mendan has no upload/download function.
    expect(
      screen.getByRole("button", { name: ja.deleteSessionButton }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ja.importButton })).toBeNull();
    expect(screen.queryByRole("button", { name: ja.exportButton })).toBeNull();

    // Collapsing shows the rail with product icons in
    // 朝礼・教育・面談 order, 面談 active.
    fireEvent.click(
      screen.getByRole("button", { name: ja.sidebarHideLabel }),
    );
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/chourei",
      "/kyouiku",
      "/mendan",
    ]);
    expect(links[2]).toHaveAttribute("aria-current", "page");
    fireEvent.click(
      screen.getByRole("button", { name: ja.sidebarShowLabel }),
    );
    expect(
      screen.getByLabelText(new RegExp(ja.contextDivisionLabel)),
    ).toBeInTheDocument();
  });

  it("shows the gate without a consent record", async () => {
    window.sessionStorage.clear();
    render(<MendanPage />);
    expect(
      await screen.findByRole("button", { name: ja.homeStartButton }),
    ).toBeInTheDocument();
  });
});
