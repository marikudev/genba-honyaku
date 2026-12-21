"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { ja } from "@/lib/i18n/ja";

// The app's own modal dialogs, used for every destructive
// or data-replacing confirmation and every import-error
// notice instead of the browser's built-in confirm/alert:
// they look like the rest of the app, name the action on
// the confirm button, and start focus on the safe choice
// (Cancel, or the single OK of a notice) so an accidental
// Enter never confirms. Escape and a backdrop click both
// dismiss without confirming.
export interface ConfirmRequest {
  message: string;
  confirmLabel: string;
  // Danger styles the confirm button red (deletions and
  // session endings); data imports keep the primary style.
  danger?: boolean;
}

interface ActiveRequest {
  message: string;
  confirmLabel: string;
  danger: boolean;
  // A notice has no Cancel: one OK button, and dismissing
  // it any way resolves the same.
  notice: boolean;
}

export function useConfirmDialog(): {
  askConfirm: (request: ConfirmRequest) => Promise<boolean>;
  askNotify: (message: string) => Promise<void>;
  confirmDialog: ReactNode;
} {
  const [request, setRequest] = useState<ActiveRequest | null>(null);
  const resolverRef = useRef<((ok: boolean) => void) | null>(null);
  const safeButtonRef = useRef<HTMLButtonElement | null>(null);

  const settle = (ok: boolean) => {
    resolverRef.current?.(ok);
    resolverRef.current = null;
    setRequest(null);
  };

  const askConfirm = (next: ConfirmRequest) =>
    new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setRequest({
        message: next.message,
        confirmLabel: next.confirmLabel,
        danger: next.danger ?? false,
        notice: false,
      });
    });

  const askNotify = (message: string) =>
    new Promise<void>((resolve) => {
      resolverRef.current = () => {
        resolve();
      };
      setRequest({
        message,
        confirmLabel: ja.confirmOkButton,
        danger: false,
        notice: true,
      });
    });

  useEffect(() => {
    if (request === null) {
      return;
    }
    safeButtonRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        settle(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
    // settle only reads refs and the state setter, so it is
    // stable for this effect's purpose.
  }, [request]);

  const confirmDialog =
    request === null ? null : (
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgb(89_89_89/0.35)] p-4"
        onClick={() => {
          settle(false);
        }}
      >
        <div
          role="alertdialog"
          aria-modal="true"
          aria-describedby="confirm-dialog-message"
          className="w-full max-w-md rounded-2xl bg-white p-5 text-[#6B6B6B] shadow-[0_8px_24px_rgb(89_89_89/0.12),0_0_0_1px_#ECECEC]"
          onClick={(event) => {
            event.stopPropagation();
          }}
        >
          <p
            id="confirm-dialog-message"
            className="leading-relaxed whitespace-pre-wrap"
          >
            {request.message}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            {request.notice ? null : (
              <button
                ref={safeButtonRef}
                type="button"
                onClick={() => {
                  settle(false);
                }}
                className="btn-secondary"
              >
                {ja.cancelButton}
              </button>
            )}
            <button
              ref={request.notice ? safeButtonRef : undefined}
              type="button"
              onClick={() => {
                settle(true);
              }}
              className={request.danger ? "btn-danger" : "btn-primary"}
            >
              {request.confirmLabel}
            </button>
          </div>
        </div>
      </div>
    );

  return { askConfirm, askNotify, confirmDialog };
}
