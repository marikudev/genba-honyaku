import { ja } from "@/lib/i18n/ja";

// Genba 翻訳 landing — design awal restored on Malik's order
// 2026-12-20 (full-viewport hero illustration, dark gradient
// from the right, transparent copy column), keeping the
// current name, deep-link workspace entries, and the
// provider logos that follow the lineup.
export function GenbaLanding({ onStart }: GenbaLandingProps) {
  const workspaces = [
    { path: "/chourei", name: ja.appTitle, tagline: ja.choureiTagline },
    { path: "/kyouiku", name: ja.kyouikuName, tagline: ja.kyouikuTagline },
    { path: "/mendan", name: ja.mendanName, tagline: ja.mendanTagline },
  ] as const;
  return (
    <section className="fixed inset-0 z-40 overflow-y-auto">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/home-bg-lite.webp"
        alt=""
        aria-hidden="true"
        className="fixed inset-0 h-full w-full object-cover"
      />
      <div
        aria-hidden="true"
        className="fixed inset-0"
        style={{
          background:
            "linear-gradient(to left, rgba(255,255,255,0.72) 0%, rgba(255,255,255,0.45) 42%, rgba(255,255,255,0) 72%)",
        }}
      />
      <div className="relative flex min-h-full">
        <div className="my-auto ml-auto flex w-full flex-col gap-6 px-5 py-14 text-[#6B6B6B] sm:px-8 lg:w-[44%] lg:px-10">
          <div className="flex flex-col gap-5">
            <h1 className="text-2xl font-bold sm:text-3xl">
              {ja.genbaTitle}
            </h1>
            <p className="leading-relaxed text-[#6B6B6B] ">
              {ja.genbaLead}
            </p>
          </div>
          <div className="flex flex-col">
            {workspaces.map((workspace) => (
              <button
                key={workspace.path}
                type="button"
                onClick={() => {
                  onStart(workspace.path);
                }}
                className="flex items-start gap-5 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
              >
                <span className="w-16 shrink-0 text-base font-bold">
                  {workspace.name}
                </span>
                <span className="flex-1 text-sm leading-relaxed text-[#6B6B6B]">
                  {workspace.tagline}
                </span>
              </button>
            ))}
            {ja.homeFeatures.map((feature) => (
              <div key={feature.title} className="py-3">
                <h3 className="font-semibold ">
                  {feature.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#6B6B6B]">
                  {feature.text}
                </p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2.5">
              <div
                aria-hidden="true"
                className="h-9 w-[132px] shrink-0 overflow-hidden"
              >
                <div className="logo-rotator-track flex flex-col">
                  {[
                    { src: "/logos/openai-logo.svg", cls: "h-[26px]" },
                    { src: "/logos/nvidia-logo.svg", cls: "h-[22px]" },
                    { src: "/logos/openai-logo.svg", cls: "h-[26px]" },
                  ].map((logo, index) => (
                    <div
                      key={`${logo.src}-${index}`}
                      className="flex h-9 items-center justify-center px-2"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={logo.src}
                        alt=""
                        className={`${logo.cls} w-auto max-w-[116px] object-contain brightness-0 opacity-45`}
                      />
                    </div>
                  ))}
                </div>
              </div>
              <span className="text-base font-semibold ">
                {ja.homeAiCheckLine}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                onStart();
              }}
              className="start-button-pulse ml-auto mr-16 rounded-full bg-[#ECECEC] px-6 py-3 text-base font-semibold text-[#6B6B6B] shadow-[0_0_0_1px_#D0D0D0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B6B6B]"
            >
              {ja.homeStartButton}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export type LandingDestination = "/chourei" | "/kyouiku" | "/mendan";

interface GenbaLandingProps {
  onStart: (destination?: LandingDestination) => void;
}
