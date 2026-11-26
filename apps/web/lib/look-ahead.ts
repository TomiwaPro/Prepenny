// How far ahead each screen looks, and the plan's settings (D155, D167,
// D178). In a file of their own, without the code that works a plan out,
// so the parts of the app that only need these don't bring the whole engine
// with them: Home's first visit downloaded it for the sync code's sake
// (step 4p, D720). lib/plan-input.ts gives them too.

import {
  addMonths,
  formatDate,
  LAST_YEAR,
  type PlanRecords,
  type PlanSettings,
  parseDate,
  partsOfDay,
} from '@prepenny/engine';

/** How far ahead Home looks: 12 months, so a yearly bill is never missed (D178). */
export const HOME_MONTHS_AHEAD = 12;

/** How many months the Plan screen shows at first (brief 4.8). */
export const PLAN_MONTHS_AHEAD = 3;

/** The most the Plan screen shows, with "Show another month" (brief 4.8). */
export const PLAN_MONTHS_MOST = 24;

/** The same date some months after today, or that month's last day when it's shorter (D167, D178). */
export function planLookAhead(today: string, months: number): string {
  const day = parseDate(today, 'today');
  if (partsOfDay(day).year + Math.ceil(months / 12) > LAST_YEAR) {
    return `${LAST_YEAR}-12-31`;
  }
  return formatDate(addMonths(day, months));
}

const NO_SETTINGS: PlanSettings = { nation: 'england-and-wales', mainPayFamilyId: null };

export function settingsOf(records: PlanRecords): PlanSettings {
  return records.settings ?? NO_SETTINGS;
}
