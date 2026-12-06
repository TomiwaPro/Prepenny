// Priya's and Kofi's answers to setup's 5 screens (step 5b-2, D784, D791,
// D798), as the step 2a commands build them (D149), written out by hand with
// ids of their own. The setup tests type the same answers into the screens
// and check the plan setup saves on the phone is the same as these commands
// build. The rest of each person's plan is added after setup, on the app's
// own screens, and its balances are checked against each person's test plan
// (D137, D157) with the owner's two step 2f answers made (`withSetupRules`):
// budgets start this week or month, with what's already spent inside the
// balance (D230), and rent and bills move to the next working day (D231).

import {
  applyWrites,
  type EditCommand,
  editPlan,
  type PlanRecords,
  parsePounds as pounds,
  type Series,
  type Spend,
} from '@prepenny/engine';
import { calendarFor as holidaysFor } from '../../../packages/engine/test/fixtures/holidays.ts';

type NewPayment = Omit<
  Series,
  'familyId' | 'familyCreatedAt' | 'firstNumber' | 'splitFrom' | 'mirrorOf'
>;

const EMPTY: PlanRecords = { accounts: [], balanceUpdates: [], series: [] };

/** Makes each command in turn, as the phone does, from an empty plan. */
export function buildFrom(commands: readonly EditCommand[], today: string): PlanRecords {
  let records = EMPTY;
  for (const command of commands) {
    const input = {
      ...records,
      mainPayFamilyId: records.settings?.mainPayFamilyId ?? null,
      holidays: holidaysFor(records.settings?.nation ?? 'england-and-wales'),
      today,
    };
    const edit = editPlan(input, command);
    const {
      mainPayFamilyId: _main,
      holidays: _holidays,
      today: _today,
      ...stored
    } = applyWrites(input, edit.writes);
    records = stored;
  }
  return records;
}

/** A clock that moves on a second each time, so things keep the order they were made in. */
function clock(from: string) {
  let at = Date.parse(from);
  return () => {
    at += 1000;
    return new Date(at).toISOString();
  };
}

/** A moment before a time, so a spend recorded then is inside that balance (D2, D33, D230). */
const justBefore = (time: string) => new Date(Date.parse(time) - 1).toISOString();

/**
 * A test plan with the owner's two step 2f answers for setup made on it:
 * rent and bills move to the next working day on a weekend or bank holiday
 * (D231), and budgets start today, with what's already spent saved as a
 * spend inside the balance (D230). Debt payments keep their date.
 */
export function withSetupRules(
  records: PlanRecords,
  today: string,
  alreadySpent: Readonly<Record<string, string>>,
): PlanRecords {
  const balanceAt = (accountId: string) =>
    records.balanceUpdates
      .filter((one) => one.accountId === accountId)
      .map((one) => one.checkedAt)
      .sort()
      .at(-1) ?? today;
  const spends: Spend[] = (records.budgets ?? []).flatMap((budget) => {
    const amount = alreadySpent[budget.name];
    return amount === undefined
      ? []
      : [
          {
            id: `${budget.id}-already-spent`,
            budgetId: budget.id,
            amount: pounds(amount),
            spentOn: today,
            recordedAt: justBefore(balanceAt(budget.accountId)),
          },
        ];
  });
  return {
    ...records,
    series: records.series.map((one) =>
      one.direction === 'out' && (one.type === 'rent' || one.type === 'bills')
        ? { ...one, holidayRule: 'working-day-after' }
        : one,
    ),
    budgets: (records.budgets ?? []).map((one) => ({ ...one, startsOn: today })),
    spends: [...(records.spends ?? []), ...spends],
  };
}

/** What Priya and Kofi type in "Already spent this week" or "this month" (D230). */
export const PRIYA_ALREADY_SPENT = { Food: '230.00', Travel: '20.00' } as const;
export const KOFI_ALREADY_SPENT = { Fuel: '30.00', Food: '15.00' } as const;

const monthlyOn = (day: number, every = 1) =>
  ({ kind: 'monthly', every, on: { kind: 'day', day } }) as const;

/** The account setup's first screen makes: a current account warned under £20 (D791). */
function setupAccount(balance: string, today: string, at: string): EditCommand {
  return {
    kind: 'add-account',
    account: {
      id: 'current',
      name: 'Current account',
      kind: 'current',
      overdraftLimit: 0,
      warningLevel: pounds('20.00'),
    },
    balance: { id: 'current-balance', balance: pounds(balance), checkedOn: today, checkedAt: at },
  };
}

/** Rent or a bill from Home and bills: it moves to the next working day (D231), no estimate (D791). */
function setupOut(
  at: () => string,
  id: string,
  name: string,
  amount: string,
  start: string,
  schedule: NewPayment['schedule'],
  type: NewPayment['type'],
): EditCommand {
  return {
    kind: 'add-payment',
    series: {
      id,
      accountId: 'current',
      name,
      direction: 'out',
      amount: pounds(amount),
      start,
      schedule,
      end: { kind: 'never' },
      holidayRule: 'working-day-after',
      type,
      isEstimate: false,
    },
    madeAt: at(),
  };
}

/** Priya on Sun 25 Oct 2026 (brief Part 2 and 8.5, D137): her fixture's amounts and dates. */
export const PRIYA_TODAY = '2026-10-25';

/**
 * What setup saves for Priya: her balance, her pay as a usual amount on the
 * last working day (D784, D800), rent and her bills, and no debts.
 */
export function priyaSetupCommands(): EditCommand[] {
  const now = clock('2026-11-04T10:00:00Z');
  const out = (
    id: string,
    name: string,
    amount: string,
    start: string,
    schedule: NewPayment['schedule'],
    type: NewPayment['type'] = 'bills',
  ) => setupOut(now, id, name, amount, start, schedule, type);
  return [
    setupAccount('1240.00', PRIYA_TODAY, now()),
    { kind: 'set-nation', nation: 'england-and-wales' },
    {
      kind: 'add-payment',
      series: {
        id: 'pay',
        accountId: 'current',
        name: 'Pay',
        direction: 'in',
        amount: pounds('2100.00'),
        start: '2026-10-30',
        schedule: { kind: 'monthly', every: 1, on: { kind: 'last-working-day' } },
        end: { kind: 'never' },
        // Brief 8.5: the last working day, moved to the working day before.
        holidayRule: 'working-day-before',
        type: 'pay',
        // Setup's pay is a usual amount until payday (D784, D800).
        isEstimate: true,
      },
      madeAt: now(),
    },
    { kind: 'choose-main-pay', familyId: 'pay' },
    out('rent', 'Rent', '850.00', '2026-11-01', monthlyOn(1), 'rent'),
    out('council-tax', 'Council tax', '148.00', '2026-11-01', {
      ...monthlyOn(1),
      leaveOut: [2, 3],
    }),
    out('energy', 'Energy', '96.00', '2026-11-15', monthlyOn(15)),
    out('water', 'Water', '118.60', '2026-11-05', monthlyOn(5, 3)),
    out('phone', 'Phone', '18.00', '2026-11-20', monthlyOn(20)),
    out('broadband', 'Broadband', '30.00', '2026-11-08', monthlyOn(8)),
    out('tv-licence', 'TV licence', '174.50', '2027-03-01', monthlyOn(1, 12)),
    out('car-insurance', 'Car insurance', '612.40', '2027-01-14', monthlyOn(14, 12)),
    out('streaming', 'Streaming', '10.99', '2026-11-12', monthlyOn(12)),
    out('cloud-storage', 'Cloud storage', '2.99', '2026-10-27', monthlyOn(27)),
  ];
}

/** Kofi on Tue 27 Oct 2026, the day he sets up (brief Part 2, D137, D157). */
export const KOFI_TODAY = '2026-10-27';

/**
 * What setup saves for Kofi: his balance, no pay (he skips it, as his three
 * platforms go in More, Your pay), rent and two bills, and his van finance
 * from the short Debts step: a loan in pounds, paid monthly on the date's
 * day, kept on that day (D798, D804).
 */
export function kofiSetupCommands(): EditCommand[] {
  const now = clock('2026-11-04T11:00:00Z');
  const debtAt = '2026-11-04T11:00:30.000Z';
  return [
    setupAccount('640.00', KOFI_TODAY, now()),
    { kind: 'set-nation', nation: 'england-and-wales' },
    setupOut(now, 'rent', 'Rent', '650.00', '2026-11-01', monthlyOn(1), 'rent'),
    // The checklist's phone, then his own bill (brief 4.1).
    setupOut(now, 'phone', 'Phone', '25.00', '2026-11-20', monthlyOn(20), 'bills'),
    setupOut(now, 'van-insurance', 'Van insurance', '96.00', '2026-11-12', monthlyOn(12), 'bills'),
    {
      kind: 'add-debt',
      debt: {
        id: 'van-finance',
        name: 'Van finance',
        kind: 'loan',
        currency: 'GBP',
        balance: pounds('6936.00'),
        balanceOn: KOFI_TODAY,
        balanceAt: debtAt,
        // What it started at isn't asked, so it's what's owed now (D804).
        startingBalance: pounds('6936.00'),
      },
    },
    {
      kind: 'add-payment',
      series: {
        id: 'van-payment',
        accountId: 'current',
        name: 'Van finance',
        direction: 'out',
        amount: pounds('289.00'),
        start: '2026-11-05',
        schedule: monthlyOn(5),
        end: { kind: 'never' },
        // Debt payments keep their date (D231).
        holidayRule: 'keep',
        type: 'debt',
        isEstimate: false,
        debtId: 'van-finance',
      },
      madeAt: debtAt,
    },
  ];
}
