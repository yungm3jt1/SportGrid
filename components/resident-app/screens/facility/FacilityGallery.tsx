"use client";

import { useEffect, useRef, useState } from "react";
import { isPlaceholder, placeholderPhoto, placeholderSrc, type GalleryPhoto } from "@/lib/demo/photos";
import type { ContentKind } from "@/lib/demo/content";

// Galeria: poziomy pasek z przyciąganiem (scroll-snap) — każde zdjęcie na całą szerokość arkusza (390 px na wzorcu),
// w stałym pudełku 300 px (zdjęcie przycięte object-fit: cover, więc nic nie skacze po wczytaniu).
// Zdjęcia z Wikimedia Commons mają na sobie atrybucję (autor → strona pliku, licencja → jej tekst) —
// wymóg licencji CC BY-SA. Zdjęcia zarządcy podpisujemy „Zdjęcie: zarządca obiektu”.
// Licznik "1 / n" ogłasza czytnik (aria-live), bo przewijanie palcem nie daje innej informacji zwrotnej.

/** Bez `scrollend` (Safari < 18.2) zatwierdzamy indeks po tej przerwie w przewijaniu. */
const SCROLL_IDLE_MS = 120;

export function FacilityGallery({
  photos,
  kind,
  photo,
  onPhoto,
}: {
  photos: GalleryPhoto[];
  /** Rodzaj obiektu — ilustracja zastępcza, gdy zdjęcie się nie wczyta. */
  kind: ContentKind;
  photo: number;
  onPhoto: (n: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const count = Math.max(1, photos.length);
  // Indeks lokalny (licznik) zmienia się w trakcie przewijania i renderuje tylko galerię;
  // do store'u trafia dopiero po zatrzymaniu paska — wcześniej każdy slajd w ruchu przerysowywał
  // całą aplikację (mapę, pinezki, arkusz), gdy iOS akurat dociągał przewijanie.
  const [idx, setIdx] = useState(photo);
  const shown = Math.min(idx, count - 1);
  const onPhotoRef = useRef(onPhoto);
  onPhotoRef.current = onPhoto;
  const countRef = useRef(count);
  countRef.current = count;

  // Po zamontowaniu ustawiamy pasek na zapamiętanym zdjęciu (bez animacji) — tylko raz,
  // bo później źródłem prawdy jest sam pasek, a nie odwrotnie.
  const initial = useRef(photo);
  useEffect(() => {
    const el = ref.current;
    if (el && initial.current > 0) el.scrollLeft = initial.current * el.clientWidth;
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Prototyp: Math.round(scrollLeft / 390). Dzielimy przez faktyczną szerokość, bo rama ma do 430 px.
    const indexNow = () => Math.min(countRef.current - 1, Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    const commit = () => onPhotoRef.current(indexNow());
    const hasScrollEnd = "onscrollend" in window;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      setIdx(indexNow());
      if (!hasScrollEnd) {
        clearTimeout(idle);
        idle = setTimeout(commit, SCROLL_IDLE_MS);
      }
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    if (hasScrollEnd) el.addEventListener("scrollend", commit);
    return () => {
      clearTimeout(idle);
      el.removeEventListener("scroll", onScroll);
      if (hasScrollEnd) el.removeEventListener("scrollend", commit);
    };
  }, []);

  return (
    <div className="relative mt-[28px]">
      <div
        ref={ref}
        // Krawędź paska nie „przewija” arkusza ani nie uruchamia gestu wstecz; pion dalej przewija arkusz.
        className="sg-noscroll flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [touch-action:pan-x_pan-y]"
      >
        {photos.map((p, i) => (
          <Slide key={isPlaceholder(p) ? `ph-${p.placeholder}` : p.id} photo={p} kind={kind} first={i === 0} />
        ))}
      </div>
      <span
        aria-live="polite"
        className="absolute bottom-[14px] right-[16px] flex h-[26px] items-center rounded-[6px] bg-[rgba(9,9,11,0.78)] px-[9px] text-[12px] font-[600]"
      >
        {shown + 1} / {count}
      </span>
    </div>
  );
}

/** Jeden slajd 300 px: zdjęcie (z łagodnym pojawieniem się po wczytaniu) albo ilustracja rodzaju. */
function Slide({ photo, kind, first }: { photo: GalleryPhoto; kind: ContentKind; first: boolean }) {
  const [loaded, setLoaded] = useState(false);
  // Zewnętrzna miniatura może zniknąć (404 na Commons) — wtedy ilustracja zamiast pustego pudełka.
  const [failed, setFailed] = useState(false);
  const shown = failed && !isPlaceholder(photo) ? placeholderPhoto(kind) : photo;

  if (isPlaceholder(shown)) {
    return (
      <div data-picture-slot="" className="relative h-[300px] w-full shrink-0 snap-start overflow-hidden bg-sg-surface-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- statyczna ilustracja SVG, next/image nic tu nie daje */}
        <img src={placeholderSrc(shown.placeholder)} alt={shown.label} className="absolute inset-0 h-full w-full object-cover" />
        <span className="absolute bottom-[14px] left-[16px] flex h-[26px] items-center text-[12px] text-sg-text-2">Brak zdjęć tego obiektu</span>
      </div>
    );
  }

  const a = shown.attribution;
  return (
    <div data-picture-slot="" className="relative h-[300px] w-full shrink-0 snap-start overflow-hidden bg-sg-surface-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- zewnętrzne miniatury Commons i pliki zarządcy z API; next/image wymagałby listy domen i optymalizatora */}
      <img
        // Obraz z cache przeglądarki bywa gotowy przed podpięciem onLoad — sprawdzamy to przy montażu.
        ref={(img) => {
          if (img?.complete && img.naturalWidth > 0) setLoaded(true);
        }}
        src={shown.url}
        alt={shown.alt}
        width={shown.width}
        height={shown.height}
        loading={first ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={first ? "high" : undefined}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className="absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ease-[ease]"
        style={{ opacity: loaded ? 1 : 0 }}
      />
      {/* Atrybucja w lewym dolnym rogu (licznik po prawej): ciemny gradient trzyma kontrast ≥ 4.5:1
          na każdym zdjęciu, linki mają podkreślenie i cel dotyku 24 px. Wysokość pudełka się nie zmienia. */}
      <div className="absolute inset-x-0 bottom-0 flex flex-col justify-end bg-[linear-gradient(to_top,rgba(9,9,11,0.86),rgba(9,9,11,0.62)_55%,rgba(9,9,11,0))] pb-[9px] pl-[16px] pr-[92px] pt-[30px] text-[12px] leading-[1.35] text-sg-text">
        {shown.caption ? <span className="font-[600]">{shown.caption}</span> : null}
        {a ? (
          <span className="break-words">
            ©{" "}
            {a.sourceUrl ? (
              <a href={a.sourceUrl} target="_blank" rel="noopener noreferrer" className={ATTR_LINK}>
                {a.author}
              </a>
            ) : (
              a.author
            )}{" "}
            ·{" "}
            {a.licenceUrl ? (
              <a href={a.licenceUrl} target="_blank" rel="noopener noreferrer" className={ATTR_LINK}>
                {a.licence}
              </a>
            ) : (
              a.licence
            )}
          </span>
        ) : (
          <span className="flex min-h-[24px] items-center">Zdjęcie: zarządca obiektu</span>
        )}
      </div>
    </div>
  );
}

/** Link atrybucji: podkreślony (nie tylko kolor), wysokość dotyku 24 px bez zmiany wiersza tekstu. */
const ATTR_LINK = "inline-flex min-h-[24px] items-center underline decoration-[rgba(245,245,245,0.55)] underline-offset-[2px]";
