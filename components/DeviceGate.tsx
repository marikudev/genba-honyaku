"use client";

import { useEffect, useState, type ReactNode } from "react";

import { isDesktopDevice } from "@/lib/device";
import { ja } from "@/lib/i18n/ja";

// The app-wide device gate (PRD section 4, GC-16): the app
// is desktop-only, so a phone or tablet gets a full-screen
// notice instead of the app — before the key gate, before
// any product screen. The check runs once on mount in the
// root layout, so it covers every route. Until it has run,
// a neutral blank stands in (the same warm-up the app's
// storage reads already produce), so a desktop visitor never
// sees the notice flash and a blocked visitor never sees
// the app.
export function DeviceGate({ children }: { children: ReactNode }) {
  const [blocked, setBlocked] = useState<boolean | null>(null);

  // Reading the navigator is an external-system sync, hence
  // the scoped lint disable (same pattern as the storage
  // hooks).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    setBlocked(
      !isDesktopDevice(navigator.userAgent, navigator.maxTouchPoints),
    );
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  if (blocked === null) {
    return <div className="flex flex-1 flex-col" />;
  }
  if (!blocked) {
    return <>{children}</>;
  }
  return (
    <div className="flex flex-1 items-center justify-center bg-paper px-6">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-bold text-ink">
          {ja.deviceNoticeTitle}
        </h1>
        <p className="mt-3 leading-relaxed text-coal">
          {ja.deviceNoticeBody}
        </p>
      </div>
    </div>
  );
}
