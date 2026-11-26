// The engine's part of the speed check (brief 5.8, step 4p): brief 5.8's
// 24 months of 100 payments, worked out in the app's own background worker,
// as the app works out every plan. Warmed up first, then timed run by run.
// The plan is the engine's own made-up one (speedCheckPlan), never anyone's.

import { speedCheckPlan, workOutPlan } from '@prepenny/engine';
import { englandAndWales } from './holidays.ts';

/** How the engine's part of the speed check went. */
export interface EngineTimes {
  /** Each timed run, in milliseconds. */
  readonly times: readonly number[];
  /** How many rows the plan has: about 10,500, so the work was done. */
  readonly rows: number;
}

/** Times the speed check's plan: `warmUp` runs first, then `runs` timed ones. */
export function timeTheEngine(runs: number, warmUp: number): EngineTimes {
  const input = speedCheckPlan(englandAndWales());
  let rows = 0;
  for (let run = 0; run < warmUp; run += 1) workOutPlan(input);
  const times: number[] = [];
  for (let run = 0; run < runs; run += 1) {
    const started = performance.now();
    const plan = workOutPlan(input);
    times.push(performance.now() - started);
    rows = plan.accounts.reduce((sum, account) => sum + account.rows.length, 0);
  }
  return { times, rows };
}
