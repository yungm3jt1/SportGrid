"use client";

import { useCallback, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { prefersReducedMotion } from "../map/camera";

// Przeciąganie arkusza za uchwyt (lista wyników: 396 ↔ 520). W trakcie gestu piszemy tylko transform
// warstwy (bez stanu Reacta = bez renderów w każdej klatce); po puszczeniu rzutujemy prędkość palca
// (~180 ms jak hamowanie w iOS) i dociągamy do bliższego punktu krzywą arkusza.
// Zwykłe stuknięcie (< 6 px ruchu) zostaje kliknięciem przycisku — klawiatura i VoiceOver działają jak dotąd.

/** Poniżej tego ruchu gest jest stuknięciem (przełącznik), nie przeciąganiem. */
const TAP_SLOP_PX = 6;
/** Opór poza skrajnymi punktami („guma” jak w natywnych arkuszach). */
const RUBBER = 0.35;
/** Rzut prędkości: gdzie arkusz by się zatrzymał, gdyby palec go „rzucił”. */
const PROJECT_MS = 180;
/** Próbki prędkości z ostatnich ~100 ms — starsze zafałszowują rzut po zatrzymaniu palca. */
const SAMPLE_WINDOW_MS = 100;
/** Pełne dociągnięcie = czas arkusza z prototypu; krótszy dystans = krócej (ta sama krzywa). */
const SNAP_MS_MAX = 480;
const SNAP_MS_MIN = 220;

interface DragState {
  id: number;
  y0: number;
  h0: number;
  h: number;
  moved: boolean;
  samples: { t: number; y: number }[];
}

export interface SheetDragOptions {
  /** Warstwa arkusza (ta z transformem). */
  layerRef: RefObject<HTMLElement | null>;
  /** Bieżąca wysokość (px, bez wstawek iOS). */
  current: number;
  /** Punkty przyciągania (px). */
  snaps: readonly number[];
  /** Transform dla wysokości w px (to samo wyrażenie co w renderze). */
  transformFor: (h: number) => string;
  /** Start gestu: Sheet powiększa treść do najwyższego punktu, żeby pod palcem nie było pustki. */
  onDragStart: () => void;
  /** Koniec gestu na wysokości `h` (może równać się `current` — wtedy Sheet sam przywraca treść). */
  onSnap: (h: number) => void;
}

export function useSheetDrag(opts: SheetDragOptions) {
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const drag = useRef<DragState | null>(null);
  // Po przeciągnięciu przeglądarka i tak wyśle `click` — ten jeden trzeba zignorować.
  const swallowClick = useRef(false);

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const h0 = optsRef.current.current;
    swallowClick.current = false;
    drag.current = { id: e.pointerId, y0: e.clientY, h0, h: h0, moved: false, samples: [{ t: e.timeStamp, y: e.clientY }] };
  }, []);

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    const o = optsRef.current;
    const layer = o.layerRef.current;
    if (!d || d.id !== e.pointerId || !layer) return;
    const dy = e.clientY - d.y0;
    if (!d.moved) {
      if (Math.abs(dy) < TAP_SLOP_PX) return;
      d.moved = true;
      layer.style.transition = "none";
      o.onDragStart();
    }
    const lo = Math.min(...o.snaps);
    const hi = Math.max(...o.snaps);
    let h = d.h0 - dy;
    if (h > hi) h = hi + (h - hi) * RUBBER;
    else if (h < lo) h = lo - (lo - h) * RUBBER;
    d.h = h;
    layer.style.transform = o.transformFor(h);
    d.samples.push({ t: e.timeStamp, y: e.clientY });
    while (d.samples.length > 2 && e.timeStamp - d.samples[0].t > SAMPLE_WINDOW_MS) d.samples.shift();
  }, []);

  const finish = useCallback((e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.moved) return; // stuknięcie — obsłuży je onClick
    swallowClick.current = !cancelled;
    const o = optsRef.current;
    const layer = o.layerRef.current;
    const a = d.samples[0];
    const b = d.samples[d.samples.length - 1];
    const v = (a.y - b.y) / Math.max(1, b.t - a.t); // px/ms, dodatnia = w górę
    const projected = d.h + (cancelled ? 0 : v * PROJECT_MS);
    const target = o.snaps.reduce((p, c) => (Math.abs(c - projected) < Math.abs(p - projected) ? c : p));
    if (layer) {
      const span = Math.max(1, Math.max(...o.snaps) - Math.min(...o.snaps));
      const ms = prefersReducedMotion()
        ? 0
        : Math.round(Math.min(SNAP_MS_MAX, Math.max(SNAP_MS_MIN, (SNAP_MS_MAX * Math.abs(target - d.h)) / span)));
      // Wracamy do przejścia z klasy (krzywa arkusza); czas tylko dla tego jednego dociągnięcia.
      layer.style.transition = "";
      layer.style.transitionDuration = ms ? `${ms}ms` : "";
      layer.style.transform = o.transformFor(target);
    }
    o.onSnap(target);
  }, []);

  const onPointerUp = useCallback((e: ReactPointerEvent<HTMLElement>) => finish(e, false), [finish]);
  const onPointerCancel = useCallback((e: ReactPointerEvent<HTMLElement>) => finish(e, true), [finish]);

  /** true = ten click kończy przeciąganie, a nie jest stuknięciem. Zużywa flagę. */
  const consumeDragClick = useCallback(() => {
    const was = swallowClick.current;
    swallowClick.current = false;
    return was;
  }, []);

  return { handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel }, consumeDragClick };
}
