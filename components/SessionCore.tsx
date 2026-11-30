"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useConfirmDialog } from "@/components/ConfirmDialog";
import { ModelPicker } from "@/components/ModelPicker";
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

function messageForErrorCode(code: unknown): string {
  if (
    typeof code === "string" &&
    Object.prototype.hasOwnProperty.call(ja.errors, code)
  ) {
    return ja.errors[code as ApiErrorCode];
  }
  return ja.errors.llm_failed;
}

export function SessionCore({
  sessionActive,
  onUnauthorized,
  storagePrefix,
  showMendanNote,
  intro,
  product = "mendan",
  material = null,
  showNavbar = false,
  navbarExtras,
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
  }, [storagePrefix]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const handleModelChange = (next: string) => {
    setModel(next);
    window.localStorage.setItem(`${storagePrefix}:v1:model`, next);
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
        confirmLabel: ja.sessionEndButton,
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
                  body: material.body,
                  keyPoints: material.keyPoints,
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
            messageForErrorCode(errorCode),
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

  // The shared navbar, in the 朝礼 format: product
  // switcher, model picker (locked to a plain name while a
  // session is active — the choice cannot change mid-session),
  // and the two-line usage meter. Full-page surfaces only;
  // the Q&A pop-up keeps its own header instead.
  const navbar = showNavbar ? (
    <div className="flex flex-wrap items-start gap-3 border-b border-mist bg-white px-3 py-2">
      <div className="mr-2">
        <ProductSwitcher current={product} />
      </div>
      <div className="flex items-start gap-2">
        <label
          htmlFor={`${storagePrefix}-model`}
          className="pt-1.5 text-[13px] font-semibold"
        >
          {ja.llmLabel}
        </label>
        <div className="w-64">
          {phase === "active" ? (
            <p className="flex min-h-9 items-center rounded border border-mist bg-paper px-2.5 text-[13px] font-semibold whitespace-nowrap text-coal">
              {activeModel?.displayName ?? model}
            </p>
          ) : (
            <ModelPicker
              id={`${storagePrefix}-model`}
              product={product}
              value={model}
              onChange={handleModelChange}
              paidDisabled={paidDisabled}
            />
          )}
        </div>
      </div>
      <UsageMeter parts={meter.usageParts} />
      {navbarExtras ? (
        <div className="ml-auto flex items-start gap-3">{navbarExtras}</div>
      ) : null}
    </div>
  ) : null;

  // With a navbar, the phase content sits in the centred
  // page container under the full-width bar; without one
  // (the pop-up) the content renders exactly as before.
  const wrapWithNavbar = (content: ReactNode): ReactNode =>
    showNavbar ? (
      <div className="flex min-h-0 flex-1 flex-col">
        {navbar}
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 overflow-y-auto p-4">
          {content}
        </div>
      </div>
    ) : (
      content
    );

  if (phase === "setup") {
    return wrapWithNavbar(
      <div className="flex flex-col gap-4">
        {intro}
        <section className="rounded-2xl border border-mist bg-white shadow-sm p-5">
          <div className="grid gap-4 sm:grid-cols-2">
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
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-semibold">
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
            {!showNavbar ? (
              <div className="flex items-end gap-3">
                <ModelPicker
                  id={`${storagePrefix}-model`}
                  product={product}
                  value={model}
                  onChange={handleModelChange}
                  paidDisabled={paidDisabled}
                />
                {meter.usageParts ? (
                  <p className="pb-2 text-sm text-coal">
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

        <div className="grid gap-4 lg:grid-cols-2">
          <ConsentPanel
            title={ja.sessionConsentStaffTitle}
            texts={staffTexts}
            showMendanNote={showMendanNote}
            agreed={staffAgreed}
            onAgree={setStaffAgreed}
          />
          <ConsentPanel
            title={ja.sessionConsentWorkerTitle}
            texts={workerTexts}
            showMendanNote={showMendanNote}
            agreed={workerAgreed}
            onAgree={setWorkerAgreed}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={startSession}
            disabled={!canStart}
            className="rounded bg-ink px-5 py-2.5 font-semibold text-white disabled:cursor-not-allowed disabled:bg-mist disabled:text-coal"
          >
            {ja.sessionStartButton}
          </button>
          {!canStart ? (
            <p className="text-sm text-coal">
              {ja.sessionConsentRequired}
            </p>
          ) : null}
          <p className="text-sm text-coal">{ja.sessionMicPromptNote}</p>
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

  return wrapWithNavbar(
    <div className="flex flex-col gap-3">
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
        {!showNavbar ? (
          <span>
            <span className="font-semibold">{ja.llmLabel}：</span>
            {activeModel?.displayName ?? model}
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
        <button
          type="button"
          onClick={() => {
            void endSession();
          }}
          className="ml-auto rounded border border-red-700 px-3 py-1.5 font-semibold text-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
        >
          {ja.sessionEndButton}
        </button>
        <span className="w-full text-xs text-coal">
          {ja.sessionLockedNote}
        </span>
      </section>

      {activeModel && !activeModel.paid ? (
        <p className="rounded border border-mist bg-paper px-3 py-2 text-sm text-coal">
          {freeWarningText}
        </p>
      ) : null}

      <section
        role="status"
        aria-label={ja.sessionStripLabel}
        className="flex min-h-10 flex-col gap-1 rounded border-2 border-ink bg-paper px-3 py-2 text-sm"
      >
        {notices.length === 0 ? (
          <p className="text-coal">{ja.sessionStripLabel}</p>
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
  body: string;
  keyPoints: string[];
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
  // Full-page surfaces (the 面談 page) show the shared
  // navbar in the 朝礼 format — product switcher, model
  // picker, usage meter — above the phase content, which
  // then sits in the page container. The 教育 Q&A pop-up
  // leaves it off: it has its own header.
  showNavbar?: boolean;
  // Extra controls at the navbar's right end (the host
  // page's session warning and delete-session button).
  navbarExtras?: ReactNode;
  // The active slide on the Kyouiku pop-up (KYO-11, KYO-12);
  // its presence switches the context from the division/topic
  // fields to the material itself.
  material?: SessionMaterial | null;
}

function ConsentPanel({
  title,
  texts,
  showMendanNote,
  agreed,
  onAgree,
}: {
  title: string;
  texts: ReturnType<typeof getSessionTexts>;
  showMendanNote: boolean;
  agreed: boolean;
  onAgree: (next: boolean) => void;
}) {
  return (
    <section className="rounded-2xl border border-mist bg-white shadow-sm p-5">
      <h2 className="font-semibold">{title}</h2>
      <h3 className="mt-3 font-semibold">{texts.consentTitle}</h3>
      <p className="mt-1 text-sm leading-relaxed text-coal">
        {texts.consentBody}
      </p>
      {showMendanNote ? (
        <p className="mt-2 text-sm leading-relaxed text-coal">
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
}) {
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border border-mist bg-white shadow-sm">
      <header className="bg-mist px-4 py-2 text-sm font-semibold text-ink">
        {sourceLabel} → {targetLabel}
      </header>
      <div className="flex h-72 flex-col gap-3 overflow-y-auto p-4">
        {entries.length === 0 ? (
          <p className="text-sm text-coal">{ja.sessionTranscriptEmpty}</p>
        ) : (
          entries.map((entry) => (
            <TurnEntryView
              key={entry.id}
              entry={entry}
              side={side}
              workerLang={workerLang}
              onRevert={onRevert}
            />
          ))
        )}
      </div>
      <div className="flex flex-col gap-2 border-t border-mist p-4">
        <textarea
          value={input}
          rows={3}
          placeholder={ja.sessionInputPlaceholder}
          onChange={(event) => {
            onInputChange(event.target.value);
          }}
          className="field"
        />
        {listening ? (
          <p className="text-sm text-coal">
            {ja.sessionListeningLabel}
            {interim !== "" ? ` ${interim}` : ""}
          </p>
        ) : null}
        {!asrSupported ? (
          <p className="text-sm text-coal">{ja.sessionAsrUnsupported}</p>
        ) : null}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onMic}
            disabled={!asrSupported || translating}
            aria-pressed={listening}
            className="flex-1 rounded bg-ink px-4 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:bg-mist disabled:text-coal"
          >
            {ja.sessionMicLabel}
            {listening ? `（${ja.sessionListeningLabel}）` : ""}
          </button>
          <button
            type="button"
            onClick={onSubmit}
            disabled={
              translating || listening || input.trim() === ""
            }
            className="rounded border border-ink px-5 py-3 font-semibold text-ink disabled:cursor-not-allowed disabled:border-mist disabled:text-coal"
          >
            {ja.translateButton}
          </button>
        </div>
      </div>
    </section>
  );
}

function TurnEntryView({
  entry,
  side,
  workerLang,
  onRevert,
}: {
  entry: TurnEntry;
  side: Side;
  workerLang: LanguageCode;
  onRevert: (entry: TurnEntry) => void;
}) {
  const [inspected, setInspected] = useState<number | null>(null);
  // The translation's language is the other side's: a
  // Japanese turn lands in the worker's language, a worker
  // turn lands in Japanese.
  const translationCode = side === "ja" ? workerLang : "ja";
  return (
    <article className="rounded border border-mist p-3">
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
        <p className="mt-1 text-xs text-coal">
          {ja.sessionOriginalLabel}：「{entry.corrections[inspected].from}」
        </p>
      ) : null}
      <div className="mt-2 flex items-start gap-2 border-t border-mist pt-2">
        <p
          lang={translationCode}
          aria-live="polite"
          className={`flex-1 leading-relaxed ${
            translationCode === "my" ? "font-output-my" : ""
          }`}
        >
          {entry.translation}
        </p>
        <SpeakButton code={translationCode} text={entry.translation} />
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
          className="mt-2 min-h-9 rounded border border-ink px-3 py-1 text-sm font-semibold text-ink"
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
