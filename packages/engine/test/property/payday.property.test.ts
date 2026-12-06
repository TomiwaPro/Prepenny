// Property tests (fast-check) for the "It's payday" card (step 5b-2): rules
// that must hold for thousands of made-up paydays, with pay every 1, 2 or
// 4 weeks, any balance the night before, and up to six bills.
//
// - The card shows on a payday of the main pay, and on no other day.
// - What came in is the pay planned for today, or the amount typed in.
// - It runs until the next main payday, and counts up to the day before.
// - What's due is every bill from today to that day, worked out from the
//   schedule alone, plus any bill paid early today. A bill of £0.00 isn't
//   listed: nothing goes out. Still to pay is what's due less what's
//   marked as paid.
// - The balance at the end of the day before next payday is the balance
//   the night before, plus what came in, less what's due.
// - Left to spend is never below £0.00, and spending all of it today still
//   leaves at least the warning level on that day (D788, D799).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  formatDate,
  type HolidayRule,
  type Payment,
  type PlanInput,
  parseDate,
  type Series,
  type Tick,
  workOutPayday,
  workOutPayments,
  workOutPlan,
} from '../../src/index.ts';
import { englandAndWales } from '../fixtures/holidays.ts';
import { account, accountOf, balanceUpdate, planInput, pounds } from '../fixtures/plan.ts';

const at = (date: string, days: number) => formatDate(addDays(parseDate(date), days));
const WARNING = pounds('20.00');
const FIRST_PAYDAY = '2026-12-11';

const billWish = fc.record({
  amount: fc.integer({ min: 0, max: 100_000 }),
  offset: fc.integer({ min: 0, max: 60 }),
  monthly: fc.boolean(),
  every: fc.integer({ min: 1, max: 4 }),
  holidayRule: fc.constantFrom<HolidayRule>('keep', 'working-day-before', 'working-day-after'),
  paidEarly: fc.boolean(),
});

const paydayWish = fc.record({
  balance: fc.integer({ min: -100_000, max: 300_000 }),
  payAmount: fc.integer({ min: 0, max: 200_000 }),
  payEvery: fc.constantFrom(1, 2, 4),
  payHoliday: fc.constantFrom<HolidayRule>('keep', 'working-day-before', 'working-day-after'),
  which: fc.integer({ min: 0, max: 20 }),
  realAmount: fc.option(fc.integer({ min: 0, max: 200_000 })),
  bills: fc.array(billWish, { maxLength: 6 }),
});

type Wish = typeof paydayWish extends fc.Arbitrary<infer T> ? T : never;

function paySeries(wish: Wish): Series {
  return {
    id: 'pay',
    familyId: 'pay',
    familyCreatedAt: '2026-12-01T09:00:00Z',
    accountId: 'current',
    name: 'Pay',
    direction: 'in',
    amount: wish.payAmount,
    start: FIRST_PAYDAY,
    schedule: { kind: 'weekly', every: wish.payEvery },
    end: { kind: 'never' },
    holidayRule: wish.payHoliday,
    type: 'pay',
    isEstimate: true,
  };
}

/** The paydays of the main pay, in date order, as the schedule has them. */
function paydaysOf(pay: Series): Payment[] {
  return workOutPayments({
    series: [pay],
    holidays: englandAndWales,
    from: '2026-12-01',
    to: '2027-12-31',
  });
}

function billsOf(wish: Wish, today: string): Series[] {
  return wish.bills.map((bill, index) => {
    // Never moved by a bank holiday to before today, when the balance was checked.
    const start = at(
      today,
      bill.holidayRule === 'working-day-before' ? bill.offset + 5 : bill.offset,
    );
    return {
      id: `bill-${index}`,
      familyId: `bill-${index}`,
      familyCreatedAt: '2026-12-01T09:00:00Z',
      accountId: 'current',
      name: `Bill ${index + 1}`,
      direction: 'out',
      amount: bill.amount,
      start,
      schedule: bill.monthly
        ? { kind: 'monthly', every: 1, on: { kind: 'day', day: Number(start.slice(8, 10)) } }
        : { kind: 'weekly', every: bill.every },
      end: { kind: 'never' },
      holidayRule: bill.holidayRule,
      type: 'bills',
      isEstimate: false,
    };
  });
}

function tickOf(payment: Payment, today: string): Tick {
  return {
    seriesId: payment.seriesId,
    originalDate: payment.originalDate,
    tickedAt: `${today}T08:00:00Z`,
    paidOn: today,
  };
}

describe('the payday card, for thousands of made-up paydays (step 5b-2)', () => {
  it('adds up: what came in, what is due, still to pay, and Left to spend', () => {
    fc.assert(
      fc.property(paydayWish, (wish) => {
        const pay = paySeries(wish);
        const paydays = paydaysOf(pay);
        const index = wish.which % (paydays.length - 1);
        const payday = paydays[index] as Payment;
        const next = paydays[index + 1] as Payment;
        const today = payday.date;
        const to = at(today, 120);
        const bills = billsOf(wish, today);

        // Each bill's payments from today on, from the schedule alone.
        const billPayments = workOutPayments({
          series: bills,
          holidays: englandAndWales,
          from: today,
          to,
        });
        const lastDay = at(next.date, -1);
        const inWindow = billPayments.filter((one) => one.date <= lastDay);
        // The first payment of some bills is paid early, today.
        const paidEarly = bills
          .filter((_, i) => wish.bills[i]?.paidEarly === true)
          .map((one) => billPayments.find((payment) => payment.seriesId === one.id))
          .filter((one): one is Payment => one !== undefined);

        const ticks: Tick[] = paidEarly.map((one) => tickOf(one, today));
        const changes: NonNullable<PlanInput['changes']>[number][] = [];
        if (wish.realAmount !== null) {
          changes.push({
            seriesId: 'pay',
            originalDate: payday.originalDate,
            amount: wish.realAmount,
            isEstimate: false,
          });
          ticks.push(tickOf(payday, today));
        }

        const input = planInput({
          accounts: [account('current', { warningLevel: WARNING })],
          balanceUpdates: [
            balanceUpdate(
              'current',
              (wish.balance / 100).toFixed(2),
              at(today, -1),
              `${at(today, -1)}T19:00:00Z`,
            ),
          ],
          // Starting today: an earlier pay never marked as arrived would be
          // overdue and still to come (brief 5.5).
          series: [{ ...pay, start: payday.originalDate }, ...bills],
          changes,
          ticks,
          mainPayFamilyId: 'pay',
          holidays: englandAndWales,
          today,
          to,
        });
        const plan = workOutPlan(input);
        const card = workOutPayday(input, plan, 'current');
        if (card === null) throw new Error(`No payday card on ${today}.`);

        // What came in.
        const cameIn = wish.realAmount ?? wish.payAmount;
        expect(card.cameIn).toBe(cameIn);
        expect(card.pay.map((one) => one.amount)).toEqual([cameIn]);
        expect(card.payTicked).toBe(wish.realAmount !== null);

        // Until the next payday, counting up to the day before.
        expect(card.until).toBe(next.date);
        expect(card.lastDay).toBe(lastDay);

        // What's due: the bills in the window, and any paid early today.
        const expected = new Map<string, number>();
        for (const one of [...inWindow, ...paidEarly]) {
          if (one.amount > 0) expected.set(`${one.seriesId} ${one.originalDate}`, one.amount);
        }
        let dueTotal = 0;
        for (const amount of expected.values()) dueTotal += amount;
        let paid = 0;
        for (const one of paidEarly) paid += one.amount;
        expect(
          card.due.map((row) => `${row.payment.seriesId} ${row.payment.originalDate}`).sort(),
        ).toEqual([...expected.keys()].sort());
        for (const row of card.due) {
          expect(row.date >= today && row.date <= lastDay).toBe(true);
          expect(row.change).toBeLessThan(0);
        }
        expect(card.dueTotal).toBe(dueTotal);
        expect(card.stillToPay).toBe(dueTotal - paid);
        expect(card.stillToPay).toBeGreaterThanOrEqual(0);

        // The balance the day before next payday.
        const days = accountOf(plan).days;
        const endOfLastDay = days.find((day) => day.date === lastDay)?.balance;
        expect(endOfLastDay).toBe(wish.balance + cameIn - dueTotal);

        // Left to spend.
        const left = card.leftToSpend;
        if (left === null) throw new Error('No Left to spend.');
        expect(left.basis).toBe('after-due');
        expect(left.amount).toBeGreaterThanOrEqual(0);
        let lowest = Number.POSITIVE_INFINITY;
        for (const day of days) if (day.date >= today) lowest = Math.min(lowest, day.balance);
        expect(left.amount).toBe(Math.max(0, lowest - WARNING));
        if (left.amount > 0) {
          expect((endOfLastDay ?? 0) - left.amount).toBeGreaterThanOrEqual(WARNING);
        }

        // No card the day after, unless that's a payday too.
        const tomorrow = at(today, 1);
        if (!paydays.some((one) => one.date === tomorrow)) {
          const after = { ...input, today: tomorrow, to: at(tomorrow, 120) };
          expect(workOutPayday(after, workOutPlan(after), 'current')).toBeNull();
        }
      }),
      { numRuns: 300 },
    );
  });
});
