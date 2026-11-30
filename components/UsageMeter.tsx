// The usage meter (GC-05) in the navbar format shared by all
// three products: two small stacked lines beside the model
// picker — the label, then the amount directly under it — so
// it stays readable without taking the picker's width. Null
// parts hide it (usage unavailable).
export function UsageMeter({
  parts,
  className,
}: {
  parts: { label: string; amount: string; green: boolean } | null;
  className?: string;
}) {
  if (!parts) {
    return null;
  }
  return (
    <div
      className={`flex shrink-0 flex-col leading-tight ${className ?? ""}`}
    >
      <span className="text-[11px] whitespace-nowrap text-graphite">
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
