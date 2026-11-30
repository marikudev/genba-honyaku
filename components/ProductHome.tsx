import Link from "next/link";

import { useConfirmDialog } from "@/components/ConfirmDialog";
import { ja } from "@/lib/i18n/ja";

// ProductHome — the Shokuba Connect home shown after the shared
// gate: the operator picks which product to open, in the order
// 朝礼, 教育, 面談. All three lead to their workspaces.
// The delete-session button lives here as well as in the
// workspace, so a session can be ended from the home too.
export function ProductHome({
  onDeleteSession,
  sessionWarning,
}: {
  onDeleteSession: () => void;
  sessionWarning: string | null;
}) {
  const { askConfirm, confirmDialog } = useConfirmDialog();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-mist bg-white px-4 py-3">
        <h1 className="text-lg font-bold">{ja.shokubaTitle}</h1>
        {sessionWarning ? (
          <p className="text-sm font-semibold text-coal">
            {sessionWarning}
          </p>
        ) : null}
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
          className="ml-auto min-h-10 rounded bg-red-600 px-3 py-1.5 text-sm font-bold text-white"
        >
          {ja.deleteSessionButton}
        </button>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 overflow-y-auto p-4">
        <p className="text-sm text-graphite">{ja.productHomeLead}</p>

        <section className="rounded-2xl border border-mist bg-white shadow-sm p-5">
          <h2 className="text-base font-bold">{ja.appTitle}</h2>
          <p className="mt-1 text-sm leading-relaxed text-coal">
            {ja.choureiTagline}
          </p>
          <Link
            href="/chourei"
            className="mt-3 inline-block rounded border border-ink px-4 py-2 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {ja.openButton}
          </Link>
        </section>

        <section className="rounded-2xl border border-mist bg-white shadow-sm p-5">
          <h2 className="text-base font-bold">{ja.kyouikuName}</h2>
          <p className="mt-1 text-sm leading-relaxed text-coal">
            {ja.kyouikuTagline}
          </p>
          <Link
            href="/kyouiku"
            className="mt-3 inline-block rounded border border-ink px-4 py-2 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {ja.openButton}
          </Link>
        </section>

        <section className="rounded-2xl border border-mist bg-white shadow-sm p-5">
          <h2 className="text-base font-bold">{ja.mendanName}</h2>
          <p className="mt-1 text-sm leading-relaxed text-coal">
            {ja.mendanTagline}
          </p>
          <Link
            href="/mendan"
            className="mt-3 inline-block rounded border border-ink px-4 py-2 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {ja.openButton}
          </Link>
        </section>
      </main>
      {confirmDialog}
    </div>
  );
}
