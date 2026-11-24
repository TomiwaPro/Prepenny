// Card limits on the phone (step 4m, questions 17 and 18, D667 to D675):
// the reminder 3 days before a card's statement day, with quiet hours and
// hidden amounts; the limit in the debt sheet; what the Debts screens show;
// and the limit and the card a budget is on, to the account and back.

import {
  type Budget,
  type Debt,
  type PlanRecords,
  parsePounds as pounds,
  type Spend,
} from '@prepenny/engine';
import { describe, expect, it } from 'vitest';
import { fixtureRecords } from '../../../../packages/engine/test/fixtures/from-empty.ts';
import { samEverything } from '../../../../packages/engine/test/fixtures/sam.ts';
import { examplePlan } from '../../data/example-plan.ts';
import { backupText, readBackup, recordsForBackup } from '../../lib/backup.ts';
import { workOutDebtsView } from '../../lib/debts-view.ts';
import { englandAndWales } from '../../lib/holidays.ts';
import {
  cardStatementWords,
  NO_REMINDERS,
  type ReminderChoices,
  workOutReminders,
} from '../../lib/reminders.ts';
import { blankDebt, buildDebt, buildDebtChange, debtFormOf } from '../../lib/setup-forms.ts';
import { mirrorRowOf, recordsFromRows, rowsOf } from '../../lib/sync-rows.ts';

/** Dates keep their parts together with non-breaking spaces; plain spaces here, for reading. */
const plain = (text: string) => text.replaceAll(' ', ' ');

/** Sam's example with his Credit card's statement on the 15th, and a £1,200.00 limit. */
function samWith(
  card: Partial<Debt> = {},
  more: Partial<PlanRecords> = {},
  without: readonly (keyof Debt)[] = [],
): PlanRecords {
  return {
    ...examplePlan,
    debts: (examplePlan.debts ?? []).map((debt) => {
      if (debt.id !== 'credit-card') return debt;
      const changed: Record<string, unknown> = {
        ...debt,
        statementDay: 15,
        limit: pounds('1200.00'),
        ...card,
      };
      for (const field of without) delete changed[field];
      return changed as unknown as Debt;
    }),
    ...more,
  };
}

const CARD: ReminderChoices = { ...NO_REMINDERS, card: true };

function cardText(records: PlanRecords, now: string, choices: ReminderChoices = CARD) {
  const found = workOutReminders({ records, now, choices, knownShortfalls: [] });
  return found.due
    .filter((one) => one.kind === 'card')
    .map((one) => ({ ...one, text: plain(one.text) }));
}

describe('The card statement reminder (question 18, D674)', () => {
  it('Thu 12 Nov at 9am: "Credit card statement on Sun 15 Nov. £420.99 of £1,200.00 used."', () => {
    expect(cardText(samWith(), '2026-11-12T09:00:00Z')).toEqual([
      {
        kind: 'card',
        key: '2026-11-15',
        text: 'Credit card statement on Sun 15 Nov. £420.99 of £1,200.00 used.',
      },
    ]);
  });

  it('Only 3 days before: not on Wed 11 Nov, nor on Fri 13 Nov', () => {
    expect(cardText(samWith(), '2026-11-11T12:00:00Z')).toEqual([]);
    expect(cardText(samWith(), '2026-11-13T12:00:00Z')).toEqual([]);
  });

  it('From 9am, and never in quiet hours (D560)', () => {
    expect(cardText(samWith(), '2026-11-12T08:59:00Z')).toEqual([]);
    expect(cardText(samWith(), '2026-11-12T20:59:00Z')).toHaveLength(1);
    expect(cardText(samWith(), '2026-11-12T21:00:00Z')).toEqual([]);
  });

  it('With amounts hidden, the first sentence only (D561)', () => {
    expect(
      cardText(samWith(), '2026-11-12T09:00:00Z', { ...CARD, hideAmounts: true })[0]?.text,
    ).toBe('Credit card statement on Sun 15 Nov.');
  });

  it('Only when it is turned on (D560)', () => {
    expect(
      cardText(samWith(), '2026-11-12T09:00:00Z', {
        ...NO_REMINDERS,
        payday: true,
        evening: true,
        shortfall: true,
        weekly: true,
      }),
    ).toEqual([]);
  });

  it('A card with no limit typed in says what is used', () => {
    expect(cardText(samWith({}, {}, ['limit']), '2026-11-12T09:00:00Z')[0]?.text).toBe(
      'Credit card statement on Sun 15 Nov. £420.99 used.',
    );
  });

  it('Only for an open credit card with a statement day', () => {
    expect(cardText(samWith({}, {}, ['statementDay']), '2026-11-12T09:00:00Z')).toEqual([]);
    expect(cardText(samWith({ closed: true }), '2026-11-12T09:00:00Z')).toEqual([]);
  });

  it('A statement on the 31st comes on the month’s last day: Mon 30 Nov, so the reminder is Fri 27 Nov', () => {
    expect(cardText(samWith({ statementDay: 31 }), '2026-11-27T09:00:00Z')[0]?.key).toBe(
      '2026-11-30',
    );
  });

  it('Two cards with a statement the same day come in one notification', () => {
    const store: Debt = {
      id: 'store-card',
      name: 'Store card',
      kind: 'credit-card',
      currency: 'GBP',
      balance: pounds('40.00'),
      balanceOn: '2026-10-25',
      balanceAt: '2026-10-25T08:30:00Z',
      startingBalance: pounds('40.00'),
      statementDay: 15,
      limit: pounds('500.00'),
    };
    const records = samWith({}, { debts: [...(samWith().debts ?? []), store] });
    expect(cardText(records, '2026-11-12T09:00:00Z')).toEqual([
      {
        kind: 'card',
        key: '2026-11-15',
        text: 'Credit card statement on Sun 15 Nov. £420.99 of £1,200.00 used. Store card statement on Sun 15 Nov. £40.00 of £500.00 used.',
      },
    ]);
  });

  it("A partner's reminder never names a card private to someone else: it isn't in their plan", () => {
    // What Tom's phone, and the server for his reminders, reads: the shared
    // records only (D564). Jess's private Store card isn't among them.
    const jess = samWith({ name: 'Store card' });
    // A shared payment to her card shows to him without the link (D291).
    const tom: PlanRecords = {
      ...jess,
      debts: (jess.debts ?? []).filter((one) => one.id !== 'credit-card'),
      series: jess.series.map((one) => {
        if (one.debtId !== 'credit-card') return one;
        const { debtId: _private, ...shared } = one;
        return shared;
      }),
    };
    expect(cardText(jess, '2026-11-12T09:00:00Z')).toHaveLength(1);
    expect(cardText(tom, '2026-11-12T09:00:00Z')).toEqual([]);
    expect(cardStatementWords(tom, '2026-11-12', false)).toBeNull();
  });
});

describe('The limit in the debt sheet (D669)', () => {
  const ids = { debtId: 'new-card', seriesId: 'new-card-payment' };

  it('A new card with a limit', () => {
    const built = buildDebt(
      {
        ...blankDebt('current'),
        name: 'Store card',
        kind: 'pay-later',
        owed: '40',
        limit: '500',
        noPayments: true,
      },
      '2026-10-25',
      englandAndWales(),
      ids,
      '2026-10-25T10:00:00Z',
    );
    expect(built.ok && built.commands[0]).toMatchObject({
      kind: 'add-debt',
      debt: { limit: pounds('500.00') },
    });
  });

  it('A limit that is not an amount above £0.00 says what to do', () => {
    for (const limit of ['0', 'abc', '-5']) {
      const built = buildDebt(
        {
          ...blankDebt('current'),
          name: 'Card',
          kind: 'credit-card',
          owed: '40',
          limit,
          noPayments: true,
        },
        '2026-10-25',
        englandAndWales(),
        ids,
        '2026-10-25T10:00:00Z',
      );
      expect(built.ok ? null : built.errors.limit).toBe('limitError');
    }
  });

  it('Left empty, there is no limit, and a loan never has one', () => {
    const empty = buildDebt(
      { ...blankDebt('current'), name: 'Card', kind: 'credit-card', owed: '40', noPayments: true },
      '2026-10-25',
      englandAndWales(),
      ids,
      '2026-10-25T10:00:00Z',
    );
    expect(empty.ok && empty.commands[0]).not.toHaveProperty('debt.limit');
    const loan = buildDebt(
      {
        ...blankDebt('current'),
        name: 'Loan',
        kind: 'loan',
        owed: '40',
        limit: '500',
        noPayments: true,
      },
      '2026-10-25',
      englandAndWales(),
      ids,
      '2026-10-25T10:00:00Z',
    );
    expect(loan.ok && loan.commands[0]).not.toHaveProperty('debt.limit');
  });

  it('Changing it, emptying it, and changing the card to a loan, which takes it off', () => {
    const card = samWith().debts?.find((one) => one.id === 'credit-card') as Debt;
    const form = debtFormOf(card, 'current');
    expect(form.limit).toBe('1200.00');
    expect(buildDebtChange({ ...form, limit: '1500' }, card)).toEqual({
      ok: true,
      command: { kind: 'change-debt', debtId: 'credit-card', edits: { limit: pounds('1500.00') } },
    });
    expect(buildDebtChange({ ...form, limit: '' }, card)).toMatchObject({
      command: { edits: { limit: null } },
    });
    expect(buildDebtChange({ ...form, kind: 'loan' }, card)).toMatchObject({
      command: { edits: { kind: 'loan', limit: null } },
    });
    expect(buildDebtChange(form, card)).toEqual({ ok: true, command: null });
  });
});

describe('What the Debts screens show (D675)', () => {
  it('A card with a limit: what is used, and no warning when it never goes over', () => {
    const view = workOutDebtsView(samWith(), '2026-10-25');
    const card = view.debts.find((one) => one.id === 'credit-card');
    expect(card?.limit).toEqual({
      used: pounds('420.99'),
      limit: pounds('1200.00'),
      spent: 0,
      budgets: [],
      overNow: null,
      overOn: null,
    });
  });

  it('A card with no limit typed in looks as it did: no limit at all', () => {
    const view = workOutDebtsView(examplePlan, '2026-10-25');
    expect(view.debts.every((one) => one.limit === null)).toBe(true);
  });

  it('Over the limit now, or else the first day ahead, one warning at a time', () => {
    const over = workOutDebtsView(samWith({ limit: pounds('400.00') }), '2026-10-25');
    expect(over.debts.find((one) => one.id === 'credit-card')?.limit).toMatchObject({
      overNow: pounds('20.99'),
      overOn: null,
    });
  });

  it('The pay-later card with £40.00 of food on it: "£40.00 of £500.00 used", from Food', () => {
    const food: Budget = {
      id: 'food',
      accountId: 'current',
      name: 'Food',
      amount: pounds('200.00'),
      every: 'month',
      leaves: 'pay-later',
      rollOver: false,
      startsOn: '2026-10-29',
      billDay: 29,
      cardId: 'pay-later-card',
      createdAt: '2026-10-25T08:49:00Z',
    };
    const spend: Spend = {
      id: 'shop',
      budgetId: 'food',
      amount: pounds('40.00'),
      spentOn: '2026-10-31',
      recordedAt: '2026-10-31T18:00:00Z',
    };
    const records: PlanRecords = {
      ...examplePlan,
      series: examplePlan.series.filter((one) => one.id !== 'pay-later-card-food'),
      debts: (examplePlan.debts ?? []).map((debt) =>
        debt.id === 'pay-later-card' ? { ...debt, limit: pounds('500.00') } : debt,
      ),
      budgets: [food],
      spends: [spend],
      ticks: [
        {
          seriesId: 'pay-later-card-in-full',
          originalDate: '2026-10-29',
          tickedAt: '2026-10-29T10:00:00Z',
          paidOn: '2026-10-29',
        },
      ],
    };
    const card = workOutDebtsView(records, '2026-11-01').debts.find(
      (one) => one.id === 'pay-later-card',
    );
    expect(card?.limit).toMatchObject({
      used: pounds('40.00'),
      limit: pounds('500.00'),
      spent: pounds('40.00'),
      budgets: ['Food'],
    });
  });
});

describe('To the account and back (step 4m)', () => {
  const PLAN = '01900000-0000-7000-8000-000000000001';
  const ME = '01900000-0000-7000-8000-00000000000a';
  const budget: Budget = {
    id: 'food',
    accountId: 'current',
    name: 'Food',
    amount: pounds('200.00'),
    every: 'month',
    leaves: 'pay-later',
    rollOver: false,
    startsOn: '2026-10-29',
    billDay: 29,
    cardId: 'credit-card',
    createdAt: '2026-10-25T08:49:00Z',
  };
  const records = samWith({}, { budgets: [budget] });
  const rows = [...rowsOf(records, { planId: PLAN, personId: ME }, new Map(), undefined).values()];
  const asServer = (keep: (row: (typeof rows)[number]) => boolean) =>
    rows.filter(keep).map((row, index) =>
      mirrorRowOf(row.table, {
        ...row.values,
        id: row.id,
        version: 1,
        seq: index + 1,
        private_to: null,
        deleted: false,
      }),
    );

  it('The limit and the card a budget is on are saved, and come back as they were', () => {
    expect(rows.find((row) => row.id === 'credit-card')?.values.card_limit).toBe(pounds('1200.00'));
    expect(rows.find((row) => row.id === 'food')?.values.card_id).toBe('credit-card');
    const back = recordsFromRows(
      asServer(() => true),
      ME,
    ).records;
    expect(back.debts?.find((one) => one.id === 'credit-card')?.limit).toBe(pounds('1200.00'));
    expect(back.budgets?.find((one) => one.id === 'food')?.cardId).toBe('credit-card');
  });

  it('A budget whose card this phone can’t see keeps its link as the server has it, so nothing is sent back, and the plan still works out', () => {
    const back = recordsFromRows(
      asServer((row) => row.id !== 'credit-card'),
      ME,
    ).records;
    expect(back.budgets?.find((one) => one.id === 'food')?.cardId).toBe('credit-card');
    const view = workOutDebtsView(back, '2026-10-25');
    expect(view.debts.every((one) => one.limit === null || one.limit.spent === 0)).toBe(true);
  });
});

describe('A backup keeps the limit and the card a budget is on (step 4m)', () => {
  it('Read back, the budget is on the new copy of the same card, with its limit', () => {
    const plan = fixtureRecords(samEverything());
    const records: PlanRecords = {
      ...plan,
      debts: (plan.debts ?? []).map((debt) =>
        debt.id === 'pay-later-card' ? { ...debt, limit: pounds('500.00') } : debt,
      ),
      budgets: (plan.budgets ?? []).map((one) => ({ ...one, cardId: 'pay-later-card' })),
    };
    let made = 0;
    const got = readBackup(
      backupText({
        app: 'PrePenny',
        kind: 'backup',
        version: 1,
        about: 'A test backup.',
        madeAt: '2026-11-12T10:00:00Z',
        plan: { nation: 'england-and-wales', records: recordsForBackup(records) },
        account: null,
        people: null,
        history: null,
      }),
      {
        today: '2026-10-25',
        newId: () => {
          made += 1;
          return `new-${made}`;
        },
      },
    );
    if (!got.ok) throw new Error(got.problem);
    const card = got.records.debts?.find((one) => one.name === 'Pay-later card');
    expect(card?.limit).toBe(pounds('500.00'));
    expect(card?.id).not.toBe('pay-later-card');
    expect(got.records.budgets?.[0]?.cardId).toBe(card?.id);
  });
});

describe('Making a card private while the other person has a budget on it (D673)', () => {
  it('The refusal says so in plain words, and names nothing private', async () => {
    const { problemOf } = await import('../../lib/sharing.ts');
    const { strings } = await import('../../strings/en-GB.ts');
    expect(problemOf({ message: 'partner-budget', details: null })).toEqual({
      kind: 'partner-budget',
    });
    expect(strings.together.recordPartnerBudget('Tom', 'Joint card')).toBe(
      'Tom has a budget on Joint card, so it stays shared. Tom can choose another card for it first.',
    );
  });
});

describe("Update from statement says to leave a budget's spending out (question 36, D679)", () => {
  const onCard = (id: string, name: string, fields: Partial<Budget> = {}): Budget => ({
    id,
    accountId: 'current',
    name,
    amount: pounds('50.00'),
    every: 'month',
    leaves: 'pay-later',
    rollOver: false,
    startsOn: '2026-10-29',
    billDay: 29,
    cardId: 'pay-later-card',
    createdAt: '2026-10-25T08:49:00Z',
    ...fields,
  });
  const viewOf = (budgets: Budget[]) => workOutDebtsView({ ...examplePlan, budgets }, '2026-11-01');
  const budgetsOn = (budgets: Budget[], id: string) =>
    viewOf(budgets).debts.find((one) => one.id === id)?.cardBudgets;

  it('Names each budget on the card, and nothing on a card with none, or a debt that isn’t a card', () => {
    const budgets = [onCard('food', 'Food'), onCard('treats', 'Treats')];
    expect(budgetsOn(budgets, 'pay-later-card')).toEqual(['Food', 'Treats']);
    expect(budgetsOn(budgets, 'credit-card')).toEqual([]);
    expect(budgetsOn(budgets, 'laptop-loan')).toEqual([]);
  });

  it('Leaves out a budget that has ended with nothing left to pay on the card', () => {
    const ended = onCard('old', 'Old food', { startsOn: '2026-08-29', endsOn: '2026-09-01' });
    expect(budgetsOn([onCard('food', 'Food'), ended], 'pay-later-card')).toEqual(['Food']);
  });

  it('The words, for one budget and for more', async () => {
    const { strings } = await import('../../strings/en-GB.ts');
    const words = strings.statement.budgetHint;
    expect(words(strings.names(['Food']), 1)).toBe(
      "Leave out what's spent from Food: PrePenny counts it from your budget.",
    );
    expect(words(strings.names(['Food', 'Treats']), 2)).toBe(
      "Leave out what's spent from Food and Treats: PrePenny counts it from your budgets.",
    );
    expect(words(strings.names(['Food', 'Petrol', 'Treats']), 3)).toBe(
      "Leave out what's spent from Food, Petrol and Treats: PrePenny counts it from your budgets.",
    );
  });
});
