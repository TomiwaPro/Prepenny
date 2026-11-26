// The background worker that runs the engine (ARCHITECTURE.md 2.8 point 7),
// so working out the plan never makes the screen stutter on a cheap phone.

import { EngineInputError } from '@prepenny/engine';
import { workOutActionsView } from '../lib/actions-view.ts';
import { workOutBankShows } from '../lib/bank-shows.ts';
import { replacedFacts, settleChange } from '../lib/clash.ts';
import { compareWaysToPay, workOutDebtsView } from '../lib/debts-view.ts';
import { runEdit, runEdits } from '../lib/edit.ts';
import { workOutHome } from '../lib/home.ts';
import { previewJobChange, workOutJobView } from '../lib/job-view.ts';
import { workOutAccountsView, workOutBudgetsView, workOutGoalsView } from '../lib/money-views.ts';
import { previewPayChange } from '../lib/pay-preview.ts';
import { workOutPayView } from '../lib/pay-view.ts';
import { preparePicture } from '../lib/picture.ts';
import { workOutPlanView } from '../lib/plan-view.ts';
import { workOutSetupView } from '../lib/setup-view.ts';
import { timeTheEngine } from '../lib/speed-engine.ts';
import { syncRecords, syncWrites } from '../lib/sync-work.ts';
import { workOutWhatIfView } from '../lib/what-if-view.ts';
import type { Answers, Ask, WorkRequest, WorkResponse } from './messages.ts';

interface WorkerScope {
  addEventListener(type: 'message', listener: (event: MessageEvent<WorkRequest>) => void): void;
  postMessage(message: WorkResponse, transfer?: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;

/**
 * How many times slower to work, in the end-to-end tests only (step 4p,
 * D718): 1 everywhere else. Chrome slows the page's own work as a slower
 * phone's would, but can't slow a worker. So, told by a page the tests
 * drive (D201), the worker stays busy after each answer for as long again
 * as the slower phone would have taken, before sending it.
 */
let slower = 1;

function answer(ask: Exclude<Ask, { kind: 'picture' }>): Answers[Ask['kind']] {
  switch (ask.kind) {
    case 'home':
      return workOutHome(ask.records, ask.today);
    case 'plan':
      return workOutPlanView(ask.records, ask.today, ask.options);
    case 'edit':
      return runEdit(ask.records, ask.today, ask.command, ask.numbers);
    case 'actions':
      return workOutActionsView(ask.records, ask.today);
    case 'bank-shows':
      return workOutBankShows(ask.records, ask.today, ask.updateId, ask.leaveOut);
    case 'pay-preview':
      return previewPayChange(ask.records, ask.today, ask.command);
    case 'edits':
      return runEdits(ask.records, ask.today, ask.commands, ask.madeOn);
    case 'setup':
      return workOutSetupView(ask.records, ask.today);
    case 'debts':
      return workOutDebtsView(ask.records, ask.today);
    case 'budgets':
      return workOutBudgetsView(ask.records, ask.today);
    case 'goals':
      return workOutGoalsView(ask.records, ask.today);
    case 'accounts':
      return workOutAccountsView(ask.records, ask.today);
    case 'compare':
      return compareWaysToPay(ask.records, ask.today, ask.compare);
    case 'pay':
      return workOutPayView(ask.records, ask.today);
    case 'job':
      return workOutJobView(ask.records, ask.today);
    case 'job-preview':
      return previewJobChange(ask.records, ask.today, ask.profileId, ask.commands);
    case 'sync-writes':
      return syncWrites(ask);
    case 'sync-records':
      return syncRecords(ask.rows, ask.unsent, ask.personId);
    case 'settle':
      return settleChange(ask);
    case 'clash-facts':
      return replacedFacts(ask);
    case 'what-if':
      return workOutWhatIfView(ask.records, ask.today, ask.practice);
    case 'speed-engine': {
      // Each run timed as the slower phone would take it, in the speed tests
      // only (D718); 1 everywhere else, so a real phone's times are its own.
      const timed = timeTheEngine(ask.runs, ask.warmUp);
      return { ...timed, times: timed.times.map((time) => time * slower) };
    }
    default:
      throw new EngineInputError('bad-request', 'The worker was asked something it does not know.');
  }
}

function asSlowAsThePhone(started: number) {
  if (slower <= 1) return;
  const until = performance.now() + (performance.now() - started) * (slower - 1);
  while (performance.now() < until) {
    // Busy, as a slower phone's processor would still be.
  }
}

scope.addEventListener('message', (event) => {
  const request = event.data;
  if (request.kind === 'slower') {
    if (Number.isFinite(request.times) && request.times >= 1 && request.times <= 20)
      slower = request.times;
    return;
  }
  const started = performance.now();
  if (request.kind === 'picture') {
    // A picture is drawn and saved here, off the screen, so it never waits for
    // the screen to be idle (step 4k). The engine's questions are answered
    // meanwhile; the picture's bytes are handed over, not copied. A browser
    // that can't draw in a worker is told so, and the screen does it instead.
    if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') {
      scope.postMessage({ id: request.id, ok: false, code: 'no-drawing-here' });
      return;
    }
    void preparePicture(request.file).then((ready) =>
      scope.postMessage(
        { id: request.id, ok: true, answer: ready },
        ready.ok ? [ready.file.bytes.buffer as ArrayBuffer] : [],
      ),
    );
    return;
  }
  let response: WorkResponse;
  try {
    response = { id: request.id, ok: true, answer: answer(request) };
  } catch (error) {
    const code = error instanceof EngineInputError ? error.code : 'unexpected';
    response = { id: request.id, ok: false, code };
  }
  asSlowAsThePhone(started);
  scope.postMessage(response);
});
