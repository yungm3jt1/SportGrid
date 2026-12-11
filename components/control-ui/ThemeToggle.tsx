"use client";

import { useEffect, useState } from "react";

/**
 * Przełącznik jasnego/ciemnego motywu panelu (SPORTGRID CONTROL i panel szkoły).
 * Ustawia data-theme na .sgc-root; wybór zapamiętany w localStorage („sgc-theme”), domyślnie ciemny.
 * Jasny motyw = odwrócenie palety w CSS (styles/control.css), zdjęcia i mapa zachowują prawdziwe kolory.
 */
type Theme = "dark" | "light";
const KEY = "sgc-theme";

function readTheme(): Theme {
  try {
    return window.localStorage.getItem(KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

function applyTheme(t: Theme) {
  const root = document.querySelector(".sgc-root");
  if (root) root.setAttribute("data-theme", t);
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("dark");

  useEffect(() => {
    const t = readTheme();
    setTheme(t);
    applyTheme(t);
  }, []);

  function toggle() {
    const next: Theme = theme === "light" ? "dark" : "light";
    setTheme(next);
    applyTheme(next);
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      /* brak dostępu do pamięci — motyw działa do odświeżenia */
    }
  }

  const light = theme === "light";
  return (
    <button
      type="button"
      className="btn bg sgc-theme-btn"
      style={{ width: 32, padding: 0 }}
      aria-pressed={light}
      aria-label={light ? "Ciemny motyw" : "Jasny motyw"}
      title={light ? "Przełącz na ciemny motyw" : "Przełącz na jasny motyw"}
      onClick={toggle}
    >
      {light ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#C9C9CF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
        </svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#C9C9CF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      )}
    </button>
  );
}
