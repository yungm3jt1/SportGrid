/**
 * Dowód rezerwowalności: KAŻDA rekomendacja z POST /optimizer/recommend przechodzi zwykły
 * POST /bookings/hold + mock pay na prawdziwym PostgreSQL — po kolei, więc wcześniejsze rezerwacje
 * są już w bazie, gdy rezerwujemy kolejne (zgodność wielu przydziałów po rezerwacji).
 * Dane: deterministyczny seed SYNTETYCZNY (Agent 2). Nic tu nie jest statystyką MOSiR.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/server/db';
import { resetRateLimits } from '@/server/auth';
import { warsawToUtc } from '@/server/time';
import * as recommendRoute from '@/app/api/v1/optimizer/recommend/route';
import * as requestsRoute from '@/app/api/v1/optimizer/requests/route';
import * as holdRoute from '@/app/api/v1/bookings/hold/route';
import * as payRoute from '@/app/api/v1/bookings/[id]/pay/route';
import { call, day, seedTestDb, setClock } from '../../../tests/helpers';

const range = () => ({ from: warsawToUtc(day(1), '00:00').toISOString(), to: warsawToUtc(day(14), '00:00').toISOString() });

async function openDemand() {
  const r = await call(requestsRoute.GET, { as: 'operator-01', query: { status: 'OPEN' } });
  expect(r.status).toBe(200);
  return r.body.items as any[];
}

async function bookAll(assignments: any[], demand: any[]) {
  const byId = new Map(demand.map((x) => [x.id, x]));
  const failures: string[] = [];
  for (const a of assignments) {
    const req = byId.get(a.requestId);
    resetRateLimits();
    const h = await call(holdRoute.POST, {
      as: req.userId,
      body: { resourceId: a.resourceId, startAt: a.startAt, endAt: a.endAt, partySize: a.partySize, ...(req.groupId ? { groupId: req.groupId } : {}) },
    });
    if (h.status !== 201) {
      failures.push(`${a.requestId} → hold ${h.status} ${JSON.stringify(h.body?.error)}`);
      continue;
    }
    expect(h.body.booking.amountGrosze, `${a.requestId}: cena rekomendacji = cena rezerwacji`).toBe(a.priceGrosze);
    // Płatność potwierdza rezerwację (zwalnia limit aktywnych HOLD użytkownika) — kolejne hold widzą CONFIRMED.
    const p = await call(payRoute.POST, { as: req.userId, params: { id: h.body.booking.id }, body: { mockPaymentResult: 'SUCCESS', requestId: `itest-pay-${h.body.booking.id}` } });
    if (p.status !== 200 || p.body.booking.status !== 'CONFIRMED') failures.push(`${a.requestId} → pay ${p.status} ${p.body?.booking?.status}`);
  }
  return failures;
}

describe('optymalizator × backend: każda rekomendacja daje się zarezerwować', () => {
  beforeAll(async () => {
    await seedTestDb();
  });

  it('alokacja: 0 przydziałów odrzuconych przy wyrównaniu, wszystkie hold+pay po kolei OK', async () => {
    setClock(day(0), '10:00');
    const demand = await openDemand();
    const r = await call(recommendRoute.POST, { as: 'operator-01', body: { requests: demand, ...range() } });
    expect(r.status).toBe(200);
    const { assignments, metrics, alignment } = r.body;
    expect(metrics.slotMode).toBe('EXACT_SLOTS');
    // Algorytm sam zwraca wyłącznie rezerwowalne sloty — adapter backendu nie musi niczego odrzucać.
    expect(alignment).toMatchObject({ droppedNotOnGrid: 0, droppedSlotCollision: 0, droppedGroupsOnly: 0 });
    expect(alignment.rawAssigned).toBe(assignments.length);
    expect(assignments.length).toBeGreaterThan(0);

    const before = await prisma.booking.count({ where: { status: 'CONFIRMED' } });
    const failures = await bookAll(assignments, demand);
    expect(failures, failures.join('\n')).toEqual([]);
    expect(await prisma.booking.count({ where: { status: 'CONFIRMED' } })).toBe(before + assignments.length);
    console.info(`[itest] alokacja: ${assignments.length}/${demand.length} rekomendacji zarezerwowanych i opłaconych (dane syntetyczne)`);
  });

  it('baseline FIFO z tej samej odpowiedzi: również w całości rezerwowalny (te same warunki)', async () => {
    await seedTestDb();
    setClock(day(0), '10:00');
    const demand = await openDemand();
    const r = await call(recommendRoute.POST, { as: 'operator-01', body: { requests: demand, ...range() } });
    expect(r.status).toBe(200);
    const fifo = r.body.baseline?.assignments as any[] | undefined;
    expect(Array.isArray(fifo)).toBe(true);
    expect(r.body.metrics.baselineAssignedRequests).toBe(fifo!.length);
    const failures = await bookAll(fifo!, demand);
    expect(failures, failures.join('\n')).toEqual([]);
    expect(r.body.metrics.assignedRequests).toBeGreaterThanOrEqual(fifo!.length);
  });

  it('po rezerwacji rekomendacji ponowne wywołanie nie proponuje zajętych slotów (dane z bazy, nie z cache)', async () => {
    await seedTestDb();
    setClock(day(0), '10:00');
    const demand = await openDemand();
    const first = await call(recommendRoute.POST, { as: 'operator-01', body: { requests: demand, ...range() } });
    const booked = first.body.assignments as any[];
    expect(await bookAll(booked, demand)).toEqual([]);
    const bookedIds = new Set(booked.map((a) => a.requestId));
    const rest = demand.filter((d) => !bookedIds.has(d.id));
    const second = await call(recommendRoute.POST, { as: 'operator-01', body: { requests: rest, ...range() } });
    expect(second.status).toBe(200);
    const taken = new Set(booked.filter((a) => a.resourceId !== 'pool-01-session').map((a) => `${a.resourceId}|${a.startAt}`));
    for (const a of second.body.assignments) expect(taken.has(`${a.resourceId}|${a.startAt}`), `${a.requestId} dostał zajęty slot`).toBe(false);
    expect(await bookAll(second.body.assignments, demand)).toEqual([]);
  });
});
