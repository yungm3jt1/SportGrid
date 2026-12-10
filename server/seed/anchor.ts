import { warsawDate } from "../time";

/** SEED_DEMO_DATE=YYYY-MM-DD albo dzisiejsza data w Europe/Warsaw. */
export function resolveAnchorDate(raw = process.env.SEED_DEMO_DATE): string {
  const v = (raw ?? "").trim();
  if (v) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`SEED_DEMO_DATE musi mieć format YYYY-MM-DD, otrzymano: ${v}`);
    return v;
  }
  return warsawDate(new Date());
}
