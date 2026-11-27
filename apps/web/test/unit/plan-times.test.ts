// PLAN.md item 105 (step 4q): a plan made on a phone whose clock was fast,
// before it had heard the server's time, has its times corrected the first
// time the phone hears it, so a balance updated just after signing in is the
// newest, as it is.

import 'fake-indexeddb/auto';
import { type PlanRecords, workOutPlan } from '@prepenny/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { englandAndWales } from '../../../../packages/engine/test/fixtures/holidays.ts';
import { CLOCK_KEY, rememberClock } from '../../data/clock.ts';
import { loadRecords, openDb, type PrePennyDb, savePlan, saveWrites } from '../../data/db.ts';
import { EXAMPLE_PLAN_ID, EXAMPLE_VERSION } from '../../data/example-plan.ts';
import { setClockOffset } from '../../lib/clock-offset.ts';
import { timeNow } from '../../lib/ids.ts';
import { planTimeShift, shiftedTimes } from '../../lib/plan-times.ts';

const HOUR = 3_600_000;
/** The server's time when the phone first hears it. */
const SERVER_NOW = Date.parse('2026-10-25T10:20:00Z');

/**
 * A plan made on a phone an hour fast at 10:00 by the server's clock, before
 * it had heard it: every time in it is an hour ahead.
 */
function madeAnHourFast(): PlanRecords {
  return {
    accounts: [
      {
        id: 'current',
        name: 'Current account',
        kind: 'current',
        overdraftLimit: 0,
        warningLevel: 2000,
      },
    ],
    balanceUpdates: [
      {
        id: 'first',
        accountId: 'current',
        balance: 26754,
        checkedOn: '2026-10-25',
        checkedAt: '2026-10-25T11:00:00.000Z',
      },
    ],
    series: [
      {
        id: 'rent',
        accountId: 'current',
        name: 'Rent',
        direction: 'out',
        amount: 55000,
        start: '2026-11-01',
        schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 1 } },
        end: { kind: 'never' },
        holidayRule: 'keep',
        type: 'rent',
        isEstimate: false,
        familyId: 'rent',
        familyCreatedAt: '2026-10-25T11:01:00.000Z',
      },
    ],
    ticks: [],
  } as unknown as PlanRecords;
}

const balanceToday = (records: PlanRecords) =>
  workOutPlan({
    ...records,
    mainPayFamilyId: null,
    holidays: englandAndWales,
    today: '2026-10-25',
    to: '2026-11-30',
  }).accounts[0]?.days[0]?.balance;

let db: PrePennyDb;
let count = 0;

beforeEach(async () => {
  count += 1;
  db = openDb(`plan-times-${count}`);
  await db.open();
  // The phone's own clock, an hour fast.
  vi.useFakeTimers({ toFake: ['Date'], now: SERVER_NOW + HOUR });
  setClockOffset(0);
});

afterEach(async () => {
  vi.useRealTimers();
  setClockOffset(0);
  db.close();
  await db.delete();
});

describe('the times inside a plan made before the phone heard the server (item 105)', () => {
  it('moves every time by the difference, and never past the server’s time now', () => {
    const records = [
      { kind: 'balance-update', value: { checkedAt: '2026-10-25T11:00:00.000Z' } },
      { kind: 'tick', value: { tickedAt: '2026-10-25T11:05:00.000Z' } },
    ] as const;
    expect(planTimeShift(records, -HOUR, SERVER_NOW)).toBe(-HOUR);
    expect(shiftedTimes(records[1], -HOUR)).toEqual({ tickedAt: '2026-10-25T10:05:00.000Z' });
    // A phone a day slow, with a backup whose times were right: nothing goes past now.
    expect(planTimeShift(records, 24 * HOUR, SERVER_NOW)).toBe(
      SERVER_NOW - Date.parse('2026-10-25T11:05:00.000Z'),
    );
    // Within what the phone can tell, on a later day: nothing is rewritten.
    expect(planTimeShift(records, -400, SERVER_NOW + 24 * HOUR)).toBe(0);
    expect(shiftedTimes({ kind: 'account', value: { id: 'x' } }, -HOUR)).toBeNull();
  });

  it('corrects the plan the first time the phone hears the server, so the balance updated after signing in is the newest', async () => {
    const plan = { id: 'own', isExample: false };
    await savePlan(db, plan, madeAnHourFast());
    await savePlan(
      db,
      { id: EXAMPLE_PLAN_ID, isExample: true, exampleVersion: EXAMPLE_VERSION },
      madeAnHourFast(),
    );

    // Signed in: the first answer from the server says it's an hour behind this phone.
    await rememberClock(db, { offsetMs: -HOUR, roundTripMs: 200, at: Date.now() });
    expect((await db.device.get(CLOCK_KEY))?.value).toMatchObject({ offsetMs: -HOUR });
    const own = await loadRecords(db, 'own');
    expect(own.balanceUpdates[0]?.checkedAt).toBe('2026-10-25T10:00:00.000Z');
    expect(own.series[0]?.familyCreatedAt).toBe('2026-10-25T10:01:00.000Z');
    // Sam's example is never sent, so it's left as it is.
    expect((await loadRecords(db, EXAMPLE_PLAN_ID)).balanceUpdates[0]?.checkedAt).toBe(
      '2026-10-25T11:00:00.000Z',
    );

    // A balance updated now, by the server's clock, is the one the plan starts from.
    await saveWrites(db, 'own', [
      {
        kind: 'balance-update',
        id: 'second',
        value: {
          id: 'second',
          accountId: 'current',
          balance: 26000,
          checkedOn: '2026-10-25',
          checkedAt: timeNow(),
        },
      },
    ]);
    expect(balanceToday(await loadRecords(db, 'own'))).toBe(26000);

    // Only the first answer corrects: a later one never moves the times again.
    await rememberClock(db, { offsetMs: -HOUR + 5000, roundTripMs: 100, at: Date.now() });
    expect((await loadRecords(db, 'own')).balanceUpdates[0]?.checkedAt).toBe(
      '2026-10-25T10:00:00.000Z',
    );
  });

  it('without the correction, the first balance looks newer and the update is lost from view', async () => {
    // What item 105 found: the same plan, with the server's time kept but the plan's times left.
    setClockOffset(-HOUR);
    const records = madeAnHourFast();
    const later = {
      ...records,
      balanceUpdates: [
        ...records.balanceUpdates,
        {
          id: 'second',
          accountId: 'current',
          balance: 26000,
          checkedOn: '2026-10-25',
          checkedAt: timeNow(),
        },
      ],
    };
    expect(balanceToday(later)).toBe(26754);
  });

  it('leaves a plan already in an account as it is', async () => {
    await savePlan(db, { id: 'kept', isExample: false }, madeAnHourFast());
    await db.links.put({ planId: 'kept', personId: 'sam', shared: 0, mine: 0 });
    await rememberClock(db, { offsetMs: -HOUR, roundTripMs: 200, at: Date.now() });
    expect((await loadRecords(db, 'kept')).balanceUpdates[0]?.checkedAt).toBe(
      '2026-10-25T11:00:00.000Z',
    );
  });
});
