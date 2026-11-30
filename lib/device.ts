// Device classification for the desktop-only access rule
// (PRD section 4, GC-16). The app is designed for PC/laptop
// use — wide multi-panel layout, desktop-Edge speech
// recognition, an operator at a desk — so phones and tablets
// are turned away before the key gate with a notice screen.
//
// The classification is by device class, never by window
// size: a PC is always allowed, however narrow its window.
// It reads the browser's user-agent string plus, for one
// known disguise, the touch-point count: iPadOS in desktop
// mode sends a Macintosh user agent, but a real Mac reports
// zero touch points while an iPad reports several. Touch
// alone never blocks — a Windows touch laptop keeps its
// Windows user agent and stays a desktop.

export type DeviceClass = "desktop" | "mobile" | "tablet";

export function classifyDevice(
  userAgent: string,
  maxTouchPoints: number,
): DeviceClass {
  const ua = userAgent;
  if (/iPad/.test(ua)) {
    return "tablet";
  }
  // iPadOS desktop mode masquerading as a Mac.
  if (/Macintosh/.test(ua) && maxTouchPoints > 1) {
    return "tablet";
  }
  if (/iPhone|iPod/.test(ua)) {
    return "mobile";
  }
  // Android phones carry the "Mobile" token; Android tablets
  // omit it.
  if (/Android/.test(ua)) {
    return /Mobile/.test(ua) ? "mobile" : "tablet";
  }
  if (/Windows Phone|IEMobile|BlackBerry|webOS|Opera Mini|Opera Mobi/.test(ua)) {
    return "mobile";
  }
  if (/Kindle|Silk|PlayBook|Tablet/.test(ua)) {
    return "tablet";
  }
  // Generic mobile token (e.g. Firefox for Android).
  if (/Mobi/.test(ua)) {
    return "mobile";
  }
  return "desktop";
}

export function isDesktopDevice(
  userAgent: string,
  maxTouchPoints: number,
): boolean {
  return classifyDevice(userAgent, maxTouchPoints) === "desktop";
}
