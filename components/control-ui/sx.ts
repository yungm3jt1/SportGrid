import type { CSSProperties } from "react";

/**
 * String stylu z projektu („display:flex;gap:8px”) → obiekt `style` Reacta.
 * Pozwala kopiować style inline z Main.dc.html dosłownie (1:1), bez ręcznej zamiany na camelCase.
 * Wynik jest buforowany — te same stringi renderują się wielokrotnie.
 */
const cache = new Map<string, CSSProperties>();

export function sx(...parts: (string | false | null | undefined)[]): CSSProperties {
  const css = parts.filter(Boolean).join(";");
  const hit = cache.get(css);
  if (hit) return hit;
  const out: Record<string, string> = {};
  // średnik wewnątrz url(...)/wartości nie występuje w projekcie, więc prosty podział wystarcza
  for (const decl of css.split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim();
    const val = decl.slice(i + 1).trim();
    if (!prop || !val) continue;
    const key = prop.startsWith("--") ? prop : prop.replace(/^-ms-/, "ms-").replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    out[key] = val;
  }
  if (cache.size > 2000) cache.clear();
  cache.set(css, out as CSSProperties);
  return out as CSSProperties;
}

/** Łączenie klas (bez zależności). */
export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(" ");
}
