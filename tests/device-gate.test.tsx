import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { DeviceGate } from "@/components/DeviceGate";
import { ja } from "@/lib/i18n/ja";

const WINDOWS_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

function setNavigator(userAgent: string, maxTouchPoints: number) {
  Object.defineProperty(window.navigator, "userAgent", {
    value: userAgent,
    configurable: true,
  });
  Object.defineProperty(window.navigator, "maxTouchPoints", {
    value: maxTouchPoints,
    configurable: true,
  });
}

afterEach(() => {
  setNavigator(WINDOWS_UA, 0);
});

describe("DeviceGate (desktop-only access, GC-16)", () => {
  it("shows the app on a PC", async () => {
    setNavigator(WINDOWS_UA, 0);
    render(
      <DeviceGate>
        <p>app content</p>
      </DeviceGate>,
    );
    expect(await screen.findByText("app content")).toBeInTheDocument();
    expect(screen.queryByText(ja.deviceNoticeTitle)).toBeNull();
  });

  it("shows the notice instead of the app on a phone", async () => {
    setNavigator(IPHONE_UA, 5);
    render(
      <DeviceGate>
        <p>app content</p>
      </DeviceGate>,
    );
    expect(
      await screen.findByText(ja.deviceNoticeTitle),
    ).toBeInTheDocument();
    expect(screen.getByText(ja.deviceNoticeBody)).toBeInTheDocument();
    expect(screen.queryByText("app content")).toBeNull();
  });
});
