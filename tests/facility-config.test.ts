/**
 * [v0.3] Nowy obiekt sportowy WYŁĄCZNIE przez konfigurację (bez zmian w kodzie):
 * szkoła → obiekt (kind OTHER, nowy sport TENNIS) + strefy → zasób → godziny → urządzenia → aktywacja
 * → dostępność → hold + płatność → bilet ze strefami → otwarcie (VIRTUAL i HTTP_POLL z tokenem) + reguły dostępu.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { advanceTestClock } from "@/server/clock";
import { resetRateLimits } from "@/server/auth";
import { warsawToUtc } from "@/server/time";
import { stableBenchmark } from "@/server/services/optimizer";
import * as schools from "@/app/api/v1/admin/schools/route";
import * as facilities from "@/app/api/v1/admin/facilities/route";
import * as facility from "@/app/api/v1/admin/facilities/[id]/route";
import * as zones from "@/app/api/v1/admin/facilities/[id]/zones/route";
import * as resources from "@/app/api/v1/admin/facilities/[id]/resources/route";
import * as hours from "@/app/api/v1/admin/facilities/[id]/opening-hours/route";
import * as devicesAdmin from "@/app/api/v1/admin/facilities/[id]/devices/route";
import * as rotate from "@/app/api/v1/admin/devices/[id]/token/route";
import * as publicFacilities from "@/app/api/v1/facilities/route";
import * as availability from "@/app/api/v1/availability/route";
import * as hold from "@/app/api/v1/bookings/hold/route";
import * as pay from "@/app/api/v1/bookings/[id]/pay/route";
import * as unlock from "@/app/api/v1/access/unlock/route";
import * as commandStatus from "@/app/api/v1/access/commands/[id]/route";
import * as next from "@/app/api/v1/devices/[id]/commands/next/route";
import * as ack from "@/app/api/v1/devices/[id]/commands/[commandId]/ack/route";
import * as heartbeat from "@/app/api/v1/devices/[id]/heartbeat/route";
import * as recommend from "@/app/api/v1/optimizer/recommend/route";
import * as bench from "@/app/api/v1/optimizer/benchmark/route";
import { call, day, seedTestDb, setClock, setClockAt } from "./helpers";

const OP = "operator-01";
const F = "kort-tenisowy-demo";

beforeAll(async () => {
  await seedTestDb();
});
beforeEach(() => resetRateLimits());

let benchBefore: unknown;
let gateToken = "";
let slot: { resourceId: string; startAt: string; endAt: string; priceGrosze: number };
let bookingId = "";

describe("konfiguracja nowego obiektu bez zmian w kodzie", () => {
  it("uprawnienia: tylko operator (szkoła, mieszkaniec, gmina -> 403; brak sesji -> 401)", async () => {
    const body = { name: "Szkoła X", shortName: "SX", district: "d", addressLabel: "adres", rules: { weekdayFrom: "16:00", weekdayTo: "20:00", weekendFrom: null, weekendTo: null, minNoticeHours: 1, closedDuringHolidays: false } };
    for (const as of ["school-04-admin", "res-001", "municipal-01"]) expect((await call(schools.POST, { as, body })).status).toBe(403);
    expect((await call(schools.POST, { body })).status).toBe(401);
  });

  it("szkoła + obiekt (OTHER) ze strefami; start jako DISABLED, niewidoczny w dostępności", async () => {
    setClock(day(0), "10:00");
    benchBefore = stableBenchmark((await call(bench.GET, { as: OP })).body);
    const s = await call(schools.POST, {
      as: OP,
      body: {
        id: "school-06",
        name: "Technikum nr 106 (fikcyjne, demo)",
        shortName: "T 106",
        district: "Dzielnica Nowa (fikc.)",
        addressLabel: "ul. Konfiguracyjna 6 (adres fikcyjny)",
        rules: { weekdayFrom: "16:00", weekdayTo: "20:00", weekendFrom: "10:00", weekendTo: "14:00", minNoticeHours: 1, closedDuringHolidays: false, notes: "Kort udostępniany po lekcjach." },
      },
    });
    expect(s.status).toBe(201);
    expect((await call(schools.POST, { as: OP, body: { ...s.body, id: "school-06" } })).status).toBe(409);

    const f = await call(facilities.POST, {
      as: OP,
      body: {
        id: F,
        schoolId: "school-06",
        name: "Kort tenisowy przy T 106 (demo)",
        kind: "OTHER",
        addressLabel: "ul. Konfiguracyjna 6 (adres fikcyjny)",
        rules: { maxPeople: 4, requiresStaff: false, bufferMinutes: 0, bookingMode: "INSTANT" },
        accessibility: { stepFreeAccess: true },
        zones: [{ name: "Furtka" }, { name: "Kort" }],
      },
    });
    expect(f.status).toBe(201);
    expect(f.body).toMatchObject({ id: F, kind: "OTHER", status: "DISABLED" });
    expect(f.body.zones.map((z: any) => z.id)).toEqual([`${F}-z-furtka`, `${F}-z-kort`]);
    expect((await call(zones.POST, { as: OP, params: { id: F }, body: { zones: [{ name: "Szatnia" }] } })).status).toBe(201);
    // aktywacja bez zasobów/godzin — odrzucona
    expect((await call(facility.PATCH, { as: OP, method: "PATCH", params: { id: F }, body: { status: "ACTIVE" } })).status).toBe(409);
  });

  it("zasób: walidacja stref i pojemności; nowy sport TENNIS", async () => {
    const base = { name: "Kort ziemny", mode: "EXCLUSIVE", capacity: 4, priceGrossGrosze: 3000, durationMinutes: 60, requiredZoneIds: [`${F}-z-furtka`, `${F}-z-kort`], sports: ["TENNIS"] };
    expect((await call(resources.POST, { as: OP, params: { id: F }, body: { ...base, requiredZoneIds: ["hall-02-z-hall"] } })).status).toBe(422);
    expect((await call(resources.POST, { as: OP, params: { id: F }, body: { ...base, capacity: 10 } })).status).toBe(422);
    expect((await call(resources.POST, { as: OP, params: { id: F }, body: { ...base, sports: ["tenis"] } })).status).toBe(422);
    const r = await call(resources.POST, { as: OP, params: { id: F }, body: base });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ id: `${F}-kort-ziemny`, sports: ["TENNIS"], durationMinutes: 60 });
  });

  it("godziny udostępnienia: tygodniowe okna -> okna MOSiR; ponowienie idempotentne; nakładanie 409", async () => {
    const body = { from: day(1), to: day(13), weekly: [{ weekdays: [1, 2, 3, 4, 5], from: "16:00", to: "20:00" }, { weekdays: [6], from: "10:00", to: "14:00" }] };
    const a = await call(hours.POST, { as: OP, params: { id: F }, body });
    expect(a.status).toBe(201);
    expect(a.body.created).toBeGreaterThan(8);
    const again = await call(hours.POST, { as: OP, params: { id: F }, body });
    expect(again.body).toMatchObject({ created: 0, skippedExisting: a.body.created });
    const clash = await call(hours.POST, { as: OP, params: { id: F }, body: { ...body, weekly: [{ weekdays: [1, 2, 3, 4, 5], from: "17:00", to: "21:00" }] } });
    expect(clash.status).toBe(409);
    expect((await call(hours.POST, { as: OP, params: { id: F }, body: { ...body, to: "2027-06-01" } })).status).toBe(422);
  });

  it("urządzenia: VIRTUAL zamek furtki + HTTP_POLL bramka kortu (token jednorazowo, w bazie tylko hash)", async () => {
    const lock = await call(devicesAdmin.POST, { as: OP, params: { id: F }, body: { id: "dev-kort-furtka", zoneId: `${F}-z-furtka`, name: "Zamek furtki", kind: "LOCK", adapter: "VIRTUAL", capabilities: ["UNLOCK", "DOOR_SENSOR"] } });
    expect(lock.status).toBe(201);
    expect(lock.body.deviceToken).toBeUndefined();
    const gate = await call(devicesAdmin.POST, { as: OP, params: { id: F }, body: { id: "dev-kort-bramka", zoneId: `${F}-z-kort`, name: "Bramka kortu", kind: "GATE", adapter: "HTTP_POLL", capabilities: ["UNLOCK"] } });
    expect(gate.status).toBe(201);
    gateToken = gate.body.deviceToken;
    expect(gateToken).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    const row = await prisma.device.findUniqueOrThrow({ where: { id: "dev-kort-bramka" } });
    expect(row.tokenHash).not.toBe(gateToken);
    expect(JSON.stringify(await prisma.event.findMany({ where: { deviceId: "dev-kort-bramka" } }))).not.toContain(gateToken);
    // strefa spoza obiektu / UNLOCK na czujniku -> 422
    expect((await call(devicesAdmin.POST, { as: OP, params: { id: F }, body: { zoneId: "hall-02-z-hall", name: "x", kind: "LOCK", adapter: "VIRTUAL", capabilities: ["UNLOCK"] } })).status).toBe(422);
    expect((await call(devicesAdmin.POST, { as: OP, params: { id: F }, body: { zoneId: `${F}-z-kort`, name: "y", kind: "SENSOR", adapter: "VIRTUAL", capabilities: ["UNLOCK"] } })).status).toBe(422);
  });

  it("aktywacja -> obiekt publiczny, dostępność z siatki 60 min w oknach", async () => {
    const a = await call(facility.PATCH, { as: OP, method: "PATCH", params: { id: F }, body: { status: "ACTIVE" } });
    expect(a.status).toBe(200);
    expect(a.body.status).toBe("ACTIVE");
    const list = await call(publicFacilities.GET, { query: { kind: "OTHER" } });
    expect(list.body.items.map((x: any) => x.id)).toEqual([F]);
    const av = await call(availability.GET, { query: { facilityId: F, from: warsawToUtc(day(1), "00:00").toISOString(), to: warsawToUtc(day(2), "00:00").toISOString() } });
    expect(av.body.items.map((s: any) => s.startAt)).toEqual(["16:00", "17:00", "18:00", "19:00"].map((t) => warsawToUtc(day(1), t).toISOString()));
    slot = av.body.items[2];
  });

  it("rezerwacja + płatność -> bilet ze strefami obiektu; pojemność egzekwowana", async () => {
    expect((await call(hold.POST, { as: "res-060", body: { resourceId: slot.resourceId, startAt: slot.startAt, endAt: slot.endAt, partySize: 5 } })).status).toBe(409);
    const h = await call(hold.POST, { as: "res-060", body: { resourceId: slot.resourceId, startAt: slot.startAt, endAt: slot.endAt, partySize: 4 } });
    expect(h.status).toBe(201);
    expect(h.body.booking.amountGrosze).toBe(3000);
    const p = await call(pay.POST, { as: "res-060", params: { id: h.body.booking.id }, body: { mockPaymentResult: "SUCCESS", requestId: "config-test-pay-1" } });
    expect(p.body.booking.status).toBe("CONFIRMED");
    expect(p.body.ticket.authorizedZoneIds).toEqual([`${F}-z-furtka`, `${F}-z-kort`]);
    bookingId = h.body.booking.id;
    // drugi chętny na ten sam slot -> 409
    expect((await call(hold.POST, { as: "res-061", body: { resourceId: slot.resourceId, startAt: slot.startAt, endAt: slot.endAt, partySize: 2 } })).status).toBe(409);
  });

  it("dostęp: VIRTUAL furtka -> ACKED; HTTP_POLL bramka z tokenem -> poll -> ACK; obce obiekty odrzucone", async () => {
    setClockAt(new Date(Date.parse(slot.startAt) - 5 * 60_000));
    const u = await call(unlock.POST, { as: "res-060", body: { bookingId, deviceId: "dev-kort-furtka", requestId: "config-unlock-0001" } });
    expect(u.status).toBe(202);
    advanceTestClock(1_200);
    expect((await call(commandStatus.GET, { as: "res-060", params: { id: u.body.commandId } })).body).toMatchObject({ status: "ACKED", reportedDoorState: "OPEN" });

    // bramka HTTP_POLL: offline do pierwszego heartbeat
    expect((await call(unlock.POST, { as: "res-060", body: { bookingId, deviceId: "dev-kort-bramka", requestId: "config-unlock-0002" } })).status).toBe(503);
    expect((await call(heartbeat.POST, { bearer: gateToken, params: { id: "dev-kort-bramka" }, body: { doorState: "UNKNOWN" } })).status).toBe(200);
    const g = await call(unlock.POST, { as: "res-060", body: { bookingId, deviceId: "dev-kort-bramka", requestId: "config-unlock-0003" } });
    expect(g.status).toBe(202);
    const n = await call(next.GET, { bearer: gateToken, params: { id: "dev-kort-bramka" } });
    expect(n.body.command.id).toBe(g.body.commandId);
    expect((await call(ack.POST, { bearer: gateToken, params: { id: "dev-kort-bramka", commandId: g.body.commandId }, body: { result: "SUCCESS" } })).body).toEqual({ status: "ACKED" });

    // bilet kortu nie otwiera sali innej szkoły
    expect((await call(unlock.POST, { as: "res-060", body: { bookingId, deviceId: "dev-hall-02-entrance", requestId: "config-unlock-0004" } })).body.error.details.reason).toBe("WRONG_FACILITY");
    // token bramki nie działa dla innego urządzenia; rotacja unieważnia stary token
    expect((await call(next.GET, { bearer: gateToken, params: { id: "dev-hall-01-entrance" } })).status).toBe(403);
    const rot = await call(rotate.POST, { as: OP, params: { id: "dev-kort-bramka" } });
    expect(rot.status).toBe(201);
    expect((await call(next.GET, { bearer: gateToken, params: { id: "dev-kort-bramka" } })).status).toBe(401);
    expect((await call(next.GET, { bearer: rot.body.deviceToken, params: { id: "dev-kort-bramka" } })).status).toBe(200);
  });

  it("optymalizator obsługuje nowy sport; benchmark (zamrożony) nie zmienia się po dodaniu obiektu", async () => {
    setClock(day(0), "10:00");
    const r = await call(recommend.POST, {
      as: OP,
      body: {
        from: warsawToUtc(day(1), "00:00").toISOString(),
        to: warsawToUtc(day(14), "00:00").toISOString(),
        requests: [{ id: "tennis-1", requestedSport: "TENNIS", earliestStart: warsawToUtc(day(3), "16:00").toISOString(), latestEnd: warsawToUtc(day(3), "20:00").toISOString(), durationMinutes: 60, partySize: 2, preferredFacilityIds: [F], flexibilityMinutes: 0, createdAt: warsawToUtc(day(0), "09:00").toISOString() }],
      },
    });
    expect(r.status).toBe(200);
    expect(r.body.assignments).toEqual([expect.objectContaining({ requestId: "tennis-1", resourceId: `${F}-kort-ziemny` })]);
    expect(stableBenchmark((await call(bench.GET, { as: OP })).body)).toEqual(benchBefore);
  });

  it("serwis: PATCH MAINTENANCE wyłącza dostępność", async () => {
    expect((await call(facility.PATCH, { as: OP, method: "PATCH", params: { id: F }, body: { status: "MAINTENANCE", statusReason: "Malowanie linii" } })).status).toBe(200);
    const av = await call(availability.GET, { query: { facilityId: F, from: warsawToUtc(day(1), "00:00").toISOString(), to: warsawToUtc(day(3), "00:00").toISOString() } });
    expect(av.body.items).toEqual([]);
  });
});
