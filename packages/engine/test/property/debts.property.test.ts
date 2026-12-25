// Property tests (fast-check) for debts (step 1d): rules that must hold for
// thousands of made-up debts, linked payments, ticks and changes.
//
// - Each row's "left after" follows from the row before: minus the payment,
//   plus the interest (brief 5.6).
// - "Paid off on" is the first row that leaves 1p, or 1 cent, or less (D34,
//   D42), with no interest after it, and "left at the end" only when there's none.
// - "More than what's left" is what a payment has over what was left (D63, D100).
// - A loan's or a card's payments end by themselves (D862): the one that pays
//   it off is what's left, and only a ticked payment, or one whose amount was
//   typed for just this one, comes after it. A typed amount is never made
//   what's left (D867). The plan takes exactly the same payments, at the same
//   amounts, from the bank.
// - A card's interest is its rate ÷ 12 of what's owed on its statement day; a
//   loan's, on the day of each month's first payment, after that day's
//   payments (D868).
// - Left now is never below zero or above the balance plus the interest
//   since the update, and progress is 100% only when it's paid off (D34,
//   D99, D104).
// - The answer is the same whatever order the records are given in.
//
// Enough paid-off debts and enough interest are covered by construction,
// never left to chance: fixed debts, each paid off with interest added since
// its statement, are checked the same way before the random ones.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  type Debt,
  type DebtsInput,
  dayFromParts,
  divideRounded,
  formatDate,
  type PaymentChange,
  parseDate,
  type Schedule,
  type Series,
  type Tick,
  toOtherCurrency,
  workOutDebts,
  workOutPayments,
  workOutPlan,
} from '../../src/index.ts';
import { englandAndWales } from '../fixtures/holidays.ts';
import { account, balanceUpdate } from '../fixtures/plan.ts';

const at = (date: string, days: number) => formatDate(addDays(parseDate(date), days));
const two = (n: number) => n.toString().padStart(2, '0');
const timeOn = (date: string, minute: number) =>
  `${date}T${two(Math.floor(minute / 60) % 24)}:${two(minute % 60)}:00Z`;

const debtWish = fc.record({
  euros: fc.boolean(),
  card: fc.boolean(),
  /** A loan with a rate (D868). */
  loanRate: fc.boolean(),
  balance: fc.integer({ min: 0, max: 200_000 }),
  start: fc.integer({ min: 0, max: 300_000 }),
  statementDay: fc.integer({ min: 1, max: 31 }),
  balanceMinute: fc.integer({ min: 0, max: 1439 }),
});

const seriesWish = fc.record({
  amount: fc.integer({ min: 0, max: 40_000 }),
  weekly: fc.boolean(),
  every: fc.integer({ min: 1, max: 3 }),
  startOffset: fc.integer({ min: -30, max: 30 }),
  payments: fc.option(fc.integer({ min: 1, max: 12 })),
  lastAmount: fc.option(fc.integer({ min: 0, max: 40_000 })),
  isEstimate: fc.boolean(),
  familyTime: fc.integer({ min: 0, max: 2 }),
});

const recordWish = fc.record({
  series: fc.nat(),
  k: fc.nat({ max: 20 }),
  minute: fc.integer({ min: 0, max: 1439 }),
  daysBefore: fc.integer({ min: 0, max: 10 }),
  inUpdate: fc.boolean(),
  amount: fc.option(fc.integer({ min: 0, max: 40_000 })),
  skipped: fc.boolean(),
});

const wishes = fc.record({
  today: fc.integer({ min: dayFromParts(2026, 1, 1), max: dayFromParts(2027, 12, 31) }),
  balanceDaysAgo: fc.integer({ min: 0, max: 20 }),
  length: fc.integer({ min: 0, max: 500 }),
  debt: debtWish,
  series: fc.array(seriesWish, { minLength: 0, maxLength: 4 }),
  changes: fc.array(recordWish, { maxLength: 4 }),
  ticks: fc.array(recordWish, { maxLength: 4 }),
});

type Wishes = typeof wishes extends fc.Arbitrary<infer T> ? T : never;

function build(wish: Wishes): DebtsInput {
  const today = formatDate(wish.today);
  const balanceOn = at(today, -wish.balanceDaysAgo);
  const d = wish.debt;
  const debt: Debt = {
    id: 'debt',
    name: 'Debt',
    kind: d.card ? 'credit-card' : 'loan',
    currency: d.euros ? 'EUR' : 'GBP',
    ...(d.euros ? { rate: '1.1612' } : {}),
    balance: d.balance,
    balanceOn,
    balanceAt: timeOn(balanceOn, d.balanceMinute),
    startingBalance: d.start,
    ...(d.card
      ? {
          interestRate: '24.9',
          statementDay: d.statementDay,
          minimumRule: { kind: 'rule', percent: '1', atLeast: 500 },
        }
      : d.loanRate
        ? { interestRate: '9.9' }
        : {}),
  };
  const series: Series[] = wish.series.map((s, i) => {
    const schedule: Schedule = s.weekly
      ? { kind: 'weekly', every: s.every }
      : { kind: 'monthly', every: s.every, on: { kind: 'day', day: 15 } };
    return {
      id: `series-${i}`,
      accountId: 'current',
      name: 'Payment',
      direction: 'out',
      type: 'debt',
      debtId: 'debt',
      amount: s.amount,
      start: at(balanceOn, s.startOffset),
      schedule,
      end: s.payments === null ? { kind: 'never' } : { kind: 'after', payments: s.payments },
      ...(s.lastAmount === null || s.payments === null ? {} : { lastAmount: s.lastAmount }),
      holidayRule: 'working-day-before',
      isEstimate: s.isEstimate,
      familyId: `series-${i}`,
      familyCreatedAt: `2026-01-0${s.familyTime + 1}T00:00:00Z`,
    };
  });
  const to = at(today, wish.length);
  const paymentsOf = (one: Series) =>
    workOutPayments({
      series: [one],
      holidays: englandAndWales,
      from: at(balanceOn, -60),
      to: at(to, 60),
    });
  const changes: PaymentChange[] = [];
  const ticks: Tick[] = [];
  const used = { change: new Set<string>(), tick: new Set<string>() };
  for (const [kind, list] of [
    ['change', wish.changes],
    ['tick', wish.ticks],
  ] as const) {
    for (const r of list) {
      const one = series[r.series % Math.max(1, series.length)];
      if (one === undefined) continue;
      const payments = paymentsOf(one);
      const payment = payments[r.k % Math.max(1, payments.length)];
      const key = `${one.id} ${payment?.originalDate}`;
      if (payment === undefined || used[kind].has(key)) continue;
      used[kind].add(key);
      if (kind === 'change') {
        changes.push({
          seriesId: one.id,
          originalDate: payment.originalDate,
          ...(r.amount === null ? {} : { amount: r.amount }),
          ...(r.skipped ? { skipped: true } : {}),
        });
      } else {
        const tickedOn = [at(today, -r.daysBefore), payment.date].sort()[0] as string;
        ticks.push({
          seriesId: one.id,
          originalDate: payment.originalDate,
          tickedAt: timeOn(at(today, -r.daysBefore), r.minute),
          paidOn: tickedOn,
          ...(r.inUpdate ? { inDebtUpdate: 'debt' } : {}),
        });
      }
    }
  }
  return { debts: [debt], series, changes, ticks, holidays: englandAndWales, today, to };
}

/** What one debt's check saw, to count. */
interface Seen {
  readonly paidOff: boolean;
  readonly withInterest: number;
  readonly interestInLeftNow: boolean;
  /** A payment was made what's left (D862). */
  readonly cut: boolean;
  /** A loan's interest was added (D868). */
  readonly loanInterest: boolean;
}

/** The yearly rate in hundredths of a percent: 24.9% is 2490. */
const RATE_HUNDREDTHS: Readonly<Record<string, bigint>> = { '24.9': 2490n, '9.9': 990n };

/** A month's interest on what's owed, rounded once (D9). */
const monthsInterest = (owed: number, rate: string) =>
  owed <= 0 ? 0 : Number(divideRounded(BigInt(owed) * (RATE_HUNDREDTHS[rate] as bigint), 120_000n));

/**
 * The days a loan's interest is added (D868), worked out a second way: for
 * each month, the first day a payment comes off it from its balance date on,
 * the month being that of the payment's own date. A payment comes off on its
 * paid date when it's ticked after the balance was typed in, or on its date
 * when it isn't ticked; a removed one doesn't come off. Each day with how
 * many months' interest it adds: two, when a payment due months ahead is
 * ticked as paid on the day another month's first payment comes off.
 */
function loanInterestDays(input: DebtsInput, debt: Debt): Map<string, number> {
  const first = new Map<string, string>();
  const note = (originalDate: string, date: string) => {
    if (date < debt.balanceOn || date > input.to) return;
    const month = originalDate.slice(0, 7);
    const found = first.get(month);
    if (found === undefined || date < found) first.set(month, date);
  };
  for (const one of input.series) {
    const payments = workOutPayments({
      series: [one],
      changes: (input.changes ?? []).filter((c) => c.seriesId === one.id),
      holidays: englandAndWales,
      from: at(debt.balanceOn, -400),
      to: at(input.to, 400),
    });
    for (const payment of payments) {
      const tick = (input.ticks ?? []).find(
        (t) => t.seriesId === one.id && t.originalDate === payment.originalDate,
      );
      if (tick === undefined) {
        if (!payment.skipped) note(payment.originalDate, payment.date);
        continue;
      }
      const inside =
        tick.inDebtUpdate === debt.id ||
        (tick.tickedAt <= debt.balanceAt && tick.paidOn <= debt.balanceOn);
      if (!inside) note(payment.originalDate, tick.paidOn);
    }
  }
  const days = new Map<string, number>();
  for (const day of first.values()) days.set(day, (days.get(day) ?? 0) + 1);
  return days;
}

/** Every check on one made-up debt. */
function checkDebt(wish: Wishes): Seen {
  let withInterest = 0;
  let paidOff = false;
  let interestInLeftNow = false;
  let cut = false;
  let loanInterest = false;
  const input = build(wish);
  const plan = workOutDebts(input).debts[0];
  if (plan === undefined) throw new Error('No debt.');
  const debt = input.debts[0] as Debt;

  const typed = (payment: { seriesId: string; originalDate: string }) =>
    (input.changes ?? []).some(
      (c) =>
        c.seriesId === payment.seriesId &&
        c.originalDate === payment.originalDate &&
        c.amount !== undefined,
    );
  const interestDays =
    debt.kind === 'credit-card' || debt.interestRate === undefined
      ? new Map<string, number>()
      : loanInterestDays(input, debt);
  let balance = debt.balance;
  let firstPaidOff: string | null = balance <= 1 ? debt.balanceOn : null;
  for (const row of plan.rows) {
    if (row.kind === 'statement') {
      expect(firstPaidOff, 'interest after it was paid off').toBeNull();
      expect(row.interest).toBe(monthsInterest(balance, debt.interestRate as string));
      if (debt.kind !== 'credit-card') {
        // A loan's interest: on the day of a month's first payment, after it (D868).
        expect(interestDays.has(row.date), 'a loan interest day').toBe(true);
        loanInterest = true;
      }
      balance += row.interest;
      withInterest += row.interest > 0 ? 1 : 0;
      if (row.minimum !== null) {
        expect(row.minimum).toBeLessThanOrEqual(Math.max(0, balance));
      }
    } else {
      // Once it's paid off, only a ticked payment, or one whose amount was
      // typed for just this one, still comes off (D862, D867).
      if (firstPaidOff !== null) {
        expect(row.ticked || typed(row.payment), 'a payment after it was paid off').toBe(true);
      }
      // A typed amount is kept as typed, never made what's left (D867).
      if (typed(row.payment)) expect(row.cutFrom).toBeNull();
      // What's left counts as nothing once it's 1p or less (D100).
      const over = row.amount - (balance <= 1 ? 0 : balance);
      expect(row.moreThanLeft).toBe(over > 1 ? over : null);
      if (row.cutFrom !== null) {
        // The payment that pays it off, made what's left: in pounds, exactly;
        // in euros, within a cent or two of rounding, never more than typed (D9, D34).
        cut = true;
        expect(row.cutFrom).toBeGreaterThan(row.payment.amount);
        expect(row.payment.isLast).toBe(true);
        const after = balance - row.amount;
        expect(after).toBeLessThanOrEqual(1);
        expect(after).toBeGreaterThanOrEqual(debt.currency === 'GBP' ? 0 : -3);
      }
      balance -= row.amount;
      expect(row.paidOff).toBe(balance <= 1);
      // Never before the balance date: a row at the start pays it off on that date.
      if (firstPaidOff === null && balance <= 1) {
        firstPaidOff = [row.date, debt.balanceOn].sort()[1] as string;
      }
      // Planned payments from the balance date on, including that day itself (D105).
      if (!row.ticked) {
        expect(row.date >= debt.balanceOn && row.date <= input.to).toBe(true);
      }
    }
    expect(row.balanceAfter).toBe(balance);
    expect(row.leftAfter).toBe(balance <= 1 ? 0 : balance);
  }
  expect(plan.paidOffOn).toBe(firstPaidOff);
  expect(plan.leftAtEnd).toBe(firstPaidOff === null ? balance : null);
  if (firstPaidOff !== null) paidOff = true;

  // Left now, worked out a second way (D99, D104): the balance, minus
  // every payment ticked after the update, plus 24.9% ÷ 12 on each
  // statement day from the day after the balance date to today, with
  // that day's payments first and nothing once it's paid off.
  const amountOf = (tick: Tick): number => {
    const one = input.series.find((s) => s.id === tick.seriesId) as Series;
    const payment = workOutPayments({
      series: [one],
      changes: (input.changes ?? []).filter((c) => c.seriesId === one.id),
      holidays: englandAndWales,
      from: at(debt.balanceOn, -400),
      to: at(input.to, 400),
    }).find((p) => p.originalDate === tick.originalDate);
    const pence = payment?.amount ?? 0;
    return debt.rate === undefined ? pence : toOtherCurrency(pence, debt.rate);
  };
  const after = (input.ticks ?? []).filter(
    (t) => t.tickedAt > debt.balanceAt && t.inDebtUpdate !== debt.id,
  );
  let walk = debt.balance;
  let interest = 0;
  let gone = walk <= 1;
  const daysToToday = Math.max(0, parseDate(input.today) - parseDate(debt.balanceOn));
  const daysToLast = Math.max(
    daysToToday,
    ...after.map((t) => parseDate(t.paidOn) - parseDate(debt.balanceOn)),
  );
  for (let i = -60; i <= daysToLast; i += 1) {
    const day = at(debt.balanceOn, i);
    for (const t of after) {
      if (t.paidOn !== day) continue;
      walk -= amountOf(t);
      if (walk <= 1) gone = true;
    }
    const [y, m, d] = day.split('-').map(Number) as [number, number, number];
    const monthEnd = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const statementToday =
      debt.statementDay !== undefined && d === Math.min(debt.statementDay, monthEnd);
    // A loan's interest day can be its balance date, after that day's payments (D868).
    const times = statementToday ? (i > 0 ? 1 : 0) : i >= 0 ? (interestDays.get(day) ?? 0) : 0;
    for (let n = 0; n < times; n += 1) {
      if (i > daysToToday || gone || walk <= 0) break;
      const added = monthsInterest(walk, debt.interestRate as string);
      interest += added;
      walk += added;
    }
  }
  expect(plan.interestSinceUpdate).toBe(interest);
  if (interest > 0) interestInLeftNow = true;
  expect(plan.leftNow).toBe(walk <= 1 ? 0 : walk);

  // Left now and progress (D34, D99), with a card's interest up to today (D104).
  expect(plan.leftNow).toBeGreaterThanOrEqual(0);
  expect(plan.leftNow).toBeLessThanOrEqual(debt.balance + plan.interestSinceUpdate);
  expect(plan.leftNowIsEstimate).toBe(plan.interestSinceUpdate > 0);
  if (debt.interestRate === undefined) expect(plan.interestSinceUpdate).toBe(0);
  // No rate saved: it says no interest is added (D104, D868).
  expect(plan.interestNotIncluded).toBe(debt.interestRate === undefined);
  expect(plan.paidOffNow).toBe(plan.leftNow === 0);
  expect(plan.percentPaid === 100).toBe(plan.paidOffNow);
  expect(plan.percentPaid).toBeGreaterThanOrEqual(0);

  // The same whatever order the records come in.
  const reversed = workOutDebts({
    ...input,
    series: [...input.series].reverse(),
    changes: [...(input.changes ?? [])].reverse(),
    ticks: [...(input.ticks ?? [])].reverse(),
  });
  expect(reversed.debts[0]).toEqual(plan);

  // The plan takes the same payments from the bank, at the same amounts, in
  // pounds, from the debt's balance date on (D862).
  expect(plan.endsByItself).toBe(true);
  const bank = workOutPlan({
    accounts: [account('current')],
    balanceUpdates: [balanceUpdate('current', '1000.00', input.today)],
    series: input.series,
    changes: input.changes ?? [],
    ticks: input.ticks ?? [],
    mainPayFamilyId: null,
    holidays: englandAndWales,
    today: input.today,
    to: input.to,
    debts: input.debts,
  });
  const planned = (bank.accounts[0]?.rows ?? [])
    .filter(
      (row) =>
        !row.ticked &&
        !row.payment.skipped &&
        row.payment.date >= debt.balanceOn &&
        row.payment.date <= input.to,
    )
    .map((row) => `${row.payment.seriesId} ${row.payment.originalDate} ${row.payment.amount}`)
    .sort();
  const fromDebt = plan.rows
    .flatMap((row) => (row.kind === 'payment' && !row.ticked ? [row] : []))
    .map((row) => `${row.payment.seriesId} ${row.payment.originalDate} ${row.payment.amount}`)
    .sort();
  expect(planned).toEqual(fromDebt);
  return { paidOff, withInterest, interestInLeftNow, cut, loanInterest };
}

/**
 * Fixed debts, one for every 3 days from Thu 1 Jan 2026: a credit card
 * updated 10 days ago, with its statement day 5 days ago, so interest is
 * added since the update, and £500.00 a week from 4 days ago, which pays it
 * off within the 60 days looked at.
 */
const FIXED_DEBTS: readonly Wishes[] = Array.from({ length: 120 }, (_, i) => {
  const today = dayFromParts(2026, 1, 1) + 3 * i;
  const statementDay = Number(formatDate(today - 5).slice(8));
  return {
    today,
    balanceDaysAgo: 10,
    length: 60,
    debt: {
      euros: false,
      card: true,
      loanRate: false,
      balance: 100_000 + 100 * i,
      start: 150_000,
      statementDay,
      balanceMinute: 8 * 60,
    },
    series: [
      {
        amount: 50_000,
        weekly: true,
        every: 1,
        startOffset: 6,
        payments: null,
        lastAmount: null,
        isEstimate: false,
        familyTime: 0,
      },
    ],
    changes: [],
    ticks: [],
  };
});

describe('debts hold for any debt, payments, ticks and changes', () => {
  it('keeps every row, Paid off on, More than what’s left and Left now consistent', () => {
    let paidOff = 0;
    let withInterest = 0;
    let interestInLeftNow = 0;
    let cut = 0;
    let loanInterest = 0;
    const count = (seen: Seen) => {
      if (seen.paidOff) paidOff += 1;
      if (seen.cut) cut += 1;
      if (seen.loanInterest) loanInterest += 1;
      withInterest += seen.withInterest;
      if (seen.interestInLeftNow) interestInLeftNow += 1;
    };
    // The fixed debts first: each is paid off, with interest added since its update.
    FIXED_DEBTS.forEach((wish, i) => {
      const seen = checkDebt(wish);
      expect([seen.paidOff, seen.withInterest > 0, seen.interestInLeftNow], `fixed ${i}`).toEqual([
        true,
        true,
        true,
      ]);
      count(seen);
    });
    /** The bars, checked after the fixed ones, which alone meet them, and again after the random ones. */
    const enough = () => {
      // Enough paid-off debts and interest for this to mean something.
      expect(paidOff).toBeGreaterThan(100);
      expect(withInterest).toBeGreaterThan(100);
      expect(interestInLeftNow).toBeGreaterThan(50);
      // Enough payments made what's left (D862).
      expect(cut).toBeGreaterThan(50);
    };
    enough();
    // Then random ones.
    fc.assert(
      fc.property(wishes, (wish) => {
        count(checkDebt(wish));
      }),
      { numRuns: 1000 },
    );
    enough();
    // Enough loans with their interest added (D868).
    expect(loanInterest).toBeGreaterThan(50);
  });
});
