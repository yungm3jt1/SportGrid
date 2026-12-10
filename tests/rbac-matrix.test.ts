/**
 * Macierz uprawnień: każdy chroniony endpoint × każda rola. Rola zawsze z sesji (bazy), nigdy z żądania.
 * Sprawdzamy tylko granicę autoryzacji (401/403 vs dopuszczenie) — logikę biznesową testują inne pliki.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetRateLimits } from "@/server/auth";
import { warsawToUtc } from "@/server/time";
import * as bookings from "@/app/api/v1/bookings/route";
import * as events from "@/app/api/v1/events/route";
import * as devices from "@/app/api/v1/devices/route";
import * as groups from "@/app/api/v1/groups/route";
import * as schedule from "@/app/api/v1/schedule/route";
import * as blocks from "@/app/api/v1/schedule/blocks/route";
import * as hold from "@/app/api/v1/bookings/hold/route";
import * as unlock from "@/app/api/v1/access/unlock/route";
import * as recommend from "@/app/api/v1/optimizer/recommend/route";
import * as requests from "@/app/api/v1/optimizer/requests/route";
import * as summary from "@/app/api/v1/reports/summary/route";
import * as next from "@/app/api/v1/devices/[id]/commands/next/route";
import * as heartbeat from "@/app/api/v1/devices/[id]/heartbeat/route";
import { call, day, login, seedTestDb, setClock } from "./helpers";

const USERS = { RESIDENT: "res-001", SCHOOL: "school-04-admin", OPERATOR: "operator-01", MUNICIPAL: "municipal-01" } as const;
type R = keyof typeof USERS;

beforeAll(async () => {
  await seedTestDb();
});
beforeEach(() => {
  resetRateLimits();
  setClock(day(0), "10:00");
});

const range = () => ({ from: warsawToUtc(day(1), "00:00").toISOString(), to: warsawToUtc(day(2), "00:00").toISOString() });

/** [nazwa, wywołanie, role dopuszczone] — dopuszczone = status inny niż 401/403 */
const CASES: [string, (as: string) => ReturnType<typeof call>, R[]][] = [
  ["GET /bookings", (as) => call(bookings.GET, { as }), ["RESIDENT", "SCHOOL", "OPERATOR"]],
  ["GET /events", (as) => call(events.GET, { as }), ["SCHOOL", "OPERATOR"]],
  ["GET /devices", (as) => call(devices.GET, { as }), ["RESIDENT", "SCHOOL", "OPERATOR"]],
  ["GET /groups", (as) => call(groups.GET, { as }), ["RESIDENT", "SCHOOL", "OPERATOR", "MUNICIPAL"]],
  ["GET /schedule (hall-02)", (as) => call(schedule.GET, { as, query: { facilityId: "hall-02", ...range() } }), ["SCHOOL", "OPERATOR"]],
  [
    "POST /schedule/blocks (hall-02)",
    (as) => call(blocks.POST, { as, body: { resourceId: "hall-02-main", startAt: warsawToUtc(day(9), "08:00").toISOString(), endAt: warsawToUtc(day(9), "08:30").toISOString(), type: "MAINTENANCE", reason: "rbac" } }),
    ["SCHOOL", "OPERATOR"],
  ],
  ["POST /bookings/hold", (as) => call(hold.POST, { as, body: { resourceId: "hall-02-main", startAt: "2000-01-01T00:00:00Z", endAt: "2000-01-01T01:00:00Z", partySize: 2 } }), ["RESIDENT", "OPERATOR"]],
  ["POST /access/unlock", (as) => call(unlock.POST, { as, body: { bookingId: "nie-istnieje", deviceId: "dev-hall-02-entrance", requestId: "rbac-matrix-req" } }), ["RESIDENT"]],
  ["POST /optimizer/recommend", (as) => call(recommend.POST, { as, body: { requests: [], ...range() } }), ["OPERATOR"]],
  ["GET /optimizer/requests", (as) => call(requests.GET, { as, query: { limit: 1 } }), ["OPERATOR", "MUNICIPAL"]],
  ["GET /reports/summary", (as) => call(summary.GET, { as, query: range() }), ["SCHOOL", "OPERATOR", "MUNICIPAL"]],
];

describe("macierz RBAC", () => {
  for (const [name, fn, allowed] of CASES) {
    it(name, async () => {
      for (const role of Object.keys(USERS) as R[]) {
        const r = await fn(USERS[role]);
        if (allowed.includes(role)) expect([401, 403], `${name} jako ${role}: ${r.status}`).not.toContain(r.status);
        else expect(r.status, `${name} jako ${role}`).toBe(403);
      }
    });
  }

  it("bez sesji każdy chroniony endpoint -> 401", async () => {
    for (const [name, fn] of CASES) {
      const r = await fn(undefined as unknown as string);
      expect(r.status, name).toBe(401);
    }
  });

  it("token sesji użytkownika (nawet operatora) nie działa w device API", async () => {
    const op = await login("operator-01");
    expect((await call(next.GET, { bearer: op, params: { id: "dev-hall-01-entrance" } })).status).toBe(401);
    expect((await call(heartbeat.POST, { bearer: op, params: { id: "dev-hall-01-entrance" }, body: { doorState: "OPEN" } })).status).toBe(401);
  });
});
