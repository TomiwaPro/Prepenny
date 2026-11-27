// The stored records as the engine wants them: the plan's settings turned
// into the main pay and the bank holidays (D155), and how far ahead to look.
// Used by Home, the Plan screen and every edit, so they all work the plan out
// the same way.

import { type EditInput, type Plan, type PlanRecords, workOutPlan } from '@prepenny/engine';
import { holidaysOf } from './holidays.ts';
import { settingsOf } from './look-ahead.ts';

// How far ahead to look, and the settings, are in lib/look-ahead.ts (step 4p, D720).
export {
  HOME_MONTHS_AHEAD,
  PLAN_MONTHS_AHEAD,
  PLAN_MONTHS_MOST,
  planLookAhead,
  settingsOf,
} from './look-ahead.ts';

/** The plan worked out from today to `to`. */
export function workOutPlanTo(records: PlanRecords, today: string, to: string): Plan {
  const settings = settingsOf(records);
  return workOutPlan({
    ...records,
    mainPayFamilyId: settings.mainPayFamilyId,
    holidays: holidaysOf(records),
    today,
    to,
  });
}

/** What an edit needs: the records, the main pay, the bank holidays and today (D87, D155). */
export function editInputOf(records: PlanRecords, today: string): EditInput {
  const settings = settingsOf(records);
  return {
    ...records,
    mainPayFamilyId: settings.mainPayFamilyId,
    holidays: holidaysOf(records),
    today,
  };
}
