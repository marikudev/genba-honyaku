"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useConfirmDialog } from "@/components/ConfirmDialog";
import { LockedModelSummary, ModelPicker } from "@/components/ModelPicker";
import { ProductSwitcher } from "@/components/ProductSwitcher";
import { SpeakButton } from "@/components/SpeakButton";
import { UsageMeter } from "@/components/UsageMeter";
import {
  getVoicesSnapshot,
  speakText,
  stopSpeaking,
} from "@/components/tts-player";
import { paidModelsBlocked, useUsageMeter } from "@/hooks/useUsageMeter";
import type { ApiErrorCode } from "@/lib/errors";
import { ja } from "@/lib/i18n/ja";
import {
  getLanguage,
  isLanguageCode,
  LANGUAGES,
  type LanguageCode,
} from "@/lib/languages";
import type { TurnCorrection } from "@/lib/llm/types";
import type { SlideImageMediaType } from "@/lib/image";
import { getLlmModel, type ProductId } from "@/lib/models";
import { getSessionTexts } from "@/lib/session-texts";
import {
  browserSpeechRecognition,
  requestMicrophoneAccess,
} from "@/lib/speech-recognition";

// The shared conversation-session core (PRD section 7), used
// full-page by 面談 and, later, as the Q&A pop-up over 教育
// slides. One session serves ONE worker language and ONE
// model, both locked while the session runs (SES-04); both
// parties consent before it starts (SES-01); the transcript
// lives in memory only and is gone when the session ends
// (SES-08, MND-03).
//
// A turn: speech (or typing) fills one side's input preview —
// interim recognition results are shown as provisional and
// are never translated (SES-09) — then 翻訳 sends ONE model
// call through /api/translate's session branch. For a
// Japanese voice turn the same call returns the context
// correction of the source (SES-14); the corrected words are
// marked in the preview's result and in the transcript, the
// original stays inspectable, and the speaker can revert the
// correction, which re-translates that turn from the raw
// source with correction off (SES-15).

type Side = "ja" | "worker";
type Phase = "setup" | "active";

interface TurnEntry {
  id: string;
  direction: "ja-to-worker" | "worker-to-ja";
  sourceText: string;
  effectiveSource: string;
  corrections: TurnCorrection[];
  translation: string;
  numberMismatch: boolean;
  prohibitionMissing: boolean;
  reverted: boolean;
}

interface StripNotice {
  kind: "formal" | "info" | "error";
  jaText: string;
  workerText: string;
  items?: string[];
}

interface SessionTurnResponse {
  result?:
    | {
        ok: true;
        text: string;
        numberMismatch: boolean;
        prohibitionMissing: boolean;
      }
    | { ok: false; error: string };
  uncertain?: string[];
  correctedSource?: string | null;
  corrections?: TurnCorrection[];
  correctionUnresolved?: string[];
  formalDecision?: boolean;
}

function messageForErrorCode(code: unknown, _freeModel = false): string {
  if (
    typeof code === "string" &&
    Object.prototype.hasOwnProperty.call(ja.errors, code)
  ) {
    const message = ja.errors[code as ApiErrorCode];
    return code === "llm_failed" || code === "bad_output"
      ? `${message}。${ja.llmFailedFreeHint}`
      : message;
  }
  return `${ja.errors.llm_failed}。${ja.llmFailedFreeHint}`;
}

export function SessionCore({
  sessionActive,
  onUnauthorized,
  storagePrefix,
  showMendanNote,
  intro,
  product = "mendan",
  material = null,
  sidebar = false,
  sidebarBottom,
  sessionWarning,
  onPhaseChange,
  endSessionRef,
}: SessionCoreProps) {
  const materialMode = material !== null;
  const meter = useUsageMeter(sessionActive, onUnauthorized);
  const [phase, setPhase] = useState<Phase>("setup");
  const [division, setDivision] = useState("");
  const [topic, setTopic] = useState("");
  const [model, setModel] = useState("");
  const [workerLang, setWorkerLang] = useState<LanguageCode>("id");
  const [staffAgreed, setStaffAgreed] = useState(false);
  const [workerAgreed, setWorkerAgreed] = useState(false);
  const [turns, setTurns] = useState<TurnEntry[]>([]);
  const [inputs, setInputs] = useState<Record<Side, string>>({
    ja: "",
    worker: "",
  });
  const [voiceOrigin, setVoiceOrigin] = useState<Record<Side, boolean>>({
    ja: false,
    worker: false,
  });
  const [interim, setInterim] = useState<Record<Side, string>>({
    ja: "",
    worker: "",
  });
  const [listening, setListening] = useState<Side | null>(null);
  const [translating, setTranslating] = useState(false);
  const [autoRead, setAutoRead] = useState(false);
  const [paidLocked, setPaidLocked] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [notices, setNotices] = useState<StripNotice[]>([]);
  const idCounter = useRef(0);
  const asrSupported = browserSpeechRecognition.supported();

  // The operator's model and language picks survive a reload;
  // the transcript never does (SES-08).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const storedModel = window.localStorage.getItem(
      `${storagePrefix}:v1:model`,
    );
    if (storedModel !== null && getLlmModel(storedModel) !== undefined) {
      setModel(storedModel);
    }
    const storedLang = window.localStorage.getItem(
      `${storagePrefix}:v1:lang`,
    );
    if (storedLang !== null && isLanguageCode(storedLang)) {
      setWorkerLang(storedLang);
    }
    try {
      if (
        window.sessionStorage.getItem(
          `${storagePrefix}:v1:sidebar-hidden`,
        ) === "true"
      ) {
        setSidebarHidden(true);
      }
    } catch {
      // Display mode is a convenience; expanded applies.
    }
  }, [storagePrefix]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const handleModelChange = (next: string) => {
    setModel(next);
    window.localStorage.setItem(`${storagePrefix}:v1:model`, next);
  };

  const handleSidebarHiddenChange = (hidden: boolean) => {
    setSidebarHidden(hidden);
    try {
      window.sessionStorage.setItem(
        `${storagePrefix}:v1:sidebar-hidden`,
        String(hidden),
      );
    } catch {
      // Display mode still applies for this view.
    }
  };

  const handleLangChange = (next: LanguageCode) => {
    setWorkerLang(next);
    window.localStorage.setItem(`${storagePrefix}:v1:lang`, next);
  };

  const activeModel = getLlmModel(model);
  // On the pop-up, a free model's warning must cover the
  // slide's image as well as its text (KYO-14) — but only
  // when the selected model actually receives the image: a
  // text-only model never sees it, so its warning stays the
  // text-only one.
  const freeWarningText =
    material?.image != null && activeModel?.supportsImages
      ? ja.kyouikuFreeModelImageWarning
      : ja.freeModelWarning;
  const paidDisabled = paidModelsBlocked({
    isFreeTier: meter.usage?.account?.isFreeTier ?? null,
    limitRemaining: meter.usage?.account?.limitRemaining ?? null,
    paidLocked,
  });
  const modelBlocksLang =
    activeModel?.unsupportedLanguages.includes(workerLang) ?? false;
  const workerTexts = getSessionTexts(workerLang);
  const staffTexts = getSessionTexts("ja");
  const workerName = getLanguage(workerLang)?.panelLabel ?? workerLang;

  const canStart =
    staffAgreed &&
    workerAgreed &&
    model !== "" &&
    !modelBlocksLang &&
    (materialMode || (division.trim() !== "" && topic.trim() !== ""));

  const startSession = async () => {
    setTurns([]);
    setNotices([]);
    setPhase("active");
    // The microphone permission prompt belongs here, right
    // after both parties consented to the audio processing:
    // the browser asks in context, and a lay operator only
    // has to press Allow once per site. A refusal never
    // blocks the session — typed turns still work — the
    // strip just carries the fix-it guidance.
    const access = await requestMicrophoneAccess();
    if (access === "denied") {
      setNotices([
        errorNotice(
          ja.sessionAsrErrorNotAllowed,
          workerTexts.recognitionFailed,
        ),
      ]);
    } else if (access === "no-device") {
      setNotices([
        errorNotice(
          ja.sessionAsrErrorNoMic,
          workerTexts.recognitionFailed,
        ),
      ]);
    }
  };

  const { askConfirm, confirmDialog } = useConfirmDialog();

  const endSession = async () => {
    if (
      !(await askConfirm({
        message: ja.sessionEndConfirm,
        confirmLabel: sidebar ? ja.sessionEndButton : ja.kyouikuQaEndButton,
        danger: true,
      }))
    ) {
      return;
    }
    browserSpeechRecognition.stop();
    stopSpeaking();
    setListening(null);
    setTurns([]);
    setInputs({ ja: "", worker: "" });
    setVoiceOrigin({ ja: false, worker: false });
    setNotices([]);
    setStaffAgreed(false);
    setWorkerAgreed(false);
    setPhase("setup");
  };

  useEffect(() => {
    onPhaseChange?.(phase);
  }, [phase, onPhaseChange]);
  useEffect(() => {
    if (endSessionRef) {
      endSessionRef.current = endSession;
    }
  });

  const errorNotice = useCallback(
    (jaDetail: string, workerGeneric: string): StripNotice => ({
      kind: "error",
      jaText: jaDetail,
      workerText: workerGeneric,
    }),
    [],
  );

  const runTurn = async (
    side: Side,
    sourceText: string,
    options: { noCorrection: boolean; revertEntryId?: string },
  ) => {
    if (translating || model === "") {
      return;
    }
    const sourceLang = side === "ja" ? "ja" : workerLang;
    const targetLang = side === "ja" ? workerLang : "ja";
    const history = turns
      .slice(-5)
      .map((turn) => turn.effectiveSource);
    setTranslating(true);
    try {
      const response = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session: true,
          text: sourceText,
          sourceLang,
          targetLang,
          // On the pop-up the material is the context (KYO-11):
          // the deck names the topic, and the slide itself
          // rides along as the material block (plus its image
          // when the model accepts images).
          division: materialMode ? "" : division,
          topic: materialMode
            ? Array.from(material.deckTitle).slice(0, 100).join("")
            : topic,
          model,
          fromVoice: voiceOrigin[side],
          noCorrection: options.noCorrection,
          history,
          ...(materialMode
            ? {
                material: {
                  title: material.title,
                  point: material.point,
                  body: material.body,
                },
                ...(material.image !== null &&
                activeModel?.supportsImages
                  ? { image: material.image }
                  : {}),
              }
            : {}),
        }),
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const errorCode =
          typeof data === "object" && data !== null
            ? (data as { error?: unknown }).error
            : undefined;
        // GC-06 layer 3: a 402 on a paid model locks paid
        // models for the rest of this session.
        if (errorCode === "credits_or_quota" && activeModel?.paid) {
          setPaidLocked(true);
        }
        setNotices([
          errorNotice(
            messageForErrorCode(errorCode, activeModel?.paid === false),
            workerTexts.translationFailed,
          ),
        ]);
        return;
      }
      const turn = (data ?? {}) as SessionTurnResponse;
      if (!turn.result || !turn.result.ok) {
        setNotices([
          errorNotice(
            ja.errors.bad_output,
            workerTexts.translationFailed,
          ),
        ]);
        return;
      }
      const result = turn.result;
      const corrections = options.noCorrection
        ? []
        : (turn.corrections ?? []);
      const effectiveSource = options.noCorrection
        ? sourceText
        : (turn.correctedSource ?? sourceText);
      if (options.revertEntryId !== undefined) {
        setTurns((current) =>
          current.map((entry) =>
            entry.id === options.revertEntryId
              ? {
                  ...entry,
                  effectiveSource: sourceText,
                  corrections: [],
                  translation: result.text,
                  numberMismatch: result.numberMismatch,
                  prohibitionMissing: result.prohibitionMissing,
                  reverted: true,
                }
              : entry,
          ),
        );
      } else {
        idCounter.current += 1;
        const entry: TurnEntry = {
          id: `turn-${idCounter.current}`,
          direction: side === "ja" ? "ja-to-worker" : "worker-to-ja",
          sourceText,
          effectiveSource,
          corrections,
          translation: result.text,
          numberMismatch: result.numberMismatch,
          prohibitionMissing: result.prohibitionMissing,
          reverted: false,
        };
        setTurns((current) => [...current, entry]);
        setInputs((current) => ({ ...current, [side]: "" }));
        setVoiceOrigin((current) => ({ ...current, [side]: false }));
        if (autoRead) {
          speakText(
            side === "ja" ? workerLang : "ja",
            result.text,
            getVoicesSnapshot(),
          );
        }
      }
      // The strip reports this turn: the formal-decision
      // warning first (SES-03), then the correction notices
      // (SES-15, SES-16), then the model's uncertainty list.
      const next: StripNotice[] = [];
      if (turn.formalDecision === true) {
        next.push({
          kind: "formal",
          jaText: `${staffTexts.formalWarningTitle}：${staffTexts.formalWarningBody}`,
          workerText: `${workerTexts.formalWarningTitle}: ${workerTexts.formalWarningBody}`,
        });
      }
      if (corrections.length > 0) {
        next.push({
          kind: "info",
          jaText: staffTexts.correctedNotice,
          workerText: workerTexts.correctedNotice,
        });
      }
      const unresolved = turn.correctionUnresolved ?? [];
      if (!options.noCorrection && unresolved.length > 0) {
        next.push({
          kind: "info",
          jaText: staffTexts.unresolvedNotice,
          workerText: workerTexts.unresolvedNotice,
          items: unresolved,
        });
      }
      const uncertain = turn.uncertain ?? [];
      if (uncertain.length > 0) {
        next.push({
          kind: "info",
          jaText: ja.uncertainTitle,
          workerText: "",
          items: uncertain,
        });
      }
      setNotices(next);
    } catch {
      setNotices([
        errorNotice(ja.errors.llm_failed, workerTexts.translationFailed),
      ]);
    } finally {
      setTranslating(false);
      meter.refreshUsage();
    }
  };

  const submitTurn = (side: Side) => {
    const text = inputs[side].trim();
    if (text === "" || listening !== null) {
      return;
    }
    void runTurn(side, text, { noCorrection: false });
  };

  const revertTurn = (entry: TurnEntry) => {
    const side: Side =
      entry.direction === "ja-to-worker" ? "ja" : "worker";
    void runTurn(side, entry.sourceText, {
      noCorrection: true,
      revertEntryId: entry.id,
    });
  };

  const toggleMic = (side: Side) => {
    if (listening === side) {
      browserSpeechRecognition.stop();
      setListening(null);
      setInterim((current) => ({ ...current, [side]: "" }));
      return;
    }
    // Speaking while a reading is playing stops the reading
    // and starts the new turn's capture (SES-11).
    stopSpeaking();
    setListening(side);
    const lang =
      side === "ja"
        ? "ja-JP"
        : (getLanguage(workerLang)?.bcp47 ?? workerLang);
    browserSpeechRecognition.start(lang, {
      onInterim: (text) => {
        setInterim((current) => ({ ...current, [side]: text }));
      },
      onFinal: (text) => {
        setInputs((current) => ({ ...current, [side]: text }));
        setVoiceOrigin((current) => ({ ...current, [side]: true }));
      },
      onError: (code) => {
        // The specific cause, with its fix, for the operator;
        // the worker side keeps the generic line. A generic
        // message for every cause made failures impossible to
        // act on (permission, Windows speech setting, network
        // and a missing microphone all look identical).
        const jaDetail =
          code === "not-allowed"
            ? ja.sessionAsrErrorNotAllowed
            : code === "service-not-allowed"
              ? ja.sessionAsrErrorServiceNotAllowed
              : code === "network"
                ? ja.sessionAsrErrorNetwork
                : code === "audio-capture"
                  ? ja.sessionAsrErrorNoMic
                  : code === "no-speech"
                    ? ja.sessionAsrErrorNoSpeech
                    : staffTexts.recognitionFailed;
        setNotices([
          errorNotice(jaDetail, workerTexts.recognitionFailed),
        ]);
      },
      onEnd: () => {
        setListening(null);
        setInterim((current) => ({ ...current, [side]: "" }));
      },
    });
  };

  // --- Mendan sidebar shell (full page only) ----------------
  // The Q&A pop-up never renders this: sidebar is false
  // there, and every branch below keeps the pop-up's exact
  // previous markup.
  const sidebarFieldClass =
    "min-w-0 flex-1 rounded-[12px] bg-white px-2.5 py-2 text-sm text-[#6B6B6B] shadow-[0_1px_3px_rgb(89_89_89/0.10),0_0_0_1px_#D0D0D0] placeholder:text-graphite focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#6B6B6B]";
  const sidebarLabelClass =
    "w-[88px] shrink-0 text-[14px] font-semibold whitespace-nowrap text-[#6B6B6B]";

  const sidebarContextFields = (
    <div className="flex flex-col gap-4">
      {phase === "setup" ? (
        <>
          <label className="flex items-center gap-2">
            <span className={sidebarLabelClass}>{ja.contextDivisionLabel}<span className="text-red-700">＊</span></span>
            <input
              type="text"
              value={division}
              maxLength={50}
              onChange={(event) => {
                setDivision(event.target.value);
              }}
              className={sidebarFieldClass}
            />
          </label>
          <label className="flex items-center gap-2">
            <span className={sidebarLabelClass}>{ja.topicLabel}<span className="text-red-700">＊</span></span>
            <input
              type="text"
              value={topic}
              maxLength={100}
              onChange={(event) => {
                setTopic(event.target.value);
              }}
              className={sidebarFieldClass}
            />
          </label>
          <label className="flex items-center gap-2">
            <span className={sidebarLabelClass}>
              {ja.sessionWorkerLangLabel}
            </span>
            <select
              value={workerLang}
              onChange={(event) => {
                handleLangChange(event.target.value as LanguageCode);
              }}
              className={sidebarFieldClass}
            >
              {LANGUAGES.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.uiNameJa}（{language.panelLabel}）
                </option>
              ))}
            </select>
          </label>
          {modelBlocksLang ? (
            <p className="rounded-sm bg-[#ECECEC] px-3 py-2 text-sm font-semibold text-red-700 shadow-[0_0_0_1px_#E1E1E1]">
              {ja.unsupportedLanguageNotice.replace(
                "{language}",
                getLanguage(workerLang)?.uiNameJa ?? workerLang,
              )}
            </p>
          ) : null}
        </>
      ) : (
        <>
          <p className="flex items-center gap-2 text-sm text-[#6B6B6B]">
            <span className={sidebarLabelClass}>{ja.contextDivisionLabel}</span>
            <span className="min-w-0 flex-1 truncate">{division}</span>
          </p>
          <p className="flex items-center gap-2 text-sm text-[#6B6B6B]">
            <span className={sidebarLabelClass}>{ja.topicLabel}</span>
            <span className="min-w-0 flex-1 truncate">{topic}</span>
          </p>
          <p className="flex items-center gap-2 text-sm text-[#6B6B6B]">
            <span className={sidebarLabelClass}>
              {ja.sessionWorkerLangLabel}
            </span>
            <span className="min-w-0 flex-1 truncate">
              {getLanguage(workerLang)?.uiNameJa}（{workerName}）
            </span>
          </p>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-[#6B6B6B]">
            <input
              type="checkbox"
              checked={autoRead}
              onChange={(event) => {
                setAutoRead(event.target.checked);
              }}
              className="accent-[#6B6B6B]"
            />
            {ja.sessionAutoReadLabel}
          </label>
          <p className="flex flex-wrap items-center gap-2 text-sm text-[#6B6B6B]">
            <span className="rounded-sm bg-[#ECECEC] px-2 py-0.5 text-xs font-semibold text-[#6B6B6B] shadow-[0_0_0_1px_#E1E1E1]">
              {ja.sessionStatusActive}
            </span>
            <span className="text-xs">{ja.sessionLockedNote}</span>
          </p>
          <button
            type="button"
            onClick={() => {
              void endSession();
            }}
            className="inline-flex min-h-10 items-center justify-center rounded-sm bg-red-50 px-4 text-sm font-semibold text-red-700 shadow-[0_0_0_1px_#FECACA] hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
          >
            {ja.sessionEndButton}
          </button>
        </>
      )}
      {activeModel && !activeModel.paid ? (
        <p className="flex items-start gap-2 rounded-[12px] bg-red-50 px-3 py-2.5 text-[13.5px] leading-relaxed font-medium text-red-700 shadow-[0_0_0_1px_#FECACA]">
          <span aria-hidden="true" className="shrink-0">
            ⚠
          </span>
          <span>{freeWarningText}</span>
        </p>
      ) : null}
    </div>
  );

  const sidebarRail = (
    <div className="flex w-[68px] shrink-0 flex-col items-center gap-2 bg-white px-2 py-3 shadow-[0_0_0_1px_#ECECEC,4px_0_16px_rgb(89_89_89/0.05)] lg:min-h-0">
      <div
        aria-label="Genba 翻訳"
        title="Genba 翻訳"
        className="flex h-10 w-10 items-center justify-center"
      >
        {/* Project logo, same asset as the favicon. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/icon.png"
          alt=""
          aria-hidden="true"
          className="h-8 w-8 rounded-lg object-contain"
        />
      </div>
      <button
        type="button"
        onClick={() => {
          handleSidebarHiddenChange(false);
        }}
        aria-label={ja.sidebarShowLabel}
        title={ja.sidebarShowLabel}
        className="flex h-10 w-10 items-center justify-center rounded-sm text-[#6B6B6B] hover:bg-[#ECECEC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M9.5 4v16" />
        </svg>
      </button>
      <div className="h-px w-full bg-[#ECECEC]" />
      {(
        [
          { href: "/chourei", mark: "朝", label: ja.appTitle },
          { href: "/kyouiku", mark: "教", label: ja.kyouikuName },
          { href: "/mendan", mark: "面", label: ja.mendanName },
        ] as const
      ).map((item) => (
        <a
          key={item.href}
          href={item.href}
          aria-label={item.label}
          aria-current={item.href === "/mendan" ? "page" : undefined}
          className={`group relative flex h-10 w-10 items-center justify-center rounded-sm text-sm font-semibold text-[#6B6B6B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B] ${
            item.href === "/mendan"
              ? "bg-[#ECECEC] shadow-[0_0_0_1px_#E1E1E1]"
              : "bg-white hover:bg-[#F6F6F6]"
          }`}
        >
          {item.mark}
          <span className="pointer-events-none absolute top-1/2 left-full z-30 ml-2 -translate-y-1/2 rounded-full bg-[#6B6B6B] px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
            {item.label}
          </span>
        </a>
      ))}
      {activeModel && !activeModel.paid ? (
        <div
          role="img"
          aria-label={freeWarningText}
          title={freeWarningText}
          className="group relative mt-auto flex h-10 w-10 items-center justify-center rounded-full bg-red-50 text-red-700 shadow-[0_0_0_1px_#FECACA]"
        >
          <span aria-hidden="true">⚠</span>
          <span className="pointer-events-none absolute bottom-full left-0 z-30 mb-2 w-56 rounded-[12px] bg-[#6B6B6B] px-3 py-2 text-xs leading-relaxed font-semibold text-white opacity-0 transition group-hover:opacity-100">
            {freeWarningText}
          </span>
        </div>
      ) : null}
    </div>
  );

  const sidebarShell = (
    <div className="flex shrink-0 flex-col gap-4 bg-white px-6 py-4 shadow-[0_0_0_1px_#ECECEC,4px_0_16px_rgb(89_89_89/0.05)] lg:min-h-0 lg:w-[clamp(320px,31vw,380px)]">
      <header className="flex items-center gap-2">
        <div
          aria-label="Genba 翻訳"
          className="flex shrink-0 items-baseline gap-1.5 leading-none font-[686] text-[#6B6B6B]"
        >
          <span
            aria-hidden="true"
            className="text-[20px]"
            style={{
              fontFamily:
                "var(--font-google-sans), var(--font-noto-jp), sans-serif",
            }}
          >
            Genba
          </span>
          <span aria-hidden="true" className="text-[20px]">
            翻訳
          </span>
        </div>
        <ProductSwitcher current="mendan" variant="sidebar" />
        <button
          type="button"
          onClick={() => {
            handleSidebarHiddenChange(true);
          }}
          aria-label={ja.sidebarHideLabel}
          title={ja.sidebarHideLabel}
          className="ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-sm text-[#6B6B6B] hover:bg-[#ECECEC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="M9.5 4v16" />
          </svg>
        </button>
      </header>
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <label
            htmlFor={`${storagePrefix}-model`}
            className="w-[88px] shrink-0 text-[14px] font-semibold whitespace-nowrap text-[#6B6B6B]"
          >
            {ja.llmLabel}
          </label>
          <div className="min-w-0 flex-1">
            {phase === "active" ? (
              <p className="flex min-h-10 items-center gap-2 rounded-[12px] bg-[#F6F6F6] px-2.5 text-sm text-[#6B6B6B] shadow-[0_0_0_1px_#D0D0D0]">
                <LockedModelSummary modelId={model} sidebar />
              </p>
            ) : (
              <ModelPicker
                id={`${storagePrefix}-model`}
                product={product}
                value={model}
                onChange={handleModelChange}
                paidDisabled={paidDisabled}
                variant="sidebar"
              />
            )}
          </div>
        </div>
        <div className="pl-24">
          <UsageMeter parts={meter.usageParts} variant="inline" />
        </div>
        {sessionWarning ? (
          <p className="text-sm font-semibold text-graphite">
            {sessionWarning}
          </p>
        ) : null}
      </div>
      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 py-1">
        {sidebarContextFields}
      </div>
      {sidebarBottom ? (
        <div className="flex items-center">{sidebarBottom}</div>
      ) : null}
    </div>
  );

  // Full Mendan page: sidebar shell + content column on the
  // #F6F6F6 workspace. Pop-up: content exactly as before.
  const wrapWithSidebar = (content: ReactNode): ReactNode =>
    sidebar ? (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#F6F6F6] lg:flex-row lg:overflow-hidden">
        {sidebarHidden ? sidebarRail : sidebarShell}
        <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
          {content}
        </div>
      </div>
    ) : (
      content
    );

  if (phase === "setup") {
    return wrapWithSidebar(
      <div className="flex flex-col gap-4">
        {intro}
        {!sidebar ? (
        <section className="rounded-2xl bg-white p-5 text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC]">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            {!materialMode ? (
              <>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-semibold">{ja.divisionLabel}</span>
                  <input
                    type="text"
                    value={division}
                    maxLength={50}
                    onChange={(event) => {
                      setDivision(event.target.value);
                    }}
                    className="field"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-semibold">{ja.topicLabel}</span>
                  <input
                    type="text"
                    value={topic}
                    maxLength={100}
                    onChange={(event) => {
                      setTopic(event.target.value);
                    }}
                    className="field"
                  />
                </label>
              </>
            ) : null}
            <label className="flex items-center gap-3 text-sm">
              <span className="font-semibold whitespace-nowrap">
                {ja.sessionWorkerLangLabel}
              </span>
              <select
                value={workerLang}
                onChange={(event) => {
                  handleLangChange(event.target.value as LanguageCode);
                }}
                className="field"
              >
                {LANGUAGES.map((language) => (
                  <option key={language.code} value={language.code}>
                    {language.uiNameJa}（{language.panelLabel}）
                  </option>
                ))}
              </select>
            </label>
            {/* The model picker and the usage meter live in
                the navbar on full-page surfaces; in the Q&A
                pop-up (no navbar) they stay here in the form. */}
            {!sidebar ? (
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold whitespace-nowrap">
                  {ja.llmLabel}
                </span>
                <ModelPicker
                  id={`${storagePrefix}-model`}
                  product={product}
                  value={model}
                  onChange={handleModelChange}
                  paidDisabled={paidDisabled}
                />
                {meter.usageParts ? (
                  <p className="text-sm whitespace-nowrap text-[#6B6B6B]">
                    {meter.usageParts.label}{" "}
                    <span
                      className={
                        meter.usageParts.green
                          ? "font-semibold text-green-700"
                          : "font-semibold"
                      }
                    >
                      {meter.usageParts.amount}
                    </span>
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
          {activeModel && !activeModel.paid ? (
            <p className="mt-3 rounded border border-mist bg-paper px-3 py-2 text-sm text-coal">
              {freeWarningText}
            </p>
          ) : null}
          {modelBlocksLang ? (
            <p className="mt-3 rounded border border-mist bg-paper px-3 py-2 text-sm font-semibold text-red-700">
              {ja.unsupportedLanguageNotice.replace(
                "{language}",
                getLanguage(workerLang)?.uiNameJa ?? workerLang,
              )}
            </p>
          ) : null}
        </section>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-2">
          <ConsentPanel
            title={ja.sessionConsentStaffTitle}
            texts={staffTexts}
            showMendanNote={showMendanNote}
            agreed={staffAgreed}
            onAgree={setStaffAgreed}
            variant={sidebar ? "sidebar" : "default"}
          />
          <ConsentPanel
            title={ja.sessionConsentWorkerTitle}
            texts={workerTexts}
            showMendanNote={showMendanNote}
            agreed={workerAgreed}
            onAgree={setWorkerAgreed}
            variant={sidebar ? "sidebar" : "default"}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={startSession}
            disabled={!canStart}
            className="inline-flex min-h-11 items-center justify-center rounded-sm bg-[#ECECEC] px-5 text-sm font-semibold text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.08),0_0_0_1px_#E1E1E1] transition hover:shadow-[0_2px_6px_rgb(89_89_89/0.14),0_0_0_1px_#D0D0D0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {ja.sessionStartButton}
          </button>
          {!canStart ? (
            <p className={sidebar ? "text-sm text-[#6B6B6B]" : "text-sm text-coal"}>
              {ja.sessionConsentRequired}
            </p>
          ) : null}
          <p className={sidebar ? "text-sm text-[#6B6B6B]" : "text-sm text-coal"}>{ja.sessionMicPromptNote}</p>
        </div>
      </div>,
    );
  }

  const jaTurns = turns.filter(
    (turn) => turn.direction === "ja-to-worker",
  );
  const workerTurns = turns.filter(
    (turn) => turn.direction === "worker-to-ja",
  );

  return wrapWithSidebar(
    <div className="flex flex-col gap-3">
      {!sidebar ? (
      <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-mist bg-white shadow-sm px-4 py-3 text-sm">
        <span>
          {materialMode ? (
            <>
              <span className="font-semibold">
                {ja.sessionMaterialLabel}：
              </span>
              {material.title !== "" ? material.title : material.deckTitle}
            </>
          ) : (
            <>
              <span className="font-semibold">{ja.divisionLabel}：</span>
              {division}
            </>
          )}
        </span>
        <span>
          <span className="font-semibold">
            {materialMode ? ja.sessionDeckLabel : ja.topicLabel}：
          </span>
          {materialMode ? material.deckTitle : topic}
        </span>
        {/* With a navbar, the locked model name lives
            there; the pop-up (no navbar) keeps it here. */}
        {!sidebar ? (
          <span className="flex items-center gap-2">
            <span className="font-semibold">{ja.llmLabel}：</span>
            <LockedModelSummary modelId={model} />
          </span>
        ) : null}
        <span>
          <span className="font-semibold">
            {ja.sessionWorkerLangLabel}：
          </span>
          {workerName}
        </span>
        <span className="rounded bg-ink px-2 py-0.5 text-xs font-semibold text-white">
          {ja.sessionStatusActive}
        </span>
        <label className="flex cursor-pointer items-center gap-1.5">
          <input
            type="checkbox"
            checked={autoRead}
            onChange={(event) => {
              setAutoRead(event.target.checked);
            }}
          />
          {ja.sessionAutoReadLabel}
        </label>
        <span className="w-full text-xs text-coal">
          {ja.sessionLockedNote}
        </span>
      </section>
      ) : null}

      {!sidebar && activeModel && !activeModel.paid ? (
        <p className="rounded border border-mist bg-paper px-3 py-2 text-sm text-coal">
          {freeWarningText}
        </p>
      ) : null}

      <section
        role="status"
        aria-label={ja.sessionStripLabel}
        className={
          sidebar
            ? "flex min-h-10 flex-col gap-1 rounded-[12px] bg-white px-3 py-2 text-sm text-[#6B6B6B] shadow-[0_1px_3px_rgb(89_89_89/0.10),0_0_0_1px_#D0D0D0]"
            : "flex min-h-10 flex-col gap-1 rounded border-2 border-ink bg-paper px-3 py-2 text-sm"
        }
      >
        {notices.length === 0 ? (
          <p className={sidebar ? "text-graphite" : "text-coal"}>{ja.sessionStripLabel}</p>
        ) : (
          notices.map((notice, index) => (
            <div
              key={`${notice.kind}-${index}`}
              className={
                notice.kind === "formal" || notice.kind === "error"
                  ? "font-semibold text-red-700"
                  : ""
              }
            >
              <p>{notice.jaText}</p>
              {notice.workerText !== "" ? <p>{notice.workerText}</p> : null}
              {notice.items ? (
                <ul className="list-inside list-disc">
                  {notice.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <SessionColumn
          side="ja"
          workerLang={workerLang}
          sourceLabel={ja.sessionJapaneseLabel}
          targetLabel={workerName}
          entries={jaTurns}
          input={inputs.ja}
          interim={interim.ja}
          listening={listening === "ja"}
          translating={translating}
          asrSupported={asrSupported}
          onInputChange={(value) => {
            setInputs((current) => ({ ...current, ja: value }));
          }}
          onMic={() => {
            toggleMic("ja");
          }}
          onSubmit={() => {
            submitTurn("ja");
          }}
          onRevert={revertTurn}
          variant={sidebar ? "sidebar" : "default"}
        />
        <SessionColumn
          side="worker"
          workerLang={workerLang}
          sourceLabel={workerName}
          targetLabel={ja.sessionJapaneseLabel}
          entries={workerTurns}
          input={inputs.worker}
          interim={interim.worker}
          listening={listening === "worker"}
          translating={translating}
          asrSupported={asrSupported}
          onInputChange={(value) => {
            setInputs((current) => ({ ...current, worker: value }));
          }}
          onMic={() => {
            toggleMic("worker");
          }}
          onSubmit={() => {
            submitTurn("worker");
          }}
          onRevert={revertTurn}
          variant={sidebar ? "sidebar" : "default"}
        />
      </div>
      {confirmDialog}
    </div>,
  );
}

// The material a pop-up session is about (KYO-11): the
// active slide of a Kyouiku deck, carried into every turn as
// context. The Mendan page passes none.
export interface SessionMaterial {
  deckTitle: string;
  title: string;
  point: string;
  body: string;
  image: { mediaType: SlideImageMediaType; dataBase64: string } | null;
}

interface SessionCoreProps {
  sessionActive: boolean;
  onUnauthorized: () => void;
  // localStorage prefix for this surface's model/language
  // picks ("mendan" for the page; the 教育 pop-up gets its
  // own).
  storagePrefix: string;
  // 面談 consent carries the extra nature sentence (MND-P1).
  showMendanNote: boolean;
  intro?: ReactNode;
  // Which product's model lineup the picker offers.
  product?: ProductId;
  // The full 面談 page renders the white sidebar shell
  // (Genba wordmark, product dropdown, model, context
  // fields, live-session controls) beside the phase
  // content. The 教育 Q&A pop-up leaves it off: it has its
  // own header and must not get the sidebar.
  sidebar?: boolean;
  // Anchored at the sidebar's bottom (the host page's
  // delete-session button; Mendan has no upload/download).
  sidebarBottom?: ReactNode;
  // Session warning shown under the usage meter in the
  // sidebar.
  sessionWarning?: string | null;
  // The active slide on the Kyouiku pop-up (KYO-11, KYO-12);
  // its presence switches the context from the division/topic
  // fields to the material itself.
  material?: SessionMaterial | null;
  // Pop-up host: phase mirror + end-session handle so its
  // header button can become セッションを終了 while live.
  onPhaseChange?: (phase: "setup" | "active") => void;
  endSessionRef?: { current: (() => Promise<void>) | null };
}

function ConsentPanel({
  title,
  texts,
  showMendanNote,
  agreed,
  onAgree,
  variant = "default",
}: {
  title: string;
  texts: ReturnType<typeof getSessionTexts>;
  showMendanNote: boolean;
  agreed: boolean;
  onAgree: (next: boolean) => void;
  variant?: "default" | "sidebar";
}) {
  const sidebar = variant === "sidebar";
  return (
    <section
      className={
        sidebar
          ? "rounded-2xl bg-white p-5 text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC]"
          : "rounded-2xl border border-mist bg-white shadow-sm p-5"
      }
    >
      <h2 className="font-semibold">{title}</h2>
      <h3 className="mt-3 font-semibold">{texts.consentTitle}</h3>
      <p
        className={`mt-1 text-sm leading-relaxed ${sidebar ? "text-[#6B6B6B]" : "text-coal"}`}
      >
        {texts.consentBody}
      </p>
      {showMendanNote ? (
        <p
          className={`mt-2 text-sm leading-relaxed ${sidebar ? "text-[#6B6B6B]" : "text-coal"}`}
        >
          {texts.mendanNote}
        </p>
      ) : null}
      <label className="mt-4 flex cursor-pointer items-center gap-2 font-semibold">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(event) => {
            onAgree(event.target.checked);
          }}
          className={sidebar ? "accent-[#6B6B6B]" : undefined}
        />
        {texts.agreeLabel}
      </label>
    </section>
  );
}

function SessionColumn({
  side,
  workerLang,
  sourceLabel,
  targetLabel,
  entries,
  input,
  interim,
  listening,
  translating,
  asrSupported,
  onInputChange,
  onMic,
  onSubmit,
  onRevert,
  variant = "default",
}: {
  side: Side;
  workerLang: LanguageCode;
  sourceLabel: string;
  targetLabel: string;
  entries: TurnEntry[];
  input: string;
  interim: string;
  listening: boolean;
  translating: boolean;
  asrSupported: boolean;
  onInputChange: (value: string) => void;
  onMic: () => void;
  onSubmit: () => void;
  onRevert: (entry: TurnEntry) => void;
  variant?: "default" | "sidebar";
}) {
  const sidebar = variant === "sidebar";
  return (
    <section
      className={
        sidebar
          ? "flex flex-col overflow-hidden rounded-2xl bg-white text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC]"
          : "flex flex-col overflow-hidden rounded-2xl border border-mist bg-white shadow-sm"
      }
    >
      <header
        className={
          sidebar
            ? "bg-[#ECECEC] px-4 py-2 text-center text-sm font-semibold text-[#6B6B6B]"
            : "bg-mist px-4 py-2 text-center text-sm font-semibold text-ink"
        }
      >
        {sourceLabel} → {targetLabel}
      </header>
      <div className="flex h-72 flex-col gap-3 overflow-y-auto p-4">
        {entries.length === 0 ? (
          <p className={`text-sm ${sidebar ? "text-graphite" : "text-coal"}`}>{ja.sessionTranscriptEmpty}</p>
        ) : (
          entries.map((entry) => (
            <TurnEntryView
              key={entry.id}
              entry={entry}
              side={side}
              workerLang={workerLang}
              onRevert={onRevert}
              variant={variant}
            />
          ))
        )}
      </div>
      <div
        className={`flex flex-col gap-2 p-4 ${sidebar ? "shadow-[0_-1px_0_#ECECEC]" : "border-t border-mist"}`}
      >
        {/* Composer, same pattern as Chourei: one rounded
            box, textarea on top, mic circle bottom-left,
            translate pill bottom-right. No counter. */}
        <div
          className={
            sidebar
              ? "rounded-3xl bg-white shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#D0D0D0] transition-shadow focus-within:shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_2px_#6B6B6B]"
              : "rounded-3xl bg-white shadow-[0_0_0_1px_#C9C9C9] transition-shadow focus-within:shadow-[0_0_0_2px_#3F3F3F]"
          }
        >
          <textarea
            value={input}
            rows={3}
            placeholder={ja.sessionInputPlaceholder}
            onChange={(event) => {
              onInputChange(event.target.value);
            }}
            className={`max-h-[220px] w-full resize-none bg-transparent px-3.5 pt-2.5 text-[15px] leading-relaxed outline-none placeholder:text-graphite ${
              sidebar ? "text-[#6B6B6B]" : "text-coal"
            }`}
          />
          <div className="flex items-center gap-2 px-2 pb-2">
            <button
              type="button"
              onClick={onMic}
              disabled={!asrSupported || translating}
              aria-pressed={listening}
              aria-label={ja.sessionMicLabel}
              title={ja.sessionMicLabel}
              className={
                sidebar
                  ? `flex h-10 w-10 items-center justify-center rounded-full text-[#6B6B6B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B] disabled:cursor-not-allowed disabled:opacity-40 ${
                      listening
                        ? "bg-[#ECECEC] shadow-[0_0_0_1px_#D0D0D0]"
                        : "bg-white shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6]"
                    }`
                  : `flex h-10 w-10 items-center justify-center rounded-full text-ink disabled:cursor-not-allowed disabled:opacity-40 ${
                      listening
                        ? "bg-mist shadow-[0_0_0_1px_#C9C9C9]"
                        : "bg-white shadow-[0_0_0_1px_#C9C9C9] hover:bg-paper"
                    }`
              }
            >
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
            {listening ? (
              <span
                role="status"
                className={`flex items-center gap-1.5 text-xs font-semibold ${
                  sidebar ? "text-graphite" : "text-coal"
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 animate-pulse rounded-full bg-red-600"
                />
                {ja.sessionListeningLabel}
                {interim !== "" ? ` ${interim}` : ""}
              </span>
            ) : null}
            <button
              type="button"
              onClick={onSubmit}
              disabled={translating || listening || input.trim() === ""}
              className={
                sidebar
                  ? "ml-auto inline-flex min-h-10 items-center justify-center rounded-full bg-[#ECECEC] px-5 text-sm font-semibold text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.08),0_0_0_1px_#E1E1E1] transition hover:shadow-[0_2px_6px_rgb(89_89_89/0.14),0_0_0_1px_#D0D0D0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B] disabled:cursor-not-allowed disabled:opacity-40"
                  : "ml-auto inline-flex min-h-10 items-center justify-center rounded-full bg-ink px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-mist disabled:text-coal"
              }
            >
              {ja.translateButton}
            </button>
          </div>
        </div>
        {!asrSupported ? (
          <p className={`text-sm ${sidebar ? "text-graphite" : "text-coal"}`}>{ja.sessionAsrUnsupported}</p>
        ) : null}
      </div>
    </section>
  );
}

function TurnEntryView({
  entry,
  side,
  workerLang,
  onRevert,
  variant = "default",
}: {
  entry: TurnEntry;
  side: Side;
  workerLang: LanguageCode;
  onRevert: (entry: TurnEntry) => void;
  variant?: "default" | "sidebar";
}) {
  const sidebar = variant === "sidebar";
  const [inspected, setInspected] = useState<number | null>(null);
  // The translation's language is the other side's: a
  // Japanese turn lands in the worker's language, a worker
  // turn lands in Japanese.
  const translationCode = side === "ja" ? workerLang : "ja";
  return (
    <article
      className={
        sidebar
          ? "rounded-sm bg-white p-3 shadow-[0_0_0_1px_#ECECEC]"
          : "rounded border border-mist p-3"
      }
    >
      <p
        lang={side === "ja" ? "ja" : workerLang}
        className="text-sm leading-relaxed"
      >
        <CorrectedText
          entry={entry}
          inspected={inspected}
          onInspect={setInspected}
        />
      </p>
      {inspected !== null && entry.corrections[inspected] ? (
        <p className={`mt-1 text-xs ${sidebar ? "text-graphite" : "text-coal"}`}>
          {ja.sessionOriginalLabel}：「{entry.corrections[inspected].from}」
        </p>
      ) : null}
      <div
        className={`mt-2 flex items-start gap-2 pt-2 ${sidebar ? "shadow-[0_-1px_0_#ECECEC]" : "border-t border-mist"}`}
      >
        <p
          lang={translationCode}
          aria-live="polite"
          className={`flex-1 leading-relaxed ${
            translationCode === "my" ? "font-output-my" : ""
          }`}
        >
          {entry.translation}
        </p>
        <SpeakButton
          code={translationCode}
          text={entry.translation}
          variant={sidebar ? "panel" : "default"}
        />
      </div>
      {entry.numberMismatch ? (
        <p className="mt-1 text-sm font-semibold text-red-700">
          ⚠ {ja.numberMismatchWarning}
        </p>
      ) : null}
      {entry.prohibitionMissing ? (
        <p className="mt-1 text-sm font-semibold text-red-700">
          ⚠ {ja.prohibitionMissingWarning}
        </p>
      ) : null}
      {entry.corrections.length > 0 && !entry.reverted ? (
        <button
          type="button"
          onClick={() => {
            onRevert(entry);
          }}
          className={
            sidebar
              ? "mt-2 min-h-10 rounded-sm bg-white px-3 py-1 text-sm font-semibold text-[#6B6B6B] shadow-[0_0_0_1px_#ECECEC] hover:bg-[#F6F6F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
              : "mt-2 min-h-10 rounded border border-ink px-3 py-1 text-sm font-semibold text-ink"
          }
        >
          {ja.sessionRevertButton}
        </button>
      ) : null}
    </article>
  );
}

function CorrectedText({
  entry,
  inspected,
  onInspect,
}: {
  entry: TurnEntry;
  inspected: number | null;
  onInspect: (index: number | null) => void;
}) {
  if (entry.corrections.length === 0) {
    return <>{entry.effectiveSource}</>;
  }
  const segments: ReactNode[] = [];
  let rest = entry.effectiveSource;
  entry.corrections.forEach((correction, index) => {
    const at = rest.indexOf(correction.to);
    if (at < 0) {
      return;
    }
    if (at > 0) {
      segments.push(
        <span key={`plain-${index}`}>{rest.slice(0, at)}</span>,
      );
    }
    segments.push(
      <button
        key={`mark-${index}`}
        type="button"
        onClick={() => {
          onInspect(inspected === index ? null : index);
        }}
        className="font-semibold text-red-700 underline decoration-red-700 decoration-2 underline-offset-2"
      >
        {correction.to}
      </button>,
    );
    rest = rest.slice(at + correction.to.length);
  });
  if (rest !== "") {
    segments.push(<span key="tail">{rest}</span>);
  }
  return <>{segments}</>;
}
