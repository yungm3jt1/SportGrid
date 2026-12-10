"use client";

import { useEffect, useRef, type UIEvent } from "react";
import type { DemoPhoto } from "@/lib/demo/photos";

// Galeria: poziomy pasek z przyciąganiem (scroll-snap) — każde zdjęcie na całą szerokość arkusza (390 px na wzorcu).
// Licznik "1 / 5" ogłasza czytnik (aria-live), bo przewijanie palcem nie daje innej informacji zwrotnej.
export function FacilityGallery({
  photos,
  photo,
  onPhoto,
}: {
  photos: DemoPhoto[];
  photo: number;
  onPhoto: (n: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Po zamontowaniu ustawiamy pasek na zapamiętanym zdjęciu (bez animacji) — tylko raz,
  // bo później źródłem prawdy jest sam pasek (onScroll → setPhoto), a nie odwrotnie.
  const initial = useRef(photo);
  useEffect(() => {
    const el = ref.current;
    if (el && initial.current > 0) el.scrollLeft = initial.current * el.clientWidth;
  }, []);

  const onScroll = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    // Prototyp: Math.round(scrollLeft / 390). Dzielimy przez faktyczną szerokość, bo rama ma do 430 px.
    const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
    if (i !== photo) onPhoto(i);
  };

  return (
    <div className="relative mt-[28px]">
      <div ref={ref} onScroll={onScroll} className="sg-noscroll flex snap-x snap-mandatory overflow-x-auto">
        {photos.map((p) => (
          <div
            key={p.label}
            data-picture-slot=""
            // DEMO: dopóki nie ma plików public/demo/facilities/<id>/<n>.jpg, pokazujemy placeholder z napisem.
            role={p.src ? "img" : undefined}
            aria-label={p.src ? p.label : undefined}
            className="flex h-[300px] w-full shrink-0 snap-start items-center justify-center bg-sg-surface-2 bg-cover bg-center text-[13px] text-sg-text-2"
            style={p.src ? { backgroundImage: `url(${p.src})` } : undefined}
          >
            {p.src ? null : p.label}
          </div>
        ))}
      </div>
      <span
        aria-live="polite"
        className="absolute bottom-[14px] right-[16px] flex h-[26px] items-center rounded-[6px] bg-[rgba(9,9,11,0.78)] px-[9px] text-[12px] font-[600]"
      >
        {photo + 1} / {photos.length}
      </span>
    </div>
  );
}
