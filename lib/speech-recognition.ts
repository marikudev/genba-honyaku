// Speech recognition behind a provider abstraction (PRD
// SES-13), the same pattern as the LLM client: the session UI
// talks to this interface only, and the default provider is
// the browser's built-in recognition — in Microsoft Edge that
// is the Web Speech API, which processes audio in Microsoft's
// cloud (the fact the consent notice states, SES-01). No API
// key and no cost. Future providers (a free-tier cloud speech
// service, on-device Whisper) can replace this one without
// touching the UI.
//
// Only FINAL results are ever handed to the caller as final:
// interim hypotheses are reported separately and are never
// translated or read aloud (SES-09).

export interface RecognitionHandlers {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (code: string) => void;
  onEnd: () => void;
}

export interface SpeechRecognitionProvider {
  supported: () => boolean;
  start: (lang: string, handlers: RecognitionHandlers) => void;
  stop: () => void;
}

// The slice of the Web Speech API this provider uses, typed
// structurally: the vendor-prefixed constructor is not in the
// standard DOM lib on every toolchain.
interface RecognitionResultItem {
  isFinal: boolean;
  0: { transcript: string };
  length: number;
}

interface RecognitionEventLike {
  resultIndex: number;
  results: { length: number; [index: number]: RecognitionResultItem };
}

interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type RecognitionConstructor = new () => RecognitionLike;

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const scope = window as unknown as Record<string, unknown>;
  const ctor =
    scope["SpeechRecognition"] ?? scope["webkitSpeechRecognition"];
  return typeof ctor === "function"
    ? (ctor as RecognitionConstructor)
    : null;
}

class BrowserSpeechRecognition implements SpeechRecognitionProvider {
  #active: RecognitionLike | null = null;
  #finalText = "";

  supported(): boolean {
    return recognitionConstructor() !== null;
  }

  start(lang: string, handlers: RecognitionHandlers): void {
    const Ctor = recognitionConstructor();
    if (Ctor === null) {
      handlers.onError("unsupported");
      handlers.onEnd();
      return;
    }
    this.stop();
    const recognition = new Ctor();
    this.#active = recognition;
    this.#finalText = "";
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) {
          this.#finalText += transcript;
        } else {
          interim += transcript;
        }
      }
      if (this.#finalText !== "") {
        handlers.onFinal(this.#finalText);
      }
      if (interim !== "") {
        handlers.onInterim(interim);
      }
    };
    recognition.onerror = (event) => {
      handlers.onError(event.error);
    };
    recognition.onend = () => {
      if (this.#active === recognition) {
        this.#active = null;
      }
      handlers.onEnd();
    };
    try {
      recognition.start();
    } catch {
      handlers.onError("start-failed");
      handlers.onEnd();
    }
  }

  stop(): void {
    if (this.#active !== null) {
      const recognition = this.#active;
      this.#active = null;
      recognition.onend = null;
      try {
        recognition.stop();
      } catch {
        // Already stopped; nothing to do.
      }
    }
  }
}

export const browserSpeechRecognition: SpeechRecognitionProvider =
  new BrowserSpeechRecognition();

export type MicrophoneAccess =
  | "granted"
  | "denied"
  | "no-device"
  | "unavailable";

// Asking for the microphone up front makes the browser show
// its own permission prompt at a moment the operator
// understands (right after the consent panels, at session
// start) instead of burying it behind the first mic press.
// The stream is permission only: every track is stopped
// immediately, nothing is recorded or kept — the fact the
// consent notice states. Once the operator has answered,
// the browser remembers the choice for this site and later
// sessions resolve without a prompt; a site the operator
// has blocked can never be re-prompted by any page, which
// is why the strip's guidance names the address-bar fix.
export async function requestMicrophoneAccess(): Promise<MicrophoneAccess> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== "function"
  ) {
    return "unavailable";
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
    });
    for (const track of stream.getTracks()) {
      track.stop();
    }
    return "granted";
  } catch (error) {
    const name =
      error !== null && typeof error === "object" && "name" in error
        ? String((error as { name: unknown }).name)
        : "";
    if (name === "NotFoundError" || name === "OverconstrainedError") {
      return "no-device";
    }
    if (name === "NotAllowedError" || name === "SecurityError") {
      return "denied";
    }
    return "unavailable";
  }
}
