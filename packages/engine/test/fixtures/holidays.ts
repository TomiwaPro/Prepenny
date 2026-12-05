// The official GOV.UK bank holiday list, as downloaded into packages/engine/data
// by .github/workflows/bank-holidays.yml, and a calendar for each nation.

import list from '../../data/bank-holidays.json' with { type: 'json' };
import source from '../../data/bank-holidays.source.json' with { type: 'json' };
import { bankHolidayCalendar, type Nation, parseBankHolidayList } from '../../src/index.ts';

export const officialJson: unknown = list;
export const officialSource = source;
export const official = parseBankHolidayList(list);

/**
 * The years the built-in list covers in full (D76), from the list itself, so
 * the tests hold whenever GOV.UK's list is downloaded again (D780).
 */
export const COVERED_YEARS: readonly number[] = [
  ...official.nations['england-and-wales'].coveredYears,
].sort((a, b) => a - b);
/** The first year after the built-in list, which the rules give (D74). */
export const YEAR_AFTER_LIST = (COVERED_YEARS.at(-1) ?? 0) + 1;

export const englandAndWales = bankHolidayCalendar('england-and-wales', official);
export const scotland = bankHolidayCalendar('scotland', official);
export const northernIreland = bankHolidayCalendar('northern-ireland', official);

export function calendarFor(nation: Nation) {
  return bankHolidayCalendar(nation, official);
}

/** No bank holidays at all: only weekends are non-working days. */
export const noBankHolidays = { isBankHoliday: () => false };
