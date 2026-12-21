"use client";

import { useId } from "react";

// The Chourei context controls, relocated from the old top
// navbar into the sidebar shell in Tahap C1. The contents
// themselves move as they were — model picker, usage meter,
// and the two required context fields （業種・部署 and 話題;
// translation stays disabled until both are filled, so the
// model always knows what is being discussed) — stacked in
// the order Malik locked for the sidebar: model row, usage
// row under the model field, then the two context rows,
// each label inline with its field to save space. The
// product dropdown and collapse control live in the sidebar
// header (page), and the delete-session button is exported
// separately below so the page can anchor it in the sidebar
// bottom row (Tahap C2 grouped it there, soft-destructive,
// with アップロード/ダウンロード on the right).
//
// There is no separate industry field: the division field is
// free text, its label names both halves （業種・部署）, and
// its placeholder shows the pattern to follow — industry
// and workplace first, then the division — so one input
// carries the complete context the model receives.

import { useConfirmDialog } from "@/components/ConfirmDialog";
import { ModelPicker } from "@/components/ModelPicker";
import { UsageMeter } from "@/components/UsageMeter";
import { ja } from "@/lib/i18n/ja";
import { MAX_DIVISION_LENGTH, MAX_TOPIC_LENGTH } from "@/lib/validate";

interface ContextBarProps {
  // The model choice: a controlled value owned by the page
  // (through the draft hook). "" means not chosen yet.
  model: string;
  onModelChange: (modelId: string) => void;
  // GC-06: paid options are disabled while a credit layer
  // blocks them; the page owns the state.
  paidDisabled?: boolean;
  division: string;
  topic: string;
  onDivisionChange: (value: string) => void;
  onTopicChange: (value: string) => void;
  // Expiry reminder text: shown only during the last hour of
  // the session; null hides it.
  sessionWarning?: string | null;
  // The usage meter (GC-05), shown as one small row under
  // the model field. Null hides it (usage unavailable).
  usageParts?: { label: string; amount: string; green: boolean } | null;
}

export function ContextBar({
  model,
  onModelChange,
  paidDisabled = false,
  division,
  topic,
  onDivisionChange,
  onTopicChange,
  sessionWarning,
  usageParts,
}: ContextBarProps) {
  const modelSelectId = useId();
  return (
    <div className="flex flex-col gap-4">
      {/* Model row: label inline, picker filling the rest of
          the row. */}
      <div className="flex items-center gap-2">
        <label
          htmlFor={modelSelectId}
          className="w-[88px] shrink-0 text-[14px] font-semibold whitespace-nowrap text-[#6B6B6B]"
        >
          {ja.llmLabel}
        </label>
        <div className="min-w-0 flex-1">
          <ModelPicker
            id={modelSelectId}
            value={model}
            onChange={onModelChange}
            paidDisabled={paidDisabled}
            variant="sidebar"
          />
        </div>
      </div>
      {/* Usage row, indented to sit under the model field. */}
      <UsageMeter
        parts={usageParts ?? null}
        variant="inline"
        className="pl-24"
      />
      {/* The merged context field: industry, workplace and
          division in one free-text input (max 50 characters,
          enforced with maxLength). The label names both
          halves of the field and the placeholder shows an
          example of the pattern. */}
      <label className="flex items-center gap-2 text-sm">
        <span className="w-[88px] shrink-0 text-[14px] font-semibold whitespace-nowrap text-[#6B6B6B]">
          {ja.contextDivisionLabel}
          {/* Required marker: a small red superscript
              asterisk, so the row stays compact. */}
          <sup aria-hidden="true" className="ml-0.5 font-bold text-red-600">
            *
          </sup>
        </span>
        <input
          type="text"
          aria-required="true"
          value={division}
          onChange={(event) => {
            onDivisionChange(event.target.value);
          }}
          maxLength={MAX_DIVISION_LENGTH}
          placeholder={ja.divisionPlaceholder}
          className="min-h-10 min-w-0 flex-1 rounded-[12px] bg-white px-2.5 text-[14px] text-[#6B6B6B] shadow-[0_1px_3px_rgb(89_89_89/0.10),0_0_0_1px_#D0D0D0] placeholder:text-graphite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <span className="w-[88px] shrink-0 text-[14px] font-semibold whitespace-nowrap text-[#6B6B6B]">
          {ja.topicLabel}
          <sup aria-hidden="true" className="ml-0.5 font-bold text-red-600">
            *
          </sup>
        </span>
        <input
          type="text"
          aria-required="true"
          value={topic}
          onChange={(event) => {
            onTopicChange(event.target.value);
          }}
          maxLength={MAX_TOPIC_LENGTH}
          placeholder={ja.topicPlaceholder}
          className="min-h-10 min-w-0 flex-1 rounded-[12px] bg-white px-2.5 text-[14px] text-[#6B6B6B] shadow-[0_1px_3px_rgb(89_89_89/0.10),0_0_0_1px_#D0D0D0] placeholder:text-graphite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
        />
      </label>
      {sessionWarning ? (
        <p role="status" className="text-sm font-semibold text-graphite">
          {sessionWarning}
        </p>
      ) : null}
    </div>
  );
}

// The delete-session control, with its two-step arm/confirm
// exactly as it behaved in the old navbar. Tahap C2 gave it
// the soft-destructive white-palette treatment: very light
// red surface, red-700 text, light red ring — never a solid
// red block.
export function DeleteSessionButton({
  onDeleteSession,
}: {
  onDeleteSession: () => void;
}) {
  const { askConfirm, confirmDialog } = useConfirmDialog();
  return (
    <>
      <button
        type="button"
        onClick={() => {
          void (async () => {
            if (
              await askConfirm({
                message: ja.deleteSessionConfirmMessage,
                confirmLabel: ja.deleteSessionButton,
                danger: true,
              })
            ) {
              onDeleteSession();
            }
          })();
        }}
        className="btn-compact min-h-10 shrink-0 rounded-sm bg-red-700 px-2 py-1 text-[14px] font-semibold whitespace-nowrap text-white shadow-[0_1px_2px_rgb(89_89_89/0.12)] hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
      >
        {ja.deleteSessionButton}
      </button>
      {confirmDialog}
    </>
  );
}
