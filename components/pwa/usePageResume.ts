"use client";
/**
 * Wywołuje `cb` po powrocie do aplikacji: `visibilitychange` → visible oraz `pageshow` z `persisted`
 * (bfcache / przełączenie aplikacji na iOS). Standalone na iOS po wznowieniu potrafi zgłosić stary
 * rozmiar okna albo zgubić kontekst WebGL — konsument np. wywołuje `map.resize()`.
 */
import { useEffect, useRef } from "react";

/** Oba zdarzenia przychodzą często razem przy powrocie z bfcache — jedno wywołanie wystarczy. */
const DEDUP_MS = 300;

export function usePageResume(cb: () => void): void {
  // Ref zamiast zależności efektu: konsument może podawać nową funkcję w każdym renderze
  // i nie chcemy przepinać nasłuchów za każdym razem.
  const cbRef = useRef(cb);
  useEffect(() => {
    cbRef.current = cb;
  }, [cb]);

  useEffect(() => {
    let last = 0;
    const fire = () => {
      const now = Date.now();
      if (now - last < DEDUP_MS) return;
      last = now;
      cbRef.current();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") fire();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) fire();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);
}
