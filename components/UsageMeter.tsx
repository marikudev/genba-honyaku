// The usage meter (GC-05). The default stacked format is
// the navbar format shared by Kyouiku and the session
// screens: two small lines beside the model picker — the
// label, then the amount directly under it — so it stays
// readable without taking the picker's width. The inline
// variant is for the Chourei sidebar (Tahap C1), where the
// locked layout puts one small row under the model field:
// label and amount side by side. Null parts hide it (usage
// unavailable).
export function UsageMeter({
  parts,
  className,
  variant = "stacked",
}: {
  parts: { label: string; amount: string; green: boolean } | null;
  className?: string;
  variant?: "stacked" | "inline";
}) {
  if (!parts) {
    return null;
  }
  if (variant === "inline") {
    return (
      <div
        className={`flex shrink-0 items-baseline gap-2 leading-tight ${className ?? ""}`}
      >
        <span className="text-[14px] whitespace-nowrap text-graphite">
          {parts.label}
        </span>
        <span
          className={
            parts.green
              ? "text-sm font-semibold whitespace-nowrap text-green-700"
              : "text-sm font-semibold whitespace-nowrap text-graphite"
          }
        >
          {parts.amount}
        </span>
      </div>
    );
  }
  return (
    <div
      className={`flex shrink-0 flex-col leading-tight ${className ?? ""}`}
    >
      <span className="text-xs whitespace-nowrap text-graphite">
        {parts.label}
      </span>
      <span
        className={
          parts.green
            ? "text-xs font-semibold whitespace-nowrap text-green-700"
            : "text-xs font-semibold whitespace-nowrap text-ink"
        }
      >
        {parts.amount}
      </span>
    </div>
  );
}
