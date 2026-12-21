"use client";

import { useEffect, useRef, useState } from "react";

import { ja } from "@/lib/i18n/ja";
import { browserSpeechRecognition } from "@/lib/speech-recognition";
import { validateSourceText } from "@/lib/validate";

// Japanese source input, at most 300 characters counted per code
// point, never truncated automatically. The input is a chat-style
// composer: one rounded box holding the text area and, in a row
// inside the box, the voice-input button, the character counter,
// and the translate button — the shape operators already know
// from chat apps. The text area grows with its content up to a
// cap and then scrolls. The translate button is disabled while
// the input is empty, over the limit, or contains control
// characters; while a translation runs it shows the translating
// label and a cancel button appears beside it (PRD section 6).
// The card actions (save, download, upload, panel count, hide)
// live in the card sidebar below this panel.
//
// Voice input reuses the conversation sessions' speech
// provider (the browser's built-in recognition): dictation
// appends to whatever text is already in the box — interim
// hypotheses are shown live and replaced as finals arrive, the
// same interim/final split the provider guarantees. Errors are
// reported with the specific cause, like the sessions do.
interface InputPanelProps {
  text: string;
  onTextChange: (value: string) => void;
  onTranslate: () => void;
  translating?: boolean;
  onCancel?: () => void;
  // when every visible language already has a result for the
  // current input, the page passes the 翻訳済み label and disables the
  // button so no second request can be sent for the same input.
  translateLabel?: string;
  translateDisabled?: boolean;
}

// The specific cause of a recognition failure, with its fix —
// the same mapping the conversation sessions show (a single
// generic message made failures impossible to act on). An
// intentional stop reports "aborted" and stays silent.
function voiceErrorMessage(code: string): string | null {
  switch (code) {
    case "aborted":
      return null;
    case "not-allowed":
      return ja.sessionAsrErrorNotAllowed;
    case "service-not-allowed":
      return ja.sessionAsrErrorServiceNotAllowed;
    case "network":
      return ja.sessionAsrErrorNetwork;
    case "audio-capture":
      return ja.sessionAsrErrorNoMic;
    case "no-speech":
      return ja.sessionAsrErrorNoSpeech;
    default:
      return ja.voiceErrorGeneric;
  }
}

export function InputPanel({
  text,
  onTextChange,
  onTranslate,
  translating = false,
  onCancel,
  translateLabel,
  translateDisabled = false,
}: InputPanelProps) {
  const validation = validateSourceText(text);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // --- Voice input ---------------------------------------------------
  // The text that was in the box when dictation started, and the
  // finals this dictation has produced so far: every update is
  // base + finals (+ the live interim tail), so dictation appends
  // instead of replacing what the operator already typed.
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const dictationBaseRef = useRef("");
  const dictationFinalsRef = useRef("");
  const voiceSupported = browserSpeechRecognition.supported();

  // Leaving the screen stops any dictation in progress.
  useEffect(() => {
    return () => {
      browserSpeechRecognition.stop();
    };
  }, []);

  const toggleVoice = () => {
    if (listening) {
      // The provider's stop() detaches its end callback, so the
      // listening state is cleared here directly.
      browserSpeechRecognition.stop();
      setListening(false);
      return;
    }
    setVoiceError(null);
    dictationBaseRef.current = text;
    dictationFinalsRef.current = "";
    setListening(true);
    browserSpeechRecognition.start("ja-JP", {
      onInterim: (interim) => {
        onTextChange(
          dictationBaseRef.current + dictationFinalsRef.current + interim,
        );
      },
      onFinal: (finals) => {
        dictationFinalsRef.current = finals;
        onTextChange(dictationBaseRef.current + finals);
      },
      onError: (code) => {
        setVoiceError(voiceErrorMessage(code));
      },
      onEnd: () => {
        setListening(false);
      },
    });
  };

  // --- Composer auto-grow --------------------------------------------
  // The box grows with its content like a chat composer: reset
  // to auto, then take the content height, capped so a long
  // announcement scrolls inside the box instead of pushing the
  // panels off the screen.
  useEffect(() => {
    const el = textareaRef.current;
    if (el === null) {
      return;
    }
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  return (
    <section className="flex flex-col gap-1.5">
      {/* The composer box: rounded, one soft ring around text
          and actions together; the ring deepens to #6B6B6B
          while the box has focus, like a chat input. The field's name lives on
          the text area itself (aria-label) — no visible label
          row above the box. */}
      <div className="rounded-3xl bg-white shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#E1E1E1] transition-shadow focus-within:shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_2px_#6B6B6B]">
        <textarea
          ref={textareaRef}
          id="source-text"
          aria-label={ja.sourceLabel}
          value={text}
          onChange={(event) => {
            onTextChange(event.target.value);
          }}
          rows={3}
          placeholder={ja.inputPlaceholder}
          className="max-h-[220px] w-full resize-none bg-transparent px-3.5 pt-2.5 text-[15px] leading-relaxed text-[#6B6B6B] outline-none placeholder:text-graphite"
        />
        <div className="flex items-center gap-2 px-2 pb-2">
          {voiceSupported ? (
            <button
              type="button"
              onClick={toggleVoice}
              aria-pressed={listening}
              aria-label={ja.voiceInputLabel}
              title={ja.voiceInputLabel}
              className={
                listening
                  ? "flex h-10 w-10 items-center justify-center rounded-full bg-[#ECECEC] text-[#6B6B6B] shadow-[0_0_0_1px_#E1E1E1]"
                  : "flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
              }
            >
              {/* Microphone glyph. */}
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="9" y="2" width="6" height="12" rx="3" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <path d="M12 19v3" />
              </svg>
            </button>
          ) : null}
          {listening ? (
            <span role="status" className="flex items-center gap-1.5 text-xs font-semibold text-graphite">
              <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-red-600" />
              {ja.voiceListeningLabel}
            </span>
          ) : null}
          <span className="ml-auto flex items-center gap-2">
            {translating && onCancel ? (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex min-h-10 items-center justify-center rounded-full bg-white px-3 text-sm font-semibold text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
              >
                {ja.cancelButton}
              </button>
            ) : null}
            <button
              type="button"
              disabled={!validation.isValid || translating || translateDisabled}
              onClick={onTranslate}
              className="inline-flex min-h-10 items-center justify-center rounded-full bg-[#ECECEC] px-5 text-sm font-semibold text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.08),0_0_0_1px_#E1E1E1] transition hover:shadow-[0_2px_6px_rgb(89_89_89/0.14),0_0_0_1px_#D0D0D0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {translating
                ? ja.translatingLabel
                : (translateLabel ?? ja.translateButton)}
            </button>
          </span>
        </div>
      </div>
      {voiceError ? (
        <p role="alert" className="px-1 text-xs font-semibold text-red-700">
          {voiceError}
        </p>
      ) : null}
{/* The privacy caution lives in the gate consent and in
          the free-model warning strip; it is not repeated here. */}
    </section>
  );
}
