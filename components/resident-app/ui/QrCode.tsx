"use client";

import { useEffect, useState } from "react";
import { cn } from "../../ui/cn";

// Kod QR biletu generowany lokalnie (qrcode-generator, MIT, public/vendor/qrcode/qrcode.js) —
// bez usług zewnętrznych, działa offline. QR zawiera wyłącznie kod biletu (ten sam co tekst pod nim).
// Wygląd z prototypu: białe pole 216×216 (radius 16) — biel daje skanerowi strefę ciszy,
// moduły #09090B w kwadracie 184×184, wejście sg-pop 460 ms z opóźnieniem 260 ms.

type QrFactory = (typeNumber: number, level: "L" | "M" | "Q" | "H") => {
  addData(s: string): void;
  make(): void;
  getModuleCount(): number;
  isDark(row: number, col: number): boolean;
};

// Nie rozszerzamy globalnego `Window` (inne moduły mogą deklarować `qrcode` inaczej) — rzutujemy lokalnie.
function qrGlobal(): QrFactory | undefined {
  return (window as unknown as { qrcode?: QrFactory }).qrcode;
}

// Jedna obietnica na kartę przeglądarki: kilka kodów naraz nie dokłada kilku tagów <script>.
let loading: Promise<QrFactory> | null = null;
function loadQr(): Promise<QrFactory> {
  const ready = qrGlobal();
  if (ready) return Promise.resolve(ready);
  if (!loading) {
    loading = new Promise<QrFactory>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "/vendor/qrcode/qrcode.js";
      s.async = true;
      s.onload = () => {
        const q = qrGlobal();
        if (q) resolve(q);
        else reject(new Error("qrcode.js nie zdefiniował window.qrcode"));
      };
      s.onerror = () => {
        loading = null; // pozwól spróbować ponownie przy kolejnym montażu
        reject(new Error("Nie udało się wczytać generatora kodu QR"));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

/**
 * Macierz modułów → jedna ścieżka SVG złożona z poziomych odcinków (jak w prototypie: "M0 0h7v1h-7z…").
 * Łączymy sąsiednie ciemne moduły w wierszu, więc ścieżka jest krótka, a `crispEdges` daje ostre krawędzie.
 */
function toPath(qr: ReturnType<QrFactory>): { size: number; d: string } {
  const n = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!qr.isDark(r, c)) {
        c++;
        continue;
      }
      const start = c;
      while (c < n && qr.isDark(r, c)) c++;
      const w = c - start;
      d += `M${start} ${r}h${w}v1h-${w}z`;
    }
  }
  return { size: n, d };
}

export interface QrCodeProps {
  /** Kod biletu z API (GET /bookings/:id/ticket). */
  value: string;
  className?: string;
}

export function QrCode({ value, className }: QrCodeProps) {
  const [matrix, setMatrix] = useState<{ size: number; d: string } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setMatrix(null);
    setFailed(false);
    loadQr()
      .then((factory) => {
        const qr = factory(0, "M"); // 0 = najmniejsza wersja mieszcząca dane, poziom korekcji M
        qr.addData(value);
        qr.make();
        if (!cancelled) setMatrix(toPath(qr));
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [value]);

  return (
    <div
      className={cn(
        "flex size-[216px] items-center justify-center rounded-[16px] bg-[#FFFFFF]",
        "animate-[sg-pop_460ms_cubic-bezier(0.22,0.8,0.2,1)_260ms_both]",
        className,
      )}
    >
      {matrix ? (
        <svg
          role="img"
          aria-label={`Kod QR biletu ${value}`}
          viewBox={`0 0 ${matrix.size} ${matrix.size}`}
          shapeRendering="crispEdges"
          className="size-[184px]"
          data-testid="ticket-qr"
        >
          <path fill="#09090B" d={matrix.d} />
        </svg>
      ) : failed ? (
        // Bez QR bilet nadal działa: pracownik może wpisać kod tekstowy pokazany pod polem.
        <span role="alert" className="max-w-[160px] text-center text-[13px] text-sg-canvas">
          Nie udało się narysować kodu QR. Pokaż kod poniżej.
        </span>
      ) : (
        <span role="status" aria-label="Rysujemy kod QR" className="size-[184px] rounded-[4px] bg-[#EDEDED] animate-[sg-skel_1100ms_ease-in-out_infinite]" />
      )}
    </div>
  );
}
