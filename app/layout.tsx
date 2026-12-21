import type { Metadata } from "next";
import {
  Google_Sans,
  Noto_Sans_JP,
  Noto_Sans_Myanmar,
  Roboto,
  Roboto_Mono,
} from "next/font/google";
import type { ReactNode } from "react";

import { DeviceGate } from "@/components/DeviceGate";
import { MockBadge } from "@/components/MockBadge";
import { ja } from "@/lib/i18n/ja";

import "./globals.css";

// Fonts, Google Translate style (Malik 2026-12-17): Google
// Sans is the app-wide Latin UI face, like the Google
// Translate wordmark. Japanese text uses Noto Sans JP
// (variable 100-900, so the 686 accent weight is real and
// identical on Mac and Windows); Roboto covers Vietnamese
// diacritics and Portuguese latin-ext; Noto Sans Myanmar
// covers the Burmese panel. Product Sans is Google property
// and must not be used; Google Sans and Noto are SIL OFL.
// Noto Sans JP ships as unicode-range slices: the browser
// downloads only the slices a screen actually renders.
const googleSans = Google_Sans({
  variable: "--font-google-sans",
  subsets: ["latin", "latin-ext"],
});

const notoSansJp = Noto_Sans_JP({
  variable: "--font-noto-jp",
  subsets: ["latin"],
  weight: "variable",
  preload: false,
});

const roboto = Roboto({
  variable: "--font-roboto",
  subsets: ["latin", "latin-ext", "vietnamese"],
  weight: ["400", "500", "700"],
});

const notoSansMyanmar = Noto_Sans_Myanmar({
  variable: "--font-noto-myanmar",
  subsets: ["myanmar", "latin"],
  weight: ["400", "700"],
});

const robotoMono = Roboto_Mono({
  variable: "--font-roboto-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: ja.genbaTitle,
  description: ja.appDescription,
};

// The props are typed explicitly instead of using the generated
// LayoutProps helper, so `npm run check` also passes on a fresh clone
// where .next/types has not been generated yet.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="ja"
      className={`${googleSans.variable} ${notoSansJp.variable} ${roboto.variable} ${robotoMono.variable} ${notoSansMyanmar.variable} h-full antialiased`}
    >
      {/* Fixed app shell : the page itself never
          scrolls; only the card list inside the main screen scrolls. */}
      <body className="flex h-dvh flex-col overflow-hidden">
        {/* No banner lives here: the prohibition sentence sits
            above the translate button, and the gate carries it
            inside its consent box. */}
        {process.env.LLM_MODE === "mock" ? <MockBadge /> : null}
        <main className="flex min-h-0 flex-1 flex-col">
          <DeviceGate>{children}</DeviceGate>
        </main>
      </body>
    </html>
  );
}
