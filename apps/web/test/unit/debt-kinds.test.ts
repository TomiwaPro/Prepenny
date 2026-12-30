// The three kinds of debt, by how it's paid back (step 5b-4, D856): every
// debt made before keeps its own kind and its figures, and shows as one of
// the three; a new one is kept as a credit card, a pay-later purchase or a
// loan, and a card can say its company.

import type { Debt, PlanRecords } from '@prepenny/engine';
import { describe, expect, it } from 'vitest';
import { examplePlan } from '../../data/example-plan.ts';
import { PAY_LATER_EXAMPLE_TODAY, payLaterExample } from '../../data/pay-later-example.ts';
import { spreadsheetOf } from '../../lib/backup-csv.ts';
import {
  engineKindOf,
  KIND_CHOICES,
  kindChoiceOf,
  kindOptions,
  kindsToChange,
} from '../../lib/debt-kinds.ts';
import { debtsByCompany, workOutDebtsView } from '../../lib/debts-view.ts';
import { englandAndWales } from '../../lib/holidays.ts';
import { blankDebt, buildDebt, buildDebtChange, debtFormOf } from '../../lib/setup-forms.ts';
import { strings } from '../../strings/en-GB.ts';

const debtsOf = (records: PlanRecords) => records.debts ?? [];
const byId = (records: PlanRecords, id: string) =>
  debtsOf(records).find((one) => one.id === id) as Debt;

describe('The three choices, with their exact words (D856)', () => {
  it('"Card with a limit", "Pay later" and "Loan or something else", each with its line', () => {
    expect(strings.setup.debts.kind).toBe('What kind?');
    expect(kindOptions()).toEqual([
      {
        value: 'card',
        label: 'Card with a limit',
        hint: 'One bill each month, up to a limit. For example a credit card, or Klarna Card.',
      },
      {
        value: 'pay-later',
        label: 'Pay later',
        hint: 'Each thing you bought is paid in set payments. For example Klarna Pay in 3, Clearpay, Zilch.',
      },
      {
        value: 'loan',
        label: 'Loan or something else',
        hint: 'A bank loan, car finance, or money owed to family.',
      },
    ]);
  });
});

describe('Debts made before keep their kind, and show as one of the three', () => {
  it('The example plan: the credit card is a card, pay-later plans that end are pay later, the rest loans', () => {
    const choices = Object.fromEntries(
      debtsOf(examplePlan).map((debt) => [debt.id, kindChoiceOf(debt, examplePlan)]),
    );
    // The example's "Pay-later card" is paid in full once, with no limit:
    // a card is one with a limit, a budget on it or a payment that never ends (D851).
    expect(choices).toEqual({
      'pay-later-card': 'pay-later',
      'pay-in-3': 'pay-later',
      'laptop-loan': 'loan',
      'sofa-finance': 'pay-later',
      'credit-card': 'card',
      'family-loan': 'loan',
    });
  });

  it("Step 5b-3's purchases are pay later, and a Klarna card with a limit is a card", () => {
    const card: Debt = {
      id: 'klarna-card',
      name: 'Klarna card',
      kind: 'pay-later',
      currency: 'GBP',
      balance: 12_000,
      balanceOn: PAY_LATER_EXAMPLE_TODAY,
      balanceAt: '2026-12-07T09:00:00Z',
      startingBalance: 12_000,
      limit: 50_000,
      company: 'Klarna',
    };
    const records: PlanRecords = {
      ...payLaterExample,
      debts: [...debtsOf(payLaterExample), card],
    };
    for (const id of ['temu', 'samsung', 'amazon']) {
      expect(kindChoiceOf(byId(records, id), records)).toBe('pay-later');
    }
    expect(kindChoiceOf(card, records)).toBe('card');
    // An overdraft is "Loan or something else", and stays an overdraft.
    const overdraft: Debt = { ...card, id: 'od', kind: 'overdraft' };
    const { limit: _, company: __, ...plain } = overdraft;
    expect(kindChoiceOf(plain, records)).toBe('loan');
  });

  it('Their kind as kept is never changed by showing or opening them', () => {
    for (const debt of debtsOf(examplePlan)) {
      const was = { kind: debt.kind, choice: kindChoiceOf(debt, examplePlan) };
      expect(engineKindOf(was.choice, was)).toBe(debt.kind);
      // Opened and saved with nothing changed: no change at all.
      const form = debtFormOf(debt, 'current');
      expect(buildDebtChange(form, debt)).toEqual({ ok: true, command: null });
    }
  });

  it('The spreadsheet in Your data says the three kinds', () => {
    const csv = spreadsheetOf({
      records: examplePlan,
      today: '2026-11-12',
      now: '2026-11-12T09:00:00Z',
      account: null,
      people: null,
      history: null,
    });
    expect(csv).toContain('Card with a limit');
    expect(csv).toContain('Pay later');
    expect(csv).toContain('Loan or something else');
    expect(csv).not.toContain('Owed to a person');
  });
});

describe("Kept as one of the engine's kinds", () => {
  it('A new one: a credit card, a pay-later purchase, or a loan', () => {
    expect(engineKindOf('card')).toBe('credit-card');
    expect(engineKindOf('pay-later')).toBe('pay-later');
    expect(engineKindOf('loan')).toBe('loan');
  });

  it('Changed to another choice: a card stops being one; a purchase can become either', () => {
    expect(engineKindOf('loan', { kind: 'credit-card', choice: 'card' })).toBe('loan');
    expect(engineKindOf('card', { kind: 'pay-later', choice: 'pay-later' })).toBe('credit-card');
    expect(engineKindOf('card', { kind: 'overdraft', choice: 'loan' })).toBe('credit-card');
    expect(kindsToChange({ kind: 'pay-later', choice: 'pay-later' })).toEqual(KIND_CHOICES);
    expect(kindsToChange({ kind: 'credit-card', choice: 'card' })).toEqual(['card', 'loan']);
    expect(kindsToChange({ kind: 'loan', choice: 'loan' })).toEqual(['card', 'loan']);
  });
});

describe('A card can say its company, so a Klarna Card sits in the Klarna group', () => {
  const today = PAY_LATER_EXAMPLE_TODAY;
  const holidays = englandAndWales();
  const ids = { debtId: 'klarna-card', seriesId: 'klarna-card-pay' };

  it('Added as "Card with a limit" from Klarna: a credit card with its company and limit', () => {
    const built = buildDebt(
      {
        ...blankDebt('current'),
        kind: engineKindOf('card'),
        name: 'Klarna Card',
        owed: '120.00',
        limit: '500.00',
        company: 'Klarna',
        noPayments: true,
      },
      today,
      holidays,
      ids,
      '2026-12-18T09:00:00Z',
    );
    if (!built.ok) throw new Error('Not built.');
    const added = built.commands[0];
    if (added?.kind !== 'add-debt') throw new Error('No debt.');
    expect(added.debt).toMatchObject({
      kind: 'credit-card',
      company: 'Klarna',
      limit: 50_000,
      balance: 12_000,
    });
    const records: PlanRecords = {
      ...payLaterExample,
      debts: [...debtsOf(payLaterExample), added.debt],
    };
    const entries = debtsByCompany(workOutDebtsView(records, today).debts);
    expect(entries).toHaveLength(1);
    const klarna = entries[0];
    if (klarna?.kind !== 'company') throw new Error('No Klarna group.');
    expect(klarna.debts.map((one) => one.name).sort()).toEqual([
      'Amazon',
      'Klarna Card',
      'Samsung',
      'Temu',
    ]);
    // What's owed on it, not its limit, is added to what's left in all.
    expect(klarna.left).toBe(
      workOutDebtsView(payLaterExample, today).debts.reduce(
        (sum, one) => sum + one.leftNowInPounds,
        0,
      ) + 12_000,
    );
  });

  it('A loan has no company: changed from a card to a loan, its company and limit go', () => {
    const card: Debt = {
      id: 'card',
      name: 'Card',
      kind: 'credit-card',
      currency: 'GBP',
      balance: 12_000,
      balanceOn: today,
      balanceAt: '2026-12-07T09:00:00Z',
      startingBalance: 12_000,
      limit: 50_000,
      company: 'Klarna',
    };
    const form = {
      ...debtFormOf(card, 'current'),
      kind: engineKindOf('loan', { kind: 'credit-card', choice: 'card' }),
    };
    const built = buildDebtChange(form, card);
    expect(built).toEqual({
      ok: true,
      command: {
        kind: 'change-debt',
        debtId: 'card',
        edits: { kind: 'loan', limit: null, company: null },
      },
    });
  });
});

describe('A loan or something else can have an interest rate (step 5b-5, D868)', () => {
  const today = PAY_LATER_EXAMPLE_TODAY;
  const holidays = englandAndWales();
  const ids = { debtId: 'car-loan', seriesId: 'car-loan-pay' };
  const loanForm = (interest: string) => ({
    ...blankDebt('current'),
    kind: engineKindOf('loan'),
    name: 'Car loan',
    owed: '5000.00',
    interest,
    noPayments: true,
  });
  const added = (interest: string) => {
    const built = buildDebt(loanForm(interest), today, holidays, ids, '2026-12-21T09:00:00Z');
    if (!built.ok) return built;
    const first = built.commands[0];
    if (first?.kind !== 'add-debt') throw new Error('No debt.');
    return first.debt;
  };

  it('Added with 9.9%: a loan with its rate, and no statement day', () => {
    const debt = added('9.9');
    expect(debt).toMatchObject({ kind: 'loan', interestRate: '9.9', balance: 500_000 });
    expect(debt).not.toHaveProperty('statementDay');
  });

  it('Added with no rate: none saved', () => {
    expect(added('')).not.toHaveProperty('interestRate');
  });

  it("A rate that is not a percentage is a mistake, as for a card, said with the loan's own example (D889)", () => {
    expect(added('nine')).toEqual({ ok: false, errors: { interest: 'loanInterestError' } });
    expect(added('101')).toEqual({ ok: false, errors: { interest: 'loanInterestError' } });
    const card = buildDebt(
      { ...loanForm('nine'), kind: 'credit-card', name: 'Credit card', statementDay: '10' },
      today,
      holidays,
      ids,
      '2026-12-21T09:00:00Z',
    );
    expect(card).toMatchObject({ ok: false, errors: { interest: 'interestError' } });
    const t = strings.setup.debts;
    expect(t.loanInterestError).toBe('Type the rate as a percentage, for example 9.9.');
    expect(t.interestError).toBe('Type the rate as a percentage, for example 24.9.');
    // Each matches the hint under its own box.
    expect(t.loanInterestHint).toBe('As a percentage, for example 9.9.');
    expect(t.interestHint).toBe('As a percentage, for example 24.9.');
  });

  it('Changed from a card to a loan, it keeps its rate and its statement day goes', () => {
    const card: Debt = {
      id: 'card',
      name: 'Card',
      kind: 'credit-card',
      currency: 'GBP',
      balance: 40_000,
      balanceOn: today,
      balanceAt: '2026-12-07T09:00:00Z',
      startingBalance: 40_000,
      interestRate: '24.9',
      statementDay: 10,
    };
    const form = {
      ...debtFormOf(card, 'current'),
      kind: engineKindOf('loan', { kind: 'credit-card', choice: 'card' }),
    };
    expect(buildDebtChange(form, card)).toEqual({
      ok: true,
      command: {
        kind: 'change-debt',
        debtId: 'card',
        edits: { kind: 'loan', statementDay: null },
      },
    });
  });

  it("A loan's rate changes with Change its details, and can be taken away", () => {
    const loan: Debt = {
      id: 'car-loan',
      name: 'Car loan',
      kind: 'loan',
      currency: 'GBP',
      balance: 500_000,
      balanceOn: today,
      balanceAt: '2026-12-07T09:00:00Z',
      startingBalance: 500_000,
    };
    const form = debtFormOf(loan, 'current');
    expect(buildDebtChange({ ...form, interest: '9.9' }, loan)).toEqual({
      ok: true,
      command: { kind: 'change-debt', debtId: 'car-loan', edits: { interestRate: '9.9' } },
    });
    const rated = { ...loan, interestRate: '9.9' };
    expect(buildDebtChange({ ...debtFormOf(rated, 'current'), interest: '' }, rated)).toEqual({
      ok: true,
      command: { kind: 'change-debt', debtId: 'car-loan', edits: { interestRate: null } },
    });
  });

  it('A pay-later purchase has no rate box, so none is saved', () => {
    const built = buildDebt(
      { ...loanForm('9.9'), kind: 'pay-later', amount: '100.00', noPayments: true },
      today,
      holidays,
      ids,
      '2026-12-21T09:00:00Z',
    );
    if (!built.ok) throw new Error('Not built.');
    expect(built.commands[0]).toMatchObject({ kind: 'add-debt' });
    expect((built.commands[0] as { debt: Debt }).debt).not.toHaveProperty('interestRate');
  });
});
