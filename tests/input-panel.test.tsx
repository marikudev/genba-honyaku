import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { InputPanel } from "@/components/InputPanel";
import { ja } from "@/lib/i18n/ja";

// A minimal stand-in for the browser's SpeechRecognition,
// following the same fake the session voice tests use: the
// test drives results, errors and the end of recognition by
// hand, so the composer's dictation wiring is exercised
// without a microphone.
class FakeRecognition {
  lang = "";
  interimResults = false;
  continuous = false;
  maxAlternatives = 1;
  stopped = false;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;

  start() {}
  stop() {
    this.stopped = true;
  }
  abort() {}

  emitResult(transcript: string, isFinal: boolean) {
    const result = Object.assign([{ transcript }], {
      isFinal,
      length: 1,
    });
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

function Harness({ initial = "" }: { initial?: string }) {
  const [text, setText] = useState(initial);
  return (
    <InputPanel text={text} onTextChange={setText} onTranslate={vi.fn()} />
  );
}

describe("InputPanel composer", () => {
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
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("dictation appends to the existing text: interim shows live, the final replaces it", () => {
    render(<Harness initial="朝の" />);
    const textarea = screen.getByLabelText(ja.sourceLabel);
    fireEvent.click(
      screen.getByRole("button", { name: ja.voiceInputLabel }),
    );
    expect(recognition).not.toBeNull();
    expect(recognition?.lang).toBe("ja-JP");
    expect(
      screen.getByRole("button", { name: ja.voiceInputLabel }),
    ).toHaveAttribute("aria-pressed", "true");

    // Interim hypotheses appear as the operator speaks...
    act(() => {
      recognition?.emitResult("点検を", false);
    });
    expect(textarea).toHaveValue("朝の点検を");
    // ...and the final result takes their place, appended to
    // the text that was already in the box.
    act(() => {
      recognition?.emitResult("点検を行います", true);
    });
    expect(textarea).toHaveValue("朝の点検を行います");

    // Pressing the button again stops recognition.
    fireEvent.click(
      screen.getByRole("button", { name: ja.voiceInputLabel }),
    );
    expect(recognition?.stopped).toBe(true);
    expect(
      screen.getByRole("button", { name: ja.voiceInputLabel }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("a recognition failure names the specific cause", () => {
    render(<Harness />);
    fireEvent.click(
      screen.getByRole("button", { name: ja.voiceInputLabel }),
    );
    act(() => {
      recognition?.emitError("not-allowed");
      recognition?.emitEnd();
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      ja.sessionAsrErrorNotAllowed,
    );
    expect(
      screen.getByRole("button", { name: ja.voiceInputLabel }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("the character counter rides inside the composer, beside the translate button", () => {
    render(<Harness initial="テスト" />);
    // No visible label row above the box: the field's name
    // is the text area's aria-label only.
    expect(screen.queryByText(ja.sourceLabel)).toBeNull();
    expect(screen.getByLabelText(ja.sourceLabel)).toBeInTheDocument();
    expect(screen.getByText(`3 / 300 ${ja.charUnit}`)).toBeInTheDocument();
  });
});

describe("InputPanel without speech recognition", () => {
  it("shows no voice button when the browser has no recognition", () => {
    render(<Harness />);
    expect(
      screen.queryByRole("button", { name: ja.voiceInputLabel }),
    ).toBeNull();
  });
});
