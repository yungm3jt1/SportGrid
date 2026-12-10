/**
 * Deterministyczny generator zbioru demo SPORTGRID.
 *   generateDataset({ seed, anchorDate }) — czysta funkcja: ten sam seed + ta sama data = identyczne dane.
 * Zawiera: 5 szkół, 5 obiektów (2 Orliki, 2 sale, 1 basen), 100 mieszkańców, 20 grup, 90 dni historii,
 * 14 dni przyszłych rezerwacji, harmonogramy szkół, okna MOSiR, serwisy, żądania niezaspokojone,
 * płatności mock, urządzenia, logi dostępu, incydenty, anulowania i edge case'y.
 * Sekrety (kody biletów, tokeny urządzeń) NIE są tu generowane — dopisuje je skrypt zapisu (CSPRNG).
 *
 * DANE SYNTETYCZNE — nie są danymi MOSiR ani żadnej szkoły.
 */
import type { Prisma } from "@prisma/client";
import { Rng } from "./prng";
import { DEVICES, FACILITIES, FIRST_NAMES, GROUPS, HOLIDAYS, LAST_INITIALS, SCHOOLS, type FacilityDef, type ResourceDef } from "./catalog";
import { addDays, addMinutes, isWeekend, warsawToUtc, weekday } from "../time";
import { evaluateSlot, gridSlots, priceFor, type ActiveBooking, type Interval } from "../domain/slots";

export const HISTORY_DAYS = 90;
export const UPCOMING_DAYS = 14;

export interface GrantSeed {
  id: string;
  bookingId: string;
  authorizedZoneIds: string[];
  validFrom: Date;
  validUntil: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface Dataset {
  meta: { seed: number; anchorDate: string; snapshotAt: Date; summary: Record<string, number> };
  schools: Prisma.SchoolCreateManyInput[];
  users: Prisma.UserCreateManyInput[];
  groups: Prisma.SportsGroupCreateManyInput[];
  groupMembers: Record<string, string[]>;
  facilities: Prisma.FacilityCreateManyInput[];
  zones: Prisma.ZoneCreateManyInput[];
  resources: Prisma.ResourceCreateManyInput[];
  blocks: (Prisma.ScheduleBlockCreateManyInput & { id: string })[];
  bookings: (Prisma.BookingCreateManyInput & { id: string })[];
  payments: Prisma.PaymentCreateManyInput[];
  grants: GrantSeed[];
  devices: Omit<Prisma.DeviceCreateManyInput, "tokenHash">[];
  commands: Prisma.AccessCommandCreateManyInput[];
  events: Prisma.EventCreateManyInput[];
  demandRequests: Prisma.DemandRequestCreateManyInput[];
  countEvents: Prisma.CountEventCreateManyInput[];
}

type BookingSeed = Dataset["bookings"][number];
type Status = "HOLD" | "CONFIRMED" | "CANCELLED" | "EXPIRED" | "COMPLETED";

const RESIDENT_PARTY: Record<string, [number, number]> = {
  FOOTBALL: [8, 14],
  FUTSAL: [6, 10],
  VOLLEYBALL: [6, 12],
  BASKETBALL: [4, 10],
  BADMINTON: [2, 4],
  FITNESS: [1, 6],
  SWIMMING: [1, 4],
};

const SCHOOL_EVENTS = [
  "Dzień otwarty szkoły",
  "Próba akademii szkolnej",
  "Zebranie z rodzicami (sala zajęta)",
  "Zawody międzyszkolne",
  "Egzamin próbny — sala wyłączona",
];
const CANCEL_REASONS = ["Zmiana planów", "Choroba w drużynie", "Za mało osób", "Pogoda", "Konflikt terminów"];

const pad = (n: number, w = 3) => String(n).padStart(w, "0");
const compact = (date: string) => date.replaceAll("-", "");

export function generateDataset(opts: { seed: number; anchorDate: string }): Dataset {
  const rng = new Rng(opts.seed);
  const anchor = opts.anchorDate;
  const anchorStart = warsawToUtc(anchor, "00:00");
  /** Chwila „zrzutu” danych — wszystko utworzone przed nią */
  const snapshotAt = warsawToUtc(anchor, "08:00");
  const H = 60;

  // ---------------- Szkoły, obiekty, zasoby, strefy ----------------
  const schools: Dataset["schools"] = SCHOOLS.map((s) => ({
    id: s.id,
    name: s.name,
    shortName: s.shortName,
    district: s.district,
    addressLabel: s.addressLabel,
    rules: s.rules as unknown as Prisma.InputJsonValue,
  }));

  const facilities: Dataset["facilities"] = FACILITIES.map((f) => ({
    id: f.id,
    schoolId: f.schoolId,
    name: f.name,
    kind: f.kind,
    status: f.id === "pitch-02" ? "MAINTENANCE" : "ACTIVE",
    statusReason:
      f.id === "pitch-02" ? `Wymiana nawierzchni (demo) — planowany powrót ${addDays(anchor, 10)}` : null,
    addressLabel: f.addressLabel,
    lat: f.lat,
    lng: f.lng,
    timezone: "Europe/Warsaw",
    maxPeople: f.maxPeople,
    requiresStaff: f.requiresStaff,
    bufferMinutes: f.bufferMinutes,
    bookingMode: f.bookingMode,
    accessibility: f.accessibility as Prisma.InputJsonValue,
    createdAt: addDays_(anchorStart, -200),
  }));
  const zones: Dataset["zones"] = FACILITIES.flatMap((f) => f.zones.map((z) => ({ id: z.id, facilityId: f.id, name: z.name })));
  const resources: Dataset["resources"] = FACILITIES.flatMap((f) =>
    f.resources.map((r) => ({
      id: r.id,
      facilityId: f.id,
      name: r.name,
      mode: r.mode,
      capacity: r.capacity,
      priceGrossGrosze: r.priceGrossGrosze,
      durationMinutes: r.durationMinutes,
      requiredZoneIds: r.requiredZoneIds,
      sports: r.sports,
      createdAt: addDays_(anchorStart, -200),
    })),
  );
  const facilityOf = new Map<string, FacilityDef>();
  const resourceDefs: { r: ResourceDef; f: FacilityDef }[] = [];
  for (const f of FACILITIES) for (const r of f.resources) {
    facilityOf.set(r.id, f);
    resourceDefs.push({ r, f });
  }

  // ---------------- Użytkownicy i grupy ----------------
  const users: Dataset["users"] = [];
  const mk = (id: string, role: "RESIDENT" | "SCHOOL" | "OPERATOR" | "MUNICIPAL", displayName: string, schoolId: string | null = null) =>
    users.push({ id, role, displayName, email: `${id}@demo.sportgrid.invalid`, schoolId, createdAt: addDays_(anchorStart, -200) });
  mk("operator-01", "OPERATOR", "Dyspozytor MOSiR (konto demo)");
  mk("operator-02", "OPERATOR", "Koordynator pilotażu (konto demo)");
  mk("municipal-01", "MUNICIPAL", "Urząd Gminy — wydział sportu (konto demo)");
  for (const s of SCHOOLS) mk(`${s.id}-admin`, "SCHOOL", `Dyrekcja ${s.shortName} (konto demo)`, s.id);
  const residentIds: string[] = [];
  for (let i = 1; i <= 100; i++) {
    const id = `res-${pad(i)}`;
    residentIds.push(id);
    const name = i === 1 ? "Anna K. (konto demo)" : `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_INITIALS)}`;
    mk(id, "RESIDENT", name);
  }

  const groups: Dataset["groups"] = GROUPS.map((g, i) => ({
    id: g.id,
    name: g.name,
    sport: g.sport,
    size: g.size,
    leaderId: residentIds[i + 1], // grp-01 -> res-002 ... grp-20 -> res-021
  }));
  const groupMembers: Record<string, string[]> = Object.fromEntries(groups.map((g) => [g.id, [g.leaderId]]));
  for (const id of residentIds.slice(21)) {
    if (rng.chance(0.6)) groupMembers[rng.pick(groups).id].push(id);
  }
  const groupById = new Map(GROUPS.map((g, i) => [g.id, { ...g, leaderId: groups[i].leaderId }]));

  // ---------------- Harmonogramy ----------------
  const blocks: Dataset["blocks"] = [];
  const events: Dataset["events"] = [];
  let blockSeq = 0;
  const addBlock = (resourceId: string, startAt: Date, endAt: Date, type: "SCHOOL" | "OPERATOR" | "MAINTENANCE", reason: string, createdAt: Date, createdById: string | null = null) => {
    const b = { id: `blk-${pad(++blockSeq, 5)}`, resourceId, startAt, endAt, type, reason, createdAt, createdById };
    blocks.push(b);
    return b;
  };
  let evSeq = 0;
  const addEvent = (e: Omit<Prisma.EventCreateManyInput, "id" | "metadata"> & { metadata?: Record<string, unknown> }) => {
    events.push({ ...e, id: `evt-${pad(++evSeq, 6)}`, metadata: { seeded: true, ...(e.metadata ?? {}) } as Prisma.InputJsonValue });
  };

  // Serwisy (stałe, względem daty kotwicy)
  const maintenance: { resourceIds: string[]; from: string; to: string; reason: string; facilityId: string }[] = [
    { resourceIds: ["pitch-02-full"], from: addDays(anchor, -6), to: addDays(anchor, 10), reason: "Wymiana nawierzchni sztucznej trawy", facilityId: "pitch-02" },
    { resourceIds: ["hall-01-main"], from: addDays(anchor, -40), to: addDays(anchor, -37), reason: "Cyklinowanie i lakierowanie parkietu", facilityId: "hall-01" },
    { resourceIds: ["pool-01-session"], from: addDays(anchor, -62), to: addDays(anchor, -58), reason: "Wymiana wody i dezynfekcja niecki", facilityId: "pool-01" },
    { resourceIds: ["hall-02-fitness"], from: addDays(anchor, 5), to: addDays(anchor, 6), reason: "Przegląd techniczny sprzętu fitness", facilityId: "hall-02" },
  ];
  for (const m of maintenance) {
    const start = warsawToUtc(m.from, "00:00");
    const end = warsawToUtc(m.to, "00:00");
    for (const rid of m.resourceIds) addBlock(rid, start, end, "MAINTENANCE", m.reason, addMinutes(start, -7 * 24 * H), "operator-01");
    const startedBeforeSnapshot = start <= snapshotAt;
    addEvent({ facilityId: m.facilityId, type: "MAINTENANCE_SCHEDULED", severity: "INFO", timestamp: addMinutes(start, -7 * 24 * H), actorId: "operator-01", message: `Zaplanowano serwis: ${m.reason}` });
    if (startedBeforeSnapshot) addEvent({ facilityId: m.facilityId, type: "MAINTENANCE_STARTED", severity: "WARNING", timestamp: start, message: `Rozpoczęto serwis: ${m.reason}` });
    if (end <= snapshotAt) addEvent({ facilityId: m.facilityId, type: "MAINTENANCE_FINISHED", severity: "INFO", timestamp: end, message: `Zakończono serwis: ${m.reason}` });
  }

  // Zmiana harmonogramu szkoły w przyszłości (edge case): dodana wczoraj, koliduje z potwierdzonymi rezerwacjami
  let changeDate = addDays(anchor, 3);
  while (isWeekend(changeDate)) changeDate = addDays(changeDate, 1);
  const lateChange = {
    resourceId: "hall-02-main",
    startAt: warsawToUtc(changeDate, "17:30"),
    endAt: warsawToUtc(changeDate, "20:30"),
    reason: "Zawody powiatowe w siatkówce — zmiana harmonogramu szkoły",
    createdAt: addMinutes(snapshotAt, -20 * H),
  };

  const windowsByResource = new Map<string, Interval[]>();
  const blockersByResource = new Map<string, (Interval & { id: string })[]>();
  for (const { r } of resourceDefs) {
    windowsByResource.set(r.id, []);
    blockersByResource.set(r.id, blocks.filter((b) => b.resourceId === r.id && b.type !== "OPERATOR") as (Interval & { id: string })[]);
  }

  const days: string[] = [];
  for (let d = -HISTORY_DAYS; d < UPCOMING_DAYS; d++) days.push(addDays(anchor, d));

  for (const date of days) {
    const holiday = HOLIDAYS.includes(date.slice(5));
    const wd = weekday(date);
    for (const s of SCHOOLS) {
      const facs = FACILITIES.filter((f) => f.schoolId === s.id);
      const res = facs.flatMap((f) => f.resources);
      let from: string | null = null;
      let to: string | null = null;
      if (holiday && s.rules.closedDuringHolidays) {
        from = null;
      } else if (holiday || isWeekend(date)) {
        from = s.rules.weekendFrom;
        to = s.rules.weekendTo;
      } else {
        from = s.rules.weekdayFrom;
        to = s.rules.weekdayTo;
      }
      const created = addMinutes(warsawToUtc(date, "00:00"), -30 * 24 * H);
      for (const r of res) {
        if (!holiday && !isWeekend(date)) {
          const b = addBlock(r.id, warsawToUtc(date, "07:30"), warsawToUtc(date, s.lessonsEnd), "SCHOOL", "Zajęcia lekcyjne", created);
          blockersByResource.get(r.id)!.push(b);
        }
        if (from && to) {
          const w = addBlock(r.id, warsawToUtc(date, from), warsawToUtc(date, to), "OPERATOR", isWeekend(date) || holiday ? "Okno MOSiR (weekend/dzień wolny)" : "Okno MOSiR (po lekcjach)", created, "operator-01");
          windowsByResource.get(r.id)!.push(w);
        }
      }
      if (!holiday && !isWeekend(date)) {
        for (const p of s.protectedSlots.filter((p) => p.weekday === wd)) {
          const b = addBlock(p.resourceId, warsawToUtc(date, p.from), warsawToUtc(date, p.to), "SCHOOL", p.reason, created, `${s.id}-admin`);
          blockersByResource.get(p.resourceId)!.push(b);
        }
        // Losowe wydarzenia szkolne w oknie MOSiR (~3% dni)
        if (from && rng.chance(0.03)) {
          const reason = rng.pick(SCHOOL_EVENTS);
          const start = addMinutes(warsawToUtc(date, from), 60);
          const end = addMinutes(start, 120);
          // planowane wcześniej, ale nigdy „po” chwili zrzutu danych (brak rekordów z przyszłości)
          const createdAt = new Date(Math.min(addMinutes(start, -rng.int(3, 12) * 24 * H).getTime(), addMinutes(snapshotAt, -60).getTime()));
          for (const r of res) {
            const b = addBlock(r.id, start, end, "SCHOOL", reason, createdAt, `${s.id}-admin`);
            blockersByResource.get(r.id)!.push(b);
          }
          if (createdAt <= snapshotAt) {
            addEvent({ facilityId: facs[0].id, type: "SCHEDULE_CHANGED", severity: "INFO", timestamp: createdAt, actorId: `${s.id}-admin`, message: `Szkoła dodała blok: ${reason}` });
          }
        }
      }
    }
  }

  // ---------------- Rezerwacje ----------------
  const bookings: Dataset["bookings"] = [];
  const payments: Dataset["payments"] = [];
  const grants: GrantSeed[] = [];
  const active = new Map<string, ActiveBooking[]>(resourceDefs.map(({ r }) => [r.id, []]));

  const sportFor = (r: ResourceDef, groupSport?: string) => (groupSport && r.sports.includes(groupSport as never) ? groupSport : rng.pick(r.sports));

  function chooseBooker(r: ResourceDef, f: FacilityDef, remaining: number) {
    const candidates = GROUPS.filter((g) => r.sports.includes(g.sport) && g.size <= Math.min(remaining, r.capacity));
    const useGroup = f.bookingMode === "GROUPS_ONLY" ? candidates.length > 0 : candidates.length > 0 && rng.chance(r.mode === "CAPACITY" ? 0.2 : 0.5);
    if (f.bookingMode === "GROUPS_ONLY" && !useGroup) return null;
    if (useGroup) {
      const g = groupById.get(rng.pick(candidates).id)!;
      return { userId: g.leaderId, groupId: g.id, partySize: g.size, sport: g.sport };
    }
    const sport = sportFor(r);
    const [lo, hi] = RESIDENT_PARTY[sport];
    const size = Math.min(rng.int(lo, hi), remaining, r.capacity);
    if (size < 1) return null;
    return { userId: rng.pick(residentIds.slice(1)), groupId: null, partySize: size, sport };
  }

  let failedPaymentSeq = 0;
  function addBooking(
    r: ResourceDef,
    f: FacilityDef,
    slot: Interval,
    booker: { userId: string; groupId: string | null; partySize: number },
    status: Status,
    opts: { createdAt?: Date; forced?: boolean } = {},
  ): BookingSeed {
    const isGroup = Boolean(booker.groupId);
    const leadDays = isGroup ? rng.int(3, 14) : rng.int(0, 5);
    let createdAt = opts.createdAt ?? addMinutes(slot.startAt, -(leadDays * 24 + rng.int(1, 10)) * H);
    if (createdAt > snapshotAt) createdAt = addMinutes(snapshotAt, -rng.int(1, 72) * H);
    // Korekta 10.12 (bez dodatkowego losowania, by nie przesuwać sekwencji PRNG): płatność (+4 min)
    // i potwierdzenie muszą być przed chwilą zrzutu — rezerwację utworzoną „dokładnie teraz” cofamy o 10 min.
    else if (createdAt > addMinutes(snapshotAt, -10)) createdAt = addMinutes(snapshotAt, -10);
    if (createdAt >= slot.startAt) createdAt = addMinutes(slot.startAt, -2 * H);
    const n = bookings.filter((b) => b.resourceId === r.id && (b.startAt as Date).getTime() === slot.startAt.getTime()).length;
    const id = `bk-${r.id}-${compact(dateOf(slot.startAt))}-${hhmm(slot.startAt)}-${n + 1}`;
    const amount = priceFor(r, booker.partySize);
    const b: BookingSeed = {
      id,
      userId: booker.userId,
      groupId: booker.groupId,
      resourceId: r.id,
      startAt: slot.startAt,
      endAt: slot.endAt,
      partySize: booker.partySize,
      amountGrosze: amount,
      status,
      holdExpiresAt: status === "HOLD" || status === "EXPIRED" ? addMinutes(createdAt, 15) : null,
      cancelReason: null,
      cancelledAt: null,
      createdAt,
    };
    bookings.push(b);

    const paidAt = addMinutes(createdAt, 4);
    const paid = status === "CONFIRMED" || status === "COMPLETED" || (status === "CANCELLED" && rng.chance(0.7));
    if ((status !== "HOLD" && rng.chance(status === "EXPIRED" ? 0.35 : 0.06)) && amount > 0) {
      payments.push({ id: `pay-${id}-f${++failedPaymentSeq}`, bookingId: id, idempotencyKey: `seed-fail-${failedPaymentSeq}`, requestedResult: "FAILURE", status: "FAILED", amountGrosze: amount, createdAt: addMinutes(createdAt, 2) });
      addEvent({ facilityId: f.id, type: "PAYMENT_FAILED", severity: "WARNING", timestamp: addMinutes(createdAt, 2), actorId: booker.userId, bookingId: id, message: "Płatność (mock) odrzucona", metadata: { provider: "MOCK" } });
    }
    if (paid) {
      payments.push({ id: `pay-${id}`, bookingId: id, idempotencyKey: `seed-${id}`, requestedResult: "SUCCESS", status: "SUCCEEDED", amountGrosze: amount, createdAt: paidAt });
      grants.push({ id: `gr-${id}`, bookingId: id, authorizedZoneIds: r.requiredZoneIds, validFrom: addMinutes(slot.startAt, -15), validUntil: addMinutes(slot.endAt, 15), revokedAt: null, createdAt: paidAt });
      if (slot.startAt >= anchorStart) {
        addEvent({ facilityId: f.id, type: "BOOKING_CONFIRMED", severity: "INFO", timestamp: paidAt, actorId: booker.userId, bookingId: id, message: amount === 0 ? "Rezerwacja bezpłatna potwierdzona" : "Płatność (mock) przyjęta, rezerwacja potwierdzona", metadata: { amountGrosze: amount, provider: "MOCK" } });
      }
    }
    if (status === "CANCELLED") {
      const latest = Math.max(paidAt.getTime() + 60_000, Math.min(slot.startAt.getTime() - 60 * 60_000, snapshotAt.getTime() - 60_000));
      const cancelledAt = new Date(paidAt.getTime() + Math.floor(rng.next() * Math.max(60_000, latest - paidAt.getTime())));
      b.cancelledAt = cancelledAt;
      b.cancelReason = rng.pick(CANCEL_REASONS);
      if (paid) {
        const p = payments[payments.length - 1];
        p.status = "REFUNDED";
        p.refundedAt = cancelledAt;
        grants[grants.length - 1].revokedAt = cancelledAt;
      }
      addEvent({ facilityId: f.id, type: "BOOKING_CANCELLED", severity: "INFO", timestamp: cancelledAt, actorId: booker.userId, bookingId: id, message: paid ? "Rezerwacja anulowana, zwrot (mock) zarejestrowany" : "Rezerwacja anulowana", metadata: { refundMock: paid } });
    }
    if (status === "EXPIRED") {
      addEvent({ facilityId: f.id, type: "BOOKING_HOLD_EXPIRED", severity: "INFO", timestamp: addMinutes(createdAt, 15), bookingId: id, message: "Blokada terminu wygasła (brak płatności w 15 min)" });
    }
    if (status === "HOLD" || status === "CONFIRMED" || status === "COMPLETED") {
      active.get(r.id)!.push({ id, startAt: slot.startAt, endAt: slot.endAt, partySize: booker.partySize });
    }
    return b;
  }

  function freeSlots(r: ResourceDef, f: FacilityDef, date: string, partySize = 1, extraBlockers: (Interval & { id: string })[] = []) {
    const dayStart = warsawToUtc(date, "00:00");
    const dayEnd = warsawToUtc(addDays(date, 1), "00:00");
    const windows = windowsByResource.get(r.id)!.filter((w) => w.startAt >= dayStart && w.startAt < dayEnd);
    const blockers = [...blockersByResource.get(r.id)!, ...extraBlockers];
    return gridSlots(windows, r.durationMinutes, f.bufferMinutes)
      .map((s) => ({ s, v: evaluateSlot(s, { ...r, bufferMinutes: f.bufferMinutes }, blockers, active.get(r.id)!, partySize) }))
      .filter((x) => x.v.ok)
      .map((x) => ({ slot: x.s, remaining: x.v.remainingCapacity }));
  }

  // Wymuszone rezerwacje konta demo (przed losowaniem, żeby slot był ich)
  const demoUser = "res-001";
  /** Najbliższy dzień roboczy (nie święto) od anchor+offset, z pominięciem podanych dat */
  const weekdayFrom = (offset: number, avoid: string[] = []) => {
    let d = addDays(anchor, offset);
    while (isWeekend(d) || HOLIDAYS.includes(d.slice(5)) || avoid.includes(d)) d = addDays(d, 1);
    return d;
  };
  const hallDay = weekdayFrom(1, [changeDate]);
  const poolDay = weekdayFrom(2, [changeDate, hallDay]);
  const forced: { resourceId: string; date: string; minTime: string; partySize: number; status: Status }[] = [
    { resourceId: "hall-02-main", date: weekdayFrom(-24), minTime: "18:00", partySize: 8, status: "COMPLETED" },
    { resourceId: "pool-01-session", date: weekdayFrom(-10), minTime: "17:00", partySize: 2, status: "COMPLETED" },
    { resourceId: "pitch-01-full", date: weekdayFrom(-40), minTime: "18:00", partySize: 10, status: "COMPLETED" },
    // scenariusz B: aktywna rezerwacja sali z wirtualnym zamkiem
    { resourceId: "hall-02-main", date: hallDay, minTime: "18:00", partySize: 8, status: "CONFIRMED" },
    // scenariusz D: basen z awarią kołowrotu
    { resourceId: "pool-01-session", date: poolDay, minTime: "17:00", partySize: 2, status: "CONFIRMED" },
    // Orlik bezpłatny
    { resourceId: "pitch-01-full", date: weekdayFrom(5), minTime: "18:00", partySize: 10, status: "CONFIRMED" },
    // ta rezerwacja zostanie anulowana przez zmianę harmonogramu szkoły (lateChange)
    { resourceId: "hall-02-main", date: changeDate, minTime: "18:30", partySize: 8, status: "CONFIRMED" },
  ];
  for (const fb of forced) {
    const f = facilityOf.get(fb.resourceId)!;
    const r = f.resources.find((x) => x.id === fb.resourceId)!;
    const minAt = warsawToUtc(fb.date, fb.minTime);
    const cand = freeSlots(r, f, fb.date, fb.partySize).find((x) => x.slot.startAt >= minAt);
    if (cand) addBooking(r, f, cand.slot, { userId: demoUser, groupId: null, partySize: fb.partySize }, fb.status);
  }

  // Losowe obłożenie
  for (const date of days) {
    const dayIdx = Math.round((warsawToUtc(date, "12:00").getTime() - warsawToUtc(anchor, "12:00").getTime()) / 86_400_000);
    const future = dayIdx >= 0;
    for (const { r, f } of resourceDefs) {
      for (const { slot } of freeSlots(r, f, date)) {
        const hour = Number(hhmm(slot.startAt).slice(0, 2));
        let p = r.popularity;
        if (hour >= 18 && hour < 21) p += 0.2;
        if (hour < 17) p -= 0.15;
        if (isWeekend(date) && hour < 12) p -= 0.1;
        if (future) p *= Math.max(0.15, 1 - dayIdx / 16);
        p = Math.min(0.95, Math.max(0.03, p));

        const pickStatus = (): Status => {
          const x = rng.next();
          if (!future) return x < 0.07 ? "CANCELLED" : x < 0.11 ? "EXPIRED" : "COMPLETED";
          return x < 0.08 ? "CANCELLED" : "CONFIRMED";
        };

        if (r.mode === "EXCLUSIVE") {
          if (!rng.chance(p)) continue;
          let attempts = 0;
          while (attempts++ < 2) {
            const booker = chooseBooker(r, f, r.capacity);
            if (!booker) break;
            const status = pickStatus();
            addBooking(r, f, slot, booker, status);
            if (status === "COMPLETED" || status === "CONFIRMED") break;
            if (!rng.chance(0.5)) break; // po anulowaniu/wygaśnięciu ktoś inny przejmuje slot
          }
        } else {
          const target = Math.round(r.capacity * Math.min(1, p * (0.6 + rng.next() * 0.6)));
          let used = 0;
          let guard = 0;
          while (used < target && guard++ < 30) {
            const remaining = r.capacity - activeUsage(active.get(r.id)!, slot);
            if (remaining <= 0) break;
            const booker = chooseBooker(r, f, remaining);
            if (!booker) break;
            const status = pickStatus();
            addBooking(r, f, slot, booker, status);
            if (status === "COMPLETED" || status === "CONFIRMED") used += booker.partySize;
          }
        }
      }
    }
  }

  // Edge: pełna sesja basenu w przyszłości (limit pojemności) i prawie pełna
  {
    const r = FACILITIES.find((f) => f.id === "pool-01")!.resources[0];
    const f = facilityOf.get(r.id)!;
    for (const [dayOffset, leave] of [[2, 0], [1, 2]] as const) {
      const date = addDays(anchor, dayOffset);
      const slots = freeSlots(r, f, date);
      const target = slots[slots.length - 1];
      if (!target) continue;
      let remaining = target.remaining;
      while (remaining > leave) {
        const size = Math.min(rng.int(1, 4), remaining - leave);
        addBooking(r, f, target.slot, { userId: rng.pick(residentIds.slice(1)), groupId: null, partySize: size }, "CONFIRMED");
        remaining -= size;
      }
    }
  }

  // Edge: dwie porzucone blokady HOLD tuż przed zrzutem (wygasną leniwie)
  for (const [rid, offset] of [["hall-02-main", 4], ["pitch-01-full", 6]] as const) {
    const f = facilityOf.get(rid)!;
    const r = f.resources.find((x) => x.id === rid)!;
    const cand = freeSlots(r, f, addDays(anchor, offset)).at(-1);
    if (cand) addBooking(r, f, cand.slot, { userId: rng.pick(residentIds.slice(1)), groupId: null, partySize: 6 }, "HOLD", { createdAt: addMinutes(snapshotAt, -40) });
  }

  // Edge: zmiana harmonogramu szkoły koliduje z potwierdzonymi rezerwacjami -> proces anulowania + zwrot
  {
    const blk = addBlock(lateChange.resourceId, lateChange.startAt, lateChange.endAt, "SCHOOL", lateChange.reason, lateChange.createdAt, "school-04-admin");
    blockersByResource.get(lateChange.resourceId)!.push(blk);
    addEvent({ facilityId: "hall-02", type: "SCHEDULE_CHANGED", severity: "WARNING", timestamp: lateChange.createdAt, actorId: "school-04-admin", message: `Szkoła dodała blok: ${lateChange.reason}` });
    for (const b of bookings) {
      if (b.resourceId !== lateChange.resourceId || b.status !== "CONFIRMED") continue;
      if (!((b.startAt as Date) < lateChange.endAt && lateChange.startAt < (b.endAt as Date))) continue;
      const at = addMinutes(lateChange.createdAt, 30);
      b.status = "CANCELLED";
      b.cancelledAt = at;
      b.cancelReason = "Zmiana harmonogramu szkoły — zwrot (mock), użytkownik powiadomiony";
      for (const p of payments) if (p.bookingId === b.id && p.status === "SUCCEEDED") { p.status = "REFUNDED"; p.refundedAt = at; }
      const g = grants.find((x) => x.bookingId === b.id);
      if (g) g.revokedAt = at;
      const list = active.get(b.resourceId)!;
      list.splice(list.findIndex((x) => x.id === b.id), 1);
      addEvent({ facilityId: "hall-02", type: "BOOKING_CANCELLED", severity: "WARNING", timestamp: at, actorId: "operator-01", bookingId: b.id, message: "Rezerwacja anulowana przez operatora: zmiana harmonogramu szkoły, zwrot (mock)", metadata: { refundMock: true, byOperator: true, blockId: blk.id } });
    }
  }

  // ---------------- Urządzenia, komendy, logi dostępu, incydenty ----------------
  const faultSince = addMinutes(snapshotAt, -2 * 24 * H - 5 * H);
  const devices: Dataset["devices"] = DEVICES.map((d) => ({
    id: d.id,
    facilityId: d.facilityId,
    zoneId: d.zoneId,
    name: d.name,
    kind: d.kind,
    adapter: d.adapter,
    simulatedFault: d.simulatedFault,
    // HTTP_POLL: ostatni kontakt z przeszłości -> offline dopóki symulator/ESP32 nie zacznie odpytywać
    lastSeenAt: d.adapter === "HTTP_POLL" ? addMinutes(snapshotAt, -14 * H) : d.simulatedFault ? faultSince : snapshotAt,
    batteryPercent: d.batteryPercent,
    firmwareVersion: d.firmwareVersion,
    doorState: d.capabilities.includes("DOOR_SENSOR") ? "CLOSED" : "UNKNOWN",
    capabilities: d.capabilities,
  }));
  const entranceDevice = (facilityId: string, zoneIds: string[]) =>
    DEVICES.find((d) => d.facilityId === facilityId && d.capabilities.includes("UNLOCK") && zoneIds.includes(d.zoneId));

  const commands: Dataset["commands"] = [];
  let cmdSeq = 0;
  for (const b of bookings) {
    if (b.status !== "COMPLETED") continue;
    const f = facilityOf.get(b.resourceId)!;
    const r = f.resources.find((x) => x.id === b.resourceId)!;
    const dev = entranceDevice(f.id, r.requiredZoneIds);
    if (!dev || !rng.chance(0.85)) continue;
    const at = addMinutes(b.startAt as Date, -rng.int(1, 10));
    const faulty = dev.simulatedFault && at >= faultSince;
    const outcomes: ("ACKED" | "FAILED" | "EXPIRED")[] = [];
    if (faulty) outcomes.push("EXPIRED");
    else {
      const x = rng.next();
      if (x < 0.04) outcomes.push("FAILED", "ACKED");
      else if (x < 0.06) outcomes.push("EXPIRED", "ACKED");
      else outcomes.push("ACKED");
    }
    outcomes.forEach((status, i) => {
      const t = addMinutes(at, i);
      const id = `cmd-${pad(++cmdSeq, 6)}`;
      commands.push({
        id,
        deviceId: dev.id,
        grantId: `gr-${b.id}`,
        userId: b.userId,
        requestId: `seed-${b.id}-${i}`,
        type: "UNLOCK",
        status,
        expiresAt: new Date(t.getTime() + 15_000),
        createdAt: t,
        deliveredAt: status === "EXPIRED" ? null : new Date(t.getTime() + 600),
        ackAt: status === "EXPIRED" ? null : new Date(t.getTime() + 1500),
        reason: status === "FAILED" ? "MOTOR_JAM" : status === "EXPIRED" ? "NOT_DELIVERED_BEFORE_TTL" : null,
        reportedDoorState: status === "ACKED" && dev.capabilities.includes("DOOR_SENSOR") ? "OPEN" : null,
      });
      addEvent({ facilityId: f.id, type: "UNLOCK_REQUESTED", severity: "INFO", timestamp: t, actorId: b.userId, bookingId: b.id, deviceId: dev.id, message: "Wysłano jednorazowe polecenie otwarcia", metadata: { commandId: id } });
      if (status === "ACKED") addEvent({ facilityId: f.id, type: "UNLOCK_ACKED", severity: "INFO", timestamp: new Date(t.getTime() + 1500), actorId: b.userId, bookingId: b.id, deviceId: dev.id, message: dev.capabilities.includes("DOOR_SENSOR") ? "Polecenie wykonane, czujnik potwierdza otwarcie" : "Polecenie wykonane (impuls) — brak potwierdzenia czujnika", metadata: { commandId: id } });
      if (status === "FAILED") addEvent({ facilityId: f.id, type: "UNLOCK_FAILED", severity: "WARNING", timestamp: new Date(t.getTime() + 1500), actorId: b.userId, bookingId: b.id, deviceId: dev.id, message: "Urządzenie zgłosiło błąd wykonania: MOTOR_JAM", metadata: { commandId: id } });
      if (status === "EXPIRED") addEvent({ facilityId: f.id, type: faulty ? "DEVICE_OFFLINE_ACCESS_ATTEMPT" : "UNLOCK_EXPIRED", severity: faulty ? "CRITICAL" : "WARNING", timestamp: new Date(t.getTime() + 15_000), actorId: b.userId, bookingId: b.id, deviceId: dev.id, message: faulty ? "Urządzenie offline — plan B: ratownik wpuścił grupę ręcznie" : "Polecenie wygasło bez potwierdzenia urządzenia", metadata: { commandId: id } });
    });
  }

  // Incydenty
  const history = bookings.filter((b) => b.status === "COMPLETED");
  const hall02main = history.filter((b) => b.resourceId === "hall-02-main");
  for (let i = 0; i < 12 && hall02main.length; i++) {
    const b = rng.pick(hall02main);
    addEvent({ facilityId: "hall-02", type: "ACCESS_DENIED", severity: "WARNING", timestamp: addMinutes(b.startAt as Date, rng.int(5, 40)), actorId: b.userId, bookingId: b.id, deviceId: "dev-hall-02-fitness", message: "Odmowa otwarcia: Bilet nie obejmuje tej strefy", metadata: { reason: "WRONG_ZONE" } });
  }
  for (let i = 0; i < 8 && history.length; i++) {
    const b = rng.pick(history);
    const f = facilityOf.get(b.resourceId)!;
    const r = f.resources.find((x) => x.id === b.resourceId)!;
    const dev = entranceDevice(f.id, r.requiredZoneIds);
    if (!dev) continue;
    addEvent({ facilityId: f.id, type: "ACCESS_DENIED", severity: "WARNING", timestamp: addMinutes(b.endAt as Date, rng.int(20, 90)), actorId: b.userId, bookingId: b.id, deviceId: dev.id, message: "Odmowa otwarcia: Bilet wygasł", metadata: { reason: "GRANT_EXPIRED" } });
  }
  for (let i = 0; i < 10; i++) {
    const devId = rng.pick(["dev-hall-02-entrance", "dev-hall-01-entrance", "dev-hall-02-fitness"]);
    const dev = DEVICES.find((d) => d.id === devId)!;
    const date = addDays(anchor, -rng.int(1, HISTORY_DAYS - 1));
    addEvent({ facilityId: dev.facilityId, type: "DOOR_LEFT_OPEN", severity: "WARNING", timestamp: warsawToUtc(date, `${rng.int(18, 21)}:${pad(rng.int(0, 59), 2)}`), deviceId: dev.id, message: "Czujnik: drzwi otwarte dłużej niż 5 min po zakończeniu sesji" });
  }
  {
    const d1 = addMinutes(warsawToUtc(addDays(anchor, -33), "18:10"), 0);
    addEvent({ facilityId: "hall-01", type: "DEVICE_OFFLINE", severity: "CRITICAL", timestamp: d1, deviceId: "dev-hall-01-entrance", message: "Utrata łączności z urządzeniem (brak heartbeat > 30 s)" });
    addEvent({ facilityId: "hall-01", type: "DEVICE_ONLINE", severity: "INFO", timestamp: addMinutes(d1, 115), deviceId: "dev-hall-01-entrance", message: "Urządzenie ponownie online" });
    addEvent({ facilityId: "pool-01", type: "DEVICE_OFFLINE", severity: "CRITICAL", timestamp: faultSince, deviceId: "dev-pool-01-turnstile", message: "Awaria zasilania kołowrotu (symulowana) — plan B: ratownik wpuszcza ręcznie", metadata: { fault: "POWER_LOSS" } });
    addEvent({ facilityId: "hall-02", type: "DEVICE_BATTERY_LOW", severity: "WARNING", timestamp: addMinutes(snapshotAt, -26 * H), deviceId: "dev-hall-02-entrance", message: "Niski poziom baterii (14%)" });
  }

  // Licznik basenu (anonimowe przejścia) — ostatnie 7 dni historii
  const countEvents: Dataset["countEvents"] = [];
  let cntSeq = 0;
  const poolSessions = new Map<number, number>();
  for (const b of bookings) {
    if (b.resourceId !== "pool-01-session" || b.status !== "COMPLETED") continue;
    if ((b.startAt as Date) < addMinutes(anchorStart, -7 * 24 * H)) continue;
    const k = (b.startAt as Date).getTime();
    poolSessions.set(k, (poolSessions.get(k) ?? 0) + b.partySize);
  }
  for (const [startMs, participants] of [...poolSessions.entries()].sort((a, b) => a[0] - b[0])) {
    const start = new Date(startMs);
    const ins = Math.max(0, participants + rng.int(-1, 2));
    const outs = Math.max(0, ins + rng.int(-2, 0));
    for (let i = 0; i < ins; i++) countEvents.push({ eventId: `seed-cnt-${pad(++cntSeq, 5)}`, deviceId: "dev-pool-01-counter", observedAt: addMinutes(start, rng.int(-12, 5)), direction: "IN", confidence: Math.round((0.55 + rng.next() * 0.44) * 100) / 100 });
    for (let i = 0; i < outs; i++) countEvents.push({ eventId: `seed-cnt-${pad(++cntSeq, 5)}`, deviceId: "dev-pool-01-counter", observedAt: addMinutes(start, 45 + rng.int(0, 12)), direction: "OUT", confidence: Math.round((0.55 + rng.next() * 0.44) * 100) / 100 });
    if (ins > participants + 1) {
      addEvent({ facilityId: "pool-01", type: "COUNT_MISMATCH", severity: "WARNING", timestamp: addMinutes(start, 10), deviceId: "dev-pool-01-counter", message: `Licznik (szacunek): ${ins} wejść przy ${participants} zarezerwowanych miejscach — do weryfikacji przez ratownika, bez blokady`, metadata: { estimated: ins, expected: participants } });
    }
  }

  // ---------------- Żądania (popyt) ----------------
  const demandRequests: Dataset["demandRequests"] = [];
  let dqSeq = 0;
  const compatible = (sport: string) => resourceDefs.filter(({ r }) => r.sports.includes(sport as never));
  const addDemand = (d: Omit<Prisma.DemandRequestCreateManyInput, "id">) => {
    const id = `dq-${pad(++dqSeq)}`;
    demandRequests.push({ id, ...d });
    return id;
  };
  const requester = (sport: string) => {
    const gs = GROUPS.filter((g) => g.sport === sport);
    if (gs.length && rng.chance(0.6)) {
      const g = groupById.get(rng.pick(gs).id)!;
      return { userId: g.leaderId, groupId: g.id, partySize: g.size };
    }
    const [lo, hi] = RESIDENT_PARTY[sport];
    return { userId: rng.pick(residentIds.slice(1)), groupId: null, partySize: rng.int(lo, hi) };
  };

  // Historyczne niezaspokojone: chciano terminu, który był zajęty w preferowanym obiekcie
  const busyPeak = bookings.filter((b) => b.status === "COMPLETED" && Number(hhmm(b.startAt as Date).slice(0, 2)) >= 17);
  for (let i = 0; i < 70; i++) {
    const b = rng.pick(busyPeak);
    const f = facilityOf.get(b.resourceId)!;
    const r = f.resources.find((x) => x.id === b.resourceId)!;
    const sport = rng.pick(r.sports);
    const who = requester(sport);
    const flex = rng.pick([0, 30, 60, 90]);
    const earliest = addMinutes(b.startAt as Date, -rng.pick([0, 30, 60]));
    // Czas żądania zgodny z zasobem: sala 90 min -> 90 lub 60; basen -> 45 (sesja); pozostałe -> 60.
    // (Korekta 10.12: wcześniej każdy zasób nie-90 dawał 60 min, także basen z sesjami 45 min.)
    const dur = r.durationMinutes === 90 && rng.chance(0.5) ? 90 : r.durationMinutes;
    const alt = compatible(sport).filter((x) => x.f.id !== f.id).map((x) => x.f.id);
    addDemand({
      ...who,
      requestedSport: sport,
      earliestStart: earliest,
      latestEnd: addMinutes(earliest, dur + rng.pick([0, 30, 60, 120])),
      durationMinutes: dur,
      preferredFacilityIds: rng.chance(0.3) && alt.length ? [f.id, rng.pick(alt)] : [f.id],
      maxPriceGrosze: rng.chance(0.2) ? rng.pick([5000, 8000, 12000]) : null,
      flexibilityMinutes: flex,
      status: "UNFULFILLED",
      unfulfilledReason: f.bookingMode === "GROUPS_ONLY" && !who.groupId ? "GROUPS_ONLY" : "NO_SLOT_AT_PREFERRED_FACILITY",
      createdAt: addMinutes(earliest, -rng.int(1, 5) * 24 * H - rng.int(0, 12) * H),
    });
  }
  // Edge: za duża grupa, za niski budżet, termin gdy obiekt zamknięty
  for (let i = 0; i < 4; i++) {
    const date = addDays(anchor, -rng.int(5, 80));
    const earliest = warsawToUtc(date, "18:00");
    addDemand({ userId: rng.pick(residentIds.slice(1)), groupId: null, requestedSport: "FOOTBALL", earliestStart: earliest, latestEnd: addMinutes(earliest, 120), durationMinutes: 60, partySize: 30, preferredFacilityIds: ["pitch-01"], maxPriceGrosze: null, flexibilityMinutes: 60, status: "UNFULFILLED", unfulfilledReason: "CAPACITY", createdAt: addMinutes(earliest, -3 * 24 * H) });
  }
  for (let i = 0; i < 4; i++) {
    const date = addDays(anchor, -rng.int(5, 80));
    const earliest = warsawToUtc(date, "18:00");
    addDemand({ userId: rng.pick(residentIds.slice(1)), groupId: null, requestedSport: "VOLLEYBALL", earliestStart: earliest, latestEnd: addMinutes(earliest, 150), durationMinutes: 60, partySize: 10, preferredFacilityIds: ["hall-02"], maxPriceGrosze: 2000, flexibilityMinutes: 30, status: "UNFULFILLED", unfulfilledReason: "BUDGET", createdAt: addMinutes(earliest, -2 * 24 * H) });
  }
  for (let i = 0, d = -3; i < 3; d -= 1) {
    const date = addDays(anchor, d);
    if (weekday(date) !== 0) continue;
    i++;
    const earliest = warsawToUtc(date, "10:00");
    const g = groupById.get("grp-01")!;
    addDemand({ userId: g.leaderId, groupId: g.id, requestedSport: "FUTSAL", earliestStart: earliest, latestEnd: addMinutes(earliest, 180), durationMinutes: 90, partySize: g.size, preferredFacilityIds: ["hall-01"], maxPriceGrosze: null, flexibilityMinutes: 0, status: "UNFULFILLED", unfulfilledReason: "FACILITY_CLOSED", createdAt: addMinutes(earliest, -4 * 24 * H) });
  }
  // Zaspokojone (powiązane z rezerwacjami) i wycofane — nie biorą udziału w benchmarku
  for (let i = 0; i < 20; i++) {
    const b = rng.pick(history.filter((x) => x.groupId));
    const g = groupById.get(b.groupId as string)!;
    const f = facilityOf.get(b.resourceId)!;
    addDemand({ userId: g.leaderId, groupId: g.id, requestedSport: g.sport, earliestStart: b.startAt as Date, latestEnd: addMinutes(b.endAt as Date, 30), durationMinutes: Math.round(((b.endAt as Date).getTime() - (b.startAt as Date).getTime()) / 60_000), partySize: b.partySize, preferredFacilityIds: [f.id], maxPriceGrosze: null, flexibilityMinutes: 30, status: "FULFILLED", unfulfilledReason: null, createdAt: addMinutes(b.createdAt as Date, -60) });
  }
  for (let i = 0; i < 5; i++) {
    const date = addDays(anchor, -rng.int(2, 60));
    const earliest = warsawToUtc(date, "19:00");
    addDemand({ userId: rng.pick(residentIds.slice(1)), groupId: null, requestedSport: "BADMINTON", earliestStart: earliest, latestEnd: addMinutes(earliest, 90), durationMinutes: 60, partySize: 2, preferredFacilityIds: ["hall-02"], maxPriceGrosze: null, flexibilityMinutes: 0, status: "WITHDRAWN", unfulfilledReason: null, createdAt: addMinutes(earliest, -2 * 24 * H) });
  }
  // Otwarte (przyszłe) — konkurencja o wieczorne terminy w 14 dniach
  const openSports = ["FOOTBALL", "FUTSAL", "VOLLEYBALL", "BASKETBALL", "BADMINTON", "FITNESS", "SWIMMING", "FUTSAL", "VOLLEYBALL", "FOOTBALL"];
  for (let i = 0; i < 45; i++) {
    const sport = rng.pick(openSports);
    const comp = compatible(sport).filter(({ f }) => f.id !== "pitch-02");
    const date = addDays(anchor, rng.int(1, UPCOMING_DAYS - 1));
    const who = requester(sport);
    const earliest = warsawToUtc(date, `${rng.int(17, 19)}:${rng.pick(["00", "30"])}`);
    const dur = sport === "SWIMMING" ? 45 : sport === "FUTSAL" && rng.chance(0.4) ? 90 : 60;
    const prefs = rng.shuffle(comp.map((c) => c.f.id)).slice(0, rng.int(1, Math.min(2, comp.length)));
    addDemand({
      ...who,
      partySize: sport === "SWIMMING" ? Math.min(who.partySize, 8) : who.partySize,
      requestedSport: sport,
      earliestStart: earliest,
      latestEnd: addMinutes(earliest, dur + rng.pick([0, 30, 60, 120])),
      durationMinutes: dur,
      preferredFacilityIds: [...new Set(prefs)],
      maxPriceGrosze: rng.chance(0.15) ? rng.pick([3000, 6000, 10000]) : null,
      flexibilityMinutes: rng.pick([0, 0, 30, 60, 120]),
      status: "OPEN",
      unfulfilledReason: null,
      createdAt: addMinutes(snapshotAt, -rng.int(1, 96) * H),
    });
  }

  // Edge: nakładające się żądania („klastry konkurencji”) — realistyczny szczyt popytu:
  // grupa elastyczna (zgłoszona wcześniej) i grupa o sztywnej godzinie (zgłoszona później) chcą tego samego
  // wolnego wieczornego slotu; elastyczna ma alternatywę w innym obiekcie lub później.
  // Dane NIE zawierają wyniku — przydział liczy algorytm/FIFO przy każdym uruchomieniu.
  let clusters = 0;
  const clusterSports = ["VOLLEYBALL", "BASKETBALL", "FUTSAL", "BADMINTON"] as const;
  const makeClusters = (dayFrom: number, dayTo: number, count: number, status: "OPEN" | "UNFULFILLED") => {
    let made = 0;
    for (let attempt = 0; attempt < count * 8 && made < count; attempt++) {
      const date = addDays(anchor, rng.int(dayFrom, dayTo));
      if (isWeekend(date)) continue;
      const sport = rng.pick(clusterSports);
      const comp = compatible(sport).filter(({ f }) => f.id !== "pitch-02");
      const instant = comp.filter(({ f }) => f.bookingMode === "INSTANT");
      if (comp.length < 2 || !instant.length) continue;
      const A = rng.pick(instant);
      const others = comp.filter((c) => c.r.id !== A.r.id);
      const freeA = freeSlots(A.r, A.f, date).filter((x) => Number(hhmm(x.slot.startAt).slice(0, 2)) >= 17);
      if (!freeA.length) continue;
      const T = rng.pick(freeA).slot;
      // alternatywa: inny zasób, który jest ZAJĘTY w czasie T, ale ma wolny slot do 3 h później
      let alt: { B: (typeof others)[number]; slot: Interval } | null = null;
      for (const B of rng.shuffle(others)) {
        const freeB = freeSlots(B.r, B.f, date).map((x) => x.slot);
        const busyAtT = !freeB.some((s) => s.startAt < T.endAt && T.startAt < s.endAt);
        const later = freeB.find((s) => s.startAt > T.startAt && s.startAt.getTime() - T.startAt.getTime() <= 3 * 3600_000);
        if (busyAtT && later) {
          alt = { B, slot: later };
          break;
        }
      }
      if (!alt) continue;
      const groupsForSport = GROUPS.filter((g) => g.sport === sport && g.size <= Math.min(A.r.capacity, alt!.B.r.capacity));
      if (!groupsForSport.length) continue;
      const gx = groupById.get(rng.pick(groupsForSport).id)!;
      const dur = 60;
      const baseCreated = status === "OPEN" ? addMinutes(snapshotAt, -rng.int(48, 120) * H) : addMinutes(T.startAt, -rng.int(4, 8) * 24 * H);
      // X: elastyczna grupa — okno od T do końca alternatywy, zgłoszona wcześniej
      addDemand({
        userId: gx.leaderId,
        groupId: gx.id,
        requestedSport: sport,
        earliestStart: T.startAt,
        latestEnd: addMinutes(alt.slot.startAt, dur),
        durationMinutes: dur,
        partySize: gx.size,
        preferredFacilityIds: [A.f.id, alt.B.f.id],
        maxPriceGrosze: null,
        flexibilityMinutes: 0,
        status,
        unfulfilledReason: status === "UNFULFILLED" ? "UNMATCHED" : null,
        createdAt: baseCreated,
      });
      // Y: mieszkańcy o sztywnej godzinie — tylko T, zgłoszeni później
      const [lo, hi] = RESIDENT_PARTY[sport];
      addDemand({
        userId: rng.pick(residentIds.slice(1)),
        groupId: null,
        requestedSport: sport,
        earliestStart: T.startAt,
        latestEnd: addMinutes(T.startAt, dur),
        durationMinutes: dur,
        partySize: Math.min(rng.int(lo, hi), A.r.capacity),
        preferredFacilityIds: [A.f.id],
        maxPriceGrosze: null,
        flexibilityMinutes: 0,
        status,
        unfulfilledReason: status === "UNFULFILLED" ? "UNMATCHED" : null,
        createdAt: addMinutes(baseCreated, rng.int(2, 30) * H),
      });
      made++;
      clusters++;
    }
  };
  makeClusters(1, UPCOMING_DAYS - 1, 12, "OPEN");
  makeClusters(-HISTORY_DAYS + 1, -1, 10, "UNFULFILLED");

  // Edge (CELOWO niewykonalne): pływanie 60 min, a basen oferuje wyłącznie sesje 45 min.
  // Utrzymane do testowania powodów nieobsłużenia — dodane na końcu, by nie przesuwać sekwencji PRNG.
  const intentionallyImpossible: { offset: number; status: "OPEN" | "UNFULFILLED" }[] = [
    { offset: -30, status: "UNFULFILLED" },
    { offset: -12, status: "UNFULFILLED" },
    { offset: 4, status: "OPEN" },
  ];
  for (const x of intentionallyImpossible) {
    let date = addDays(anchor, x.offset);
    while (isWeekend(date) || HOLIDAYS.includes(date.slice(5))) date = addDays(date, 1);
    const earliest = warsawToUtc(date, "16:00");
    const g = groupById.get("grp-13")!;
    addDemand({
      userId: g.leaderId,
      groupId: g.id,
      requestedSport: "SWIMMING",
      earliestStart: earliest,
      latestEnd: addMinutes(earliest, 240),
      durationMinutes: 60,
      partySize: g.size,
      preferredFacilityIds: ["pool-01"],
      maxPriceGrosze: null,
      flexibilityMinutes: 0,
      status: x.status,
      unfulfilledReason: x.status === "UNFULFILLED" ? "DURATION_EXCEEDS_SESSION" : null,
      createdAt: new Date(Math.min(addMinutes(earliest, -3 * 24 * H).getTime(), addMinutes(snapshotAt, -120).getTime())),
    });
  }

  const summary = {
    contentionClusters: clusters,
    intentionallyImpossibleRequests: intentionallyImpossible.length,
    schools: schools.length,
    facilities: facilities.length,
    resources: resources.length,
    residents: residentIds.length,
    groups: groups.length,
    scheduleBlocks: blocks.length,
    bookings: bookings.length,
    bookingsHistory: bookings.filter((b) => (b.startAt as Date) < anchorStart).length,
    bookingsUpcoming: bookings.filter((b) => (b.startAt as Date) >= anchorStart).length,
    cancelled: bookings.filter((b) => b.status === "CANCELLED").length,
    payments: payments.length,
    grants: grants.length,
    devices: devices.length,
    accessCommands: commands.length,
    events: events.length,
    demandRequests: demandRequests.length,
    demandOpen: demandRequests.filter((d) => d.status === "OPEN").length,
    demandUnfulfilled: demandRequests.filter((d) => d.status === "UNFULFILLED").length,
    countEvents: countEvents.length,
  };

  return {
    meta: { seed: opts.seed, anchorDate: anchor, snapshotAt, summary },
    schools,
    users,
    groups,
    groupMembers,
    facilities,
    zones,
    resources,
    blocks,
    bookings,
    payments,
    grants,
    devices,
    commands,
    events: events.sort((a, b) => (a.timestamp as Date).getTime() - (b.timestamp as Date).getTime()),
    demandRequests,
    countEvents,
  };
}

function activeUsage(list: ActiveBooking[], slot: Interval): number {
  return list.filter((b) => b.startAt < slot.endAt && slot.startAt < b.endAt).reduce((s, b) => s + b.partySize, 0);
}

function addDays_(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}

const dtf = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function dateOf(d: Date): string {
  const p = Object.fromEntries(dtf.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function hhmm(d: Date): string {
  const p = Object.fromEntries(dtf.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.hour}${p.minute}`;
}
