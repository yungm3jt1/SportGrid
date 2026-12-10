/**
 * DB integration: dostępność, hold (konkurencja), wygaśnięcie, płatność (idempotencja), bilet, anulowanie.
 * Prawdziwy PostgreSQL (TEST_DATABASE_URL), prawdziwe handlery tras, kontrolowany zegar.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { advanceTestClock } from "@/server/clock";
import { resetRateLimits } from "@/server/auth";
import { warsawToUtc } from "@/server/time";
import * as availability from "@/app/api/v1/availability/route";
import * as hold from "@/app/api/v1/bookings/hold/route";
import * as pay from "@/app/api/v1/bookings/[id]/pay/route";
import * as ticket from "@/app/api/v1/bookings/[id]/ticket/route";
import * as cancel from "@/app/api/v1/bookings/[id]/cancel/route";
import * as bookings from "@/app/api/v1/bookings/route";
import * as facilities from "@/app/api/v1/facilities/route";
import { call, clearTokens, day, freeSlot, seedTestDb, setClock } from "./helpers";

beforeAll(async () => {
  clearTokens();
  await seedTestDb();
});
beforeEach(() => {
  resetRateLimits();
  setClock(day(0), "10:00");
});

const holdBody = (slot: { resourceId: string; startAt: string; endAt: string }, partySize = 4) => ({
  resourceId: slot.resourceId,
  startAt: slot.startAt,
  endAt: slot.endAt,
  partySize,
});

describe("katalog i dostępność", () => {
  it("5 obiektów z seeda, nagłówek danych syntetycznych", async () => {
    const r = await call(facilities.GET);
    expect(r.status).toBe(200);
    expect(r.headers.get("x-data-source")).toBe("SYNTHETIC_DEMO");
    expect(r.body.items.map((f: any) => f.id)).toEqual(["hall-01", "hall-02", "pitch-01", "pitch-02", "pool-01"]);
  });

  it("obiekt w serwisie nie ma slotów", async () => {
    const r = await call(availability.GET, {
      query: { facilityId: "pitch-02", from: warsawToUtc(day(1), "00:00").toISOString(), to: warsawToUtc(day(3), "00:00").toISOString() },
    });
    expect(r.status).toBe(200);
    expect(r.body.items).toEqual([]);
  });

  it("chroniony czas szkoły (środa 15:30–17:30, sala SP 104) nie jest dostępny", async () => {
    const wednesday = day(2); // kotwica = poniedziałek
    const r = await call(availability.GET, {
      query: { facilityId: "hall-02", from: warsawToUtc(wednesday, "00:00").toISOString(), to: warsawToUtc(day(3), "00:00").toISOString() },
    });
    const inProtected = r.body.items.filter(
      (s: any) => s.resourceId === "hall-02-main" && s.startAt < warsawToUtc(wednesday, "17:30").toISOString(),
    );
    expect(inProtected).toEqual([]);
  });

  it("walidacja zakresu i parametrów -> 422", async () => {
    const r = await call(availability.GET, { query: { facilityId: "hall-02", from: "nie-data", to: "x" } });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("VALIDATION");
    const r2 = await call(availability.GET, {
      query: { facilityId: "hall-02", from: warsawToUtc(day(0), "00:00").toISOString(), to: warsawToUtc(day(40), "00:00").toISOString() },
    });
    expect(r2.status).toBe(422);
  });
});

describe("hold", () => {
  it("dwa równoczesne hold na EXCLUSIVE: dokładnie jeden wygrywa, drugi 409", async () => {
    const slot = await freeSlot("hall-02", day(7), "18:00", 4, "hall-02-main");
    const [a, b] = await Promise.all([
      call(hold.POST, { as: "res-010", body: holdBody(slot) }),
      call(hold.POST, { as: "res-011", body: holdBody(slot) }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.body.error.code).toBe("SLOT_TAKEN");
    const active = await prisma.booking.count({
      where: { resourceId: slot.resourceId, startAt: new Date(slot.startAt), status: { in: ["HOLD", "CONFIRMED"] } },
    });
    expect(active).toBe(1);
  });

  it("CAPACITY: wiele równoczesnych hold nie przekracza pojemności basenu", async () => {
    const slot = await freeSlot("pool-01", day(8), "16:00", 1);
    const remaining = slot.remainingCapacity;
    const users = Array.from({ length: 12 }, (_, i) => `res-${String(30 + i).padStart(3, "0")}`);
    const results = await Promise.all(users.map((u) => call(hold.POST, { as: u, body: holdBody(slot, 4) })));
    const ok = results.filter((r) => r.status === 201).length;
    expect(ok).toBe(Math.floor(remaining / 4));
    expect(results.filter((r) => r.status === 409).every((r) => r.body.error.code === "CAPACITY_EXCEEDED")).toBe(true);
    const sum = await prisma.booking.aggregate({
      _sum: { partySize: true },
      where: { resourceId: slot.resourceId, startAt: new Date(slot.startAt), status: { in: ["HOLD", "CONFIRMED"] } },
    });
    const capacity = (await prisma.resource.findUniqueOrThrow({ where: { id: slot.resourceId } })).capacity;
    expect(sum._sum.partySize!).toBeLessThanOrEqual(capacity);
  });

  it("odrzuca termin spoza siatki, przeszłość, za dużą grupę i GROUPS_ONLY bez grupy", async () => {
    const slot = await freeSlot("hall-02", day(7), "18:00", 4, "hall-02-main");
    const shifted = { ...holdBody(slot), startAt: new Date(Date.parse(slot.startAt) + 15 * 60_000).toISOString(), endAt: new Date(Date.parse(slot.endAt) + 15 * 60_000).toISOString() };
    expect((await call(hold.POST, { as: "res-012", body: shifted })).status).toBe(422);
    const past = { ...holdBody(slot), startAt: warsawToUtc(day(0), "08:00").toISOString(), endAt: warsawToUtc(day(0), "09:00").toISOString() };
    expect((await call(hold.POST, { as: "res-012", body: past })).status).toBe(422);
    const tooBig = await call(hold.POST, { as: "res-012", body: holdBody(slot, 25) });
    expect(tooBig.status).toBe(409);
    expect(tooBig.body.error.code).toBe("CAPACITY_EXCEEDED");
    const hallSlot = await freeSlot("hall-01", day(3), "17:00", 10);
    const noGroup = await call(hold.POST, { as: "res-012", body: holdBody(hallSlot, 10) });
    expect(noGroup.status).toBe(403);
    // lider grupy futsalowej (grp-01, res-002) może
    const withGroup = await call(hold.POST, { as: "res-002", body: { ...holdBody(hallSlot, 10), groupId: "grp-01" } });
    expect(withGroup.status).toBe(201);
    // nie-lider nie może rezerwować w imieniu grupy
    const notLeader = await call(hold.POST, { as: "res-012", body: { ...holdBody(hallSlot, 10), groupId: "grp-01" } });
    expect(notLeader.status).toBe(403);
  });

  it("rola nie jest brana z body; brak sesji -> 401; szkoła nie może rezerwować -> 403", async () => {
    const slot = await freeSlot("hall-02", day(9), "18:00", 4, "hall-02-main");
    expect((await call(hold.POST, { body: { ...holdBody(slot), role: "OPERATOR" } })).status).toBe(401);
    expect((await call(hold.POST, { as: "school-04-admin", body: holdBody(slot) })).status).toBe(403);
  });

  it("HOLD wygasa po 15 min bez crona (lazy) — slot znów dostępny, płatność 410", async () => {
    const slot = await freeSlot("pitch-01", day(9), "18:00", 8);
    const h = await call(hold.POST, { as: "res-020", body: holdBody(slot, 8) });
    expect(h.status).toBe(201);
    expect(Date.parse(h.body.booking.holdExpiresAt) - Date.parse(h.body.serverNow)).toBe(15 * 60_000);
    const before = await freeSlot("pitch-01", day(9), "18:00", 8);
    expect(before.startAt).not.toBe(slot.startAt);

    advanceTestClock(15 * 60_000);
    const after = await freeSlot("pitch-01", day(9), "18:00", 8);
    expect(after.startAt).toBe(slot.startAt);

    const p = await call(pay.POST, { as: "res-020", params: { id: h.body.booking.id }, body: { mockPaymentResult: "SUCCESS" }, headers: { "idempotency-key": "expired-key-0001" } });
    expect(p.status).toBe(410);
    expect(p.body.error.code).toBe("HOLD_EXPIRED");
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: h.body.booking.id } });
    expect(row.status).toBe("EXPIRED");
  });
});

describe("płatność mock, bilet, anulowanie", () => {
  it("SUCCESS -> CONFIRMED + bilet; ponowienie (ten sam klucz) nie duplikuje płatności ani grantu", async () => {
    const slot = await freeSlot("hall-02", day(4), "18:00", 6, "hall-02-main");
    const h = await call(hold.POST, { as: "res-021", body: holdBody(slot, 6) });
    const id = h.body.booking.id;
    const headers = { "idempotency-key": "pay-key-abc-123" };
    const p1 = await call(pay.POST, { as: "res-021", params: { id }, body: { mockPaymentResult: "SUCCESS" }, headers });
    expect(p1.status).toBe(200);
    expect(p1.body.booking.status).toBe("CONFIRMED");
    expect(p1.body.ticket.code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect(p1.body.ticket.authorizedZoneIds).toEqual(["hall-02-z-entrance", "hall-02-z-lockers", "hall-02-z-hall"]);
    const p2 = await call(pay.POST, { as: "res-021", params: { id }, body: { mockPaymentResult: "SUCCESS" }, headers });
    expect(p2.status).toBe(200);
    expect(p2.body.ticket.code).toBe(p1.body.ticket.code);
    expect(await prisma.payment.count({ where: { bookingId: id } })).toBe(1);
    expect(await prisma.accessGrant.count({ where: { bookingId: id } })).toBe(1);
    // ten sam klucz z innym wynikiem -> 409
    const p3 = await call(pay.POST, { as: "res-021", params: { id }, body: { mockPaymentResult: "FAILURE" }, headers });
    expect(p3.status).toBe(409);
    expect(p3.body.error.code).toBe("IDEMPOTENCY_MISMATCH");
    // bilet dla właściciela; kod nie trafia do zdarzeń
    const t = await call(ticket.GET, { as: "res-021", params: { id } });
    expect(t.body.code).toBe(p1.body.ticket.code);
    const events = await prisma.event.findMany({ where: { bookingId: id } });
    expect(JSON.stringify(events)).not.toContain(p1.body.ticket.code);
  });

  it("równoczesne płatności z różnymi kluczami -> jedna udana płatność", async () => {
    const slot = await freeSlot("hall-02", day(4), "18:00", 6, "hall-02-main");
    const h = await call(hold.POST, { as: "res-022", body: holdBody(slot, 6) });
    const id = h.body.booking.id;
    const rs = await Promise.all(
      ["k-concurrent-1", "k-concurrent-2", "k-concurrent-3"].map((k) =>
        call(pay.POST, { as: "res-022", params: { id }, body: { mockPaymentResult: "SUCCESS" }, headers: { "idempotency-key": k } }),
      ),
    );
    expect(rs.every((r) => r.status === 200 && r.body.booking.status === "CONFIRMED")).toBe(true);
    expect(await prisma.payment.count({ where: { bookingId: id, status: "SUCCEEDED" } })).toBe(1);
    expect(await prisma.accessGrant.count({ where: { bookingId: id } })).toBe(1);
  });

  it("FAILURE zostawia HOLD, potem SUCCESS z nowym kluczem; brak klucza -> 422", async () => {
    const slot = await freeSlot("pool-01", day(9), "16:00", 2);
    const h = await call(hold.POST, { as: "res-023", body: holdBody(slot, 2) });
    const id = h.body.booking.id;
    expect(h.body.booking.amountGrosze).toBe(2400);
    expect((await call(pay.POST, { as: "res-023", params: { id }, body: { mockPaymentResult: "SUCCESS" } })).status).toBe(422);
    const f = await call(pay.POST, { as: "res-023", params: { id }, body: { mockPaymentResult: "FAILURE", requestId: "fail-attempt-1" } });
    expect(f.status).toBe(200);
    expect(f.body.booking.status).toBe("HOLD");
    expect(f.body.ticket).toBeUndefined();
    const s = await call(pay.POST, { as: "res-023", params: { id }, body: { mockPaymentResult: "SUCCESS", requestId: "success-attempt-2" } });
    expect(s.body.booking.status).toBe("CONFIRMED");
  });

  it("obiekt bezpłatny (Orlik SP 101) też wymaga potwierdzenia", async () => {
    const slot = await freeSlot("pitch-01", day(8), "17:00", 10);
    const h = await call(hold.POST, { as: "res-024", body: holdBody(slot, 10) });
    expect(h.body.booking.amountGrosze).toBe(0);
    const p = await call(pay.POST, { as: "res-024", params: { id: h.body.booking.id }, body: { mockPaymentResult: "SUCCESS", requestId: "free-booking-1" } });
    expect(p.body.booking.status).toBe("CONFIRMED");
    expect(p.body.ticket).toBeDefined();
  });

  it("mieszkaniec A nie płaci/nie widzi/nie anuluje rezerwacji B (404)", async () => {
    const slot = await freeSlot("hall-02", day(8), "18:00", 6, "hall-02-main");
    const h = await call(hold.POST, { as: "res-025", body: holdBody(slot, 6) });
    const id = h.body.booking.id;
    expect((await call(pay.POST, { as: "res-026", params: { id }, body: { mockPaymentResult: "SUCCESS", requestId: "steal-attempt-1" } })).status).toBe(404);
    expect((await call(ticket.GET, { as: "res-026", params: { id } })).status).toBe(404);
    expect((await call(cancel.POST, { as: "res-026", params: { id }, body: {} })).status).toBe(404);
    const list = await call(bookings.GET, { as: "res-026" });
    expect(list.body.items.some((b: any) => b.id === id)).toBe(false);
  });

  it("anulowanie opłaconej: zwrot mock, grant odwołany, accessRevoked=true", async () => {
    const slot = await freeSlot("hall-02", day(1), "18:00", 6, "hall-02-main");
    const h = await call(hold.POST, { as: "res-027", body: holdBody(slot, 6) });
    const id = h.body.booking.id;
    await call(pay.POST, { as: "res-027", params: { id }, body: { mockPaymentResult: "SUCCESS", requestId: "pay-before-cancel" } });
    const c = await call(cancel.POST, { as: "res-027", params: { id }, body: { reason: "Test" } });
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ booking: { status: "CANCELLED" }, accessRevoked: true });
    expect((await prisma.payment.findFirstOrThrow({ where: { bookingId: id } })).status).toBe("REFUNDED");
    expect((await prisma.accessGrant.findUniqueOrThrow({ where: { bookingId: id } })).revokedAt).not.toBeNull();
    expect((await call(ticket.GET, { as: "res-027", params: { id } })).status).toBe(409);
    // slot znów wolny
    const again = await freeSlot("hall-02", day(1), "18:00", 6, "hall-02-main");
    expect(again.startAt).toBe(slot.startAt);
    // ponowne anulowanie jest idempotentne
    const c2 = await call(cancel.POST, { as: "res-027", params: { id }, body: {} });
    expect(c2.body.accessRevoked).toBe(false);
  });

  it("szkoła widzi rezerwacje swoich obiektów zanonimizowane; gmina nie ma dostępu do listy", async () => {
    const r = await call(bookings.GET, { as: "school-04-admin", query: { from: warsawToUtc(day(0), "00:00").toISOString(), limit: 50 } });
    expect(r.status).toBe(200);
    expect(r.body.items.length).toBeGreaterThan(0);
    expect(r.body.items.every((b: any) => b.userId === "anonymized" && b.resourceId.startsWith("hall-02"))).toBe(true);
    expect((await call(bookings.GET, { as: "municipal-01" })).status).toBe(403);
  });
});
