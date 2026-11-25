// The figures behind Home's three charts (step 4n-2, D626): the balance over
// the coming weeks, where this pay goes and the next 6 months in against out.
// Each is read straight off the plan Home already works out (workOutHome), so
// a chart can never disagree with the figures above it: the balance chart's
// lowest point is the lowest point ahead, "Where this pay goes" adds up to
// "This pay has to cover", and each month is the month Coming up shows. Runs
// in the background worker. Figures and dates only; words come from the
// strings file.

import {
  type AccountPlan,
  addDays,
  type BalanceStatus,
  formatDate,
  groupIntoPeriods,
  type PaymentType,
  type Pence,
  type Plan,
  type PlanPeriod,
  parseDate,
} from '@prepenny/engine';

/** How far the balance chart looks: 8 weeks from today, today included (D693). */
export const BALANCE_CHART_DAYS = 56;

/** How many calendar months the in-and-out chart shows: this one from today, and 5 more (D693). */
export const MONTHS_CHART_COUNT = 6;

/** One day's end balance, as Coming up's rows leave it (brief 5.5). */
export interface BalancePoint {
  readonly date: string;
  readonly balance: Pence;
}

/** "Your balance, next 8 weeks". */
export interface BalanceChart {
  readonly from: string;
  /** 8 weeks on, or the lowest point ahead's day when that's later, so it's always on the chart. */
  readonly to: string;
  /** Every day's end balance from today to `to`, in order. */
  readonly points: readonly BalancePoint[];
  /** "Warn me when it goes under": the account's warning level. */
  readonly warningLevel: Pence;
  /** Under this is Short: £0.00, or minus the overdraft limit. */
  readonly floor: Pence;
  /** Home's lowest point ahead, the same day and figure (brief 5.5). */
  readonly lowest: {
    readonly date: string;
    readonly balance: Pence;
    readonly status: BalanceStatus;
  };
}

/** One kind of payment going out in this pay, added up. */
export interface PayPart {
  readonly type: PaymentType;
  readonly amount: Pence;
}

/** "Where this pay goes": this pay period's money out by type, then what's left at the end. */
export interface PayChart {
  /** By pay period, or by calendar month when there's no main pay (D84). */
  readonly by: 'pay' | 'months';
  /** The period's last day: "Going out by Thu 29 Oct". */
  readonly to: string;
  /** Biggest first; on a tie, in the order of the type list. Adds up to `goingOut`. */
  readonly parts: readonly PayPart[];
  readonly goingOut: Pence;
  /** "Left at the end": the balance at the end of the period. */
  readonly leftAtEnd: Pence;
  /** Under this is Short: £0.00, or minus the overdraft limit (brief 5.5). */
  readonly floor: Pence;
}

/** One calendar month's money in and out of the account, from today. */
export interface MonthBar {
  /** The month's first day, "YYYY-MM-01". */
  readonly month: string;
  /** The part counted: from today in this month, otherwise the whole month. */
  readonly from: string;
  readonly to: string;
  /** "Came in", as Coming up's month says it: transfers in included (D84). */
  readonly in: Pence;
  /** Everything going out of the account in the month, transfers out included. */
  readonly out: Pence;
}

export interface HomeCharts {
  readonly balance: BalanceChart;
  /** Null when the plan has no period with anything in it. */
  readonly pay: PayChart | null;
  readonly months: readonly MonthBar[];
}

const TYPE_ORDER: readonly PaymentType[] = [
  'rent',
  'bills',
  'debt',
  'spending-money',
  'savings',
  'other',
  'pay',
  'benefits',
];

function later(a: string, b: string): string {
  return a > b ? a : b;
}

function earlier(a: string, b: string): string {
  return a < b ? a : b;
}

/** Every day's end balance from today to the chart's last day (brief 5.5). */
export function balanceChartOf(plan: Plan, account: AccountPlan): BalanceChart {
  const lowest = account.lowestPoint;
  const eightWeeks = formatDate(addDays(parseDate(plan.today), BALANCE_CHART_DAYS - 1));
  const to = earlier(later(eightWeeks, lowest.date), plan.to);
  return {
    from: plan.today,
    to,
    points: account.days
      .filter((day) => day.date >= plan.today && day.date <= to)
      .map((day) => ({ date: day.date, balance: day.balance })),
    warningLevel: account.account.warningLevel,
    floor: account.floor === 0 ? 0 : account.floor,
    lowest: { date: lowest.date, balance: lowest.balance, status: lowest.status },
  };
}

/** A period's money going out, added up by type, biggest first. */
export function partsOf(period: PlanPeriod): { parts: PayPart[]; goingOut: Pence } {
  const byType = new Map<PaymentType, Pence>();
  let goingOut = 0;
  for (const row of period.rows) {
    if (row.change >= 0) continue;
    goingOut -= row.change;
    byType.set(row.payment.type, (byType.get(row.payment.type) ?? 0) - row.change);
  }
  const parts = TYPE_ORDER.flatMap((type) => {
    const amount = byType.get(type);
    return amount === undefined ? [] : [{ type, amount }];
  });
  // A stable sort keeps the type list's order on a tie.
  parts.sort((a, b) => b.amount - a.amount);
  return { parts, goingOut };
}

/**
 * This pay period's money going out, as "This pay has to cover" counts it:
 * the first pay period from today (D84). With no main pay, or once it has
 * stopped, this calendar month instead.
 */
export function payChartOf(plan: Plan, accountId: string): PayChart | null {
  const byPay = plan.mainPay !== 'none' && !plan.mainPayEnded;
  const periods = groupIntoPeriods(plan, byPay ? 'pay' : 'months');
  const first = periods.accounts.find((one) => one.accountId === accountId)?.periods[0];
  const account = plan.accounts.find((one) => one.account.id === accountId);
  if (first === undefined || account === undefined) return null;
  const { parts, goingOut } = partsOf(first);
  return {
    by: periods.by,
    to: first.to,
    parts,
    goingOut,
    leftAtEnd: first.leftAtEnd,
    floor: account.floor === 0 ? 0 : account.floor,
  };
}

/** This month from today and the 5 after it: what came in and what went out, as Coming up's months have them. */
export function monthsChartOf(plan: Plan, accountId: string): MonthBar[] {
  const periods = groupIntoPeriods(plan, 'months');
  const mine = periods.accounts.find((one) => one.accountId === accountId)?.periods ?? [];
  return mine.slice(0, MONTHS_CHART_COUNT).map((period) => ({
    month: period.start,
    from: period.from,
    to: period.to,
    in: period.cameIn,
    out: partsOf(period).goingOut,
  }));
}

/** All three, for Home's account. */
export function homeChartsOf(plan: Plan, account: AccountPlan): HomeCharts {
  const id = account.account.id;
  return {
    balance: balanceChartOf(plan, account),
    pay: payChartOf(plan, id),
    months: monthsChartOf(plan, id),
  };
}
