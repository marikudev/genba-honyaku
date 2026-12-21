import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import MendanPage from "@/app/mendan/page";
import { storeAck } from "@/lib/cards";
import { ja } from "@/lib/i18n/ja";
import { SESSION_TEXTS } from "@/lib/session-texts";

// The voice path of a Mendan session, driven by a fake Web
// Speech recognition object: press the mic, interim text
// shows as provisional, the final result fills the input
// preview, and 翻訳 sends it. This exercises the whole chain
// (button → provider → state → translation) that a real
// browser runs with a real microphone.
class FakeRecognition {
  lang = "";
  interimResults = false;
  continuous = true;
  maxAlternatives = 0;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;

  start() {}
  stop() {}
  abort() {}

  emitResult(transcript: string, isFinal: boolean) {
    const result = Object.assign([{ transcript }], { isFinal });
    this.onresult?.({
      resultIndex: 0,
      results: Object.assign([result], { length: 1 }),
    });
  }

  emitError(error: string) {
    this.onerror?.({ error });
  }

  emitEnd() {
    this.onend?.();
  }
}

let recognition: FakeRecognition | null = null;

describe("MendanPage voice input", () => {
  beforeEach(() => {
    recognition = null;
    const ctor = class extends FakeRecognition {
      constructor() {
        super();
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        recognition = this;
      }
    };
    vi.stubGlobal("webkitSpeechRecognition", ctor);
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
              text: "Hasil terjemahan suara",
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

  it("fills the preview from recognition and translates the final text", async () => {
    render(<MendanPage />);
    fireEvent.change(
      await screen.findByLabelText(new RegExp(ja.contextDivisionLabel)),
      { target: { value: "組立" } },
    );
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
    const picker = screen
      .getAllByRole("combobox")
      .find((element) => element.tagName === "BUTTON");
    if (!picker) {
      throw new Error("model picker not found");
    }
    fireEvent.click(picker);
    fireEvent.click(
      screen.getByRole("option", { name: /nvidia\/nemotron-3-ultra-550b-a55b:free/ }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: ja.sessionStartButton }),
    );

    // The Japanese side's mic starts recognition in ja-JP.
    const micButtons = await screen.findAllByRole("button", {
      name: new RegExp(ja.sessionMicLabel),
    });
    fireEvent.click(micButtons[0]);
    expect(recognition?.lang).toBe("ja-JP");

    // Interim text is provisional only.
    act(() => {
      recognition?.emitResult("あしたの", false);
    });
    // The listening label shows in the status line and on
    // the mic button itself.
    expect(
      screen.getAllByText(new RegExp(ja.sessionListeningLabel)).length,
    ).toBeGreaterThanOrEqual(1);
    const jaInput = screen.getAllByPlaceholderText(
      ja.sessionInputPlaceholder,
    )[0] as HTMLTextAreaElement;
    expect(jaInput.value).toBe("");

    // The final result fills the preview; recognition ends.
    act(() => {
      recognition?.emitResult("明日の点検を始めます", true);
      recognition?.emitEnd();
    });
    expect(jaInput.value).toBe("明日の点検を始めます");

    fireEvent.click(
      screen.getAllByRole("button", { name: ja.translateButton })[0],
    );
    expect(
      await screen.findByText("Hasil terjemahan suara"),
    ).toBeInTheDocument();
  });

  it("still starts the session when the microphone prompt is refused, with guidance", async () => {
    Object.defineProperty(window.navigator, "mediaDevices", {
      value: {
        getUserMedia: vi.fn(async () => {
          throw new DOMException("refused", "NotAllowedError");
        }),
      },
      configurable: true,
    });
    try {
      render(<MendanPage />);
      fireEvent.change(
        await screen.findByLabelText(new RegExp(ja.contextDivisionLabel)),
        { target: { value: "組立" } },
      );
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
      fireEvent.click(
        screen.getByRole("button", { name: ja.sessionStartButton }),
      );
      // The session opens anyway (typed turns still work) and
      // the strip carries the permission guidance.
      expect(
        await screen.findByRole("button", {
          name: ja.sessionEndButton,
        }),
      ).toBeInTheDocument();
      expect(
        await screen.findByText(ja.sessionAsrErrorNotAllowed),
      ).toBeInTheDocument();
    } finally {
      Reflect.deleteProperty(window.navigator, "mediaDevices");
    }
  });

  it("shows the specific cause when recognition fails", async () => {
    render(<MendanPage />);
    fireEvent.change(
      await screen.findByLabelText(new RegExp(ja.contextDivisionLabel)),
      { target: { value: "組立" } },
    );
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
    const picker = screen
      .getAllByRole("combobox")
      .find((element) => element.tagName === "BUTTON");
    if (!picker) {
      throw new Error("model picker not found");
    }
    fireEvent.click(picker);
    fireEvent.click(
      screen.getByRole("option", { name: /nvidia\/nemotron-3-ultra-550b-a55b:free/ }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: ja.sessionStartButton }),
    );

    const micButtons = await screen.findAllByRole("button", {
      name: new RegExp(ja.sessionMicLabel),
    });
    fireEvent.click(micButtons[0]);
    act(() => {
      recognition?.emitError("not-allowed");
      recognition?.emitEnd();
    });
    expect(
      await screen.findByText(ja.sessionAsrErrorNotAllowed),
    ).toBeInTheDocument();
  });
});
