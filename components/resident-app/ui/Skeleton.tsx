import { cn } from "../../ui/cn";

// Szkielet listy wyników z prototypu: belki #1F1F22 (radius 4), cały wiersz pulsuje sg-skel 1100 ms,
// kolejne wiersze z opóźnieniem 0 / 140 / 280 ms — fala zamiast synchronicznego mrugania.

export function SkeletonBar({ width, height, className }: { width: number; height: number; className?: string }) {
  // Wymiary są danymi (różne w każdym wierszu), więc idą przez style.
  return <span className={cn("block rounded-[4px] bg-sg-surface-2", className)} style={{ width, height }} />;
}

/** Jeden wiersz szkieletu: dwie belki po lewej (nazwa, opis) i cena po prawej (44×15). */
export function SkeletonRow({ delayMs, titleW, metaW }: { delayMs: number; titleW: number; metaW: number }) {
  return (
    <div
      className="flex items-center justify-between px-[12px] py-[14px]"
      style={{ animation: `sg-skel 1100ms ease-in-out ${delayMs}ms infinite` }}
    >
      <div className="flex flex-col gap-[9px]">
        <SkeletonBar width={titleW} height={15} />
        <SkeletonBar width={metaW} height={11} />
      </div>
      <SkeletonBar width={44} height={15} />
    </div>
  );
}

/** Gotowy szkielet listy wyników (3 wiersze, wymiary z prototypu), role="status" z etykietą. */
export function ResultsSkeleton() {
  return (
    <div role="status" aria-label="Szukamy obiektów" className="flex flex-col gap-[2px]">
      <SkeletonRow delayMs={0} titleW={150} metaW={200} />
      <SkeletonRow delayMs={140} titleW={128} metaW={180} />
      <SkeletonRow delayMs={280} titleW={140} metaW={190} />
    </div>
  );
}
