"use client";

import { useCallback, useEffect, useState } from "react";

/** Preferencje mieszkańca z opcjonalnego onboardingu. Tylko w tej przeglądarce (localStorage) — nie trafiają na serwer. */
export interface Prefs {
  sports: string[];
  district: string | null;
  mode: "solo" | "group" | null;
  stepFree: boolean;
}

const KEY = "sportgrid.prefs.v1";
const DISMISS = "sportgrid.prefs.dismissed";

function read<T>(k: string, fallback: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function usePrefs() {
  const [prefs, setPrefsState] = useState<Prefs | null>(null);
  const [dismissed, setDismissed] = useState(true);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setPrefsState(read<Prefs | null>(KEY, null));
    setDismissed(read<boolean>(DISMISS, false));
    setLoaded(true);
  }, []);

  const save = useCallback((p: Prefs) => {
    setPrefsState(p);
    try {
      localStorage.setItem(KEY, JSON.stringify(p));
    } catch {
      /* tryb prywatny — preferencje działają do odświeżenia */
    }
  }, []);

  const dismiss = useCallback(() => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS, "true");
    } catch {
      /* jw. */
    }
  }, []);

  const reset = useCallback(() => {
    setPrefsState(null);
    setDismissed(false);
    try {
      localStorage.removeItem(KEY);
      localStorage.removeItem(DISMISS);
    } catch {
      /* jw. */
    }
  }, []);

  return { prefs, save, dismissed, dismiss, reset, loaded };
}
