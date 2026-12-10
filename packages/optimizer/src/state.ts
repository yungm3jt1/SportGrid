import { capAt, type Candidate, type PreparedResource } from './candidates.ts';

/**
 * Stan przydziałów w trakcie przeszukiwania — egzekwuje ograniczenia łączne:
 * EXCLUSIVE: brak nakładania z uwzględnieniem bufora; CAPACITY: suma osób ≤ pozostała pojemność w każdej chwili.
 */
export class AssignmentState {
  private readonly byRes: Candidate[][];
  private readonly prepared: PreparedResource[];

  constructor(prepared: PreparedResource[]) {
    this.prepared = prepared;
    this.byRes = prepared.map(() => []);
  }

  /** Żądania (indeksy), które blokują kandydata. Pusta lista = można wstawić. */
  blockers(c: Candidate): number[] {
    const pr = this.prepared[c.resIdx]!;
    const placed = this.byRes[c.resIdx]!;
    if (pr.res.mode === 'EXCLUSIVE') {
      const buf = pr.res.bufferMinutes;
      return placed.filter((p) => c.start < p.end + buf && p.start < c.end + buf).map((p) => p.req);
    }
    // CAPACITY: obciążenie i pojemność są przedziałami stałe — wystarczy sprawdzić punkty zmian.
    const overlapping = placed.filter((p) => c.start < p.end && p.start < c.end);
    if (overlapping.length === 0) return [];
    const points = new Set<number>([c.start]);
    for (const p of overlapping) if (p.start > c.start) points.add(p.start);
    for (const s of pr.slots) if (s.start > c.start && s.start < c.end) points.add(s.start);
    for (const t of points) {
      let load = c.party;
      for (const p of overlapping) if (p.start <= t && t < p.end) load += p.party;
      if (load > capAt(pr, t)) return overlapping.filter((p) => p.start <= t && t < p.end).map((p) => p.req);
    }
    return [];
  }

  fits(c: Candidate): boolean {
    return this.blockers(c).length === 0;
  }

  add(c: Candidate): void {
    this.byRes[c.resIdx]!.push(c);
  }

  remove(c: Candidate): void {
    const list = this.byRes[c.resIdx]!;
    const i = list.indexOf(c);
    if (i >= 0) list.splice(i, 1);
  }
}
