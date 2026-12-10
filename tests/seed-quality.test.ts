/**
 * Jakość zbioru syntetycznego (korekty v0.3, 10.12):
 *  - brak rekordów „z przyszłości” względem chwili zrzutu (zdarzenia, płatności, granty, utworzenie bloków/rezerwacji),
 *  - żądania mają czas zgodny z jakimkolwiek zgodnym zasobem — poza JAWNIE oznaczonymi edge case'ami,
 *  - basen: sesje 45 min, żądania pływania 45 min (3 celowo niewykonalne 60 min).
 */
import { describe, expect, it } from "vitest";
import { generateDataset } from "@/server/seed/generate";
import { FACILITIES } from "@/server/seed/catalog";
import { DEMO_IDS } from "@/lib/contracts/ids";

const ds = generateDataset({ seed: DEMO_IDS.seed, anchorDate: "2026-12-11" });
const snap = ds.meta.snapshotAt.getTime();
const after = (d: unknown) => d instanceof Date && d.getTime() > snap;
const resources = FACILITIES.flatMap((f) => f.resources);

describe("brak danych z przyszłości względem chwili zrzutu", () => {
  it("zdarzenia, płatności, granty, komendy, licznik", () => {
    expect(ds.events.filter((e) => after(e.timestamp))).toEqual([]);
    expect(ds.payments.filter((p) => after(p.createdAt) || after(p.refundedAt))).toEqual([]);
    expect(ds.grants.filter((g) => after(g.createdAt) || after(g.revokedAt))).toEqual([]);
    expect(ds.commands.filter((c) => after(c.createdAt) || after(c.ackAt))).toEqual([]);
    expect(ds.countEvents.filter((c) => after(c.observedAt))).toEqual([]);
  });
  it("rezerwacje, blokady i żądania utworzone przed zrzutem (przyszłe są TERMINY, nie zapisy)", () => {
    expect(ds.bookings.filter((b) => after(b.createdAt) || after(b.cancelledAt))).toEqual([]);
    expect(ds.blocks.filter((b) => after(b.createdAt))).toEqual([]);
    expect(ds.demandRequests.filter((d) => after(d.createdAt))).toEqual([]);
  });
  it("statusy końcowe (COMPLETED/EXPIRED) tylko dla terminów przed zrzutem", () => {
    expect(ds.bookings.filter((b) => (b.status === "COMPLETED" || b.status === "EXPIRED") && (b.endAt as Date).getTime() > snap)).toEqual([]);
  });
});

describe("czas żądań zgodny z zasobami", () => {
  const intentional = ds.demandRequests.filter((r) => r.requestedSport === "SWIMMING" && r.durationMinutes > 45);

  it("dokładnie 3 celowo niewykonalne żądania pływania 60 min (edge case, jawnie oznaczone)", () => {
    expect(intentional).toHaveLength(3);
    for (const r of intentional) expect(r.status === "OPEN" || r.unfulfilledReason === "DURATION_EXCEEDS_SESSION").toBe(true);
    expect(ds.meta.summary.intentionallyImpossibleRequests).toBe(3);
  });

  it("pozostałe żądania pływania mieszczą się w 45-min sesji basenu", () => {
    const swim = ds.demandRequests.filter((r) => r.requestedSport === "SWIMMING" && !intentional.includes(r));
    expect(swim.length).toBeGreaterThanOrEqual(30);
    expect(swim.every((r) => r.durationMinutes === 45)).toBe(true);
  });

  it("każde inne żądanie ma co najmniej jeden zgodny zasób z wystarczająco długim slotem", () => {
    const bad = ds.demandRequests
      .filter((r) => !intentional.includes(r))
      .filter((r) => !resources.some((res) => res.sports.includes(r.requestedSport as never) && res.durationMinutes >= r.durationMinutes));
    expect(bad.map((r) => `${r.id} ${r.requestedSport} ${r.durationMinutes}`)).toEqual([]);
  });
});
