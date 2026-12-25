// Plans made before step 5b-4 keep their money exactly (D855, D856).
//
// Step 5b-4 took out overtime, missed shifts and the pay calculator in the
// app (pay is what came in), and gave debts three kinds by how they're paid
// back. Plans made before keep everything they have: an overtime or missed
// shift already in a plan stays as the amount it made, a usual week and its
// rates are kept but no longer used, and every debt keeps its kind, limit,
// company and payments.
//
// test/fixtures/kept-records.json holds seven plans, as main's engine made
// them on 11 Dec 2026 with the commands it had then: Sam's with two
// overtimes, a missed shift, a usual week changed after them, a Klarna card,
// a Klarna purchase, a credit card with a limit, an overdraft and money owed
// in euros; Dee's with overtime and a missed shift; and five of the brief's
// people as they are. test/fixtures/kept-figures.json holds what main's
// engine worked out from them: every balance, payday, debt and goal (as a
// fingerprint of the whole), with the lowest points, the paid-off dates and
// the first paydays written out to read.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type Debt, type WhatIfInput, whatIf, workOutPayday } from '../../src/index.ts';
import { englandAndWales } from '../fixtures/holidays.ts';

const fixtures = join(import.meta.dirname, '..', 'fixtures');
const records = JSON.parse(readFileSync(join(fixtures, 'kept-records.json'), 'utf8')) as Record<
  string,
  Omit<WhatIfInput, 'holidays'>
>;
const figures = JSON.parse(readFileSync(join(fixtures, 'kept-figures.json'), 'utf8')) as Record<
  string,
  {
    readonly hash: string;
    readonly lowest: unknown;
    readonly debts: unknown;
    readonly pay: unknown;
    readonly adjustments: unknown;
  }
>;

/**
 * Leaves out the parts of the engine's answer added after the figures were
 * made, which hold no money of their own: whether a debt's payments end by
 * themselves, and a last payment's own amount (step 5b-5, D862). And reads
 * whether a debt's page says no interest is added as it was then, for a
 * credit card only: a loan or anything else with no rate says it too since
 * D868, which is checked on its own below.
 */
function withoutNewParts(this: unknown, key: string, value: unknown): unknown {
  if (key === 'endsByItself' || key === 'cutFrom') return undefined;
  if (key === 'interestNotIncluded') {
    return value === true && (this as { debt: Debt }).debt.kind === 'credit-card';
  }
  return value;
}

/**
 * The debts whose page says "No interest added, because no rate is saved".
 * Before D868, only Sam's Credit card, which has no rate. Since, his Laptop
 * loan, Family loan and Overdraft, Kofi's Van finance and Tom's Car loan
 * too: none has a rate. A pay-later debt never says it.
 */
const NO_RATE_NOTE: Readonly<Record<string, readonly string[]>> = {
  'sam-with-shifts-and-every-debt': ['laptop-loan', 'credit-card', 'family-loan', 'overdraft-debt'],
  'dee-with-shifts': [],
  sam: ['laptop-loan', 'credit-card', 'family-loan'],
  priya: [],
  kofi: ['van-finance'],
  'jess-and-tom': ['tom-car-loan'],
  ali: [],
};

/**
 * Step 5b-5 (D862) changed the figures of Sam's two plans, and only these:
 * his Credit card is paid off on Wed 15 Mar 2028 by a last payment of
 * £20.99, what's left, instead of £25.00, and the seven £25.00 payments
 * after it, Sat 15 Apr to Sun 15 Oct 2028, no longer go out. Nothing before
 * Wed 15 Mar 2028 changes. test/unit/debts-end-existing.test.ts proves it,
 * row by row, against what main's engine worked out before step 5b-5. These
 * are the two plans' fingerprints since.
 */
const SINCE_5B_5: Readonly<Record<string, string>> = {
  'sam-with-shifts-and-every-debt':
    'c8d2f1b1c33f1fedb4e91df446feadc9ba52442c9d765c3b7b9a1f38c69328ce',
  sam: '51394f419f3db4ca890a3b601bf0ad8e65806e4aa8434325150da8ec52b61e95',
};

/** What the engine works out from a plan's records now, as the fixture was made. */
function workedOut(plan: Omit<WhatIfInput, 'holidays'>) {
  const input = { ...plan, holidays: englandAndWales } as WhatIfInput;
  const outcome = whatIf(input, []);
  const { records: _records, ...real } = outcome.real;
  const all = { real, accounts: outcome.accounts, debts: outcome.debts, goals: outcome.goals };
  const paydays = input.accounts.map((account) =>
    workOutPayday(input, outcome.real.plan, account.id),
  );
  return {
    hash: createHash('sha256')
      .update(JSON.stringify({ all, paydays }, withoutNewParts))
      .digest('hex'),
    lowest: outcome.accounts.map((one) => [one.accountId, one.real.lowestPoint]),
    debts: outcome.debts.map((one) => [one.debtId, one.real.paidOffOn, one.real.leftAtEnd]),
    pay: outcome.real.plan.accounts.flatMap((account) =>
      account.rows
        .filter((row) => row.payment.type === 'pay')
        .slice(0, 12)
        .map((row) => [account.account.id, row.date, row.change, row.leftAfter]),
    ),
    adjustments: (input.payAdjustments ?? []).map((one) => [one.id, one.change]),
    noRateNote: outcome.real.debts.debts
      .filter((one) => one.interestNotIncluded)
      .map((one) => one.debt.id),
  };
}

describe('Plans made before step 5b-4 keep their money exactly (D855, D856)', () => {
  it('has all seven plans, and their figures', () => {
    expect(Object.keys(records)).toHaveLength(7);
    expect(Object.keys(figures)).toEqual(Object.keys(records));
  });

  for (const name of Object.keys(records)) {
    it(`${name}: every balance, payday, debt and goal as before`, () => {
      const now = workedOut(records[name] as Omit<WhatIfInput, 'holidays'>);
      const before = figures[name];
      // The parts to read first, so a difference says where it is.
      expect(now.lowest).toEqual(before?.lowest);
      expect(now.debts).toEqual(before?.debts);
      expect(now.pay).toEqual(before?.pay);
      expect(now.adjustments).toEqual(before?.adjustments);
      // Then everything else.
      expect(now.hash).toBe(SINCE_5B_5[name] ?? before?.hash);
    });

    it(`${name}: says no interest is added for each card or loan with no rate (D868)`, () => {
      const now = workedOut(records[name] as Omit<WhatIfInput, 'holidays'>);
      expect(now.noRateNote).toEqual(NO_RATE_NOTE[name]);
    });
  }

  it('only Sam’s two plans have new fingerprints since step 5b-5 (D862)', () => {
    expect(Object.keys(SINCE_5B_5)).toEqual(['sam-with-shifts-and-every-debt', 'sam']);
    for (const [name, hash] of Object.entries(SINCE_5B_5)) {
      expect(hash).not.toBe(figures[name]?.hash);
    }
  });

  it("Sam's overtime and missed shift stay as the amounts they made: +£155.12, +£68.80 and -£65.69", () => {
    expect(figures['sam-with-shifts-and-every-debt']?.adjustments).toEqual([
      ['ot-26-oct', 15512],
      ['ot-9-nov', 6880],
      ['ms-17-nov', -6569],
    ]);
  });
});
