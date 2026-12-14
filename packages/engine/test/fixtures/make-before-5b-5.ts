// Makes test/fixtures/before-5b-5.json: what main's engine worked out from
// every plan the engine's tests keep, before step 5b-5 made payments to a
// card or a loan stop by themselves when it's paid off (D862).
//
// Run once, on main, before step 5b-5's engine change, from packages/engine:
//
//     node test/fixtures/make-before-5b-5.ts
//
// For each plan: a fingerprint of the whole plan, 24 months ahead (as far as
// Coming up can show, D43), and every debt's rows as the Debts tab looks at
// them, 24 months ahead and each pay-later purchase to its end (D845).
// test/unit/debts-end-existing.test.ts reads it.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type DebtsPlan,
  debtsLookAhead,
  type Plan,
  type WhatIfInput,
  workOutDebts,
  workOutPlan,
} from '../../src/index.ts';
import { englandAndWales } from './holidays.ts';
import { morganPlan } from './morgan.ts';
import { deePlan } from './people.ts';
import { samEverything } from './sam.ts';

const here = import.meta.dirname;

/** Every plan the engine's tests keep, by name. */
export function existingPlans(): Record<string, WhatIfInput> {
  const kept = JSON.parse(readFileSync(join(here, 'kept-records.json'), 'utf8')) as Record<
    string,
    Omit<WhatIfInput, 'holidays'>
  >;
  const plans: Record<string, WhatIfInput> = {};
  for (const [name, plan] of Object.entries(kept)) {
    plans[`kept ${name}`] = { ...plan, holidays: englandAndWales } as WhatIfInput;
  }
  plans['sam everything'] = samEverything();
  plans.dee = deePlan();
  plans.morgan = { ...morganPlan(), debts: [] } as WhatIfInput;
  return plans;
}

/** A fingerprint of a whole plan. */
export function planFingerprint(plan: Plan): string {
  return createHash('sha256').update(JSON.stringify(plan)).digest('hex');
}

/** The plan 24 months ahead, with or without its debts. */
export function planAhead(input: WhatIfInput, withDebts: boolean): Plan {
  const { debts, ...rest } = input;
  return workOutPlan({
    ...rest,
    ...(withDebts && debts !== undefined ? { debts } : {}),
    to: debtsLookAhead(input.today),
  });
}

/** The debts as the Debts tab looks at them. */
export function debtsAhead(input: WhatIfInput): DebtsPlan {
  return workOutDebts({
    ...input,
    debts: input.debts ?? [],
    to: debtsLookAhead(input.today),
    purchasesToTheEnd: true,
  });
}

/** One debt's figures, short enough to read. */
export function debtFigures(plan: DebtsPlan) {
  return plan.debts.map((one) => ({
    id: one.debt.id,
    leftNow: one.leftNow,
    paidOffOn: one.paidOffOn,
    leftAtEnd: one.leftAtEnd,
    // One line for each row: a statement's date, interest, minimum and
    // what's left after it; a payment's date, series, original date, pounds,
    // amount off the debt, whether it's ticked, what's left after it, and how
    // much more it is than what was left.
    rows: one.rows.map((row) =>
      (row.kind === 'statement'
        ? ['statement', row.date, row.interest, row.minimum, row.leftAfter]
        : [
            'payment',
            row.date,
            row.payment.seriesId,
            row.payment.originalDate,
            row.payment.amount,
            row.amount,
            row.ticked,
            row.leftAfter,
            row.moreThanLeft,
          ]
      )
        .map(String)
        .join(' '),
    ),
  }));
}

if (process.argv[1]?.endsWith('make-before-5b-5.ts')) {
  const out: Record<string, unknown> = {};
  for (const [name, input] of Object.entries(existingPlans())) {
    out[name] = {
      today: input.today,
      planFingerprint: planFingerprint(planAhead(input, true)),
      debts: debtFigures(debtsAhead(input)),
    };
  }
  writeFileSync(join(here, 'before-5b-5.json'), `${JSON.stringify(out, null, 1)}\n`);
}
