// Step 4n-2 (D626, D693, D696, D697): every chart's figures are the engine's
// own. Each is checked against the engine's plan, days, periods and debt
// rows directly, and against figures the rest of the app shows, so a chart
// can never disagree with them. Sam's figures come from brief 8.3.

import {
  fromOtherCurrency,
  groupIntoPeriods,
  type PlanRecords,
  parsePounds as pounds,
  type Series,
  workOutDebts,
} from '@prepenny/engine';
import { describe, expect, it } from 'vitest';
import { examplePlan } from '../../data/example-plan.ts';
import { shortThreeRunning, TIGHT_TODAY } from '../../e2e/money-tight-plans.ts';
import {
  amountScale,
  daysBetween,
  stepArea,
  stepLine,
  VIEW,
  xOfDay,
  yOf,
} from '../../lib/chart-scale.ts';
import { monthsSummary } from '../../lib/chart-words.ts';
import { workOutDebtsView } from '../../lib/debts-view.ts';
import { holidaysOf } from '../../lib/holidays.ts';
import { homeAccountId, workOutHome, workOutHomePlan } from '../../lib/home.ts';
import { BALANCE_CHART_DAYS, MONTHS_CHART_COUNT } from '../../lib/home-charts.ts';
import { workOutPlanView } from '../../lib/plan-view.ts';
import { owedWhy } from '../../lib/why.ts';
import { strings } from '../../strings/en-GB.ts';

const TODAY = '2026-10-25';

function homeAccountOf(records: PlanRecords, today: string) {
  const plan = workOutHomePlan(records, today);
  const account = plan.accounts.find((one) => one.account.id === homeAccountId(records));
  if (account === undefined) throw new Error('No home account.');
  return { plan, account };
}

describe('Your balance, next 8 weeks', () => {
  const home = workOutHome(examplePlan, TODAY);
  const chart = home.charts.balance;
  const { account } = homeAccountOf(examplePlan, TODAY);

  it('is every day from today for 8 weeks, each the engine end-of-day balance', () => {
    expect(chart.from).toBe(TODAY);
    expect(chart.to).toBe('2026-12-19');
    expect(chart.points).toHaveLength(BALANCE_CHART_DAYS);
    for (const point of chart.points) {
      const engine = account.days.find((day) => day.date === point.date);
      expect(point.balance).toBe(engine?.balance);
    }
  });

  it("starts at Home's About now, and marks Home's lowest point ahead", () => {
    expect(chart.points[0]?.balance).toBe(home.account.now);
    expect(chart.points[0]?.balance).toBe(pounds('237.54'));
    expect(chart.lowest).toEqual({ date: '2026-11-01', balance: pounds('4.53'), status: 'tight' });
    expect(chart.lowest.date).toBe(home.lowest.date);
    expect(chart.lowest.balance).toBe(home.lowest.balance);
    // No day on the chart ends lower than the lowest point it marks.
    expect(Math.min(...chart.points.map((one) => one.balance))).toBe(chart.lowest.balance);
  });

  it('marks the warning level and floor the engine uses for Tight and Short', () => {
    expect(chart.warningLevel).toBe(pounds('20.00'));
    expect(chart.warningLevel).toBe(home.account.warningLevel);
    expect(chart.floor).toBe(0);
    expect(chart.floor).toBe(home.lowest.floor);
  });

  it('goes as far as the lowest point when that is later than 8 weeks', () => {
    // A one-off bill of £5,000.00 in March makes the lowest point later.
    const bill: Series = {
      id: 'car',
      familyId: 'car',
      familyCreatedAt: '2026-10-25T09:00:00Z',
      accountId: 'current',
      holidayRule: 'keep',
      isEstimate: false,
      end: { kind: 'never' },
      type: 'bills',
      name: 'Car',
      direction: 'out',
      amount: pounds('5000.00'),
      start: '2027-03-20',
      schedule: { kind: 'once' },
    };
    const records = { ...examplePlan, series: [...examplePlan.series, bill] };
    const later = workOutHome(records, TODAY);
    // After the bill, then April's rent, on Thu 1 Apr 2027.
    expect(later.lowest.date).toBe('2027-04-01');
    expect(later.charts.balance.to).toBe(later.lowest.date);
    expect(later.charts.balance.lowest.date).toBe(later.lowest.date);
    expect(later.charts.balance.lowest.balance).toBe(later.lowest.balance);
    expect(later.charts.balance.points.at(-1)?.date).toBe(later.lowest.date);
  });

  it('marks Short below the floor, as the lowest point says', () => {
    const short = workOutHome(shortThreeRunning, TIGHT_TODAY);
    expect(short.charts.balance.lowest.status).toBe('short');
    expect(short.charts.balance.lowest.balance).toBe(short.lowest.balance);
    expect(short.charts.balance.lowest.balance).toBeLessThan(short.charts.balance.floor);
  });
});

describe('Where this pay goes', () => {
  const home = workOutHome(examplePlan, TODAY);
  const chart = home.charts.pay;

  it('adds up exactly to "This pay has to cover", by type, biggest first', () => {
    expect(chart).not.toBeNull();
    if (chart === null || home.cover === null) return;
    expect(chart.by).toBe('pay');
    expect(chart.to).toBe(home.cover.by);
    expect(chart.goingOut).toBe(home.cover.goingOut);
    expect(chart.goingOut).toBe(pounds('721.07'));
    expect(chart.parts).toEqual([
      { type: 'debt', amount: pounds('591.07') },
      { type: 'other', amount: pounds('100.00') },
      { type: 'spending-money', amount: pounds('30.00') },
    ]);
    expect(chart.parts.reduce((sum, one) => sum + one.amount, 0)).toBe(chart.goingOut);
  });

  it("ends with Coming up's Left at the end of this pay", () => {
    const view = workOutPlanView(examplePlan, TODAY, { grouping: 'pay', months: 3 });
    const first = view.accounts.find((one) => one.id === view.firstAccountId)?.periods[0];
    expect(chart?.leftAtEnd).toBe(first?.leftAtEnd);
    expect(chart?.leftAtEnd).toBe(pounds('46.47'));
  });

  it('is this month with no main pay (D84)', () => {
    const records = {
      ...examplePlan,
      settings: { nation: 'england-and-wales' as const, mainPayFamilyId: null },
    };
    const none = workOutHome(records, TODAY);
    expect(none.charts.pay?.by).toBe('months');
    expect(none.charts.pay?.to).toBe('2026-10-31');
  });
});

describe('Next 6 months, in and out', () => {
  const home = workOutHome(examplePlan, TODAY);
  const months = home.charts.months;
  const { plan, account } = homeAccountOf(examplePlan, TODAY);

  it("is this month from today and the 5 after it, each as Coming up's months count it", () => {
    expect(months).toHaveLength(MONTHS_CHART_COUNT);
    expect(months.map((one) => one.month)).toEqual([
      '2026-10-01',
      '2026-11-01',
      '2026-12-01',
      '2027-01-01',
      '2027-02-01',
      '2027-03-01',
    ]);
    expect(months[0]?.from).toBe(TODAY);
    const periods = groupIntoPeriods(plan, 'months').accounts.find(
      (one) => one.accountId === account.account.id,
    )?.periods;
    months.forEach((one, index) => {
      const period = periods?.[index];
      expect(one.in).toBe(period?.cameIn);
      const out = (period?.rows ?? [])
        .filter((row) => row.change < 0)
        .reduce((sum, row) => sum - row.change, 0);
      expect(one.out).toBe(out);
    });
  });

  it("takes Sam's account from £267.54 to brief 8.3's end of each month", () => {
    const ends = [
      pounds('604.53'),
      pounds('732.91'),
      pounds('1024.60'),
      pounds('2235.89'),
      pounds('3304.87'),
    ];
    let balance = pounds('267.54');
    months.slice(0, 5).forEach((one, index) => {
      balance += one.in - one.out;
      expect(balance).toBe(ends[index]);
    });
  });
});

describe('The debt-free chart', () => {
  const view = workOutDebtsView(examplePlan, TODAY);
  const chart = view.freeChart;

  it("starts at Owed now and reaches £0.00 on the last debt's Paid off on day", () => {
    expect(chart).not.toBeNull();
    if (chart === null) return;
    expect(chart.points[0]).toEqual({ date: TODAY, owed: view.owedNow });
    expect(chart.points[0]?.owed).toBe(pounds('3214.86'));
    expect(chart.debtFreeOn).toBe('2028-03-15');
    expect(chart.stillOwed).toBeNull();
    const last = chart.points.at(-1);
    expect(last).toEqual({ date: '2028-03-15', owed: 0 });
    expect(chart.isEstimate).toBe(true);
  });

  it("marks each debt on its own Paid off on day, brief 8.3's for Sam", () => {
    expect(chart?.paidOff.map((one) => [one.date, one.name])).toEqual([
      ['2026-10-29', 'Pay-later card'],
      ['2026-12-06', 'Pay in 3'],
      ['2027-01-01', 'Family loan'],
      ['2027-02-20', 'Laptop loan'],
      ['2027-08-23', 'Sofa finance'],
      ['2028-03-15', 'Credit card'],
    ]);
    for (const one of chart?.paidOff ?? []) {
      expect(view.debts.find((debt) => debt.name === one.name)?.paidOffOn).toBe(one.date);
    }
  });

  it("owes, each day, what's left on every debt in pounds, as the engine's rows say", () => {
    const debts = workOutDebts({
      ...examplePlan,
      debts: examplePlan.debts ?? [],
      holidays: holidaysOf(examplePlan),
      today: TODAY,
      to: view.to,
    });
    expect(chart?.points.every((one) => one.date <= (chart.debtFreeOn ?? chart.to))).toBe(true);
    for (const point of chart?.points.slice(1) ?? []) {
      let owed = 0;
      for (const debt of debts.debts) {
        const rows = debt.rows.filter((row) => row.date >= TODAY && row.date <= point.date);
        const left = rows.at(-1)?.leftAfter ?? debt.leftNow;
        // In pounds, each debt in another currency at its own rate, as Owed now (D99).
        owed += debt.debt.rate === undefined ? left : fromOtherCurrency(left, debt.debt.rate);
      }
      expect(point.owed).toBe(owed);
    }
  });

  it('says what is still owed when a debt is not paid off in 24 months', () => {
    const slow: PlanRecords = {
      ...examplePlan,
      series: examplePlan.series.filter((one) => one.debtId !== 'credit-card'),
    };
    const still = workOutDebtsView(slow, TODAY).freeChart;
    expect(still?.debtFreeOn).toBeNull();
    expect(still?.stillOwed).toBe(still?.points.at(-1)?.owed);
    expect(still?.stillOwed).toBeGreaterThan(0);
  });

  it('is left out with no debt still owed', () => {
    expect(workOutDebtsView({ ...examplePlan, debts: [] }, TODAY).freeChart).toBeNull();
  });
});

describe('Where the charts put things', () => {
  it('lines across at round amounts from below the lowest to above the highest, always with £0', () => {
    const scale = amountScale([pounds('4.53'), pounds('1014.31'), pounds('20.00')]);
    expect(scale.ticks).toEqual([0, 50_000, 100_000, 150_000]);
    expect(scale.low).toBe(0);
    expect(scale.high).toBe(150_000);
    const below = amountScale([pounds('-300.00'), pounds('400.00')]);
    expect(below.ticks[0]).toBeLessThanOrEqual(pounds('-300.00'));
    expect(below.ticks).toContain(0);
    expect(below.ticks.at(-1)).toBeGreaterThanOrEqual(pounds('400.00'));
    for (const tick of below.ticks) expect(Math.abs(tick % 100)).toBe(0);
  });

  it('puts the highest line at the top and the lowest at the bottom', () => {
    const scale = amountScale([0, pounds('1000.00')]);
    expect(yOf(scale, scale.high)).toBe(0);
    expect(yOf(scale, scale.low)).toBe(VIEW);
  });

  it('gives each day of the chart the same width, from the left', () => {
    expect(daysBetween('2026-10-25', '2026-11-01')).toBe(7);
    expect(xOfDay('2026-10-25', '2026-10-28', '2026-10-25')).toBe(0);
    expect(xOfDay('2026-10-25', '2026-10-28', '2026-10-27')).toBe(VIEW / 2);
  });

  it('draws a balance flat through each day and straight up or down to the next', () => {
    const scale = amountScale([0, 1000]);
    const line = stepLine(
      [
        { date: '2026-10-25', value: 1000 },
        { date: '2026-10-26', value: 1000 },
        { date: '2026-10-27', value: 0 },
      ],
      '2026-10-25',
      '2026-10-28',
      scale,
    );
    // The same figure two days running draws no step.
    expect(line).toBe(`M0 ${yOf(scale, 1000).toFixed(1)}H500.0V${VIEW.toFixed(1)}H${VIEW}`);
    expect(stepArea(line)).toBe(`${line}V${VIEW}H0Z`);
    expect(stepLine([], '2026-10-25', '2026-10-28', scale)).toBe('');
  });
});

describe('Found by the outside review (D702)', () => {
  it('the debt-free chart takes off payments from before today not ticked yet, today', () => {
    // Sam's example opened on Sun 20 Dec with nothing ticked since Sun 25 Oct.
    const view = workOutDebtsView(examplePlan, '2026-12-20');
    const chart = view.freeChart;
    expect(chart).not.toBeNull();
    if (chart === null) return;
    expect(chart.points[0]).toEqual({ date: '2026-12-20', owed: view.owedNow });
    expect(chart.points.every((one) => one.date >= '2026-12-20')).toBe(true);
    expect(chart.paidOff.every((one) => one.date >= '2026-12-20')).toBe(true);
    expect(chart.points.at(-1)).toEqual({ date: chart.debtFreeOn, owed: 0 });
    // Every dot is inside the chart, from its left edge.
    for (const one of chart.paidOff) {
      expect(xOfDay(chart.from, chart.to, one.date)).toBeGreaterThanOrEqual(0);
      expect(xOfDay(chart.from, chart.to, one.date)).toBeLessThanOrEqual(VIEW);
    }
  });

  it('"Short at the end" is under the floor, minus an overdraft limit, not under £0.00', () => {
    const records: PlanRecords = {
      ...examplePlan,
      accounts: examplePlan.accounts.map((one) =>
        one.id === 'current' ? { ...one, overdraftLimit: pounds('1000.00') } : one,
      ),
    };
    const home = workOutHome(records, TODAY);
    expect(home.charts.pay?.floor).toBe(pounds('-1000.00'));
    expect(home.charts.pay?.floor).toBe(home.lowest.floor);
    expect(workOutHome(examplePlan, TODAY).charts.pay?.floor).toBe(0);
  });

  it("the months' words never say more goes out for a month where they're the same", () => {
    const m = strings.charts.months;
    const month = (into: number, out: number) => ({
      month: '2026-11-01',
      from: '2026-11-01',
      to: '2026-11-30',
      in: into,
      out,
    });
    expect(monthsSummary([month(0, 0), month(0, 0)])).toBe(m.nothing);
    expect(monthsSummary([month(500, 500), month(200, 200)])).toBe(m.sameEvery);
    expect(monthsSummary([month(600, 500), month(700, 100)])).toBe(m.moreInEvery);
    expect(monthsSummary([month(400, 500), month(100, 700)])).toBe(m.moreOutEvery);
    expect(monthsSummary([month(600, 500), month(500, 500)])).toBe(m.moreInSome(1, 2));
    expect(monthsSummary([month(400, 500), month(500, 500)])).toBe(m.moreOutSome(1, 2));
    expect(monthsSummary(workOutHome(examplePlan, TODAY).charts.months)).toBe(m.moreInEvery);
  });

  it("Owed now's sheet counts only debts still owed, and speaks of the chart only when there is one", () => {
    const view = workOutDebtsView(examplePlan, TODAY);
    expect(owedWhy(view).lines[0]).toBe(strings.why.owed.count(6));
    expect(owedWhy(view).lines).toContain(strings.why.owed.chart);
    const paid = {
      ...view,
      debts: view.debts.map((one) => ({ ...one, paidOffNow: true })),
      freeChart: null,
    };
    expect(owedWhy(paid).lines[0]).toBe(strings.why.owed.count(0));
    expect(owedWhy(paid).lines).not.toContain(strings.why.owed.chart);
  });
});
