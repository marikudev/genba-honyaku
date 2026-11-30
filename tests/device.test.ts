import { describe, expect, it } from "vitest";

import { classifyDevice, isDesktopDevice } from "@/lib/device";

// Representative user agents (GC-16: device-class blocking,
// never window size; touch alone never blocks a PC).
const UA = {
  windowsChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  macSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  linuxFirefox:
    "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  ipadSafari:
    "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  androidPhone:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidTablet:
    "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
} as const;

describe("classifyDevice (desktop-only access, GC-16)", () => {
  it("allows PCs and laptops, at any touch capability", () => {
    expect(classifyDevice(UA.windowsChrome, 0)).toBe("desktop");
    // A Windows touch laptop: touch points present, still a PC.
    expect(classifyDevice(UA.windowsChrome, 10)).toBe("desktop");
    expect(classifyDevice(UA.macSafari, 0)).toBe("desktop");
    expect(classifyDevice(UA.linuxFirefox, 0)).toBe("desktop");
    expect(isDesktopDevice(UA.windowsChrome, 10)).toBe(true);
  });

  it("blocks phones", () => {
    expect(classifyDevice(UA.iphoneSafari, 5)).toBe("mobile");
    expect(classifyDevice(UA.androidPhone, 5)).toBe("mobile");
    expect(isDesktopDevice(UA.iphoneSafari, 5)).toBe(false);
  });

  it("blocks tablets, including an iPad disguised as a Mac", () => {
    expect(classifyDevice(UA.ipadSafari, 5)).toBe("tablet");
    expect(classifyDevice(UA.androidTablet, 5)).toBe("tablet");
    // iPadOS desktop mode: Macintosh user agent, but an iPad
    // reports touch points where a real Mac reports none.
    expect(classifyDevice(UA.macSafari, 5)).toBe("tablet");
    expect(classifyDevice(UA.macSafari, 0)).toBe("desktop");
  });
});
