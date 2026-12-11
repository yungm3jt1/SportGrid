// DEMO: wyliczenia ekranu Finanse i oszczędności — wzory 1:1 z prototypu SPORTGRID CONTROL (template.html 2555–2592).
import { FIN } from "@/lib/demo/control/data";
import { LN, N, P, ZL } from "@/lib/demo/control/format";
import type { LedgerRow, RoiInputs } from "@/lib/demo/control/types";

export type FinTab = "overview" | "ledger" | "roi" | "compare";

/** Wiersz tabel „Koszty i przychody wg obiektu” / „Porównanie obiektów”. */
export interface FinView {
  id: string;
  name: string;
  en: string;
  heat: string;
  water: string;
  tot: string;
  totN: number;
  bud: string;
  dev: string;
  devS: string;
  rev: string;
  perV: string;
  perH: string;
  integ: string;
  /** szerokość paska (skala 361 000 zł) */
  barPct: number;
}

export function finViews(fname: (id: string) => string): FinView[] {
  return Object.keys(FIN).map((id) => {
    const x = FIN[id];
    const tot = x.en + x.heat + x.water;
    const dvn = (tot / x.bud - 1) * 100;
    return {
      id,
      name: fname(id),
      en: ZL(x.en),
      heat: ZL(x.heat),
      water: ZL(x.water),
      tot: ZL(tot),
      totN: tot,
      bud: ZL(x.bud),
      dev: (dvn > 0 ? "+" : "") + N(dvn, 1) + " %",
      devS: dvn > 3 ? "color:#F0B45C" : dvn < 0 ? "color:#6FD3A6" : "color:#C9C9CF",
      rev: ZL(x.rev),
      perV: ZL(tot / x.vis, 2),
      perH: ZL(tot / x.hrs),
      integ: ZL(x.integ),
      barPct: (tot / 361000) * 100,
    };
  });
}

export function finTotals() {
  const t = Object.values(FIN).reduce(
    (a, x) => ({ en: a.en + x.en, heat: a.heat + x.heat, water: a.water + x.water, rev: a.rev + x.rev, bud: a.bud + x.bud, vis: a.vis + x.vis, integ: a.integ + x.integ }),
    { en: 0, heat: 0, water: 0, rev: 0, bud: 0, vis: 0, integ: 0 },
  );
  const totM = t.en + t.heat + t.water;
  return { ...t, totM, budDev: N((totM / t.bud - 1) * 100, 1) + " %", perV: ZL(totM / t.vis, 2) };
}

/** Słupki kosztów mediów 2026 (tys. zł, skala 0–1000); grudzień: 291 zmierzone + prognoza do 884. */
const MONTHS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const MV = [912, 884, 846, 768, 702, 661, 688, 694, 721, 812, 871, 884];
const MB = [905, 880, 850, 780, 720, 680, 690, 700, 730, 820, 880, 890];
export const MONTH_BARS = MONTHS.map((m, i) => {
  const dec = i === 11;
  const meas = dec ? 291 : MV[i];
  return {
    m,
    h: (meas / 1000) * 100,
    fh: dec ? ((MV[i] - meas) / 1000) * 100 : 0,
    bud: (MB[i] / 1000) * 100,
    v: dec ? "291 + prognoza 593" : N(MV[i]) + " tys.",
    budV: N(MB[i]) + " tys.",
  };
});

/** Rodzaje wpisów rejestru: etykieta + styl chipu + styl kwoty. */
export const LEDGER_TYPE: Record<LedgerRow["type"], [string, string]> = {
  meas: ["Zmierzone", "color:#6FD3A6;border-color:rgba(70,194,142,.35)"],
  est: ["Szacowane (unikniony koszt)", "color:#F0B45C;border-color:rgba(232,163,61,.35)"],
  rev: ["Przychód dodatkowy", "color:#C9C9CF"],
  fcst: ["Prognoza", "color:#9DB8F5;border-color:rgba(122,162,247,.35);border-style:dashed"],
  inv: ["Nakład inwestycyjny", "color:#F58A8A;border-color:rgba(240,99,99,.3)"],
};
export const amtStyle = (t: LedgerRow["type"]) => (t === "inv" ? "color:#F58A8A" : t === "fcst" ? "color:#9DB8F5;font-style:italic" : t === "est" ? "color:#F0B45C" : "color:#EDEDEF");
export const amtText = (l: LedgerRow) => (l.type === "inv" ? "−" : "") + ZL(l.amt, l.amt % 1 ? 2 : 0);

// ── Symulator ROI kwartalnego ──

export const ROI_INPUTS: readonly [keyof RoiInputs, string, string][] = [
  ["fac", "Liczba obiektów", "szt."],
  ["integ", "Koszt integracji (jednorazowo)", "zł"],
  ["kwh", "Zużycie energii elektrycznej", "kWh/mies."],
  ["price", "Cena energii (z dystrybucją)", "zł/kWh"],
  ["media", "Ciepło, woda i ścieki", "zł/mies."],
  ["red", "Oczekiwana redukcja kosztów mediów", "%"],
  ["opex", "Dodatkowe koszty operacyjne", "zł/mies."],
  ["rev", "Oczekiwany dodatkowy przychód", "zł/mies."],
];

export interface Scenario {
  ben: number;
  b90: number;
  net: number;
  pay: number | null;
}

const signedZL = (n: number) => (n >= 0 ? "+" : "−") + ZL(Math.abs(Math.round(n)));

export function roiModel(r: RoiInputs) {
  const rv = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, P(v)])) as Record<keyof RoiInputs, number | null>;
  const missing = (Object.keys(rv) as (keyof RoiInputs)[]).filter((k) => rv[k] === null);
  const ok = missing.length === 0;
  const v = rv as Record<keyof RoiInputs, number>;
  const sc = (kr: number, kv: number): Scenario | null => {
    if (!ok) return null;
    const basec = v.kwh * v.price + v.media;
    const sav = (basec * v.red * kr) / 100;
    const ben = sav + v.rev * kv - v.opex;
    return { ben, b90: ben * 3, net: ben * 3 - v.integ, pay: ben > 0 ? v.integ / ben : null };
  };
  const S = (
    [
      ["Ostrożny", 0.5, 0.5],
      ["Realistyczny", 1, 1],
      ["Optymistyczny", 1.5, 1.5],
    ] as const
  ).map(([l, kr, kv]) => {
    const o = sc(kr, kv);
    return {
      l,
      k: "redukcja × " + N(kr, 1) + ", przychód × " + N(kv, 1),
      o,
      ben: o ? ZL(Math.round(o.ben)) : "Uzupełnij dane",
      b90: o ? ZL(Math.round(o.b90)) : "–",
      net: o ? signedZL(o.net) : "–",
      netS: o && o.net >= 0 ? "color:#6FD3A6" : "color:#F58A8A",
      pay: o && o.pay ? N(o.pay * 30.4, 0) + " dni (" + N(o.pay, 1) + " mies.)" : o ? "Brak zwrotu" : "–",
      real: l === "Realistyczny",
    };
  });
  const real = S[1].o;

  let chart: null | {
    c0: string;
    c1: string;
    c2: string;
    zy: number;
    be: { left: number; top: number; label: string } | null;
    yHi: string;
    yLo: string;
  } = null;
  if (ok && real && S[0].o && S[2].o) {
    const vals = (o: Scenario) => Array.from({ length: 13 }, (_, m) => -v.integ + o.ben * m);
    const v0 = vals(S[0].o);
    const v1 = vals(real);
    const v2 = vals(S[2].o);
    const lo = Math.min(-v.integ * 1.15, Math.min(...v0));
    const hi = Math.max(v.integ * 0.3, Math.max(...v2)) * 1.05;
    const zy = (1 - (0 - lo) / (hi - lo)) * 100;
    chart = {
      c0: LN(v0, 720, 200, lo, hi, 13),
      c1: LN(v1, 720, 200, lo, hi, 13),
      c2: LN(v2, 720, 200, lo, hi, 13),
      zy,
      be: real.pay && real.pay <= 12 ? { left: (real.pay / 12) * 100, top: zy, label: "Próg rentowności: dzień " + N(real.pay * 30.4, 0) } : null,
      yHi: ZL(Math.round(hi / 1000) * 1000),
      // ZL daje „−” (U+2212) dla ujemnych; prototyp doklejał minus na sztywno (przy integ = 0 wychodziło „−0 zł”)
      yLo: ZL(Math.round(lo / 1000) * 1000),
    };
  }

  return {
    rv,
    missing,
    ok,
    S,
    real,
    chart,
    realBen: real ? ZL(Math.round(real.ben)) : "–",
    real90: real ? ZL(Math.round(real.b90)) : "–",
    realNet: real ? signedZL(real.net) : "–",
    realNetS: real && real.net >= 0 ? "color:#6FD3A6" : "color:#F58A8A",
    realPay: real && real.pay ? N(real.pay * 30.4, 0) + " dni" : "–",
    perFac: real && rv.fac ? ZL(Math.round(real.ben / rv.fac)) + "/mies." : "–",
  };
}
