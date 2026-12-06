// Step 5b-2: the "It's payday" card's sums, and Left to spend for a plan
// with no spending money. Morgan is a made-up shift worker paid about £520
// every Friday (test/fixtures/morgan.ts).

import { describe, expect, it } from 'vitest';
import {
  type Payday,
  type PlanInput,
  type Series,
  workOutPayday,
  workOutPayments,
  workOutPlan,
} from '../../src/index.ts';
import { morganCheck, morganPayday, morganPlan, morganSeries } from '../fixtures/morgan.ts';
import { account, accountOf, balanceUpdate, daysText, pounds, tick } from '../fixtures/plan.ts';
import { samPlan } from '../fixtures/sam.ts';

function paydayOf(input: PlanInput, accountId = 'current'): Payday | null {
  return workOutPayday(input, workOutPlan(input), accountId);
}

function dueText(payday: Payday): string[] {
  return payday.due.map(
    (row) =>
      `${row.date} ${row.payment.name} ${(-row.change / 100).toFixed(2)}${row.ticked ? ' paid' : ''}`,
  );
}

/** The payment of a series on a day, as the schedule has it. */
function paymentOn(input: PlanInput, seriesId: string, date: string) {
  const found = workOutPayments({
    series: input.series.filter((one) => one.id === seriesId),
    changes: input.changes ?? [],
    holidays: input.holidays,
    from: date,
    to: date,
  })[0];
  if (found === undefined) throw new Error(`No ${seriesId} on ${date}.`);
  return found;
}

describe('Left to spend with no spending money: after what is due (step 5b-2)', () => {
  it('is the lowest balance ahead minus £20: £345.60 until Fri 18 Dec', () => {
    const plan = workOutPlan(morganPlan());
    // £94.60 + £520.00 pay, then £18.00, £131.00, £72.00 and £28.00 before next payday.
    expect(daysText(plan, 'current', '2026-12-11', '2026-12-18')).toEqual([
      ['2026-12-11', '614.60'],
      ['2026-12-12', '614.60'],
      ['2026-12-13', '614.60'],
      ['2026-12-14', '596.60'],
      ['2026-12-15', '393.60'],
      ['2026-12-16', '393.60'],
      ['2026-12-17', '365.60'],
      ['2026-12-18', '885.60'],
    ]);
    // Nothing later in the 12 months goes lower than £365.60 on Thu 17 Dec.
    expect(accountOf(plan).lowestPoint).toMatchObject({ date: '2026-12-17', balance: 36560 });
    expect(accountOf(plan).leftToSpend).toMatchObject({
      basis: 'after-due',
      until: '2026-12-18',
      lastDay: '2026-12-17',
      amount: pounds('345.60'),
      spendNoMoreThan: null,
      underEvenSpendingNothing: null,
    });
  });

  it('counts the whole plan ahead, not only this week: a big bill later lowers it', () => {
    // A £1,000.00 car repair on Mon 4 Jan takes the lowest point to £275.60
    // that day (after Rent, moved from the bank holiday on Fri 1 Jan).
    const repair = {
      ...(morganSeries[1] as (typeof morganSeries)[number]),
      id: 'repair',
      familyId: 'repair',
      name: 'Car repair',
      type: 'other',
      amount: pounds('1000.00'),
      start: '2027-01-04',
      schedule: { kind: 'once' },
    } as const;
    const plan = workOutPlan(morganPlan({ series: [...morganSeries, repair] }));
    expect(daysText(plan, 'current', '2027-01-04', '2027-01-04')).toEqual([
      ['2027-01-04', '275.60'],
    ]);
    expect(accountOf(plan).leftToSpend?.amount).toBe(pounds('255.60'));
  });

  it('is £0.00 with the first day under £20 when even spending nothing goes under', () => {
    // A £400.00 bill on Wed 16 Dec takes Thu 17 Dec to -£34.40.
    const big = {
      ...(morganSeries[1] as (typeof morganSeries)[number]),
      id: 'big',
      familyId: 'big',
      name: 'Big bill',
      type: 'bills',
      amount: pounds('400.00'),
      start: '2026-12-16',
      schedule: { kind: 'once' },
    } as const;
    const left = accountOf(workOutPlan(morganPlan({ series: [...morganSeries, big] }))).leftToSpend;
    expect(left).toMatchObject({
      basis: 'after-due',
      amount: 0,
      spendNoMoreThan: null,
      underEvenSpendingNothing: '2026-12-16',
    });
  });

  it("doesn't change Sam's plan, which has spending money: £45.00 until Fri 6 Nov on payday (D28)", () => {
    const plan = workOutPlan(samPlan({ today: '2026-10-30' }));
    expect(accountOf(plan).leftToSpend).toMatchObject({
      basis: 'spending-money',
      until: '2026-11-06',
      amount: 4500,
    });
  });
});

describe('the payday card (step 5b-2)', () => {
  it('on Fri 11 Dec: about £520.00 coming in, £249.00 due before Fri 18 Dec, £345.60 to spend', () => {
    const payday = paydayOf(morganPlan());
    expect(payday).toMatchObject({
      date: '2026-12-11',
      accountId: 'current',
      cameIn: pounds('520.00'),
      payTicked: false,
      until: '2026-12-18',
      lastDay: '2026-12-17',
      dueTotal: pounds('249.00'),
      stillToPay: pounds('249.00'),
    });
    expect(payday?.pay).toEqual([
      {
        seriesId: 'pay',
        originalDate: '2026-12-11',
        name: 'Pay',
        amount: pounds('520.00'),
        isEstimate: true,
        ticked: false,
      },
    ]);
    expect(payday === null ? [] : dueText(payday)).toEqual([
      '2026-12-14 Phone 18.00',
      '2026-12-15 Council tax 131.00',
      '2026-12-15 Energy 72.00',
      '2026-12-17 Broadband 28.00',
    ]);
    expect(payday?.leftToSpend?.amount).toBe(pounds('345.60'));
  });

  it('£548.20 came in: the real amount, marked as arrived, gives £28.20 more to spend', () => {
    const base = morganPlan();
    const pay = paymentOn(base, 'pay', morganPayday);
    const input = morganPlan({
      changes: [
        {
          seriesId: 'pay',
          originalDate: morganPayday,
          amount: pounds('548.20'),
          isEstimate: false,
        },
      ],
      ticks: [tick(pay, '2026-12-11T07:30:00Z')],
    });
    const payday = paydayOf(input);
    expect(payday).toMatchObject({
      cameIn: pounds('548.20'),
      payTicked: true,
      dueTotal: pounds('249.00'),
    });
    expect(payday?.pay[0]).toMatchObject({ amount: pounds('548.20'), isEstimate: false });
    expect(payday?.leftToSpend?.amount).toBe(pounds('373.80'));
  });

  it('marking Phone paid early moves it to today and leaves £231.00 still to pay, the same to spend', () => {
    const base = morganPlan();
    const pay = paymentOn(base, 'pay', morganPayday);
    const phone = paymentOn(base, 'phone', '2026-12-14');
    const input = morganPlan({
      changes: [
        {
          seriesId: 'pay',
          originalDate: morganPayday,
          amount: pounds('548.20'),
          isEstimate: false,
        },
      ],
      ticks: [tick(pay, '2026-12-11T07:30:00Z'), tick(phone, '2026-12-11T07:31:00Z')],
    });
    const payday = paydayOf(input);
    // Paid early, it's dated the day it was ticked (D1, D71).
    expect(payday === null ? [] : dueText(payday)).toEqual([
      '2026-12-11 Phone 18.00 paid',
      '2026-12-15 Council tax 131.00',
      '2026-12-15 Energy 72.00',
      '2026-12-17 Broadband 28.00',
    ]);
    expect(payday).toMatchObject({ dueTotal: pounds('249.00'), stillToPay: pounds('231.00') });
    expect(payday?.leftToSpend?.amount).toBe(pounds('373.80'));
  });

  it('after Update balance that evening, the pay and Phone are in the balance: the same money left', () => {
    const base = morganPlan();
    const pay = paymentOn(base, 'pay', morganPayday);
    const phone = paymentOn(base, 'phone', '2026-12-14');
    // The bank shows £94.60 + £548.20 − £18.00 = £624.80. Both were ticked
    // before the check, so they're inside it (D138).
    const input = morganPlan({
      balanceUpdates: [
        morganCheck,
        balanceUpdate('current', '624.80', '2026-12-11', '2026-12-11T18:00:00Z'),
      ],
      changes: [
        {
          seriesId: 'pay',
          originalDate: morganPayday,
          amount: pounds('548.20'),
          isEstimate: false,
        },
      ],
      ticks: [tick(pay, '2026-12-11T07:30:00Z'), tick(phone, '2026-12-11T07:31:00Z')],
    });
    const plan = workOutPlan(input);
    // Inside the check, today's pay isn't a row any more (D138).
    expect(
      accountOf(plan).rows.some(
        (row) => row.payment.seriesId === 'pay' && row.payment.originalDate === morganPayday,
      ),
    ).toBe(false);
    const payday = workOutPayday(input, plan, 'current');
    // The pay is still shown, from the schedule, as arrived.
    expect(payday).toMatchObject({ cameIn: pounds('548.20'), payTicked: true });
    // Phone is in the balance now, so only what's still to go out is listed.
    expect(payday === null ? [] : dueText(payday)).toEqual([
      '2026-12-15 Council tax 131.00',
      '2026-12-15 Energy 72.00',
      '2026-12-17 Broadband 28.00',
    ]);
    expect(payday).toMatchObject({ dueTotal: pounds('231.00'), stillToPay: pounds('231.00') });
    expect(payday?.leftToSpend?.amount).toBe(pounds('373.80'));
  });

  it('is null on any other day, in another account, or when this payday is removed', () => {
    expect(paydayOf(morganPlan({ today: '2026-12-12', to: '2027-12-12' }))).toBeNull();
    const twoAccounts = morganPlan({
      accounts: [account('current'), account('savings', { kind: 'savings' })],
      balanceUpdates: [morganCheck, balanceUpdate('savings', '0.00', '2026-12-10')],
    });
    expect(paydayOf(twoAccounts, 'savings')).toBeNull();
    expect(paydayOf(twoAccounts, 'current')).not.toBeNull();
    const removed = morganPlan({
      changes: [{ seriesId: 'pay', originalDate: morganPayday, skipped: true }],
    });
    expect(paydayOf(removed)).toBeNull();
    expect(paydayOf(morganPlan({ mainPayFamilyId: null }))).toBeNull();
  });

  it('moves with the pay: Christmas Day is a bank holiday, so payday is Thu 24 Dec', () => {
    const payday = paydayOf(morganPlan({ today: '2026-12-24', to: '2027-12-24' }));
    expect(payday).toMatchObject({
      date: '2026-12-24',
      until: '2026-12-31',
      lastDay: '2026-12-30',
      dueTotal: 0,
    });
    expect(paydayOf(morganPlan({ today: '2026-12-25', to: '2027-12-25' }))).toBeNull();
  });

  it("on Sam's payday, Fri 30 Oct, leaves out Spending money and keeps Left to spend at £45.00", () => {
    const input = samPlan({ today: '2026-10-30' });
    const plan = workOutPlan(input);
    const payday = workOutPayday(input, plan, 'current');
    expect(payday?.leftToSpend).toBe(accountOf(plan).leftToSpend);
    expect(payday?.due.some((row) => row.payment.type === 'spending-money')).toBe(false);
    // The first pay has overtime in it: £603.06 (brief 8.1, D206).
    expect(payday?.cameIn).toBe(pounds('603.06'));
    // Only Rent goes out from Fri 30 Oct to Thu 5 Nov, besides Spending money.
    expect(payday === null ? [] : dueText(payday)).toEqual(['2026-11-01 Rent 600.00']);
  });

  it('lists money set aside from the pay as due today: £52.00 of £520.00 to savings leaves £293.60', () => {
    // 10% of £520.00 is £52.00 (D64). By the evening of Thu 17 Dec the
    // balance is £94.60 + £520.00 − £52.00 − £249.00 = £313.60, the lowest
    // ahead, so Left to spend keeps back £20 and leaves £293.60.
    const setAside = morganPlan({
      accounts: [account('current'), account('savings', { kind: 'savings' })],
      balanceUpdates: [morganCheck, balanceUpdate('savings', '0.00', '2026-12-10')],
      series: morganSeries.map((one) =>
        one.id === 'pay' ? { ...one, setAside: { percent: '10', accountId: 'savings' } } : one,
      ),
    });
    const payday = paydayOf(setAside);
    expect(payday === null ? [] : dueText(payday)).toEqual([
      '2026-12-11 Pay 52.00',
      '2026-12-14 Phone 18.00',
      '2026-12-15 Council tax 131.00',
      '2026-12-15 Energy 72.00',
      '2026-12-17 Broadband 28.00',
    ]);
    expect(payday?.due[0]?.kind).toBe('set-aside');
    expect(payday).toMatchObject({
      cameIn: pounds('520.00'),
      dueTotal: pounds('301.00'),
      stillToPay: pounds('301.00'),
    });
    expect(payday?.leftToSpend?.amount).toBe(pounds('293.60'));
    // Savings gets the £52.00 but has no payday card: the pay doesn't land there.
    expect(paydayOf(setAside, 'savings')).toBeNull();

    // Marking the money set aside as moved leaves £249.00 still to pay. It
    // doesn't mark the pay as arrived, and the money left doesn't change.
    const pay = paymentOn(setAside, 'pay', morganPayday);
    const moved = paydayOf({
      ...setAside,
      ticks: [{ ...tick(pay, '2026-12-11T08:00:00Z'), setAside: true }],
    });
    expect(moved === null ? [] : dueText(moved)[0]).toBe('2026-12-11 Pay 52.00 paid');
    expect(moved).toMatchObject({
      payTicked: false,
      dueTotal: pounds('301.00'),
      stillToPay: pounds('249.00'),
    });
    expect(moved?.leftToSpend?.amount).toBe(pounds('293.60'));
  });

  it('overdrawn by £300.00 the night before: £0.00 to spend, under £20 on Tue 15 Dec', () => {
    // −£300.00 + £520.00 = £220.00 on payday, then £202.00 after Phone,
    // −£1.00 after Council tax and Energy, −£29.00 after Broadband on Thu 17 Dec.
    const input = morganPlan({
      balanceUpdates: [balanceUpdate('current', '-300.00', '2026-12-10', '2026-12-10T19:00:00Z')],
    });
    const plan = workOutPlan(input);
    expect(daysText(plan, 'current', '2026-12-11', '2026-12-18')).toEqual([
      ['2026-12-11', '220.00'],
      ['2026-12-12', '220.00'],
      ['2026-12-13', '220.00'],
      ['2026-12-14', '202.00'],
      ['2026-12-15', '-1.00'],
      ['2026-12-16', '-1.00'],
      ['2026-12-17', '-29.00'],
      ['2026-12-18', '491.00'],
    ]);
    const payday = workOutPayday(input, plan, 'current');
    expect(payday).toMatchObject({
      cameIn: pounds('520.00'),
      dueTotal: pounds('249.00'),
      stillToPay: pounds('249.00'),
    });
    expect(payday?.leftToSpend).toMatchObject({
      basis: 'after-due',
      amount: 0,
      lowest: { date: '2026-12-17', balance: pounds('-29.00') },
      underEvenSpendingNothing: '2026-12-15',
    });
  });

  it('counts only the main pay as what came in: tips the same day add to Left to spend, not the card', () => {
    const tips: Series = {
      id: 'tips',
      familyId: 'tips',
      familyCreatedAt: '2026-12-10T19:00:00Z',
      accountId: 'current',
      name: 'Tips',
      direction: 'in',
      amount: pounds('40.00'),
      start: '2026-12-11',
      schedule: { kind: 'weekly', every: 1 },
      end: { kind: 'never' },
      holidayRule: 'keep',
      type: 'other',
      isEstimate: true,
    };
    const payday = paydayOf(morganPlan({ series: [...morganSeries, tips] }));
    expect(payday?.pay.map((one) => one.name)).toEqual(['Pay']);
    expect(payday).toMatchObject({ cameIn: pounds('520.00'), dueTotal: pounds('249.00') });
    // £94.60 + £520.00 + £40.00 − £249.00 = £405.60 on Thu 17 Dec, less £20.
    expect(payday?.leftToSpend?.amount).toBe(pounds('385.60'));

    // A second income on a day that isn't the main payday makes no card.
    const saturdays = { ...tips, start: '2026-12-12' };
    expect(
      paydayOf(
        morganPlan({ series: [...morganSeries, saturdays], today: '2026-12-12', to: '2027-12-12' }),
      ),
    ).toBeNull();
  });

  it('refuses a plan that stops before the day before the next payday', () => {
    const input = morganPlan({ to: '2026-12-12' });
    expect(() => workOutPayday(input, workOutPlan(input), 'current')).toThrow(/next main payday/);
  });
});
