"use client";

import { AccessGate } from "@/components/AccessGate";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import { SessionCore } from "@/components/SessionCore";
import { useGateSession } from "@/hooks/useGateSession";
import { clearAllChoureiData } from "@/lib/cards";
import { clearAllDecks } from "@/lib/deck-store";
import { ja } from "@/lib/i18n/ja";

// The 面談 page: the shared conversation-session core (PRD
// section 7) as a full page, behind the shared gate. The
// setup phase carries the product introduction and its three
// governing principles; the session itself is the core. The
// transcript is never stored (MND-03) — it lives in the
// core's memory and ends with the session.
export default function MendanPage() {
  const session = useGateSession();
  const { askConfirm, confirmDialog } = useConfirmDialog();

  const handleDeleteSession = async () => {
    if (
      !(await askConfirm({
        message: ja.deleteSessionConfirmMessage,
        confirmLabel: ja.deleteSessionButton,
        danger: true,
      }))
    ) {
      return;
    }
    await fetch("/api/logout", { method: "POST" }).catch(() => null);
    clearAllChoureiData(window.localStorage);
    clearAllChoureiData(window.sessionStorage);
    window.localStorage.removeItem("kyouiku:v1:model");
    window.localStorage.removeItem("kyouiku:v1:langs");
    window.localStorage.removeItem("mendan:v1:model");
    window.localStorage.removeItem("mendan:v1:lang");
    window.sessionStorage.removeItem("mendan:v1:sidebar-hidden");
    window.sessionStorage.removeItem("kyouiku:v1:sidebar-hidden");
    void clearAllDecks();
    session.clear();
    window.location.assign("/");
  };

  if (!session.ready) {
    return <div className="flex min-h-0 flex-1 flex-col" />;
  }

  if (!session.ack) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <AccessGate
          initialError={session.gateError}
          onVerified={session.handleVerified}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SessionCore
          sidebar
          sessionWarning={session.sessionWarning}
          sidebarBottom={
            <button
              type="button"
              onClick={() => {
                void handleDeleteSession();
              }}
              className="inline-flex min-h-10 items-center justify-center rounded-sm bg-red-700 px-3 text-xs font-semibold text-white shadow-[0_1px_2px_rgb(89_89_89/0.12)] hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
            >
              {ja.deleteSessionButton}
            </button>
          }
          sessionActive={session.ack !== null}
          onUnauthorized={() => {
            session.clear();
          }}
          storagePrefix="mendan"
          showMendanNote
          intro={
            <div className="flex flex-col gap-3">
              <p className="leading-relaxed text-[#6B6B6B]">{ja.mendanIntro}</p>
              <div className="grid gap-3 lg:grid-cols-3">
                {ja.mendanPrinciples.map((principle) => (
                  <section
                    key={principle.title}
                    className="rounded-2xl bg-white p-4 text-[#6B6B6B] shadow-[0_1px_2px_rgb(89_89_89/0.06),0_0_0_1px_#ECECEC]"
                  >
                    <h2 className="font-semibold">{principle.title}</h2>
                    <p className="mt-1 text-sm leading-relaxed">
                      {principle.text}
                    </p>
                  </section>
                ))}
              </div>
            </div>
          }
        />
      {confirmDialog}
    </div>
  );
}
