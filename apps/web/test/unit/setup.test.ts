// First-time setup's logic (step 2e): each step's boxes checked and turned
// into the engine's commands (D149, D222 to D226), several commands saved as
// one change that one undo takes back (D221), and, from the owner's answers
// in step 2f, budgets that start this week or month (D230) and rent and
// bills that move to the next working day (D231).

import {
  applyWrites,
  type EditCommand,
  formatPounds,
  type NewSeries,
  type PlanRecords,
  parsePounds,
} from '@prepenny/engine';
import { describe, expect, it } from 'vitest';
import { runEdits } from '../../lib/edit.ts';
import { holidaysFor } from '../../lib/holidays.ts';
import { workOutPlanTo } from '../../lib/plan-input.ts';
import {
  blankAccount,
  blankBudget,
  blankIncome,
  blankPayDetails,
  blankWhen,
  buildAccount,
  buildBudget,
  buildIncome,
  buildOutgoing,
  buildPayDetails,
  eachPaydayOf,
  firstPaydays,
  fromNextPayday,
  payPassedOver,
  withKind,
} from '../../lib/setup-forms.ts';
import { workOutSetupView } from '../../lib/setup-view.ts';

const holidays = holidaysFor('england-and-wales');
const SUNDAY = '2026-10-25';
const NOW = '2026-11-04T10:00:00.000Z';
const EMPTY: PlanRecords = { accounts: [], balanceUpdates: [], series: [] };

describe('Step 1: an account (D222)', () => {
  it('takes what the bank shows, below zero when it’s overdrawn, and £20 to warn under (D47)', () => {
    const form = {
      ...blankAccount(true, 'Current account'),
      balance: '300',
      overdrawn: true,
      overdraft: '1,000',
    };
    expect(form.warning).toBe('20.00');
    const built = buildAccount(form, SUNDAY, { accountId: 'a', balanceId: 'b' }, NOW);
    expect(built).toEqual({
      ok: true,
      command: {
        kind: 'add-account',
        account: {
          id: 'a',
          name: 'Current account',
          kind: 'current',
          overdraftLimit: 100000,
          warningLevel: 2000,
        },
        balance: { id: 'b', balance: -30000, checkedOn: SUNDAY, checkedAt: NOW },
      },
    });
  });

  it('says which boxes need changing', () => {
    const built = buildAccount(
      { ...blankAccount(false), balance: 'lots', overdraft: '-5' },
      SUNDAY,
      { accountId: 'a', balanceId: 'b' },
      NOW,
    );
    expect(built).toEqual({
      ok: false,
      errors: { name: 'nameError', balance: 'balanceError', overdraft: 'overdraftError' },
    });
  });
});

describe('Step 2: how you’re paid (D223)', () => {
  const pay = (change: Partial<ReturnType<typeof blankIncome>>) => ({
    ...blankIncome('current', 'savings', 'Salary'),
    ...change,
  });

  it('stores pay on the last working day as moving to the working day before (brief 8.5, D145)', () => {
    const built = buildIncome(
      pay({ often: 'last-working-day', date: '2026-10-30', amount: '2100', holidayRule: 'keep' }),
      SUNDAY,
      holidays,
      false,
    );
    expect(built.ok && built.series).toMatchObject({
      schedule: { kind: 'monthly', every: 1, on: { kind: 'last-working-day' } },
      holidayRule: 'working-day-before',
      amount: 210000,
      start: '2026-10-30',
    });
  });

  it('refuses a next payday that isn’t a month’s last working day, or is before today', () => {
    expect(
      buildIncome(
        pay({ often: 'last-working-day', date: '2026-10-31', amount: '1' }),
        SUNDAY,
        holidays,
        false,
      ),
    ).toEqual({ ok: false, errors: { date: 'notLastWorkingDay' } });
    expect(buildIncome(pay({ date: '2026-10-23', amount: '1' }), SUNDAY, holidays, false)).toEqual({
      ok: false,
      errors: { date: 'beforeToday' },
    });
  });

  it('plans an irregular weekly estimate as an estimate, with 25% set aside (D64)', () => {
    const built = buildIncome(
      pay({
        often: 'irregular',
        date: '2026-11-02',
        amount: '380',
        setAside: true,
        percent: '25',
        setAsideTo: 'tax',
      }),
      SUNDAY,
      holidays,
      true,
    );
    expect(built.ok && built.series).toMatchObject({
      schedule: { kind: 'irregular' },
      isEstimate: true,
      setAside: { percent: '25', accountId: 'tax' },
    });
  });

  it('keeps a pattern of amounts, the first one first (brief 4.1)', () => {
    const built = buildIncome(
      pay({ date: '2026-10-30', pattern: true, amounts: ['452.17', '618.46', '469.06', '592.17'] }),
      SUNDAY,
      holidays,
      false,
    );
    expect(built.ok && built.series).toMatchObject({
      amount: 45217,
      amountCycle: [45217, 61846, 46906, 59217],
      cycleOffset: 0,
    });
  });

  it('saves the usual week for each payday of the pattern, linked to its step (D5, D131)', () => {
    const built = buildIncome(
      pay({ name: 'Pay', date: '2026-10-30', pattern: true, amounts: ['452.17', '618.46'] }),
      SUNDAY,
      holidays,
      false,
    );
    if (!built.ok) throw new Error('The pay should be fine.');
    const series = { ...built.series, id: 'pay', familyId: 'pay', familyCreatedAt: NOW };
    expect(firstPaydays(series, SUNDAY, holidays, 2).map((one) => one.date)).toEqual([
      '2026-10-30',
      '2026-11-06',
    ]);
    const details = {
      ...blankPayDetails('pay', 2),
      overtimeRate: '19.07',
      coveredTo: '2026-10-25',
      rate: '12.71',
      weeks: [
        { hours: '34.5', extras: '114.69' },
        { hours: '46', extras: '' },
      ],
    };
    const result = buildPayDetails(
      details,
      { series, payday: '2026-10-30' },
      { profileId: 'job', weekIds: ['w1', 'w2'] },
      { week: (step) => `Week ${step}`, basic: 'Basic', extras: 'Extras' },
    );
    expect(result).toEqual({
      ok: true,
      commands: [
        {
          kind: 'add-pay-profile',
          profile: {
            id: 'job',
            name: 'Pay',
            frequency: 'weekly',
            taxCode: '1257L',
            basis: 'cumulative',
            overtimeRate: '19.07',
            coveredTo: { kind: 'days-before', days: 5 },
          },
        },
        {
          kind: 'add-pay-week',
          week: {
            id: 'w1',
            name: 'Week 1',
            payProfileId: 'job',
            lines: [{ name: 'Basic', kind: 'basic', hours: '34.5', rate: '12.71' }],
            fixed: [{ name: 'Extras', amount: 11469 }],
          },
        },
        {
          kind: 'add-pay-week',
          week: {
            id: 'w2',
            name: 'Week 2',
            payProfileId: 'job',
            lines: [{ name: 'Basic', kind: 'basic', hours: '46', rate: '12.71' }],
          },
        },
        { kind: 'link-pay', seriesId: 'pay', payProfileId: 'job', cyclePayWeeks: ['w1', 'w2'] },
      ],
    });
    // A last day of work after the payday is refused (D142).
    expect(
      buildPayDetails(
        { ...details, coveredTo: '2026-10-31' },
        { series, payday: '2026-10-30' },
        { profileId: 'job', weekIds: ['w1', 'w2'] },
        { week: (step) => `Week ${step}`, basic: 'Basic', extras: 'Extras' },
      ),
    ).toEqual({ ok: false, errors: { coveredTo: 'coveredToTooFar' } });
  });
});

describe('Step 2: a payday paid early on a day that has gone (D840, Way B)', () => {
  const SATURDAY = '2026-10-24';
  const pay = (change: Partial<ReturnType<typeof blankIncome>>) => ({
    ...blankIncome('current', 'current', 'Pay'),
    isEstimate: true,
    ...change,
  });
  const accountOn = (today: string) => {
    const built = buildAccount(
      { ...blankAccount(true, 'Current account'), balance: '267.54' },
      today,
      { accountId: 'current', balanceId: 'b1' },
      `${today}T10:00:00.000Z`,
    );
    if (!built.ok) throw new Error('The account should be fine.');
    return built.command;
  };
  /** Saves the account, then the pay as given, as setup's first two screens do. */
  const save = (series: Omit<NewSeries, 'id'>, today: string) =>
    runEdits(EMPTY, today, [
      accountOn(today),
      { kind: 'add-payment', series: { ...series, id: 'pay' }, madeAt: `${today}T10:00:01.000Z` },
    ]);

  /** Setup's Next: the pay built, planned from today, then saved after the account. */
  function saved(form: ReturnType<typeof pay>, today = SATURDAY) {
    const built = buildIncome(form, today, holidays, false);
    if (!built.ok) throw new Error('The boxes should be fine.');
    const series = fromNextPayday(built.series, today, holidays);
    return { series, saved: save(series, today).records.series };
  }

  it("Sam's £1,900 on the 25th, set up on Sat 24 Oct: paid early on Fri 23 Oct, so the plan starts on Wed 25 Nov", () => {
    const form = pay({ often: 'monthly', date: '2026-10-25', amount: '1900' });
    expect(payPassedOver(form, SATURDAY, holidays)).toEqual({
      gone: { originalDate: '2026-10-25', date: '2026-10-23' },
      first: { originalDate: '2026-11-25', date: '2026-11-25' },
    });
    const { series, saved: records } = saved(form);
    expect(series).toMatchObject({ start: '2026-11-25', amount: 190000, isEstimate: true });
    expect(records).toMatchObject([{ id: 'pay', start: '2026-11-25' }]);
  });

  it('saves every way setup asks how often, where before each was refused', () => {
    const cases = [
      ['weekly', '2026-11-01', '2026-10-30'],
      ['two-weekly', '2026-11-08', '2026-11-06'],
      ['four-weekly', '2026-11-22', '2026-11-20'],
      ['monthly', '2026-11-25', '2026-11-25'],
      ['irregular', '2026-11-01', '2026-10-30'],
    ] as const;
    for (const [often, start, lands] of cases) {
      const form = pay({ often, date: '2026-10-25', amount: '520' });
      expect(payPassedOver(form, SATURDAY, holidays)?.first).toEqual({
        originalDate: start,
        date: lands,
      });
      const built = buildIncome(form, SATURDAY, holidays, false);
      if (!built.ok) throw new Error('The boxes should be fine.');
      // As typed, the engine refuses it: what setup used to try to save.
      expect(() => save(built.series, SATURDAY)).toThrow(
        expect.objectContaining({ code: 'payment-before-today' }),
      );
      expect(saved(form)).toMatchObject({ series: { start }, saved: [{ start }] });
    }
  });

  it('says nothing, and saves the date typed, when the pay comes today or later', () => {
    for (const [often, date, today] of [
      ['weekly', '2026-10-25', '2026-10-23'], // the early day itself
      ['weekly', '2026-10-30', SATURDAY], // a Friday
      ['monthly', '2026-11-25', SATURDAY],
      ['last-working-day', '2026-10-30', '2026-10-26'],
    ] as const) {
      const form = pay({ often, date, amount: '520' });
      expect(payPassedOver(form, today, holidays)).toBeNull();
      expect(saved(form, today)).toMatchObject({
        series: { start: date },
        saved: [{ start: date }],
      });
    }
  });

  it('says nothing while the date is empty, before today, or not a last working day', () => {
    expect(payPassedOver(pay({ date: '' }), SATURDAY, holidays)).toBeNull();
    expect(payPassedOver(pay({ date: '2026-10-23' }), SATURDAY, holidays)).toBeNull();
    expect(
      payPassedOver(pay({ often: 'last-working-day', date: '2026-10-31' }), '2026-10-31', holidays),
    ).toBeNull();
  });

  it('Christmas: monthly on the 28th, set up on Sun 27 Dec, was paid on Thu 24 Dec, so Thu 28 Jan', () => {
    const form = pay({ often: 'monthly', date: '2026-12-28', amount: '1200' });
    expect(payPassedOver(form, '2026-12-27', holidays)).toEqual({
      gone: { originalDate: '2026-12-28', date: '2026-12-24' },
      first: { originalDate: '2027-01-28', date: '2027-01-28' },
    });
  });
});

describe('Several commands as one change (D221)', () => {
  it('makes an account and a payment in it as one edit, and one undo takes both back', () => {
    const account = buildAccount(
      { ...blankAccount(true, 'Current account'), balance: '500' },
      SUNDAY,
      { accountId: 'current', balanceId: 'start' },
      NOW,
    );
    if (!account.ok) throw new Error('The account should be fine.');
    const income = buildIncome(
      { ...blankIncome('current', 'current', 'Pay'), date: '2026-10-30', amount: '450' },
      SUNDAY,
      holidays,
      false,
    );
    if (!income.ok) throw new Error('The pay should be fine.');
    const made = runEdits(EMPTY, SUNDAY, [
      account.command,
      { kind: 'add-payment', series: { ...income.series, id: 'pay' }, madeAt: NOW },
      { kind: 'choose-main-pay', familyId: 'pay' },
    ]);
    expect(made.records.accounts.map((one) => one.id)).toEqual(['current']);
    expect(made.records.series.map((one) => one.id)).toEqual(['pay']);
    expect(made.records.settings?.mainPayFamilyId).toBe('pay');
    expect(applyWrites(EMPTY, made.edit.writes)).toEqual(made.records);
    const undone = runEdits(made.records, SUNDAY, [{ kind: 'undo', edit: made.edit }]);
    expect(undone.records.accounts).toEqual([]);
    expect(undone.records.series).toEqual([]);
    expect(undone.records.balanceUpdates).toEqual([]);
  });
});

describe('Step 6: a budget starts this week or month (D230)', () => {
  it('gives Priya this week from Mon 19 Oct and this pay month from Wed 30 Sep, and saves what she has already spent inside her balance', () => {
    const records = runEdits(EMPTY, SUNDAY, [
      {
        kind: 'add-account',
        account: {
          id: 'current',
          name: 'Current account',
          kind: 'current',
          overdraftLimit: 0,
          warningLevel: 2000,
        },
        balance: {
          id: 'start',
          balance: parsePounds('1240.00'),
          checkedOn: SUNDAY,
          checkedAt: NOW,
        },
      },
      {
        kind: 'add-payment',
        series: {
          id: 'salary',
          accountId: 'current',
          name: 'Salary',
          direction: 'in',
          amount: parsePounds('2100.00'),
          start: '2026-10-30',
          schedule: { kind: 'monthly', every: 1, on: { kind: 'last-working-day' } },
          end: { kind: 'never' },
          holidayRule: 'working-day-before',
          type: 'pay',
          isEstimate: false,
        },
        madeAt: NOW,
      },
      { kind: 'choose-main-pay', familyId: 'salary' },
    ]).records;
    expect(workOutSetupView(records, SUNDAY).budgetPeriods).toEqual({
      week: { start: '2026-10-19', end: '2026-10-25' },
      month: { start: '2026-09-30', end: '2026-10-29' },
    });
    // "Each payday" for her savings follows the salary from its next payday (D226).
    expect(eachPaydayOf(records.series, 'salary', SUNDAY, holidays)).toEqual({
      start: '2026-10-30',
      schedule: { kind: 'monthly', every: 1, on: { kind: 'last-working-day' } },
      holidayRule: 'working-day-before',
    });
    const food = {
      ...blankBudget('Food', 'month', 'current'),
      amount: '260',
      alreadySpent: '230',
    };
    const built = buildBudget(food, SUNDAY, { budgetId: 'food', spendId: 'spent' }, NOW, {
      checkedAt: NOW,
      checkedOn: SUNDAY,
    });
    expect(built).toEqual({
      ok: true,
      commands: [
        {
          kind: 'add-budget',
          budget: {
            id: 'food',
            accountId: 'current',
            name: 'Food',
            amount: parsePounds('260.00'),
            every: 'month',
            leaves: 'at-start',
            rollOver: false,
            startsOn: SUNDAY,
            createdAt: NOW,
          },
        },
        {
          kind: 'spend',
          spend: {
            id: 'spent',
            budgetId: 'food',
            amount: parsePounds('230.00'),
            spentOn: SUNDAY,
            // Just before the balance was typed in, so it's inside it (D2, D33).
            recordedAt: '2026-11-04T09:59:59.999Z',
          },
        },
      ],
    });
    if (!built.ok) throw new Error('The budget should be fine.');
    const leaves = (commands: readonly EditCommand[]) =>
      workOutPlanTo(runEdits(records, SUNDAY, commands).records, SUNDAY, '2026-10-25')
        .accounts[0]?.rows.filter((row) => row.kind === 'budget')
        .map((row) => [row.date, formatPounds(-row.change)]);
    // What's left of this month, £30.00, leaves today; the £230.00 isn't a row.
    expect(leaves(built.commands)).toEqual([['2026-10-25', '30.00']]);
    // Left empty, the whole £260.00 leaves today, the safe choice.
    const empty = buildBudget(
      { ...food, alreadySpent: '' },
      SUNDAY,
      { budgetId: 'food', spendId: 'spent' },
      NOW,
      { checkedAt: NOW, checkedOn: SUNDAY },
    );
    if (!empty.ok) throw new Error('The budget should be fine.');
    expect(empty.commands.map((one) => one.kind)).toEqual(['add-budget']);
    expect(leaves(empty.commands)).toEqual([['2026-10-25', '260.00']]);
    // Something that isn't an amount is explained in plain words.
    expect(
      buildBudget(
        { ...food, alreadySpent: 'lots' },
        SUNDAY,
        { budgetId: 'food', spendId: 'spent' },
        NOW,
        { checkedAt: NOW, checkedOn: SUNDAY },
      ),
    ).toEqual({ ok: false, errors: { alreadySpent: 'alreadySpentError' } });
  });
});

describe('Steps 3 to 5: rent and bills move to the next working day, debts keep their date (D231)', () => {
  const when = { ...blankWhen('monthly'), date: '2026-11-01' };
  const form = { ...when, name: 'Rent', amount: '850', accountId: 'current', isEstimate: false };
  it('moves rent and bills, and keeps a debt payment on its date', () => {
    for (const [type, rule] of [
      ['rent', 'working-day-after'],
      ['bills', 'working-day-after'],
      ['debt', 'keep'],
    ] as const) {
      const built = buildOutgoing(form, type, SUNDAY, holidays);
      expect(built.ok && built.series.holidayRule).toBe(rule);
    }
  });
});

describe('Home and bills, and Debts: their dates never land on a day that has gone (D840)', () => {
  // Every day of one week, and the days around Christmas 2026 and Easter 2027.
  const days = [
    ...Array.from({ length: 7 }, (_, i) => `2026-10-${String(19 + i).padStart(2, '0')}`),
    ...['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2027-01-01'],
    ...['2027-03-25', '2027-03-26', '2027-03-27', '2027-03-28', '2027-03-29'],
  ];
  const plus = (date: string, count: number) =>
    new Date(Date.parse(`${date}T12:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);

  it('rent and bills move to the working day after, and debt payments keep their day, so each saves, set up on any of these days', () => {
    for (const today of days) {
      const account = buildAccount(
        { ...blankAccount(true, 'Current account'), balance: '100' },
        today,
        { accountId: 'current', balanceId: 'b1' },
        `${today}T10:00:00.000Z`,
      );
      if (!account.ok) throw new Error('The account should be fine.');
      // The next payment typed: today or one of the 6 days after it.
      for (let ahead = 0; ahead < 7; ahead += 1) {
        const date = plus(today, ahead);
        for (const type of ['rent', 'bills', 'debt'] as const) {
          const form = {
            ...blankWhen('monthly'),
            date,
            name: 'Bill',
            amount: '50',
            accountId: 'current',
            isEstimate: false,
          };
          const built = buildOutgoing(form, type, today, holidays);
          if (!built.ok) throw new Error(`${type} on ${date} should be fine.`);
          const saved = runEdits(EMPTY, today, [
            account.command,
            {
              kind: 'add-payment',
              series: { ...built.series, id: 'bill' },
              madeAt: `${today}T10:00:01.000Z`,
            },
          ]);
          expect(saved.records.series.map((one) => one.start)).toEqual([date]);
        }
      }
    }
  });
});

describe('Step 6: "Already spent" only where it can be inside the balance (D246)', () => {
  const food = { ...blankBudget('Food', 'month', 'current'), amount: '260', alreadySpent: '230' };
  const ids = { budgetId: 'food', spendId: 'spent' };

  it('records it now, so the whole amount still leaves today, when the balance is from an earlier day', () => {
    const built = buildBudget(food, '2026-10-27', ids, NOW, {
      checkedAt: '2026-10-25T09:00:00.000Z',
      checkedOn: SUNDAY,
    });
    expect(built.ok && built.commands[1]).toMatchObject({
      kind: 'spend',
      spend: { spentOn: '2026-10-27', recordedAt: NOW },
    });
  });

  it("doesn't save it for a pay-later card, whose spending never leaves the bank", () => {
    const built = buildBudget({ ...food, leaves: 'pay-later', billDay: '29' }, SUNDAY, ids, NOW, {
      checkedAt: NOW,
      checkedOn: SUNDAY,
    });
    expect(built.ok && built.commands.map((one) => one.kind)).toEqual(['add-budget']);
  });
});

// Step 3f-2 (D429): an account's name follows the kind chosen until the person types their own.
describe('An account’s name and its kind', () => {
  const names = { current: 'Current account', savings: 'Savings', joint: 'Joint account' } as const;
  const form = blankAccount(true, 'Current account');

  it('follows the kind chosen while the person hasn’t typed a name', () => {
    expect(withKind(form, 'joint', false, names)).toMatchObject({
      kind: 'joint',
      name: 'Joint account',
    });
    expect(withKind(form, 'savings', false, names)).toMatchObject({
      kind: 'savings',
      name: 'Savings',
    });
  });

  it('keeps a name the person typed, even one that is a kind’s own words', () => {
    expect(withKind({ ...form, name: 'Bills' }, 'joint', true, names)).toMatchObject({
      kind: 'joint',
      name: 'Bills',
    });
    expect(withKind({ ...form, name: 'Savings' }, 'current', true, names)).toMatchObject({
      kind: 'current',
      name: 'Savings',
    });
  });
});
