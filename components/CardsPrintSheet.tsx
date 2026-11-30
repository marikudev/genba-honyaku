import type { CardList } from "@/lib/cards";
import { ja } from "@/lib/i18n/ja";
import { LANGUAGES } from "@/lib/languages";

// The print-only sheet behind the PDF export (CHO-14). It is
// always in the page but hidden on screen (`hidden print:block`)
// while the workspace root carries `print:hidden`, so the
// browser's print / save-as-PDF produces exactly this document:
// a tidy, paper-first list of the saved cards — number and
// title, the context, the Japanese source, then each stored
// translation in the canonical language order — laid out to
// stay readable when printed. Cards without a source text
// (a just-added card, never filled in) are skipped.
export function CardsPrintSheet({ cards }: { cards: CardList }) {
  const filled = cards
    .map((card, index) => ({ card, index }))
    .filter((entry) => entry.card.text !== "");
  const today = new Date().toLocaleDateString("ja-JP", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="hidden print:block">
      <h1 className="text-xl font-bold">
        {ja.appTitle} — {ja.printSheetTitle}
      </h1>
      <p className="mt-1 text-sm">{today}</p>
      {filled.map(({ card, index }) => (
          <article
            key={card.id}
            className="mt-6 border-t border-mist pt-4 [break-inside:avoid]"
          >
            <h2 className="text-base font-bold">
              {String(index + 1).padStart(2, "0")}　{card.title}
            </h2>
            <p className="mt-1 text-sm">
              {ja.divisionLabel}：{card.division}　／　{ja.topicLabel}：
              {card.topic}
            </p>
            <h3 className="mt-3 text-sm font-bold">{ja.sourceLabel}</h3>
            <p className="mt-1 leading-relaxed whitespace-pre-wrap">
              {card.text}
            </p>
            {LANGUAGES.filter(
              (lang) => card.results[lang.code] !== undefined,
            ).map((lang) => (
              <div key={lang.code} className="mt-3">
                <h3 className="text-sm font-bold">
                  {lang.uiNameJa}（{lang.panelLabel}）
                </h3>
                <p
                  className={`mt-1 leading-relaxed whitespace-pre-wrap ${
                    lang.code === "my" ? "font-output-my" : ""
                  }`}
                >
                  {card.results[lang.code]}
                </p>
              </div>
            ))}
          </article>
      ))}
    </div>
  );
}
