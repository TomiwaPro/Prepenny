// Existing plans after step 5b-5 (D862): a payment to a card or a loan now
// stops by itself when the debt is paid off. Which plans' figures change,
// and how, against what main's engine worked out before the change
// (test/fixtures/before-5b-5.json, made by make-before-5b-5.ts).
//
// Of the ten plans the engine's tests keep, only Sam's (three of them: two
// kept from before step 5b-4, and the brief's own) change: his Credit card,
// £25.00 a month with "It doesn't end", is paid off on Wed 15 Mar 2028 with
// £20.99 left. That payment is now £20.99, and the seven after it, Sat 15
// Apr to Sun 15 Oct 2028, no longer go out. Nothing before Wed 15 Mar 2028
// changes, in the plan or on the Debts tab, and no other debt changes.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Plan } from '../../src/index.ts';
import {
  debtFigures,
  debtsAhead,
  existingPlans,
  planAhead,
  planFingerprint,
} from '../fixtures/make-before-5b-5.ts';

interface Before {
  readonly today: string;
  readonly planFingerprint: string;
  readonly debts: ReturnType<typeof debtFigures>;
}

const before = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', 'fixtures', 'before-5b-5.json'), 'utf8'),
) as Record<string, Before>;

const plans = existingPlans();
const SAM = ['kept sam-with-shifts-and-every-debt', 'kept sam', 'sam everything'];

/** Sam's Credit card payments from Wed 15 Mar 2028 on, before step 5b-5 and since. */
const CARD_BEFORE = [
  'payment 2028-03-15 credit-card 2028-03-15 2500 2500 false 0 401',
  ...['04', '05', '06', '07', '08', '09', '10'].map(
    (month) => `payment 2028-${month}-15 credit-card 2028-${month}-15 2500 2500 false 0 2500`,
  ),
];
const CARD_SINCE = ['payment 2028-03-15 credit-card 2028-03-15 2099 2099 false 0 null'];

/** A plan's rows, one line each: account, date, series, original date, change and left after. */
function rowLines(plan: Plan): string[] {
  return plan.accounts.flatMap((account) =>
    account.rows.map((row) =>
      [
        account.account.id,
        row.date,
        row.kind,
        row.payment.seriesId,
        row.payment.originalDate,
        row.change,
        row.leftAfter,
      ].join(' '),
    ),
  );
}

/** Each account's balance at the end of each day, from the first day they differ. */
function firstDifferentDay(was: Plan, now: Plan): string | null {
  let first: string | null = null;
  was.accounts.forEach((account, i) => {
    const days = now.accounts[i]?.days ?? [];
    const at = account.days.findIndex((day, j) => day.balance !== days[j]?.balance);
    const date = at === -1 ? null : (account.days[at]?.date ?? null);
    if (date !== null && (first === null || date < first)) first = date;
  });
  return first;
}

describe('existing plans after step 5b-5 (D862)', () => {
  it('has the ten plans main worked out before the change', () => {
    expect(Object.keys(before)).toEqual(Object.keys(plans));
    expect(Object.keys(plans)).toHaveLength(10);
  });

  for (const [name, input] of Object.entries(plans)) {
    const was = before[name] as Before;

    it(`${name}: worked out without its debts, the plan is exactly as before`, () => {
      // Before step 5b-5 a plan's debts changed none of its rows, so this is
      // the plan as main worked it out, with its debts, 24 months ahead.
      expect(planFingerprint(planAhead(input, false))).toBe(was.planFingerprint);
    });

    if (SAM.includes(name)) {
      it(`${name}: only the Credit card changes, from Wed 15 Mar 2028 on`, () => {
        const without = planAhead(input, false);
        const now = planAhead(input, true);
        const old = rowLines(without);
        const fresh = rowLines(now);
        // Every row before Wed 15 Mar 2028 is exactly as it was, left after included.
        expect(fresh.filter((line) => line.split(' ')[1] < '2028-03-15')).toEqual(
          old.filter((line) => line.split(' ')[1] < '2028-03-15'),
        );
        expect(firstDifferentDay(without, now)).toBe('2028-03-15');
        // The rows that changed: the Credit card's, and nothing else's.
        const key = (line: string) => line.split(' ').slice(0, 5).join(' ');
        const gone = old.filter((line) => !fresh.some((one) => key(one) === key(line)));
        expect(gone.map((line) => line.split(' ').slice(1, 4).join(' '))).toEqual([
          '2028-04-15 payment credit-card',
          '2028-05-15 payment credit-card',
          '2028-06-15 payment credit-card',
          '2028-07-15 payment credit-card',
          '2028-08-15 payment credit-card',
          '2028-09-15 payment credit-card',
          '2028-10-15 payment credit-card',
        ]);
        const last = (lines: string[]) =>
          lines.find((line) => line.includes(' credit-card 2028-03-15 '))?.split(' ')[5];
        expect([last(old), last(fresh)]).toEqual(['-2500', '-2099']);
        // From Wed 15 Mar 2028, each day ends with £4.01 more, and £25.00 more
        // again after each Credit card payment that no longer goes out.
        const goneDays = gone.map((line) => line.split(' ')[1] as string);
        for (const [i, account] of now.accounts.entries()) {
          const old = without.accounts[i];
          for (const [j, day] of account.days.entries()) {
            const more = day.balance - (old?.days[j]?.balance ?? Number.NaN);
            const expected =
              account.account.id !== 'current' || day.date < '2028-03-15'
                ? 0
                : 401 + 2500 * goneDays.filter((date) => date <= day.date).length;
            if (more !== expected) expect([day.date, more]).toEqual([day.date, expected]);
          }
        }
        // The lowest point ahead and Left to spend are as they were.
        expect(now.accounts.map((one) => one.lowestPoint)).toEqual(
          without.accounts.map((one) => one.lowestPoint),
        );
        expect(now.accounts.map((one) => one.leftToSpend)).toEqual(
          without.accounts.map((one) => one.leftToSpend),
        );
      });

      it(`${name}: on the Debts tab, only the Credit card's rows from Wed 15 Mar 2028 change`, () => {
        const now = debtFigures(debtsAhead(input));
        expect(now.map((one) => one.id)).toEqual(was.debts.map((one) => one.id));
        for (const [i, debt] of now.entries()) {
          const old = was.debts[i] as Before['debts'][number];
          // Left now, Paid off on and what's left at the end are as they were for every debt.
          expect([debt.leftNow, debt.paidOffOn, debt.leftAtEnd]).toEqual([
            old.leftNow,
            old.paidOffOn,
            old.leftAtEnd,
          ]);
          if (debt.id !== 'credit-card') {
            expect(debt.rows).toEqual(old.rows);
            continue;
          }
          expect(debt.paidOffOn).toBe('2028-03-15');
          const earlier = (rows: readonly string[]) =>
            rows.filter((row) => (row.split(' ')[1] as string) < '2028-03-15');
          expect(earlier(debt.rows)).toEqual(earlier(old.rows));
          expect(old.rows.slice(earlier(old.rows).length)).toEqual(CARD_BEFORE);
          expect(debt.rows.slice(earlier(debt.rows).length)).toEqual(CARD_SINCE);
        }
      });
    } else {
      it(`${name}: nothing changes, in the plan or on the Debts tab`, () => {
        expect(planFingerprint(planAhead(input, true))).toBe(was.planFingerprint);
        expect(debtFigures(debtsAhead(input))).toEqual(was.debts);
      });
    }
  }
});
