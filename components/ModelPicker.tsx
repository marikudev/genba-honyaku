"use client";

import { useEffect, useRef, useState } from "react";

import { ja } from "@/lib/i18n/ja";
import {
  LLM_MODELS,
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
function ModelChips({ option }: { option: LlmModelOption }) {
  return (
    <span className="flex shrink-0 flex-wrap items-center gap-1">
      <span className="rounded-full border border-mist px-1.5 py-px text-[11px] font-semibold text-graphite">
        {option.paid ? ja.modelChipPaid : ja.modelChipFree}
      </span>
      {option.value ? (
        <span className="rounded-full border border-mist px-1.5 py-px text-[11px] font-semibold text-graphite">
          {ja.modelChipValue}
        </span>
      ) : null}
      {option.recommended ? (
        <span className="rounded-full bg-ink px-1.5 py-px text-[11px] font-semibold text-white">
          {ja.modelChipRecommended}
        </span>
      ) : null}
    </span>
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
}

export function ModelPicker({
  id,
  value,
  onChange,
  paidDisabled = false,
  product = "chourei",
}: ModelPickerProps) {
  const options = modelsForProduct(product);
  const [open, setOpen] = useState(false);
  // The keyboard-highlighted option while the list is open.
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = LLM_MODELS.find((option) => option.id === value);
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
        className="flex min-h-9 w-full items-center gap-2 rounded border border-graphite bg-white px-2.5 text-left text-[13px]"
      >
        {selected ? (
          <>
            <ProviderLogo option={selected} />
            <span className="min-w-0 flex-1 truncate font-semibold">
              {selected.displayName}
            </span>
            <ModelChips option={selected} />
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
          className="absolute right-0 left-0 z-30 mt-1 min-w-[320px] rounded border border-mist bg-white py-1 shadow-lg focus-visible:outline-2 focus-visible:outline-ink"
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
                } ${index === activeIndex && !optionDisabled ? "bg-paper" : ""}`}
              >
                <span className="pt-0.5">
                  <ProviderLogo option={option} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="font-semibold">{option.displayName}</span>
                    <ModelChips option={option} />
                  </span>
                  {/* Slug, with the model's short note (Luna's
                      price-tier phrase) beside it in the same
                      small size. */}
                  <span className="flex flex-wrap items-baseline gap-x-1.5 text-[11px]">
                    <span className="text-graphite">{option.id}</span>
                    {note ? (
                      <span className="text-graphite">{note}</span>
                    ) : null}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
