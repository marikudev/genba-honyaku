"use client";

import { useId, useState } from "react";

// The context bar across the top of the main screen. It holds
// the product switcher (the current product's name with a
// dropdown of the three products), the model picker (moved
// up from the input column, so the choice stays visible in
// both display modes), the credit display right beside it,
// the two required context fields (業種・部署 and 話題 —
// translation stays disabled until both are filled, so the
// model always knows what is being discussed), and, at the
// right end, the session expiry warning and the
// delete-session button.
//
// There is no separate industry field: the division field is
// free text, its label names both halves (業種・部署), and its
// placeholder shows the pattern to follow — industry and
// workplace first, then the division — so one input carries
// the complete context the model receives.

import { ModelPicker } from "@/components/ModelPicker";
import { ProductSwitcher } from "@/components/ProductSwitcher";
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
  onDeleteSession: () => void;
  // Expiry reminder text: shown only during the last hour of
  // the session; null hides it.
  sessionWarning?: string | null;
  // The usage meter (GC-05), shown beside the model picker
  // in two small lines: the label, then the amount under it.
  // Null hides it (usage unavailable).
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
  onDeleteSession,
  sessionWarning,
  usageParts,
}: ContextBarProps) {
  const [deleteArmed, setDeleteArmed] = useState(false);
  const modelSelectId = useId();
  return (
    <div className="flex flex-wrap items-start gap-3 border-b border-mist bg-white px-3 py-2">
      {/* The product switcher opens the bar: the current
          product's name with the three products in a
          dropdown. The right margin keeps the title clear of
          the model picker beside it. */}
      <div className="mr-2">
        <ProductSwitcher current="chourei" />
      </div>
      {/* The model picker follows: it used to sit in the
          input column, where display mode hid it entirely. */}
      <div className="flex items-start gap-2">
        <label
          htmlFor={modelSelectId}
          className="pt-1.5 text-[13px] font-semibold"
        >
          {ja.llmLabel}
        </label>
        <div className="w-64">
          <ModelPicker
            id={modelSelectId}
            value={model}
            onChange={onModelChange}
            paidDisabled={paidDisabled}
          />
        </div>
      </div>
      {/* The usage meter sits beside the picker (the
          shared two-line format); the right margin keeps
          it clear of the context fields that follow. */}
      <UsageMeter parts={usageParts ?? null} className="mr-5" />
      {/* The merged context field: industry, workplace and
          division in one free-text input (max 50 characters,
          enforced with maxLength). The label names both
          halves of the field and the placeholder shows an
          example of the pattern. */}
      <label className="flex items-center gap-2 pt-0.5 text-sm">
        <span className="font-bold">
          {ja.contextDivisionLabel}
          {/* Required marker: a small red superscript
              asterisk, so the bar stays compact. */}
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
          className="min-h-9 w-52 rounded border border-graphite px-2.5 text-[13px]"
        />
      </label>
      <label className="flex items-center gap-2 pt-0.5 text-sm">
        <span className="font-bold">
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
          className="min-h-9 w-44 rounded border border-graphite px-2.5 text-[13px]"
        />
      </label>
      {sessionWarning ? (
        <p role="status" className="pt-2 text-sm font-semibold text-coal">
          {sessionWarning}
        </p>
      ) : null}
      <div className="ml-auto">
        {deleteArmed ? (
          <div className="flex items-center gap-2 text-sm">
            <span className="font-semibold text-red-700">
              {ja.deleteSessionConfirmMessage}
            </span>
            <button
              type="button"
              onClick={() => {
                setDeleteArmed(false);
                onDeleteSession();
              }}
              className="rounded bg-red-700 px-3 py-1 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
            >
              {ja.deleteConfirmButton}
            </button>
            <button
              type="button"
              onClick={() => {
                setDeleteArmed(false);
              }}
              className="rounded border border-mist px-3 py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {ja.cancelButton}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setDeleteArmed(true);
            }}
            className="min-h-9 rounded bg-red-700 px-3 py-1 text-[13px] font-semibold text-white"
          >
            {ja.deleteSessionButton}
          </button>
        )}
      </div>
    </div>
  );
}
