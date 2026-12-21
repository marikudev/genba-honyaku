"use client";

import { useEffect, useState } from "react";

import { useConfirmDialog } from "@/components/ConfirmDialog";
import { MAX_CARD_TITLE_LENGTH } from "@/lib/cards";
import { ja } from "@/lib/i18n/ja";

// One saved card's edit dialog, opened from the card's own
// 編集 button in the list. It does exactly two things: rename
// the card (the title is required, max 20 characters) and
// delete the card, the delete sitting behind the shared
// confirmation dialog. The card's content is not edited
// here — content changes happen by loading the card into
// the editor. This component is only mounted while open, so
// its state starts fresh on every open.
interface CardEditDialogProps {
  defaultTitle: string;
  onSave: (title: string) => void;
  onDelete: () => void;
  onClose: () => void;
}

export function CardEditDialog({
  defaultTitle,
  onSave,
  onDelete,
  onClose,
}: CardEditDialogProps) {
  const [title, setTitle] = useState(defaultTitle);
  const { askConfirm, confirmDialog } = useConfirmDialog();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  // No save without a title (whitespace alone does not
  // count): with a whole list of cards, an untitled card is
  // too hard to tell apart from the others.
  const titleMissing = title.trim() === "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgb(89_89_89/0.35)] p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ja.cardEditDialogTitle}
        className="w-full max-w-md rounded-2xl bg-white p-4 text-[#6B6B6B] shadow-[0_8px_24px_rgb(89_89_89/0.12),0_0_0_1px_#ECECEC]"
      >
        <h2 className="text-base font-semibold">
          {ja.cardEditDialogTitle}
        </h2>

        <label className="mt-4 flex flex-col gap-1 text-sm">
          {ja.titleLabel}
          <input
            type="text"
            value={title}
            autoFocus
            onChange={(event) => {
              setTitle(event.target.value);
            }}
            maxLength={MAX_CARD_TITLE_LENGTH}
            className="field"
          />
        </label>

        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void (async () => {
                if (
                  await askConfirm({
                    message: ja.cardDeleteConfirmMessage,
                    confirmLabel: ja.cardDeleteButton,
                    danger: true,
                  })
                ) {
                  onDelete();
                }
              })();
            }}
            className="inline-flex min-h-10 items-center justify-center rounded-full bg-red-50 px-[18px] text-sm font-semibold text-red-700 shadow-[0_0_0_1px_#FECACA] hover:bg-red-100"
          >
            {ja.cardDeleteButton}
          </button>
          <span className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary"
          >
            {ja.cancelButton}
          </button>
          <button
            type="button"
            disabled={titleMissing}
            onClick={() => {
              onSave(title);
            }}
            className="btn-primary"
          >
            {ja.saveConfirmButton}
          </button>
        </div>
      </div>
      {confirmDialog}
    </div>
  );
}
