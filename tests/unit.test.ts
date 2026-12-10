import { describe, expect, it } from "vitest";
import { evaluateSlot, gridSlots, isGridSlot, priceFor } from "@/server/domain/slots";
import { addDays, overlaps, warsawDate, warsawTime, warsawToUtc } from "@/server/time";
import { generateDataset } from "@/server/seed/generate";
import { Rng } from "@/server/seed/prng";
import { decryptCode, encryptCode, hmacCode, newTicketCode } from "@/server/crypto";
import { DEMO_IDS } from "@/lib/contracts/ids";

const d = (iso: string) => new Date(iso);
const res = (over: Partial<Parameters<typeof evaluateSlot>[1]> = {}) => ({
  id: "r",
  mode: "EXCLUSIVE" as const,
  capacity: 20,
  durationMinutes: 60,
  priceGrossGrosze: 5000,
  bufferMinutes: 0,
  ...over,
});

describe("przedziały [start,end)", () => {
  it("17–18 i 18–19 nie kolidują", () => {
    expect(overlaps(d("2026-12-14T17:00:00Z"), d("2026-12-14T18:00:00Z"), d("2026-12-14T18:00:00Z"), d("2026-12-14T19:00:00Z"))).toBe(false);
  });
  it("nakładanie o minutę koliduje", () => {
    expect(overlaps(d("2026-12-14T17:00:00Z"), d("2026-12-14T18:01:00Z"), d("2026-12-14T18:00:00Z"), d("2026-12-14T19:00:00Z"))).toBe(true);
  });
});

describe("strefa czasowa Europe/Warsaw", () => {
  it("zima UTC+1, lato UTC+2", () => {
    expect(warsawToUtc("2026-12-14", "18:00").toISOString()).toBe("2026-12-14T17:00:00.000Z");
    expect(warsawToUtc("2026-07-01", "18:00").toISOString()).toBe("2026-07-01T16:00:00.000Z");
  });
  it("dzień zmiany czasu (29.03.2026) i powrót", () => {
    expect(warsawToUtc("2026-03-29", "12:00").toISOString()).toBe("2026-03-29T10:00:00.000Z");
    expect(warsawToUtc("2026-10-25", "12:00").toISOString()).toBe("2026-10-25T11:00:00.000Z");
    const t = warsawToUtc("2026-10-25", "18:30");
    expect(warsawDate(t)).toBe("2026-10-25");
    expect(warsawTime(t)).toBe("18:30");
  });
  it("addDays przez koniec roku", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
});

describe("siatka slotów i ocena", () => {
  const w = { startAt: d("2026-12-14T15:00:00Z"), endAt: d("2026-12-14T20:00:00Z") };
  it("siatka co duration+bufor, slot mieści się w oknie", () => {
    const s = gridSlots([w], 90, 15);
    expect(s.map((x) => x.startAt.toISOString())).toEqual([
      "2026-12-14T15:00:00.000Z",
      "2026-12-14T16:45:00.000Z",
      "2026-12-14T18:30:00.000Z", // 18:30 + 90 min = 20:00 — mieści się dokładnie
    ]);
    expect(gridSlots([w], 90, 30).map((x) => x.startAt.toISOString())).toEqual([
      "2026-12-14T15:00:00.000Z",
      "2026-12-14T17:00:00.000Z", // następny 19:00 + 90 > 20:00
    ]);
    expect(isGridSlot(s[1], [w], 90, 15)).toBe(true);
    expect(isGridSlot({ startAt: d("2026-12-14T15:15:00Z"), endAt: d("2026-12-14T16:45:00Z") }, [w], 90, 15)).toBe(false);
  });
  it("blokada szkoły z buforem wyklucza sąsiedni slot", () => {
    const slot = { startAt: d("2026-12-14T16:00:00Z"), endAt: d("2026-12-14T17:00:00Z") };
    const block = { id: "b", startAt: d("2026-12-14T17:00:00Z"), endAt: d("2026-12-14T18:00:00Z") };
    expect(evaluateSlot(slot, res({ bufferMinutes: 0 }), [block], [], 1).ok).toBe(true);
    const v = evaluateSlot(slot, res({ bufferMinutes: 15 }), [block], [], 1);
    expect(v).toMatchObject({ ok: false, reason: "BLOCKED", conflictIds: ["b"] });
  });
  it("EXCLUSIVE: zajęty slot i za duża grupa", () => {
    const slot = { startAt: d("2026-12-14T16:00:00Z"), endAt: d("2026-12-14T17:00:00Z") };
    expect(evaluateSlot(slot, res(), [], [{ id: "x", ...slot, partySize: 2 }], 1)).toMatchObject({ ok: false, reason: "SLOT_TAKEN" });
    expect(evaluateSlot(slot, res({ capacity: 10 }), [], [], 11)).toMatchObject({ ok: false, reason: "CAPACITY_EXCEEDED" });
  });
  it("CAPACITY: suma osób nie przekracza limitu", () => {
    const slot = { startAt: d("2026-12-14T16:00:00Z"), endAt: d("2026-12-14T16:45:00Z") };
    const r = res({ mode: "CAPACITY", capacity: 24 });
    const active = [{ id: "a", ...slot, partySize: 20 }];
    expect(evaluateSlot(slot, r, [], active, 4)).toMatchObject({ ok: true, remainingCapacity: 4 });
    expect(evaluateSlot(slot, r, [], active, 5)).toMatchObject({ ok: false, reason: "CAPACITY_EXCEEDED", remainingCapacity: 4 });
  });
  it("cena: EXCLUSIVE za slot, CAPACITY za osobę, 0 = bezpłatne", () => {
    expect(priceFor({ mode: "EXCLUSIVE", priceGrossGrosze: 10000 }, 8)).toBe(10000);
    expect(priceFor({ mode: "CAPACITY", priceGrossGrosze: 1200 }, 3)).toBe(3600);
    expect(priceFor({ mode: "EXCLUSIVE", priceGrossGrosze: 0 }, 10)).toBe(0);
  });
});

describe("kryptografia biletów", () => {
  it("kod: losowy, HMAC stabilny, szyfrowanie odwracalne", () => {
    const a = newTicketCode();
    const b = newTicketCode();
    expect(a).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect(a).not.toBe(b);
    expect(hmacCode(a)).toBe(hmacCode(a));
    expect(hmacCode(a)).not.toBe(hmacCode(b));
    const enc = encryptCode(a);
    expect(enc).not.toContain(a);
    expect(decryptCode(enc)).toBe(a);
  });
});

describe("seed deterministyczny", () => {
  it("PRNG: ten sam seed = ta sama sekwencja", () => {
    const x = new Rng(42);
    const y = new Rng(42);
    expect(Array.from({ length: 5 }, () => x.next())).toEqual(Array.from({ length: 5 }, () => y.next()));
  });

  const a = generateDataset({ seed: DEMO_IDS.seed, anchorDate: "2026-12-11" });
  it("ten sam seed + kotwica => identyczne dane", () => {
    const b = generateDataset({ seed: DEMO_IDS.seed, anchorDate: "2026-12-11" });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });
  it("inny seed => inne dane", () => {
    const c = generateDataset({ seed: 1, anchorDate: "2026-12-11" });
    expect(JSON.stringify(c.bookings)).not.toBe(JSON.stringify(a.bookings));
  });
  it("wymagany zakres danych", () => {
    expect(a.schools).toHaveLength(5);
    expect(a.facilities.map((f) => f.id).sort()).toEqual(["hall-01", "hall-02", "pitch-01", "pitch-02", "pool-01"]);
    expect(a.facilities.filter((f) => f.kind === "PITCH")).toHaveLength(2);
    expect(a.facilities.filter((f) => f.kind === "HALL")).toHaveLength(2);
    expect(a.facilities.filter((f) => f.kind === "POOL")).toHaveLength(1);
    expect(a.users.filter((u) => u.role === "RESIDENT")).toHaveLength(100);
    expect(a.groups).toHaveLength(20);
    expect(a.meta.summary.bookingsHistory).toBeGreaterThan(1000);
    expect(a.meta.summary.bookingsUpcoming).toBeGreaterThan(100);
    expect(a.demandRequests.filter((r) => r.status === "UNFULFILLED").length).toBeGreaterThan(50);
    expect(a.demandRequests.filter((r) => r.status === "OPEN").length).toBeGreaterThan(20);
    // edge cases
    expect(a.facilities.find((f) => f.id === "pitch-02")!.status).toBe("MAINTENANCE");
    expect(a.devices.find((x) => x.id === "dev-pool-01-turnstile")!.simulatedFault).toBeTruthy();
    expect(a.bookings.some((b) => b.cancelReason?.startsWith("Zmiana harmonogramu szkoły"))).toBe(true);
    expect(a.grants.some((g) => g.revokedAt)).toBe(true);
    expect(a.commands.some((c) => c.status === "EXPIRED")).toBe(true);
    expect(a.bookings.some((b) => b.status === "HOLD")).toBe(true);
  });
  it("brak double booking w wygenerowanych danych (EXCLUSIVE) i limit pojemności (CAPACITY)", () => {
    const occupying = a.bookings.filter((b) => ["CONFIRMED", "COMPLETED", "HOLD"].includes(b.status as string));
    const exclusive = new Set(a.resources.filter((r) => r.mode === "EXCLUSIVE").map((r) => r.id));
    const byRes = new Map<string, typeof occupying>();
    for (const b of occupying) byRes.set(b.resourceId, [...(byRes.get(b.resourceId) ?? []), b]);
    for (const [rid, list] of byRes) {
      if (exclusive.has(rid)) {
        const sorted = [...list].sort((x, y) => (x.startAt as Date).getTime() - (y.startAt as Date).getTime());
        for (let i = 1; i < sorted.length; i++) {
          expect((sorted[i].startAt as Date).getTime()).toBeGreaterThanOrEqual((sorted[i - 1].endAt as Date).getTime());
        }
      } else {
        const cap = a.resources.find((r) => r.id === rid)!.capacity;
        const perStart = new Map<number, number>();
        for (const b of list) perStart.set((b.startAt as Date).getTime(), (perStart.get((b.startAt as Date).getTime()) ?? 0) + b.partySize);
        for (const v of perStart.values()) expect(v).toBeLessThanOrEqual(cap);
      }
    }
  });
  it("rezerwacje nie kolidują z blokami szkoły/serwisu", () => {
    const blockers = a.blocks.filter((b) => b.type !== "OPERATOR");
    const occupying = a.bookings.filter((b) => ["CONFIRMED", "COMPLETED", "HOLD"].includes(b.status as string));
    for (const b of occupying) {
      const hit = blockers.find(
        (x) => x.resourceId === b.resourceId && overlaps(b.startAt as Date, b.endAt as Date, x.startAt as Date, x.endAt as Date),
      );
      expect(hit, `${b.id} koliduje z ${hit?.id}`).toBeUndefined();
    }
  });
});
