// What More, Your pay shows (step 5b-2): each income in the plan with its
// next payday, which is the main pay, and the paydays a pattern or money set
// aside would start from. Worked out from the stored records with the
// engine's own schedule, so it agrees with every other screen.

import {
  addDays,
  formatDate,
  type Payment,
  type PlanRecords,
  parseDate,
  type Series,
  type SetAside,
  workOutPayments,
} from '@prepenny/engine';
import { holidaysOf } from './holidays.ts';
import { settingsOf } from './look-ahead.ts';

/** How far ahead to look for paydays: a little over a year. */
const LOOK_AHEAD_DAYS = 400;

/** One income: a family of series coming in, as it is from its next payday. */
export interface IncomeView {
  readonly familyId: string;
  /** The series its next payday is in: changes from that payday on start here. */
  readonly series: Series;
  readonly name: string;
  /** The next payday's amount, as the plan has it. */
  readonly amount: number;
  readonly isEstimate: boolean;
  readonly isMain: boolean;
  /** Its paydays from the next one on, not ticked and not removed. */
  readonly paydays: readonly Payment[];
  readonly hasPattern: boolean;
  readonly setAside: SetAside | null;
}

function paymentsOf(records: PlanRecords, familyId: string, today: string): Payment[] {
  const ticks = records.ticks ?? [];
  return workOutPayments({
    series: records.series.filter((one) => one.familyId === familyId),
    changes: records.changes ?? [],
    payAdjustments: records.payAdjustments ?? [],
    holidays: holidaysOf(records),
    from: today,
    to: formatDate(addDays(parseDate(today, 'today'), LOOK_AHEAD_DAYS)),
  }).filter(
    (one) =>
      !one.skipped &&
      one.date >= today &&
      !ticks.some(
        (tick) =>
          tick.seriesId === one.seriesId &&
          tick.originalDate === one.originalDate &&
          tick.setAside !== true,
      ),
  );
}

/** Every income with a payday still to come, the main pay first. */
export function incomesOf(records: PlanRecords, today: string): IncomeView[] {
  const main = settingsOf(records).mainPayFamilyId;
  const families = [
    ...new Set(
      records.series
        .filter(
          (one) =>
            one.direction === 'in' &&
            one.mirrorOf === undefined &&
            (one.type === 'pay' || one.type === 'benefits' || one.type === 'other'),
        )
        .map((one) => one.familyId),
    ),
  ];
  const incomes: IncomeView[] = [];
  for (const familyId of families) {
    const paydays = paymentsOf(records, familyId, today);
    const next = paydays[0];
    if (next === undefined) continue;
    const series = records.series.find((one) => one.id === next.seriesId);
    if (series === undefined) continue;
    incomes.push({
      familyId,
      series,
      name: next.name,
      amount: next.amount,
      isEstimate: next.isEstimate,
      isMain: familyId === main,
      paydays,
      hasPattern: (series.amountCycle?.length ?? 0) > 1,
      setAside: series.setAside ?? null,
    });
  }
  return incomes.sort((a, b) => Number(b.isMain) - Number(a.isMain));
}
