// A pay-later purchase on the phone (step 5b-3, D843 to D849): its boxes and
// their mistakes, what PrePenny works out as they're filled in, the edits it
// saves, Change its payments starting from what's planned, the Debts list
// with Klarna's purchases together, each payment on Coming up and the
// payday card, and the company kept by sync and backups. The made-up Klarna
// example is the owner's, with the totals each one gives.

import {
  applyWrites,
  type Budget,
  type Debt,
  type PlanRecords,
  parsePounds as pounds,
  type Series,
} from '@prepenny/engine';
import { describe, expect, it } from 'vitest';
import { examplePlan } from '../../data/example-plan.ts';
import { PAY_LATER_EXAMPLE_TODAY, payLaterExample } from '../../data/pay-later-example.ts';
import { paydayExample } from '../../data/payday-example.ts';
import { backupText, readBackup, recordsForBackup } from '../../lib/backup.ts';
import { spreadsheetOf } from '../../lib/backup-csv.ts';
import { formatDay } from '../../lib/dates.ts';
import { debtsByCompany, workOutDebtsView } from '../../lib/debts-view.ts';
import { runEdits } from '../../lib/edit.ts';
import { englandAndWales } from '../../lib/holidays.ts';
import { workOutHome } from '../../lib/home.ts';
import { formatMoney } from '../../lib/money.ts';
import { workOutPlanView } from '../../lib/plan-view.ts';
import {
  BLANK_PURCHASE,
  buildPurchase,
  buildPurchaseChange,
  isPurchase,
  lastPaymentOf,
  type PurchaseForm,
  paymentsAheadOf,
  purchaseFormOf,
  purchaseMistakeWords,
  purchasePreview,
  readPurchase,
} from '../../lib/purchase-form.ts';
import { mirrorRowOf, recordsFromRows, rowsOf } from '../../lib/sync-rows.ts';
import { strings } from '../../strings/en-GB.ts';

/** Dates keep their parts together with non-breaking spaces; plain spaces here, for reading. */
const plain = (text: string) => text.replaceAll(' ', ' ');

/** Mon 7 Dec 2026. */
const TODAY = '2026-12-07';

const temu: PurchaseForm = {
  ...BLANK_PURCHASE,
  company: 'Klarna',
  amount: '39.00',
  every: 'month',
  next: '2026-12-25',
  last: '2027-12-25',
};
const samsung: PurchaseForm = {
  ...BLANK_PURCHASE,
  company: 'Klarna',
  amount: '45.00',
  every: 'month',
  next: '2027-01-03',
  last: '2027-11-03',
};
const amazon: PurchaseForm = {
  ...BLANK_PURCHASE,
  company: 'Klarna',
  amount: '128.00',
  every: 'month',
  next: '2026-12-19',
  last: '2027-01-19',
  differentLast: true,
  lastAmount: '111.00',
};

function read(form: PurchaseForm, today = TODAY) {
  const got = readPurchase(form, today);
  if (!got.ok) throw new Error(`Mistakes: ${JSON.stringify(got.errors)}`);
  return got;
}

const worksOut = (form: PurchaseForm, today = TODAY) => {
  const plan = purchasePreview(form, today);
  if (plan === null || plan.paidOffOn === null) return '';
  return plain(
    strings.purchase.worksOut(plan.count, formatMoney(plan.left), formatDay(plan.paidOffOn, today)),
  );
};

describe("The owner's Klarna example, as typed (D843)", () => {
  it('Temu: £39.00 every month on the 25th, last Sat 25 Dec 2027: 13 payments, £507.00', () => {
    const got = read(temu);
    expect(got.company).toBe('Klarna');
    expect(got.plan.count).toBe(13);
    expect(got.plan.left).toBe(pounds('507.00'));
    expect(got.plan.paidOffOn).toBe('2027-12-25');
    expect(worksOut(temu)).toBe('13 payments: £507.00 left, paid off on Sat 25 Dec 2027.');
  });

  it('Samsung: £45.00 every month on the 3rd, last Wed 3 Nov 2027: 11 payments, £495.00', () => {
    const got = read(samsung);
    expect(got.plan.count).toBe(11);
    expect(got.plan.left).toBe(pounds('495.00'));
    expect(got.plan.paidOffOn).toBe('2027-11-03');
    expect(worksOut(samsung)).toBe('11 payments: £495.00 left, paid off on Wed 3 Nov 2027.');
  });

  it('Amazon: £128.00 on Sat 19 Dec, and £111.00 on Tue 19 Jan 2027: £239.00', () => {
    const got = read(amazon);
    expect(got.plan.count).toBe(2);
    expect(got.plan.left).toBe(pounds('239.00'));
    expect(got.plan.payments.map((one) => [one.date, one.amount])).toEqual([
      ['2026-12-19', pounds('128.00')],
      ['2027-01-19', pounds('111.00')],
    ]);
    expect(worksOut(amazon)).toBe('2 payments: £239.00 left, paid off on Tue 19 Jan 2027.');
  });

  it('Klarna in all: £1,241.00, the last paid off on Sat 25 Dec 2027', () => {
    const plans = [temu, samsung, amazon].map((form) => read(form).plan);
    expect(plans.reduce((sum, plan) => sum + plan.left, 0)).toBe(pounds('1241.00'));
    expect(
      plans
        .map((plan) => plan.paidOffOn)
        .sort()
        .at(-1),
    ).toBe('2027-12-25');
  });

  it('What it works out shows as soon as the payments are right, before the company is chosen', () => {
    expect(worksOut({ ...temu, company: null })).toBe(
      '13 payments: £507.00 left, paid off on Sat 25 Dec 2027.',
    );
    expect(worksOut({ ...temu, last: '' })).toBe('');
    expect(worksOut({ ...temu, every: null })).toBe('');
  });

  it('One payment left says "1 payment"', () => {
    expect(worksOut({ ...temu, next: '2027-12-25' })).toBe(
      '1 payment: £39.00 left, paid off on Sat 25 Dec 2027.',
    );
  });
});

describe('Its mistakes, all at once, in plain words', () => {
  const words = (form: PurchaseForm, today = TODAY) => {
    const got = readPurchase(form, today);
    if (got.ok) return {};
    return Object.fromEntries(
      Object.entries(got.errors).map(([field, mistake]) => [
        field,
        plain(purchaseMistakeWords(mistake, today) ?? ''),
      ]),
    );
  };

  it('Nothing typed: what to do in each box, with nothing guessed', () => {
    expect(words(BLANK_PURCHASE)).toEqual({
      company: 'Choose the company.',
      amount: 'Type each payment, for example 39.00.',
      every: "Choose how often it's paid.",
      next: strings.form.dateError,
      last: strings.form.dateError,
    });
  });

  it('Another company, with its name', () => {
    expect(words({ ...temu, company: 'another' })).toEqual({
      otherCompany: "Type the company's name, for example Zilch.",
    });
    expect(words({ ...temu, company: 'another', otherCompany: 'Z'.repeat(41) })).toEqual({
      otherCompany: 'Use 40 letters or fewer.',
    });
    expect(read({ ...temu, company: 'another', otherCompany: '  Zilch ' }).company).toBe('Zilch');
  });

  it('The next payment is today or later; the last is on or after it, up to 10 years ahead (D845)', () => {
    expect(words({ ...temu, next: '2026-12-06' })).toEqual({
      next: "Pick today or a later date: the next one that's still to pay.",
    });
    expect(words({ ...temu, last: '2026-12-24' })).toEqual({
      last: 'Pick the next payment or a later date.',
    });
    expect(words({ ...temu, last: '2036-12-08' })).toEqual({
      last: 'Pick a date up to Sun 7 Dec 2036.',
    });
    // Every month on the 7th, from today to the last day allowed: 121 payments.
    expect(read({ ...temu, next: TODAY, last: '2036-12-07' }).plan.count).toBe(121);
  });

  it('A different last amount is asked for only when it is ticked', () => {
    expect(words({ ...temu, differentLast: true })).toEqual({
      lastAmount: 'Type the last payment, for example 35.85.',
    });
    expect(read({ ...temu, lastAmount: 'not looked at' }).plan.left).toBe(pounds('507.00'));
  });

  it('Amounts above £0.00 only', () => {
    for (const amount of ['0', 'abc', '-5']) {
      expect(words({ ...temu, amount })).toEqual({
        amount: 'Type each payment, for example 39.00.',
      });
    }
  });
});

/** Morgan's plan, as on Thu 17 Dec 2026, before the purchases are typed in. */
const beforeKlarna: PlanRecords = {
  ...paydayExample,
  balanceUpdates: payLaterExample.balanceUpdates,
};

describe('The preview example is what the Debts step saves from those answers', () => {
  it('Each purchase is a pay-later debt owing its payments added up, with its payments linked', () => {
    const day = '2026-12-17';
    const madeAt = '2026-12-07T09:00:00Z';
    let records = beforeKlarna;
    for (const [name, form] of [
      ['Temu', temu],
      ['Samsung', samsung],
      ['Amazon', amazon],
    ] as const) {
      const id = name.toLowerCase();
      const commands = buildPurchase(name, read(form, day), day, 'current', {
        debtId: id,
        seriesId: `${id}-payments`,
        madeAt,
      });
      records = runEdits(records, day, commands).records;
    }
    expect(records.debts).toEqual(payLaterExample.debts);
    expect(records.series).toEqual(payLaterExample.series);
    expect(records.changes ?? []).toEqual([]);
  });

  it('Each payment is called by its purchase and company: "Temu (Klarna)" (D849)', () => {
    expect(
      (payLaterExample.series ?? [])
        .filter((one) => one.debtId !== undefined)
        .map((one) => one.name),
    ).toEqual(['Temu (Klarna)', 'Samsung (Klarna)', 'Amazon (Klarna)']);
  });
});

describe('Debts: Klarna together, "£1,241.00 left in all" (D847)', () => {
  const view = workOutDebtsView(payLaterExample, PAY_LATER_EXAMPLE_TODAY);

  it('One Klarna group, with each purchase in the order it is paid off', () => {
    const entries = debtsByCompany(view.debts);
    expect(entries).toHaveLength(1);
    const klarna = entries[0];
    if (klarna?.kind !== 'company') throw new Error('No Klarna group.');
    expect(klarna.company).toBe('Klarna');
    expect(klarna.left).toBe(pounds('1241.00'));
    expect(plain(strings.debts.leftInAll(formatMoney(klarna.left)))).toBe('£1,241.00 left in all');
    expect(klarna.debts.map((one) => [one.name, one.leftNow, one.paidOffOn])).toEqual([
      ['Amazon', pounds('239.00'), '2027-01-19'],
      ['Samsung', pounds('495.00'), '2027-11-03'],
      ['Temu', pounds('507.00'), '2027-12-25'],
    ]);
    expect(view.owedNow).toBe(pounds('1241.00'));
  });

  it('A debt with no company stays on its own, where it was', () => {
    const records: PlanRecords = {
      ...payLaterExample,
      debts: [
        ...(payLaterExample.debts ?? []),
        {
          id: 'card',
          name: 'Credit card',
          kind: 'credit-card',
          currency: 'GBP',
          balance: pounds('300.00'),
          balanceOn: '2026-12-17',
          balanceAt: '2026-12-17T19:00:00Z',
          startingBalance: pounds('300.00'),
        },
      ],
    };
    const entries = debtsByCompany(workOutDebtsView(records, PAY_LATER_EXAMPLE_TODAY).debts);
    expect(entries.map((one) => (one.kind === 'debt' ? one.debt.name : one.company))).toEqual([
      'Klarna',
      'Credit card',
    ]);
  });

  it('Each purchase is a purchase, and says its company: "Pay later from Klarna" (D856)', () => {
    for (const debt of view.debts) {
      expect(debt.purchase).toBe(true);
      expect(debt.choice).toBe('pay-later');
      expect(strings.debt.fromCompany(strings.setup.debts.kinds[debt.choice].label, 'Klarna')).toBe(
        'Pay later from Klarna',
      );
    }
  });
});

describe("A Klarna card with step 4m's limit and budgets, beside the purchases (question 70, D851)", () => {
  // A made-up Klarna card: £120.00 owed of its £500.00 limit, paid £20.00 every month.
  const card: Debt = {
    id: 'klarna-card',
    name: 'Klarna card',
    kind: 'pay-later',
    currency: 'GBP',
    balance: pounds('120.00'),
    balanceOn: '2026-12-17',
    balanceAt: '2026-12-07T09:00:00Z',
    startingBalance: pounds('120.00'),
    limit: pounds('500.00'),
    company: 'Klarna',
  };
  const cardPayment: Series = {
    id: 'klarna-card-payments',
    accountId: 'current',
    name: 'Klarna card',
    direction: 'out',
    amount: pounds('20.00'),
    start: '2026-12-28',
    schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 28 } },
    end: { kind: 'never' },
    holidayRule: 'keep',
    type: 'debt',
    isEstimate: false,
    familyId: 'klarna-card-payments',
    familyCreatedAt: '2026-12-07T09:00:00Z',
    debtId: 'klarna-card',
  };
  const withCard = (): PlanRecords => ({
    ...payLaterExample,
    debts: [...(payLaterExample.debts ?? []), card],
    series: [...payLaterExample.series, cardPayment],
  });
  const food: Budget = {
    id: 'food',
    accountId: 'current',
    name: 'Food',
    amount: pounds('50.00'),
    every: 'month',
    leaves: 'pay-later',
    rollOver: false,
    startsOn: '2026-12-28',
    billDay: 28,
    cardId: 'klarna-card',
    createdAt: '2026-12-07T09:00:00Z',
  };

  it('Sits with Klarna\'s purchases: "£1,361.00 left in all", what is owed on it and not its limit', () => {
    const view = workOutDebtsView(withCard(), PAY_LATER_EXAMPLE_TODAY);
    const entries = debtsByCompany(view.debts);
    expect(entries).toHaveLength(1);
    const klarna = entries[0];
    if (klarna?.kind !== 'company') throw new Error('No Klarna group.');
    expect(plain(strings.debts.leftInAll(formatMoney(klarna.left)))).toBe('£1,361.00 left in all');
    expect(klarna.debts.map((one) => one.name).sort()).toEqual([
      'Amazon',
      'Klarna card',
      'Samsung',
      'Temu',
    ]);
  });

  it('Keeps its limit, "£120.00 of £500.00 used", and Update from statement', () => {
    const view = workOutDebtsView(withCard(), PAY_LATER_EXAMPLE_TODAY);
    const one = view.debts.find((debt) => debt.id === 'klarna-card');
    if (one?.limit == null) throw new Error('No limit.');
    expect(
      plain(strings.debts.used(formatMoney(one.limit.used), formatMoney(one.limit.limit))),
    ).toBe('£120.00 of £500.00 used');
    expect(one.purchase).toBe(false);
    expect(one.byPayments).toBe(false);
    // The purchases are not counted as used on it.
    expect(one.limit.used).toBe(pounds('120.00'));
    for (const purchase of view.debts.filter((debt) => debt.id !== 'klarna-card')) {
      expect(purchase.byPayments).toBe(true);
    }
  });

  it('Is a card, so a budget can be on it; a purchase never is', () => {
    const records = withCard();
    const debts = records.debts ?? [];
    const byId = (id: string) => debts.find((one) => one.id === id) as Debt;
    expect(isPurchase(byId('klarna-card'), records)).toBe(false);
    for (const id of ['temu', 'samsung', 'amazon'])
      expect(isPurchase(byId(id), records)).toBe(true);
    // A Klarna card with no limit typed yet is still a card: its payment never ends.
    const { limit: _, ...cardWithNoLimit } = card;
    const noLimit: PlanRecords = {
      ...withCard(),
      debts: [...(payLaterExample.debts ?? []), cardWithNoLimit],
    };
    expect(isPurchase(cardWithNoLimit, noLimit)).toBe(false);
    const view = workOutDebtsView(noLimit, PAY_LATER_EXAMPLE_TODAY);
    expect(view.debts.find((debt) => debt.id === 'klarna-card')?.byPayments).toBe(false);
    // With a budget spent on it, it's a card too.
    expect(isPurchase(cardWithNoLimit, { ...noLimit, budgets: [food] })).toBe(false);
  });

  it('A pay-later debt made before step 5b-3, with no company, keeps Update from statement', () => {
    const view = workOutDebtsView(examplePlan, '2026-11-12');
    const sofa = view.debts.find((debt) => debt.id === 'sofa-finance');
    expect(sofa?.purchase).toBe(true);
    expect(sofa?.byPayments).toBe(false);
    // It's "Pay later": its payments end, and it has no limit (D856).
    expect(sofa?.choice).toBe('pay-later');
  });
});

describe('Every payment on its own line, on its own day', () => {
  it('Coming up: each Klarna payment, named by its purchase', () => {
    const plan = workOutPlanView(payLaterExample, PAY_LATER_EXAMPLE_TODAY, {
      grouping: 'pay',
      months: 3,
    });
    const rows = (plan.accounts[0]?.periods ?? [])
      .flatMap((period) => period.rows)
      .filter((row) => row.name.endsWith('(Klarna)'))
      .map((row) => [row.date, row.name, row.amount]);
    expect(rows).toEqual([
      ['2026-12-19', 'Amazon (Klarna)', pounds('128.00')],
      ['2026-12-25', 'Temu (Klarna)', pounds('39.00')],
      ['2027-01-03', 'Samsung (Klarna)', pounds('45.00')],
      ['2027-01-19', 'Amazon (Klarna)', pounds('111.00')],
      ['2027-01-25', 'Temu (Klarna)', pounds('39.00')],
      ['2027-02-03', 'Samsung (Klarna)', pounds('45.00')],
      ['2027-02-25', 'Temu (Klarna)', pounds('39.00')],
      ['2027-03-03', 'Samsung (Klarna)', pounds('45.00')],
    ]);
  });

  it('The "It\'s payday" card, Fri 18 Dec: Amazon (Klarna) £128.00 on Sat 19 Dec', () => {
    const payday = workOutHome(payLaterExample, PAY_LATER_EXAMPLE_TODAY).payday;
    expect(payday).not.toBeNull();
    expect(
      payday?.due
        .filter((row) => row.name.endsWith('(Klarna)'))
        .map((row) => [row.date, row.name, row.amount]),
    ).toEqual([['2026-12-19', 'Amazon (Klarna)', pounds('128.00')]]);
    // £365.60 + £520.00 − £128.00, keeping £20 back; last week's are ticked, so nothing's overdue.
    const home = workOutHome(payLaterExample, PAY_LATER_EXAMPLE_TODAY);
    expect(home.leftToSpend?.amount).toBe(pounds('737.60'));
    expect(home.lowest).toMatchObject({ balance: pounds('757.60'), date: '2026-12-19' });
    const plan = workOutPlanView(payLaterExample, PAY_LATER_EXAMPLE_TODAY, {
      grouping: 'pay',
      months: 3,
    });
    expect(plan.accounts[0]?.notTickedYet).toEqual([]);
  });
});

describe('Change its payments starts from what is planned (D848)', () => {
  const holidays = englandAndWales();

  it("A purchase's payments come back as they were typed, even years ahead", () => {
    const view = workOutDebtsView(payLaterExample, PAY_LATER_EXAMPLE_TODAY);
    for (const [name, form] of [
      ['Temu', temu],
      ['Samsung', samsung],
      ['Amazon', amazon],
    ] as const) {
      const debt = view.debts.find((one) => one.name === name);
      if (debt === undefined) throw new Error(`No ${name}.`);
      const ahead = paymentsAheadOf(payLaterExample, holidays, debt.id, PAY_LATER_EXAMPLE_TODAY);
      expect(purchaseFormOf(debt.debt, ahead, payLaterExample.series)).toEqual(form);
    }

    // A sofa paid over 5 years: its last payment is past the 24 months the
    // Debts screen looks at, and still comes back.
    const day = '2026-12-17';
    const sofa = buildPurchase(
      'Sofa',
      read({ ...temu, amount: '20.00', next: '2027-01-01', last: '2031-12-01' }, day),
      day,
      'current',
      { debtId: 'sofa', seriesId: 'sofa-payments', madeAt: '2026-12-17T19:00:00Z' },
    );
    const records = runEdits(beforeKlarna, day, sofa).records;
    const ahead = paymentsAheadOf(records, holidays, 'sofa', day);
    expect(ahead).toHaveLength(60);
    expect(lastPaymentOf(records, holidays, 'sofa', day)).toBe('2031-12-01');
    const debt = records.debts?.find((one) => one.id === 'sofa');
    if (debt === undefined) throw new Error('No sofa.');
    expect(purchaseFormOf(debt, ahead, records.series)).toMatchObject({
      amount: '20.00',
      next: '2027-01-01',
      last: '2031-12-01',
      differentLast: false,
    });
  });

  it('Payments that are not one purchase start empty, with the company kept', () => {
    const records: PlanRecords = {
      ...payLaterExample,
      series: payLaterExample.series.map((one) =>
        one.id === 'temu-payments' ? { ...one, end: { kind: 'never' } } : one,
      ),
    };
    const debt = records.debts?.find((one) => one.id === 'temu');
    if (debt === undefined) throw new Error('No Temu.');
    const ahead = paymentsAheadOf(records, holidays, 'temu', PAY_LATER_EXAMPLE_TODAY);
    expect(purchaseFormOf(debt, ahead, records.series)).toEqual({
      ...BLANK_PURCHASE,
      company: 'Klarna',
    });
  });

  it('New payments for Amazon: what is left is the new ones added up, and one Undo puts it back', () => {
    const view = workOutDebtsView(payLaterExample, PAY_LATER_EXAMPLE_TODAY);
    const debt = view.debts.find((one) => one.name === 'Amazon');
    if (debt === undefined) throw new Error('No Amazon.');
    // The app hands it the records with today, the main pay and the holidays.
    const input = {
      ...payLaterExample,
      mainPayFamilyId: 'pay',
      holidays,
      today: PAY_LATER_EXAMPLE_TODAY,
    };
    const commands = buildPurchaseChange(
      input,
      debt.debt,
      read({ ...amazon, differentLast: false, lastAmount: '' }, PAY_LATER_EXAMPLE_TODAY),
      'current',
      [],
      { seriesId: 'amazon-new', madeAt: '2026-12-18T09:00:00Z' },
    );
    const changed = runEdits(payLaterExample, PAY_LATER_EXAMPLE_TODAY, commands);
    const after = workOutDebtsView(changed.records, PAY_LATER_EXAMPLE_TODAY).debts.find(
      (one) => one.name === 'Amazon',
    );
    expect(after?.leftNow).toBe(pounds('256.00'));
    expect(after?.paidOffOn).toBe('2027-01-19');
    expect(after?.debt.company).toBe('Klarna');
    // Nothing paid yet, so what it started at follows its payments (D848).
    expect(after?.startingBalance).toBe(pounds('256.00'));
    expect(after?.paidSoFar).toBe(0);
    const undone = applyWrites(changed.records, changed.edit.undo);
    expect(undone.debts).toEqual(payLaterExample.debts);
    const byId = (list: PlanRecords['series']) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
    expect(byId(undone.series)).toEqual(byId(payLaterExample.series));
  });
});

describe('The company is kept by sync and backups (D847)', () => {
  const PLAN = '01900000-0000-7000-8000-000000000001';
  const ME = '01900000-0000-7000-8000-00000000000a';

  it('Synced: saved in its own column, and read back', () => {
    const rows = [
      ...rowsOf(payLaterExample, { planId: PLAN, personId: ME }, new Map(), undefined).values(),
    ];
    expect(rows.find((row) => row.id === 'temu')?.values.company).toBe('Klarna');
    expect(rows.find((row) => row.id === 'current')?.values.company).toBeUndefined();
    const back = recordsFromRows(
      rows.map((row, index) =>
        mirrorRowOf(row.table, {
          ...row.values,
          id: row.id,
          version: 1,
          seq: index + 1,
          private_to: null,
          deleted: false,
        }),
      ),
      ME,
    ).records;
    expect(back.debts?.map((one) => [one.name, one.company])).toEqual([
      ['Temu', 'Klarna'],
      ['Samsung', 'Klarna'],
      ['Amazon', 'Klarna'],
    ]);
  });

  it('A backup keeps it, and the spreadsheet has a Company column', () => {
    let made = 0;
    const got = readBackup(
      backupText({
        app: 'PrePenny',
        kind: 'backup',
        version: 1,
        about: 'A test backup.',
        madeAt: '2026-12-18T10:00:00Z',
        plan: { nation: 'england-and-wales', records: recordsForBackup(payLaterExample) },
        account: null,
        people: null,
        history: null,
      }),
      {
        today: PAY_LATER_EXAMPLE_TODAY,
        newId: () => {
          made += 1;
          return `new-${made}`;
        },
      },
    );
    if (!got.ok) throw new Error(got.problem);
    expect(got.records.debts?.map((one) => one.company)).toEqual(['Klarna', 'Klarna', 'Klarna']);

    const sheet = spreadsheetOf({
      records: payLaterExample,
      today: PAY_LATER_EXAMPLE_TODAY,
      now: '2026-12-18T10:00:00Z',
      account: null,
      people: null,
      history: [],
    });
    expect(sheet).toContain('Company');
    expect(sheet).toMatch(/Temu,Pay later,Klarna,/);
  });
});
