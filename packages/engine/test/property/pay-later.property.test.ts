// Property tests (fast-check) for pay-later purchases (step 5b-3, D843 to
// D848): rules that must hold for thousands of made-up purchases.
//
// - What's left is every payment added up, in whole pence.
// - The payments are in date order, from the next payment to the last, and
//   only the last can be a different amount.
// - The plan works them out exactly as the purchase says: the series and
//   the last payment's move that the edits save give the same payments, and
//   Debts says the same Left now and Paid off on, however far ahead.
// - A last payment on the pattern is never moved, and one off it is moved
//   from the pattern date nearest it.
// - New payments for a purchase that's partly paid (D848): what's been paid
//   so far stays exactly as it was, and what's left is the new payments
//   added up, paid off on the new last payment's day.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  addPurchase,
  changePurchase,
  debtsLookAhead,
  type EditInput,
  formatDate,
  PAY_LATER_EVERY,
  type PayLaterEvery,
  type PurchasePayments,
  parseDate,
  payLaterPlan,
  sumPence,
  type Tick,
  workOutDebts,
  workOutPayments,
} from '../../src/index.ts';
import { editedInTurn } from '../fixtures/edit.ts';
import { englandAndWales } from '../fixtures/holidays.ts';

const today = '2026-12-07';
const at = (date: string, days: number) => formatDate(addDays(parseDate(date), days));

interface Wish {
  readonly amount: number;
  readonly lastAmount: number | undefined;
  readonly every: PayLaterEvery;
  readonly lastAfter: number;
}

/** A wish's payments from its next one, with a different last amount only when it has one. */
const paymentsOf = (wish: Wish, next: string): PurchasePayments => ({
  amount: wish.amount,
  ...(wish.lastAmount === undefined ? {} : { lastAmount: wish.lastAmount }),
  every: wish.every,
  next,
  last: at(next, wish.lastAfter),
});

// From £1.00: a debt with 1p or less left counts as paid off (D34).
const purchaseWish = fc.record({
  amount: fc.integer({ min: 100, max: 200_000 }),
  lastAmount: fc.option(fc.integer({ min: 100, max: 200_000 }), { nil: undefined }),
  every: fc.constantFrom(...PAY_LATER_EVERY),
  nextIn: fc.integer({ min: 0, max: 90 }),
  // Up to about 6 years, past the 24 months Debts looks at (D43, D845).
  lastAfter: fc.integer({ min: 0, max: 2200 }),
});

const emptyPlan: EditInput = {
  accounts: [
    { id: 'current', name: 'Current account', kind: 'current', overdraftLimit: 0, warningLevel: 0 },
  ],
  balanceUpdates: [
    {
      id: 'current-7-dec',
      accountId: 'current',
      balance: 30_000,
      checkedOn: today,
      checkedAt: '2026-12-07T09:00:00Z',
    },
  ],
  series: [],
  changes: [],
  ticks: [],
  debts: [],
  mainPayFamilyId: null,
  holidays: englandAndWales,
  today,
};

describe('pay-later purchases (step 5b-3)', () => {
  it('what’s left is every payment added up, in date order, only the last different', () => {
    fc.assert(
      fc.property(purchaseWish, (wish) => {
        const next = at(today, wish.nextIn);
        const plan = payLaterPlan({ ...paymentsOf(wish, next), today });
        expect(plan.finished).toBe(false);
        expect(plan.count).toBe(plan.payments.length);
        expect(plan.count).toBeGreaterThanOrEqual(1);
        expect(plan.left).toBe(sumPence(plan.payments.map((one) => one.amount)));
        expect(Number.isInteger(plan.left)).toBe(true);
        expect(plan.payments[0]?.date).toBe(next);
        expect(plan.payments.at(-1)?.date).toBe(plan.paidOffOn);
        expect(plan.paidOffOn).toBe(at(next, wish.lastAfter));
        for (let index = 1; index < plan.payments.length; index += 1) {
          expect((plan.payments[index]?.date ?? '') > (plan.payments[index - 1]?.date ?? '')).toBe(
            true,
          );
        }
        plan.payments.slice(0, -1).forEach((one) => {
          expect(one.amount).toBe(wish.amount);
        });
        expect(plan.payments.at(-1)?.amount).toBe(wish.lastAmount ?? wish.amount);
      }),
      { numRuns: 400 },
    );
  });

  it('the saved series gives exactly those payments, and Debts says the same', () => {
    fc.assert(
      fc.property(purchaseWish, (wish) => {
        const next = at(today, wish.nextIn);
        const payments = paymentsOf(wish, next);
        const plan = payLaterPlan({ ...payments, today });
        const records = editedInTurn(
          emptyPlan,
          addPurchase(today, {
            debtId: 'bought',
            name: 'Bought',
            company: 'Klarna',
            seriesId: 'bought-payments',
            accountId: 'current',
            paymentName: 'Bought (Klarna)',
            payments,
            madeAt: '2026-12-07T10:00:00Z',
          }),
        );
        const worked = workOutPayments({
          series: records.series,
          changes: records.changes ?? [],
          holidays: records.holidays,
          from: today,
          to: at(payments.last, 400),
        });
        expect(worked.map((one) => [one.date, one.amount])).toEqual(
          plan.payments.map((one) => [one.date, one.amount]),
        );
        const debt = workOutDebts({
          debts: records.debts ?? [],
          series: records.series,
          changes: records.changes ?? [],
          ticks: [],
          holidays: records.holidays,
          today,
          to: debtsLookAhead(today),
          purchasesToTheEnd: true,
        }).debts[0];
        expect(debt?.leftNow).toBe(plan.left);
        expect(debt?.paidOffOn).toBe(plan.paidOffOn);
        expect(debt?.leftAtEnd).toBeNull();
      }),
      { numRuns: 200 },
    );
  });

  it('a last payment off the pattern is moved from the pattern date nearest it', () => {
    fc.assert(
      fc.property(purchaseWish, (wish) => {
        const next = at(today, wish.nextIn);
        const last = at(next, wish.lastAfter);
        const plan = payLaterPlan({ amount: wish.amount, every: wish.every, next, last, today });
        // The same purchase paid to far beyond, so every pattern date near the last is listed.
        const pattern = payLaterPlan({
          amount: wish.amount,
          every: wish.every,
          next,
          last: at(last, 400),
          today,
        }).payments.map((one) => one.date);
        if (plan.lastMovedFrom === null) {
          expect(pattern).toContain(last);
        } else {
          expect(pattern).not.toContain(last);
          const gap = (date: string) => Math.abs(parseDate(date) - parseDate(last));
          const nearest = Math.min(...pattern.slice(1).map(gap));
          expect(gap(plan.lastMovedFrom)).toBe(nearest);
          expect(pattern).toContain(plan.lastMovedFrom);
        }
      }),
      { numRuns: 400 },
    );
  });

  it('new payments for a purchase partly paid: what’s been paid stays, what’s left is the new ones (D848)', () => {
    const change = fc.record({
      monthly: fc.integer({ min: 100, max: 50_000 }),
      months: fc.integer({ min: 1, max: 36 }),
      laterBy: fc.integer({ min: 0, max: 200 }),
      ticked: fc.integer({ min: 0, max: 12 }),
      wish: purchaseWish,
    });
    fc.assert(
      fc.property(change, ({ monthly, months, laterBy, ticked, wish }) => {
        // Bought on Mon 7 Dec: a payment every month from today.
        const first = editedInTurn(
          emptyPlan,
          addPurchase(today, {
            debtId: 'bought',
            name: 'Bought',
            company: 'Klarna',
            seriesId: 'bought-payments',
            accountId: 'current',
            paymentName: 'Bought (Klarna)',
            payments: {
              amount: monthly,
              every: 'month',
              next: today,
              last: formatDate(addMonths(parseDate(today), months)),
            },
            madeAt: '2026-12-07T10:00:00Z',
          }),
        );
        // Later, some of the payments up to that day ticked as paid.
        const later = at(today, laterBy);
        const gone = workOutPayments({
          series: first.series,
          changes: first.changes ?? [],
          holidays: first.holidays,
          from: today,
          to: later,
        });
        const ticks: Tick[] = gone.slice(0, ticked).map((one) => ({
          seriesId: one.seriesId,
          originalDate: one.originalDate,
          tickedAt: `${one.date}T20:00:00Z`,
          paidOn: one.date,
        }));
        const records: EditInput = { ...first, ticks, today: later };
        const debtOf = (input: EditInput) =>
          workOutDebts({
            debts: input.debts ?? [],
            series: input.series,
            changes: input.changes ?? [],
            ticks: input.ticks ?? [],
            holidays: input.holidays,
            today: input.today,
            to: debtsLookAhead(input.today),
            purchasesToTheEnd: true,
          }).debts[0];
        const before = debtOf(records);

        const next = at(later, wish.nextIn);
        const payments = paymentsOf(wish, next);
        const plan = payLaterPlan({ ...payments, today: later });
        const after = debtOf(
          editedInTurn(
            records,
            changePurchase(records, {
              debtId: 'bought',
              seriesId: 'bought-new',
              accountId: 'current',
              paymentName: 'Bought (Klarna)',
              payments,
              madeAt: `${later}T21:00:00Z`,
              ticks: [],
            }),
          ),
        );
        expect(after?.paidSoFar).toBe(before?.paidSoFar);
        expect(after?.paidSoFar).toBe(sumPence(ticks.map(() => monthly)));
        expect(after?.leftNow).toBe(plan.left);
        expect(after?.paidOffOn).toBe(plan.paidOffOn);
        expect(after?.debt.startingBalance).toBe((before?.paidSoFar ?? 0) + plan.left);
      }),
      { numRuns: 200 },
    );
  });
});
