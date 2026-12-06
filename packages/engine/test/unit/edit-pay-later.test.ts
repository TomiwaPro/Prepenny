// Step 5b-2: setup asks only about how much usually comes in. A pattern of
// amounts and money set aside are added later, from More, Your pay, as
// "this and all later ones" edits from the next payday. Morgan is a
// made-up shift worker paid about £520 every Friday (test/fixtures/morgan.ts).

import { describe, expect, it } from 'vitest';
import {
  type EditCommand,
  type EditInput,
  EngineInputError,
  editPlan,
  formatPounds,
  type PlanInput,
  workOutPayments,
  workOutPlan,
} from '../../src/index.ts';
import { edited } from '../fixtures/edit.ts';
import { morganCheck, morganPlan } from '../fixtures/morgan.ts';
import { account, accountOf, balanceUpdate, pounds } from '../fixtures/plan.ts';

const PATTERN = [pounds('452.00'), pounds('469.00'), pounds('592.00'), pounds('618.00')];

function refusedWith(code: string, input: EditInput, command: EditCommand): void {
  let error: unknown = null;
  try {
    editPlan(input, command);
  } catch (caught) {
    error = caught;
  }
  expect(error, `expected a refusal: ${code}`).toBeInstanceOf(EngineInputError);
  expect((error as EngineInputError).code).toBe(code);
}

/** Morgan's paydays from Fri 11 Dec to Fri 22 Jan, as [date, pounds]. */
function paydays(input: EditInput): [string, string][] {
  return workOutPayments({
    series: input.series,
    changes: input.changes ?? [],
    holidays: input.holidays,
    from: '2026-12-11',
    to: '2027-01-22',
  })
    .filter((one) => one.name === 'Pay')
    .map((one) => [one.date, formatPounds(one.amount)]);
}

describe('"My pay changes in a pattern", added after setup (step 5b-2)', () => {
  it('from the next payday, Fri 18 Dec: £452, £469, £592, £618 and round again; today keeps £520', () => {
    const { after } = edited(morganPlan(), {
      kind: 'this-and-later',
      seriesId: 'pay',
      originalDate: '2026-12-18',
      edits: { amountCycle: PATTERN },
      newSeriesId: 'pay-pattern',
    });
    // Christmas Day and New Year's Day are bank holidays: those paydays come the day before.
    expect(paydays(after)).toEqual([
      ['2026-12-11', '520.00'],
      ['2026-12-18', '452.00'],
      ['2026-12-24', '469.00'],
      ['2026-12-31', '592.00'],
      ['2027-01-08', '618.00'],
      ['2027-01-15', '452.00'],
      ['2027-01-22', '469.00'],
    ]);
    // Still an estimate, still the main pay's family (D49).
    const pattern = after.series.find((one) => one.id === 'pay-pattern');
    expect(pattern).toMatchObject({ familyId: 'pay', isEstimate: true, amount: pounds('452.00') });
  });

  it('on the first payday, changes the whole series', () => {
    const { after } = edited(morganPlan(), {
      kind: 'this-and-later',
      seriesId: 'pay',
      originalDate: '2026-12-11',
      edits: { amountCycle: PATTERN },
      newSeriesId: 'unused',
    });
    expect(after.series.filter((one) => one.familyId === 'pay')).toHaveLength(1);
    expect(paydays(after).slice(0, 5)).toEqual([
      ['2026-12-11', '452.00'],
      ['2026-12-18', '469.00'],
      ['2026-12-24', '592.00'],
      ['2026-12-31', '618.00'],
      ['2027-01-08', '452.00'],
    ]);
  });

  it('replaces a different amount typed in for a later payday, and keeps earlier ones', () => {
    const input = morganPlan({
      changes: [
        { seriesId: 'pay', originalDate: '2026-12-11', amount: pounds('548.20') },
        { seriesId: 'pay', originalDate: '2027-01-01', amount: pounds('700.00') },
      ],
    });
    const { after } = edited(input, {
      kind: 'this-and-later',
      seriesId: 'pay',
      originalDate: '2026-12-18',
      edits: { amountCycle: PATTERN },
      newSeriesId: 'pay-pattern',
    });
    expect(paydays(after).slice(0, 4)).toEqual([
      ['2026-12-11', '548.20'],
      ['2026-12-18', '452.00'],
      ['2026-12-24', '469.00'],
      ['2026-12-31', '592.00'],
    ]);
  });

  it('is refused with a new amount as well, or with fewer than 2 or more than 8 amounts', () => {
    const input = morganPlan();
    const command = (edits: object): EditCommand =>
      ({
        kind: 'this-and-later',
        seriesId: 'pay',
        originalDate: '2026-12-18',
        edits,
        newSeriesId: 'pay-pattern',
      }) as EditCommand;
    refusedWith('bad-command', input, command({ amountCycle: PATTERN, amount: pounds('500.00') }));
    refusedWith('bad-command', input, command({ amountCycle: [pounds('500.00')] }));
    refusedWith('bad-command', input, command({ amountCycle: new Array(9).fill(50000) }));
    refusedWith('negative-pence', input, command({ amountCycle: [50000, -1] }));
  });
});

describe('"Put part of it aside", added after setup (step 5b-2, D64, D113)', () => {
  const withSavings = (): PlanInput =>
    morganPlan({
      accounts: [account('current'), account('savings', { kind: 'savings', warningLevel: 0 })],
      balanceUpdates: [morganCheck, balanceUpdate('savings', '0.00', '2026-12-10')],
    });

  it('10% of each pay from Fri 18 Dec moves to savings the same day: £52.00', () => {
    const { after } = edited(withSavings(), {
      kind: 'this-and-later',
      seriesId: 'pay',
      originalDate: '2026-12-18',
      edits: { setAside: { percent: '10', accountId: 'savings' } },
      newSeriesId: 'pay-aside',
    });
    const plan = workOutPlan(after);
    const savings = accountOf(plan, 'savings').rows.filter((row) => row.date <= '2026-12-24');
    expect(savings.map((row) => [row.date, row.kind, formatPounds(row.change)])).toEqual([
      ['2026-12-18', 'set-aside', '52.00'],
      ['2026-12-24', 'set-aside', '52.00'],
    ]);
    // Taking it away again from Thu 24 Dec stops it from then on.
    const stopped = edited(after, {
      kind: 'this-and-later',
      seriesId: 'pay-aside',
      originalDate: '2026-12-25',
      edits: { setAside: null },
      newSeriesId: 'pay-no-aside',
    }).after;
    const rows = accountOf(workOutPlan(stopped), 'savings').rows;
    expect(rows.map((row) => row.date)).toEqual(['2026-12-18']);
  });

  it('is refused for money going out, or to the same account', () => {
    const input = withSavings();
    refusedWith('edit-breaks-plan', input, {
      kind: 'this-and-later',
      seriesId: 'phone',
      originalDate: '2026-12-14',
      edits: { setAside: { percent: '10', accountId: 'savings' } },
      newSeriesId: 'phone-aside',
    });
    refusedWith('edit-breaks-plan', input, {
      kind: 'this-and-later',
      seriesId: 'pay',
      originalDate: '2026-12-18',
      edits: { setAside: { percent: '10', accountId: 'current' } },
      newSeriesId: 'pay-aside',
    });
  });
});
