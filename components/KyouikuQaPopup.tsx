"use client";

import { useEffect, useRef, useState } from "react";

import { SessionCore } from "@/components/SessionCore";
import type { Deck, SlideData } from "@/lib/decks";
import { ja } from "@/lib/i18n/ja";

// The Q&A interpretation pop-up (KYO-12, KYO-13): the shared
// session core (part 7 of the specification) as an overlay
// on the active slide. It opens from presentation mode or
// from the slide list, mid-material or at the end; the slide
// underneath — its text and its image — is the session's
// context (KYO-11), and closing returns to that same slide
// with the presentation flow uninterrupted. The transcript
// lives only in the session core's memory and is never
// stored (SES-08).
export function KyouikuQaPopup({
  sessionActive,
  onUnauthorized,
  deck,
  slide,
  onClose,
}: {
  sessionActive: boolean;
  onUnauthorized: () => void;
  deck: Deck;
  slide: SlideData;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState<"setup" | "active">("setup");
  const endSessionRef = useRef<(() => Promise<void>) | null>(null);

  // The pop-up behaves like a dialog: focus moves into it
  // when it opens, Escape closes it, and focus returns to
  // whatever held it before (the presentation or the editor)
  // when it closes.
  useEffect(() => {
    const previouslyFocused = document.activeElement;
    panelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (previouslyFocused instanceof HTMLElement) {
        previouslyFocused.focus();
      }
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-[rgb(89_89_89/0.35)] p-4">
      <div
        ref={panelRef}
        tabIndex={-1}
        className="mx-auto my-4 w-full max-w-5xl rounded-2xl bg-paper p-4 shadow-xl outline-none"
      >
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="text-lg font-bold">{ja.kyouikuQaTitle}</h3>
          <span className="text-sm text-coal">
            {deck.title}
            {slide.title !== "" ? ` — ${slide.title}` : ""}
          </span>
          <button
            type="button"
            onClick={() => {
              if (phase === "active") {
                void endSessionRef.current?.();
              } else {
                onClose();
              }
            }}
            className="ml-auto inline-flex min-h-10 items-center justify-center rounded-full bg-red-50 px-[18px] text-sm font-semibold text-red-700 shadow-[0_0_0_1px_#FECACA] hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
          >
            {phase === "active"
              ? ja.kyouikuQaEndButton
              : ja.kyouikuQaCloseButton}
          </button>
        </div>
        <SessionCore
          onPhaseChange={setPhase}
          endSessionRef={endSessionRef}
          sessionActive={sessionActive}
          onUnauthorized={onUnauthorized}
          storagePrefix="kyouiku-qa"
          showMendanNote={false}
          product="kyouiku"
          material={{
            deckTitle: deck.title,
            title: slide.title,
            point: slide.point,
            body: slide.body,
            image: slide.image,
          }}
          intro={
            <p className="text-sm text-coal">{ja.kyouikuQaIntro}</p>
          }
        />
      </div>
    </div>
  );
}
