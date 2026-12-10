import { cn } from "../ui/cn";

/** Znak SportGrid: siatka 2×2 (obiekty w sieci) z jednym polem „wolnym” w kolorze sygnału. */
export function BrandMark({ tone = "light", withName = true, className }: { tone?: "light" | "dark"; withName?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <svg viewBox="0 0 28 28" className="size-7 shrink-0" aria-hidden="true">
        <rect width="28" height="28" rx="8" fill={tone === "dark" ? "#e8efe9" : "#13201d"} />
        <rect x="6" y="6" width="7" height="7" rx="2" fill={tone === "dark" ? "#13201d" : "#ffffff"} opacity=".9" />
        <rect x="15" y="6" width="7" height="7" rx="2" fill="#c9f04f" />
        <rect x="6" y="15" width="7" height="7" rx="2" fill={tone === "dark" ? "#13201d" : "#ffffff"} opacity=".9" />
        <rect x="15" y="15" width="7" height="7" rx="2" fill={tone === "dark" ? "#13201d" : "#ffffff"} opacity=".9" />
      </svg>
      {withName && <span className={cn("font-display text-[17px] font-semibold tracking-tight", tone === "dark" ? "text-night-ink" : "text-ink")}>SportGrid</span>}
    </span>
  );
}
