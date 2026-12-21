"use client";

import { AccessGate } from "@/components/AccessGate";
import { GenbaLanding } from "@/components/GenbaLanding";
import { ja } from "@/lib/i18n/ja";
import { useGateSession } from "@/hooks/useGateSession";
import { clearAllChoureiData } from "@/lib/cards";
import { clearAllDecks } from "@/lib/deck-store";

// The Genba Honyaku home (route /). One shared gate serves both
// products: until the operator passes it, this page renders the
// gate (which itself opens with the Genba landing for visitors
// without a stored key). There is no hub (Opsi 1 Tahap D):
// after the gate the landing itself is the workspace chooser,
// each entry deep-linking to its route.
export default function GenbaHomePage() {
  const session = useGateSession();

  // Until the stored consent has been read, render nothing:
  // flashing the gate at an already-verified operator would be
  // confusing.
  if (!session.ready) {
    return <div className="flex flex-1 flex-col" />;
  }

  if (!session.ack) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <AccessGate
          initialError={session.gateError}
          onVerified={session.persistVerified}
          navigateOnVerified
        />
      </div>
    );
  }

  // Ending the session from the home wipes the same things the
  // workspace's delete-session wipes (see the /chourei page):
  // the server cookie, every stored card and draft, and the
  // consent record.
  const handleDeleteSession = async () => {
    try {
      await fetch("/api/logout", { method: "POST" });
    } catch {
      // The local wipe below still applies.
    }
    clearAllChoureiData(window.sessionStorage);
    clearAllChoureiData(window.localStorage);
    // GC-04: the decks go too (browser database, every tab).
    void clearAllDecks();
    session.clear();
  };

  return (
    <>
      <GenbaLanding
        onStart={(destination) => {
          window.location.assign(destination ?? "/chourei");
        }}
      />
      <button
        type="button"
        onClick={() => {
          void handleDeleteSession();
        }}
        className="fixed bottom-4 left-4 z-50 inline-flex min-h-10 items-center justify-center rounded-full bg-red-700 px-[18px] text-sm font-semibold whitespace-nowrap text-white shadow-[0_1px_2px_rgb(89_89_89/0.12)] hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
      >
        {ja.deleteSessionButton}
      </button>
    </>
  );
}
