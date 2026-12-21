"use client";

import { useEffect, useRef, useState } from "react";

import { ja } from "@/lib/i18n/ja";
import {
  LLM_MODELS,
  getLlmModel,
  modelsForProduct,
  type LlmModelOption,
  type ProductId,
} from "@/lib/models";

// Rich model picker: an OpenRouter-style list — each
// model shows its provider's logo, a friendly name (the slug stays
// as small print), and badges （有料/無料， plus 割安 for Particle-1
// and おすすめ for GPT-6 Luna), and GPT-6 Luna carries a one-line
// note explaining what it offers over Particle-1 for its higher
// price. The picker lists only its own product's models
// (modelsForProduct). The picker is a
// listbox: the button shows the current choice (or the "choose a
// model" prompt while nothing is selected — the standing rule that
// no model is preselected, so no cost can occur by accident), and
// the popup lists the models from lib/models.ts metadata. All
// behaviour downstream (free-model warning strip, blocked
// languages, 翻訳済み re-arming on a model switch) reads the same
// selected id as before; only the choice widget changed.
//
// The provider logos are SVG files in public/logos/. File
// names follow one pattern — <provider>-icon.svg.
function ProviderLogo({ option }: { option: LlmModelOption }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/logos/${option.icon ?? option.provider}-icon.svg`}
      alt=""
      aria-hidden="true"
      className="h-5 w-5 shrink-0 object-contain"
    />
  );
}

// The badges for one model: paid/free first, then the value and
// recommended marks from its metadata.
function ModelChips({
  option,
  sidebar = false,
  selectedOnly = false,
}: {
  option: LlmModelOption;
  sidebar?: boolean;
  // Selected/locked state shows only 無料/有料 (Malik
  // 2026-12-18); おすすめ stays in the dropdown list.
  selectedOnly?: boolean;
}) {
  const chip = sidebar
    ? "rounded-full px-1.5 py-px text-xs font-semibold whitespace-nowrap text-[#6B6B6B] shadow-[0_0_0_1px_#E1E1E1]"
    : "rounded-full border border-mist px-1.5 py-px text-xs font-semibold text-graphite";
  return (
    <span className="flex shrink-0 flex-nowrap items-center gap-1">
      <span className={chip}>
        {option.paid ? ja.modelChipPaid : ja.modelChipFree}
      </span>
      {option.value && !selectedOnly ? (
        <span className={chip}>{ja.modelChipValue}</span>
      ) : null}
      {option.id === "sakana/fugu-max" && !selectedOnly ? (
        <span className={chip}>推論</span>
      ) : null}
      {option.recommended && !selectedOnly ? (
        <span
          className={
            sidebar
              ? "rounded-full bg-[#ECECEC] px-1.5 py-px text-xs font-semibold whitespace-nowrap text-[#6B6B6B]"
              : "rounded-full bg-ink px-1.5 py-px text-xs font-semibold whitespace-nowrap text-white"
          }
        >
          {ja.modelChipRecommended}
        </span>
      ) : null}
    </span>
  );
}

// Read-only summary of the selected model for locked
// states (active session): same logo, name and badges as
// the picker button, without the chevron.
export function LockedModelSummary({
  modelId,
  sidebar = false,
}: {
  modelId: string;
  sidebar?: boolean;
}) {
  const option = LLM_MODELS.find((item) => item.id === modelId);
  if (!option) {
    return <span className="truncate">{modelId}</span>;
  }
  return (
    <>
      <ProviderLogo option={option} />
      <span className="font-semibold whitespace-nowrap">
        {option.displayName}
      </span>
      <span className="ml-auto">
        <ModelChips option={option} sidebar={sidebar} selectedOnly />
      </span>
    </>
  );
}

interface ModelPickerProps {
  id: string;
  value: string;
  onChange: (modelId: string) => void;
  // GC-06: while any credit layer blocks paid models (free-tier
  // account, $1 floor, or the session's 402 lock), paid options
  // render disabled and cannot be chosen by mouse or keyboard.
  // The page owns the state and shows the explaining banner.
  paidDisabled?: boolean;
  // The product this picker serves; only that product's models
  // are listed. The lineup is per product (lib/models.ts).
  product?: ProductId;
  // Tahap C2: the Chourei sidebar variant is white-palette
  // (white field, #E1E1E1 ring + soft shadow, #6B6B6B
  // text). The default keeps the existing look for Kyouiku
  // and the session screens.
  variant?: "default" | "sidebar";
}

export function ModelPicker({
  id,
  value,
  onChange,
  paidDisabled = false,
  product = "chourei",
  variant = "default",
}: ModelPickerProps) {
  const sidebar = variant === "sidebar";
  const options = modelsForProduct(product);
  const [open, setOpen] = useState(false);
  const [customDialog, setCustomDialog] = useState(false);
  const [customId, setCustomId] = useState("");
  const [customVision, setCustomVision] = useState(false);
  const [customLangs, setCustomLangs] = useState(false);
  // The keyboard-highlighted option while the list is open.
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = getLlmModel(value);
  const listboxId = `${id}-listbox`;
  const optionId = (index: number) => `${id}-option-${index}`;

  // Close on any pointer press outside the picker.
  useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (
        rootRef.current &&
        event.target instanceof Node &&
        !rootRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [open ]);

  // When the list opens, move focus into it for keyboard use.
  useEffect(() => {
    if (open) {
      listRef.current?.focus();
    }
  }, [open ]);

  // Opening the list highlights the current choice (or the first
  // model), so keyboard navigation starts where the operator is.
  const openList = () => {
    const currentIndex = options.findIndex((option) => option.id === value);
    setActiveIndex(currentIndex >= 0 ? currentIndex : 0);
    setOpen(true);
  };

  const choose = (option: LlmModelOption) => {
    if (paidDisabled && option.paid) {
      return;
    }
    onChange(option.id);
    setOpen(false);
  };

  // Keyboard support for the open list: arrows move the highlight,
  // Enter/Space choose, Escape closes, Tab closes and moves on.
  const handleListKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, options.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(options[activeIndex]);
    } else if (event.key === "Escape" || event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className="relative min-w-0 flex-1">
      <button
        type="button"
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => {
          if (open) {
            setOpen(false);
          } else {
            openList();
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
            if (!open) {
              event.preventDefault();
              openList();
            }
          }
        }}
        className={
          sidebar
            ? "flex min-h-10 w-full items-center gap-2 rounded-[12px] bg-white px-2.5 text-left text-[14px] text-[#6B6B6B] shadow-[0_1px_3px_rgb(89_89_89/0.10),0_0_0_1px_#D0D0D0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
            : "flex min-h-10 w-full items-center gap-2 rounded-[12px] bg-white px-2.5 text-left text-[14px] text-[#6B6B6B] shadow-[0_1px_3px_rgb(89_89_89/0.10),0_0_0_1px_#D0D0D0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
        }
      >
        {selected ? (
          <>
            <ProviderLogo option={selected} />
            <span className="min-w-0 flex-1 truncate font-semibold">
              {selected.displayName}
            </span>
            <ModelChips option={selected} sidebar={sidebar} selectedOnly />
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-graphite">
            {ja.modelSelectPrompt}
          </span>
        )}
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4 shrink-0 text-graphite"
          aria-hidden="true"
        >
          <path
            d="M6 9l6 6 6-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open ? (
        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          aria-label={ja.llmLabel}
          tabIndex={-1}
          aria-activedescendant={optionId(activeIndex)}
          onKeyDown={handleListKeyDown}
          className={
            sidebar
              ? "absolute right-0 left-0 z-30 mt-1 min-w-[320px] rounded-md bg-white py-1 text-[#6B6B6B] shadow-[0_8px_24px_rgb(89_89_89/0.12),0_0_0_1px_#ECECEC] focus-visible:outline-2 focus-visible:outline-[#6B6B6B]"
              : "absolute right-0 left-0 z-30 mt-1 min-w-[320px] rounded border border-mist bg-white py-1 shadow-lg focus-visible:outline-2 focus-visible:outline-ink"
          }
        >
          {options.map((option, index) => {
            const note = ja.modelPickerNotes[option.id];
            const optionDisabled = paidDisabled && option.paid;
            return (
              <li
                key={option.id}
                id={optionId(index)}
                role="option"
                aria-selected={option.id === value}
                aria-disabled={optionDisabled || undefined}
                data-value={option.id}
                onClick={() => {
                  choose(option);
                }}
                onMouseEnter={() => {
                  setActiveIndex(index);
                }}
                className={`flex items-start gap-2 px-2.5 py-1.5 ${
                  optionDisabled
                    ? "cursor-not-allowed opacity-50"
                    : "cursor-pointer"
                } ${
                  index === activeIndex && !optionDisabled
                    ? sidebar
                      ? "bg-[#F6F6F6]"
                      : "bg-paper"
                    : ""
                }`}
              >
                <span className="pt-0.5">
                  <ProviderLogo option={option} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="font-semibold">{option.displayName}</span>
                    <ModelChips option={option} sidebar={sidebar} />
                  </span>
                  {/* Slug, with the model's short note (Luna's
                      price-tier phrase) beside it in the same
                      small size. */}
                  <span className="flex flex-wrap items-baseline gap-x-1.5 text-xs">
                    <span className="text-graphite">{option.id}</span>
                    {note ? (
                      <span className="text-graphite">{note}</span>
                    ) : null}
                    <a
                      href={`https://openrouter.ai/${option.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="ml-auto px-1.5 py-1 text-[11px] text-[#6B6B6B] hover:underline"
                    >
                      詳細
                    </a>
                  </span>
                </span>
              </li>
            );
          })}
          <li
            role="option"
            aria-selected={value.startsWith("custom:")}
            onClick={() => setCustomDialog(true)}
            className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 hover:bg-[#F6F6F6]"
          >
            <span className="font-semibold">カスタムモデル</span>
            <span className="text-xs text-graphite">
              モデルIDを入力
            </span>
          </li>
        </ul>
      ) : null}
      {customDialog ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="カスタムモデルを使用しますか？"
            className="w-full max-w-md rounded-2xl bg-white p-6 text-[#6B6B6B] shadow-[0_8px_24px_rgb(89_89_89/0.16),0_0_0_1px_#ECECEC]"
          >
            <h2 className="text-base font-[686]">
              カスタムモデルを使用しますか？
            </h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed">
              <li>
                モデルの選択と翻訳の品質は、ご自身の責任となります。
              </li>
              <li>
                データの取り扱いと料金は、選択したモデルに従います。
              </li>
              <li>
                日常の業務には、GPT-6 Luna または Fugu-Max
                のご利用をおすすめします。
              </li>
            </ol>
            <label className="mt-4 block text-sm">
              モデルID（例：provider/model-name）
              <input
                value={customId}
                onChange={(e) => setCustomId(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-xl bg-white px-3 shadow-[0_0_0_1px_#D0D0D0] focus-visible:outline-2 focus-visible:outline-[#6B6B6B]"
              />
            </label>
            <label className="mt-3 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={customVision}
                onChange={(e) => setCustomVision(e.target.checked)}
              />
              このモデルは画像に対応しています
            </label>
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={customLangs}
                onChange={(e) => setCustomLangs(e.target.checked)}
              />
              ミャンマー語とタガログ語も使用します
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setCustomDialog(false)}
                className="min-h-10 rounded-full bg-[#F6F6F6] px-4 text-sm font-semibold text-red-700 shadow-[0_0_0_1px_#ECECEC] focus-visible:outline-2 focus-visible:outline-[#6B6B6B]"
              >
                キャンセル
              </button>
              <button
                type="button"
                disabled={!/^[^/\s]+\/[^\s]+$/.test(customId.trim())}
                onClick={() => {
                  const flags =
                    (customVision ? "v" : "") +
                    (customLangs ? "l" : "");
                  onChange(
                    `custom:${flags}:${customId.trim()}`,
                  );
                  setCustomDialog(false);
                  setOpen(false);
                }}
                className="min-h-10 rounded-full bg-[#ECECEC] px-4 text-sm font-semibold shadow-[0_0_0_1px_#D0D0D0] focus-visible:outline-2 focus-visible:outline-[#6B6B6B] disabled:opacity-50"
              >
                使用する
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
