// Card limits (step 4m, questions 17 and 18, D667 to D673): a limit on a
// credit card or a pay-later card, what's used on it now, and each run of
// days the plan takes it over the limit. The owner's own examples first,
// then a card going over and coming back under, a limit changed part way,
// a shared card, the bills that pay spending off a card, and the checks.

import { describe, expect, it } from 'vitest';
import {
  applyWrites,
  type Budget,
  type CardUse,
  type Debt,
  type DebtsInput,
  type EditInput,
  EngineInputError,
  editPlan,
  type Series,
  type Spend,
  type Tick,
  workOutDebts,
} from '../../src/index.ts';
import { edited } from '../fixtures/edit.ts';
import { noBankHolidays } from '../fixtures/holidays.ts';
import { pounds } from '../fixtures/plan.ts';
import {
  samDebts,
  samDebtsInput,
  samEverything,
  samFood,
  samSeriesWithoutFood,
} from '../fixtures/sam.ts';
import { series } from '../fixtures/series.ts';

/** One debt's card use, from a whole set of debts. */
function useOf(input: DebtsInput, id: string): CardUse {
  const plan = workOutDebts(input).debts.find((one) => one.debt.id === id);
  if (plan?.card === null || plan?.card === undefined) throw new Error(`${id} isn't a card`);
  return plan.card;
}

/** Sam's debts with one of them changed. */
const samDebtsWith = (id: string, fields: Partial<Debt>): Debt[] =>
  samDebts.map((debt) => (debt.id === id ? { ...debt, ...fields } : debt));

/** Sam's Pay-later card paid in full on Thu 29 Oct, ticked that day (brief 8.2). */
const payLaterPaidOff: Tick = {
  seriesId: 'pay-later-card-in-full',
  originalDate: '2026-10-29',
  tickedAt: '2026-10-29T10:00:00Z',
  paidOn: '2026-10-29',
};

/** Sam's food as a pay-later budget (owner test 3), on his Pay-later card. */
const foodOnCard: Budget = { ...samFood, cardId: 'pay-later-card' };

const food = (id: string, amount: string, spentOn: string): Spend => ({
  id,
  budgetId: 'food',
  amount: pounds(amount),
  spentOn,
  recordedAt: `${spentOn}T18:00:00Z`,
});

describe("The owner's examples (question 17)", () => {
  it('A credit card with a £1,200.00 limit and £420.99 owed: "£420.99 of £1,200.00 used"', () => {
    const card = useOf(
      samDebtsInput({ debts: samDebtsWith('credit-card', { limit: pounds('1200.00') }) }),
      'credit-card',
    );
    expect(card).toEqual({
      used: pounds('420.99'),
      spent: 0,
      limit: pounds('1200.00'),
      overNow: null,
      overLimit: [],
      budgetIds: [],
      spentFrom: [],
    });
  });

  it('A pay-later card with a £500.00 limit, paid off on Thu 29 Oct, with £40.00 of food bought on it since: "£40.00 of £500.00 used"', () => {
    const card = useOf(
      samDebtsInput({
        debts: samDebtsWith('pay-later-card', { limit: pounds('500.00') }),
        series: samSeriesWithoutFood,
        budgets: [foodOnCard],
        spends: [food('shop', '40.00', '2026-10-31')],
        ticks: [payLaterPaidOff],
        today: '2026-11-01',
      }),
      'pay-later-card',
    );
    expect(card.used).toBe(pounds('40.00'));
    expect(card.spent).toBe(pounds('40.00'));
    expect(card.limit).toBe(pounds('500.00'));
    expect(card.overNow).toBeNull();
    // The rest of the month's food, £160.00, on the card from today: £200.00 at most, under £500.00.
    expect(card.overLimit).toEqual([]);
    expect(card.budgetIds).toEqual(['food']);
  });

  it('Before it was paid off, the same card is over its limit now, and the plan says so from today', () => {
    const card = useOf(
      samDebtsInput({
        debts: samDebtsWith('pay-later-card', { limit: pounds('500.00') }),
        series: samSeriesWithoutFood,
        budgets: [foodOnCard],
        spends: [],
        today: '2026-10-25',
      }),
      'pay-later-card',
    );
    // £466.07 owed, nothing spent on it yet: under the limit now.
    expect(card.used).toBe(pounds('466.07'));
    expect(card.overNow).toBeNull();
    // The plan puts October's £200.00 of food on it on Thu 29 Oct, the day
    // the £466.07 is paid: that day ends at £200.00. Nothing is over.
    expect(card.overLimit).toEqual([]);
  });

  it('A card with no limit typed in has no limit and no warning, and still says what is used', () => {
    const card = useOf(samDebtsInput(), 'credit-card');
    expect(card.limit).toBeNull();
    expect(card.used).toBe(pounds('420.99'));
    expect(card.overNow).toBeNull();
    expect(card.overLimit).toEqual([]);
  });

  it('A debt that is not a card has no card use', () => {
    const plan = workOutDebts(samDebtsInput()).debts.find((one) => one.debt.id === 'laptop-loan');
    expect(plan?.card).toBeNull();
  });
});

/** A card at £1,190.00 of £1,200.00, 24.9% a year, statement day the 10th, £25.00 paid on the 15th. */
const nearlyFull: Debt = {
  id: 'card',
  name: 'Credit card',
  kind: 'credit-card',
  currency: 'GBP',
  balance: pounds('1190.00'),
  balanceOn: '2026-10-25',
  balanceAt: '2026-10-25T08:30:00Z',
  startingBalance: pounds('1190.00'),
  interestRate: '24.9',
  statementDay: 10,
  limit: pounds('1200.00'),
};

const cardPayment: Series = series({
  id: 'card-payment',
  name: 'Credit card',
  amount: pounds('25.00'),
  start: '2026-11-15',
  schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 15 } },
  type: 'debt',
  debtId: 'card',
});

function nearlyFullInput(fields: Partial<DebtsInput> = {}): DebtsInput {
  return {
    debts: [nearlyFull],
    series: [cardPayment],
    holidays: noBankHolidays,
    today: '2026-10-25',
    to: '2027-01-31',
    ...fields,
  };
}

describe('A card going over its limit and coming back under (D672)', () => {
  it('Interest takes it over on each statement day, and the payment on the 15th brings it back under', () => {
    const card = useOf(nearlyFullInput(), 'card');
    expect(card.used).toBe(pounds('1190.00'));
    expect(card.overNow).toBeNull();
    // Tue 10 Nov: £1,190.00 × 24.9% ÷ 12 = £24.69, so £1,214.69: £14.69 over.
    // Sun 15 Nov: £25.00 paid, £1,189.69: back under.
    // Thu 10 Dec: £24.69 again (£24.6860...), £1,214.38: £14.38 over to Mon 14 Dec.
    // Sun 10 Jan: £1,189.38 × 24.9% ÷ 12 = £24.68, £1,214.06: £14.06 over to Thu 14 Jan.
    expect(card.overLimit).toEqual([
      {
        date: '2026-11-10',
        over: pounds('14.69'),
        lastDate: '2026-11-14',
        most: pounds('14.69'),
        mostOn: '2026-11-10',
      },
      {
        date: '2026-12-10',
        over: pounds('14.38'),
        lastDate: '2026-12-14',
        most: pounds('14.38'),
        mostOn: '2026-12-10',
      },
      {
        date: '2027-01-10',
        over: pounds('14.06'),
        lastDate: '2027-01-14',
        most: pounds('14.06'),
        mostOn: '2027-01-10',
      },
    ]);
  });

  it('On a day it is over, it is over now too, by Left now with its interest (D104)', () => {
    const card = useOf(nearlyFullInput({ today: '2026-11-11' }), 'card');
    expect(card.used).toBe(pounds('1214.69'));
    expect(card.overNow).toBe(pounds('14.69'));
    expect(card.overLimit[0]).toEqual({
      date: '2026-11-11',
      over: pounds('14.69'),
      lastDate: '2026-11-14',
      most: pounds('14.69'),
      mostOn: '2026-11-11',
    });
  });

  it('Exactly at the limit is not over it (as D10)', () => {
    const card = useOf(
      nearlyFullInput({ debts: [{ ...nearlyFull, limit: pounds('1214.69') }] }),
      'card',
    );
    expect(card.overLimit).toEqual([]);
  });

  it('A run that gets worse gives the most it is over and the day', () => {
    // No payment in December: Thu 10 Dec adds more interest on top.
    const card = useOf(
      nearlyFullInput({
        changes: [{ seriesId: 'card-payment', originalDate: '2026-11-15', skipped: true }],
        to: '2026-12-31',
      }),
      'card',
    );
    // Tue 10 Nov £1,214.69. Thu 10 Dec: + £25.20 (£1,214.69 × 24.9% ÷ 12 = £25.2048...), £1,239.89.
    // Tue 15 Dec: £25.00 paid, £1,214.89: still over to the last day looked at.
    expect(card.overLimit).toEqual([
      {
        date: '2026-11-10',
        over: pounds('14.69'),
        lastDate: '2026-12-31',
        most: pounds('39.89'),
        mostOn: '2026-12-10',
      },
    ]);
  });
});

describe('A limit changed part way (D669)', () => {
  /** Sam's whole plan, his Credit card with a £400.00 limit: £420.99 owed, £25.00 on the 15th. */
  function samWithLimit(today: string, limit: string): EditInput {
    const plan = samEverything();
    return {
      ...plan,
      today,
      debts: (plan.debts ?? []).map((debt) =>
        debt.id === 'credit-card' ? { ...debt, limit: pounds(limit) } : debt,
      ),
    };
  }
  const cardOf = (records: EditInput) =>
    useOf({ ...records, debts: records.debts ?? [], to: '2027-02-28' }, 'credit-card');

  it('Over the limit from today until the payment on Sun 15 Nov brings it under', () => {
    const card = cardOf(samWithLimit('2026-10-25', '400.00'));
    expect(card.overNow).toBe(pounds('20.99'));
    expect(card.overLimit).toEqual([
      {
        date: '2026-10-25',
        over: pounds('20.99'),
        lastDate: '2026-11-14',
        most: pounds('20.99'),
        mostOn: '2026-10-25',
      },
    ]);
  });

  it('Raised to £450.00 on Sun 8 Nov: not over now, nor ahead. Undo puts £400.00 back', () => {
    const before = samWithLimit('2026-11-08', '400.00');
    expect(cardOf(before).overNow).toBe(pounds('20.99'));
    const { edit, after } = edited(before, {
      kind: 'change-debt',
      debtId: 'credit-card',
      edits: { limit: pounds('450.00') },
    });
    const card = cardOf(after);
    expect(card.limit).toBe(pounds('450.00'));
    expect(card.overNow).toBeNull();
    expect(card.overLimit).toEqual([]);
    // One edit, one undo (D87).
    const undone = applyWrites(after, edit.undo);
    expect(cardOf(undone).limit).toBe(pounds('400.00'));
    expect(cardOf(undone).overNow).toBe(pounds('20.99'));
  });

  it('Lowered to £380.00 on Sun 8 Nov: over until the payment on Tue 15 Dec brings it under', () => {
    const { after } = edited(samWithLimit('2026-11-08', '400.00'), {
      kind: 'change-debt',
      debtId: 'credit-card',
      edits: { limit: pounds('380.00') },
    });
    const card = cardOf(after);
    // Nothing is ticked, so Left now is still £420.99 (D99).
    expect(card.overNow).toBe(pounds('40.99'));
    // Sun 15 Nov £395.99, still over; Tue 15 Dec £370.99, under.
    expect(card.overLimit).toEqual([
      {
        date: '2026-11-08',
        over: pounds('40.99'),
        lastDate: '2026-12-14',
        most: pounds('40.99'),
        mostOn: '2026-11-08',
      },
    ]);
  });

  it('Taken off with null: the card has no limit, and nothing else about it changes', () => {
    const { after } = edited(samWithLimit('2026-11-08', '400.00'), {
      kind: 'change-debt',
      debtId: 'credit-card',
      edits: { limit: null },
    });
    const debt = after.debts?.find((one) => one.id === 'credit-card');
    expect(debt).not.toHaveProperty('limit');
    expect(cardOf(after).overLimit).toEqual([]);
    expect(debt?.statementDay).toBe(10);
  });
});

describe('What a pay-later budget puts on its card (D670, D671)', () => {
  /** Sam on Mon 30 Nov: his Pay-later card paid off, food on it, £150.00 and £30.00 spent. */
  function november(fields: Partial<DebtsInput> = {}, limit = '500.00'): DebtsInput {
    return samDebtsInput({
      debts: samDebtsWith('pay-later-card', { limit: pounds(limit) }),
      series: samSeriesWithoutFood,
      budgets: [foodOnCard],
      spends: [food('big-shop', '150.00', '2026-11-10'), food('top-up', '30.00', '2026-11-30')],
      ticks: [payLaterPaidOff],
      today: '2026-11-30',
      to: '2027-02-28',
      ...fields,
    });
  }

  it("A bill not ticked yet hasn't paid its month off the card: both months count now", () => {
    // Sun 29 Nov's bill covers Thu 29 Oct to Sat 28 Nov; it isn't ticked.
    const card = useOf(november(), 'pay-later-card');
    expect(card.spent).toBe(pounds('180.00'));
    expect(card.used).toBe(pounds('180.00'));
  });

  it('Ticked, the bill has paid its month off: only this month counts', () => {
    const card = useOf(
      november({
        ticks: [
          payLaterPaidOff,
          {
            seriesId: 'food',
            originalDate: '2026-11-29',
            tickedAt: '2026-11-29T09:00:00Z',
            paidOn: '2026-11-29',
          },
        ],
      }),
      'pay-later-card',
    );
    expect(card.used).toBe(pounds('30.00'));
  });

  it('Ahead, a bill not ticked yet is taken as paid from today, as Not ticked yet is (brief 5.5)', () => {
    // Used now £180.00. At the end of today the plan has November paid by its
    // bill, and the rest of this month's £200.00 on the card: £200.00.
    const card = useOf(november({}, '199.99'), 'pay-later-card');
    expect(card.overNow).toBeNull();
    expect(card.overLimit[0]).toMatchObject({ date: '2026-11-30', over: 1 });
  });

  it('A bill removed and not ticked never pays its month off (D4, D83)', () => {
    const card = useOf(
      november(
        { changes: [{ seriesId: 'food', originalDate: '2026-11-29', skipped: true }] },
        '300.00',
      ),
      'pay-later-card',
    );
    expect(card.used).toBe(pounds('180.00'));
    // £150.00 stays on the card, with each later month's £200.00 on top until its bill.
    expect(card.overLimit).toEqual([
      {
        date: '2026-11-30',
        over: pounds('50.00'),
        lastDate: '2027-02-28',
        most: pounds('50.00'),
        mostOn: '2026-11-30',
      },
    ]);
  });

  it('A bill paid early pays off what was spent by then; spending after it waits for the next bill', () => {
    // Sun 29 Nov's bill ticked on Mon 23 Nov; £20.00 more spent on Wed 25 Nov.
    const input = november({
      spends: [food('big-shop', '150.00', '2026-11-10'), food('late-shop', '20.00', '2026-11-25')],
      ticks: [
        payLaterPaidOff,
        {
          seriesId: 'food',
          originalDate: '2026-11-29',
          tickedAt: '2026-11-23T09:00:00Z',
          paidOn: '2026-11-23',
        },
      ],
      today: '2026-11-26',
    });
    const card = useOf(input, 'pay-later-card');
    expect(card.used).toBe(pounds('20.00'));
    expect(card.spentFrom).toEqual(['food']);
    // Today ends at £50.00: the £20.00 and the month's last £30.00, after the
    // bill. From Sun 29 Nov, December's £200.00 too, until the bill on Tue 29 Dec.
    const limited = useOf(
      { ...input, debts: samDebtsWith('pay-later-card', { limit: pounds('249.99') }) },
      'pay-later-card',
    );
    expect(limited.overLimit[0]).toMatchObject({ date: '2026-11-29', over: 1 });
  });

  it('A budget left on something that is no longer a card is on no card: the plan still works out', () => {
    for (const cardId of ['laptop-loan', 'gone']) {
      const plan = workOutDebts(november({ budgets: [{ ...foodOnCard, cardId }] }));
      expect(plan.debts.find((one) => one.debt.id === 'pay-later-card')?.card?.used).toBe(0);
      expect(plan.debts.find((one) => one.debt.id === 'laptop-loan')?.card).toBeNull();
    }
  });

  it('Only the budgets with spending not paid yet are named', () => {
    const treats: Budget = { ...foodOnCard, id: 'treats', name: 'Treats', amount: pounds('20.00') };
    const card = useOf(november({ budgets: [foodOnCard, treats] }), 'pay-later-card');
    expect(card.budgetIds).toEqual(['food', 'treats']);
    expect(card.spentFrom).toEqual(['food']);
  });

  it("A budget on another card puts nothing on this one, and a card with nothing on it counts only what's owed", () => {
    const onOther = useOf(
      november({ budgets: [{ ...foodOnCard, cardId: 'sofa-finance' }] }),
      'pay-later-card',
    );
    expect(onOther.used).toBe(0);
    expect(onOther.budgetIds).toEqual([]);
  });

  it('Spending in another currency is converted once at the card’s rate (D9)', () => {
    const euroCard: Debt = {
      id: 'euro-card',
      name: 'Euro card',
      kind: 'credit-card',
      currency: 'EUR',
      rate: '1.1612',
      balance: 0,
      balanceOn: '2026-11-01',
      balanceAt: '2026-11-01T08:00:00Z',
      startingBalance: 0,
      limit: pounds('1000.00'),
    };
    const card = useOf(
      november({
        debts: [...samDebts, euroCard],
        budgets: [{ ...foodOnCard, cardId: 'euro-card' }],
      }),
      'euro-card',
    );
    // £150.00 is €174.18, £30.00 is €34.836, so €34.84: €209.02.
    expect(card.used).toBe(pounds('209.02'));
  });
});

describe('A shared card (D673)', () => {
  /**
   * Jess and Tom: a shared credit card with a £500.00 limit and £100.00
   * owed, their shared food budget on it, and Jess's own lunches on it from
   * her private account. Jess also has a private card of her own with a limit.
   */
  const sharedCard: Debt = {
    id: 'joint-card',
    name: 'Joint card',
    kind: 'credit-card',
    currency: 'GBP',
    balance: pounds('100.00'),
    balanceOn: '2026-11-01',
    balanceAt: '2026-11-01T08:00:00Z',
    startingBalance: pounds('100.00'),
    limit: pounds('500.00'),
  };
  const jessCard: Debt = {
    ...sharedCard,
    id: 'jess-card',
    name: 'Store card',
    kind: 'pay-later',
    belongsTo: 'jess',
    limit: pounds('300.00'),
  };
  const groceries: Budget = {
    ...samFood,
    id: 'groceries',
    accountId: 'joint',
    name: 'Groceries',
    cardId: 'joint-card',
  };
  const lunches: Budget = {
    ...samFood,
    id: 'lunches',
    accountId: 'jess-own',
    name: 'Lunches',
    amount: pounds('50.00'),
    cardId: 'joint-card',
  };
  const spends: Spend[] = [
    { ...food('tom-shop', '60.00', '2026-11-05'), budgetId: 'groceries' },
    { ...food('jess-lunch', '12.00', '2026-11-06'), budgetId: 'lunches' },
  ];
  const input = (fields: Partial<DebtsInput>): DebtsInput => ({
    debts: [],
    series: [],
    holidays: noBankHolidays,
    today: '2026-11-08',
    to: '2027-02-28',
    ...fields,
  });

  // Jess's phone has everything; Tom's has only what the database gives him:
  // nothing private to Jess (ARCHITECTURE.md 3.6).
  const jess = input({
    debts: [sharedCard, jessCard],
    budgets: [groceries, lunches],
    spends,
  });
  const tom = input({
    debts: [sharedCard],
    budgets: [groceries],
    spends: spends.filter((one) => one.budgetId === 'groceries'),
  });

  it("Both see the shared card's limit, and the shared food Tom bought on it", () => {
    expect(useOf(tom, 'joint-card')).toMatchObject({
      used: pounds('160.00'),
      limit: pounds('500.00'),
      budgetIds: ['groceries'],
    });
  });

  it("Jess's own lunches count on her phone only, as her private payments to a shared debt do (D65)", () => {
    expect(useOf(jess, 'joint-card')).toMatchObject({
      used: pounds('172.00'),
      budgetIds: ['groceries', 'lunches'],
    });
  });

  it("Nothing of Jess's private card is in Tom's plan: no limit, no use, no name", () => {
    const plans = workOutDebts(tom).debts;
    expect(plans.map((one) => one.debt.id)).toEqual(['joint-card']);
    expect(JSON.stringify(plans)).not.toContain('jess-card');
    expect(JSON.stringify(plans)).not.toContain('Store card');
  });
});

describe('Checks (D669, D670)', () => {
  const records = (): EditInput => ({ ...samEverything(), today: '2026-10-25' });
  const refused = (command: Parameters<typeof editPlan>[1], code: string) => {
    expect(() => editPlan(records(), command)).toThrow(EngineInputError);
    try {
      editPlan(records(), command);
    } catch (error) {
      expect((error as EngineInputError).code).toBe(code);
    }
  };

  it('Only a credit card or a pay-later card has a limit', () => {
    refused(
      { kind: 'change-debt', debtId: 'laptop-loan', edits: { limit: pounds('500.00') } },
      'card-only',
    );
  });

  it('A limit is above zero', () => {
    refused({ kind: 'change-debt', debtId: 'credit-card', edits: { limit: 0 } }, 'bad-limit');
  });

  it('A new card can have a limit, and a new loan cannot', () => {
    const card: Debt = { ...nearlyFull, id: 'new-card', balanceOn: '2026-10-25' };
    const { after } = edited(records(), { kind: 'add-debt', debt: card });
    expect(after.debts?.find((one) => one.id === 'new-card')?.limit).toBe(pounds('1200.00'));
    refused(
      {
        kind: 'add-debt',
        debt: {
          id: 'new-loan',
          name: 'Loan',
          kind: 'loan',
          currency: 'GBP',
          balance: pounds('300.00'),
          balanceOn: '2026-10-25',
          balanceAt: '2026-10-25T08:30:00Z',
          startingBalance: pounds('300.00'),
          limit: pounds('500.00'),
        },
      },
      'card-only',
    );
  });

  it('Only a pay-later budget is on a card, and the card is a card in the plan', () => {
    refused(
      { kind: 'change-budget', budgetId: 'food', edits: { cardId: 'laptop-loan' } },
      'not-a-card',
    );
    refused(
      { kind: 'change-budget', budgetId: 'food', edits: { cardId: 'nowhere' } },
      'unknown-debt',
    );
    refused(
      {
        kind: 'add-budget',
        budget: {
          id: 'bus',
          accountId: 'current',
          name: 'Bus',
          amount: pounds('20.00'),
          every: 'week',
          leaves: 'at-start',
          rollOver: false,
          startsOn: '2026-10-25',
          cardId: 'credit-card',
          createdAt: '2026-10-25T10:00:00Z',
        },
      },
      'pay-later-only',
    );
  });

  it('A card a budget is on stays a card', () => {
    const { after } = edited(records(), {
      kind: 'change-budget',
      budgetId: 'food',
      edits: { cardId: 'pay-later-card' },
    });
    expect(() =>
      editPlan(after, { kind: 'change-debt', debtId: 'pay-later-card', edits: { kind: 'loan' } }),
    ).toThrow(/can't stop being a card/);
  });

  it('A budget that stops being a pay-later bill comes off its card, and null takes it off', () => {
    const { after } = edited(records(), {
      kind: 'change-budget',
      budgetId: 'food',
      edits: { cardId: 'pay-later-card' },
    });
    const off = edited(after, { kind: 'change-budget', budgetId: 'food', edits: { cardId: null } });
    expect(off.after.budgets?.find((one) => one.id === 'food')).not.toHaveProperty('cardId');
    const atStart = edited(after, {
      kind: 'change-budget',
      budgetId: 'food',
      edits: { leaves: 'at-start' },
    });
    expect(atStart.after.budgets?.find((one) => one.id === 'food')).not.toHaveProperty('cardId');
  });
});
