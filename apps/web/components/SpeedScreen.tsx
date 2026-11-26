'use client';

// The speed check (step 4p, D724), at /speed/, linked from nowhere in the
// app. It times PrePenny on the phone it's opened on, with Sam's example plan
// held in memory only: it never opens the phone's database, so it never
// reads or changes anyone's own plan, and it sends nothing anywhere. The
// results are shown in plain words, with a button to copy them.
//
// What it times, each the middle of several tries (lib/speed-check.ts has
// the aims):
//
// 1. This phone's speed score: Lighthouse's BenchmarkIndex, the test Chrome's
//    DevTools uses to match a phone (D717), beside a Galaxy A15's 900.
// 2. Home opening, charts included: the real Home, drawn from the example
//    plan, worked out in the app's own background worker, until it's on
//    screen. The first time includes starting the worker; then again.
// 3. The three charts drawn on their own.
// 4. A change: Mark as paid on Family loan, worked out by the engine as the
//    app does it, until Home's new figures are on screen.
// 5. The engine: brief 5.8's 24 months of 100 payments, in the worker.
//
// The example's Home is drawn where it can't be tapped or read out (inert),
// as it's only there to be timed; once the check is done, it goes.

import type { EditCommand, PlanRecords } from '@prepenny/engine';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { EXAMPLE_VERSION, examplePlan } from '../data/example-plan.ts';
import { computeBenchmarkIndex } from '../lib/benchmark-index.ts';
import { HELP_ROUTES } from '../lib/help-routes.ts';
import type { HomeView } from '../lib/home.ts';
import { middleOf, resultLines, resultText, type SpeedResults } from '../lib/speed-check.ts';
import { thisPhone, thisVersion } from '../lib/support.ts';
import { testSetting } from '../lib/test-setting.ts';
import { EXAMPLE_TODAY } from '../lib/today.ts';
import { strings } from '../strings/en-GB.ts';
import {
  editInBackground,
  timeTheEngineInBackground,
  workOutHomeInBackground,
} from '../worker/client.ts';
import formStyles from './Form.module.css';
import { HomeCharts } from './HomeCharts.tsx';
import { HomeScreen } from './HomeScreen.tsx';
import {
  type PlanActions,
  PlanActionsOverride,
  type PlanState,
  PlanStateOverride,
} from './PlanProvider.tsx';
import screenStyles from './Screens.module.css';
import { SupportFooter } from './SomethingWrong.tsx';
import styles from './SpeedScreen.module.css';

const t = strings.speedCheck;

/** How many times each part is timed after the first. */
const TRIES = 5;
const STEPS = 5;

/** The example, as the speed check holds it: in memory only, never saved. */
const EXAMPLE = { id: 'speed-check', isExample: true, exampleVersion: EXAMPLE_VERSION } as const;

const refused = async (): Promise<{ readonly ok: false; readonly code: string }> => ({
  ok: false,
  code: 'speed-check',
});

/** Nothing on the example's Home can be tapped, so nothing here ever changes a plan. */
const NO_ACTIONS: PlanActions = {
  loaded: null,
  needsSetup: false,
  ownPlan: 'none',
  lastChange: null,
  makeChange: refused,
  makeChanges: refused,
  makeChangesAgain: refused,
  undoLastChange: refused,
  dismissLastChange: () => {},
  startAgainWithExample: refused,
  showPlan: async () => {},
};

/** What's drawn for timing: the example's Home, or its charts on their own. */
type Drawing =
  | { readonly kind: 'home'; readonly key: number; readonly state: PlanState }
  | { readonly kind: 'charts'; readonly key: number; readonly home: HomeView };

type Stage =
  | { readonly kind: 'ready' }
  | { readonly kind: 'checking'; readonly step: number; readonly what: string }
  | { readonly kind: 'done'; readonly results: SpeedResults }
  | { readonly kind: 'failed' };

/** Resolves once what's been drawn is on screen: after the frame it's in has been painted. */
function painted(): Promise<number> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(() => resolve(performance.now()), 0));
  });
}

/** Lets the browser draw the words saying which step is next before the step starts. */
function aMoment(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 50));
}

/** Tells the speed check each time a drawing has been put on the page. */
function Drawn({ count, onDrawn }: { readonly count: number; readonly onDrawn: () => void }) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: each new drawing is the reason to run
  useLayoutEffect(() => onDrawn(), [count]);
  return null;
}

/** The payment Mark as paid is timed on: the example's Family loan on Mon 26 Oct. */
function familyLoan(home: HomeView): { readonly seriesId: string; readonly originalDate: string } {
  const row = home.nextDue.find((one) => one.name === 'Family loan') ?? home.nextDue[0];
  if (row === undefined) throw new Error('The example has nothing due.');
  return { seriesId: row.seriesId, originalDate: row.originalDate };
}

export function SpeedScreen() {
  const [stage, setStage] = useState<Stage>({ kind: 'ready' });
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [count, setCount] = useState(0);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const waiting = useRef<(() => void) | null>(null);
  const keys = useRef(0);

  /** Draws something, and resolves once it's been put on the page. */
  const draw = useCallback((next: Drawing) => {
    const drawn = new Promise<void>((resolve) => {
      waiting.current = resolve;
    });
    setDrawing(next);
    setCount((one) => one + 1);
    return drawn;
  }, []);

  const onDrawn = useCallback(() => {
    const resolve = waiting.current;
    waiting.current = null;
    resolve?.();
  }, []);

  async function check() {
    setCopied(null);
    const records: PlanRecords = examplePlan;
    const today = testSetting()?.today ?? EXAMPLE_TODAY;
    const step = async (number: number, what: string) => {
      setStage({ kind: 'checking', step: number, what });
      await aMoment();
    };
    try {
      // 1. This phone's speed score: a warm-up, as DevTools gives one, then the middle of three.
      await step(1, t.steps.phone);
      computeBenchmarkIndex(250);
      const score = middleOf([1, 2, 3].map(() => computeBenchmarkIndex(250)));

      // 2. Home opening, from its skeleton to its figures and charts on screen.
      await step(2, t.steps.home);
      const openHome = async () => {
        const key = ++keys.current;
        const started = performance.now();
        await draw({ kind: 'home', key, state: { status: 'loading', plan: EXAMPLE } });
        const home = await workOutHomeInBackground(records, today);
        await draw({
          kind: 'home',
          key,
          state: { status: 'ready', plan: EXAMPLE, home, version: 1 },
        });
        return { time: (await painted()) - started, home };
      };
      const first = await openHome();
      const again: number[] = [];
      for (let run = 0; run < TRIES; run += 1) again.push((await openHome()).time);

      // 3. The three charts, drawn on their own from Home's figures.
      await step(3, t.steps.charts);
      const charts: number[] = [];
      for (let run = 0; run < TRIES; run += 1) {
        await draw({
          kind: 'home',
          key: ++keys.current,
          state: { status: 'loading', plan: EXAMPLE },
        });
        await painted();
        const started = performance.now();
        await draw({ kind: 'charts', key: ++keys.current, home: first.home });
        charts.push((await painted()) - started);
      }

      // 4. A change: Mark as paid, made by the engine as the app makes it, until
      // Home's new figures are on screen. Each try starts from the example again.
      await step(4, t.steps.change);
      const key = ++keys.current;
      await draw({
        kind: 'home',
        key,
        state: { status: 'ready', plan: EXAMPLE, home: first.home, version: 1 },
      });
      await painted();
      const paid: EditCommand = {
        kind: 'tick',
        ...familyLoan(first.home),
        tickedAt: '2026-10-25T09:00:00Z',
      };
      const change: number[] = [];
      for (let run = 0; run < TRIES; run += 1) {
        const started = performance.now();
        const made = await editInBackground(records, today, paid);
        const home = await workOutHomeInBackground(made.records, today);
        await draw({
          kind: 'home',
          key,
          state: { status: 'ready', plan: EXAMPLE, home, version: run + 2 },
        });
        change.push((await painted()) - started);
      }

      // 5. The engine: 24 months of 100 payments, the middle of 20 runs after 5 to warm up.
      await step(5, t.steps.engine);
      const engine = await timeTheEngineInBackground(20, 5);

      setDrawing(null);
      setStage({
        kind: 'done',
        results: {
          score,
          engine: middleOf(engine.times),
          homeFirst: first.time,
          homeAgain: middleOf(again),
          charts: middleOf(charts),
          change: middleOf(change),
        },
      });
    } catch {
      setDrawing(null);
      setStage({ kind: 'failed' });
    }
  }

  async function copy(results: SpeedResults) {
    try {
      await navigator.clipboard.writeText(resultText(results, thisVersion(), thisPhone()));
      setCopied('yes');
    } catch {
      setCopied('no');
    }
  }

  const checking = stage.kind === 'checking';
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        {/* A plain link, so nothing is fetched ahead of a tap. */}
        <a className={styles.wordmark} href="/">
          {strings.app.name}
        </a>
      </header>
      <main className={styles.main}>
        <header className={screenStyles.header}>
          <h1 className={screenStyles.heading}>{t.heading}</h1>
          <p className={screenStyles.purpose}>{t.purpose}</p>
        </header>
        <div className={formStyles.withHint}>
          <button
            type="button"
            className={formStyles.main}
            aria-describedby="speed-start-hint"
            aria-disabled={checking}
            data-testid="speed-start"
            onClick={() => {
              if (!checking) void check();
            }}
          >
            {stage.kind === 'done' || stage.kind === 'failed' ? t.again : t.start}
          </button>
          <p id="speed-start-hint" className={formStyles.hint}>
            {t.startHint}
          </p>
        </div>
        <p className={styles.status} role="status" data-testid="speed-status">
          {stage.kind === 'checking'
            ? t.step(stage.step, STEPS, stage.what)
            : stage.kind === 'failed'
              ? t.failed
              : ''}
        </p>
        {stage.kind === 'done' ? (
          <section
            className={screenStyles.card}
            aria-labelledby="speed-results"
            data-testid="speed-results"
            data-results={JSON.stringify(stage.results)}
          >
            <h2 id="speed-results" className={screenStyles.cardTitle}>
              {t.resultsHeading}
            </h2>
            {resultLines(stage.results).map((group) => (
              <p key={group[0]} className={styles.result}>
                {group.join(' ')}
              </p>
            ))}
            <button
              type="button"
              className={formStyles.outlined}
              onClick={() => void copy(stage.results)}
            >
              {t.copy}
            </button>
            <p className={styles.copied} role="status">
              {copied === 'yes' ? t.copied : copied === 'no' ? t.cantCopy : ''}
            </p>
          </section>
        ) : null}
        {drawing === null ? null : (
          <section className={styles.drawing} inert data-testid="speed-drawing">
            <p className={styles.drawingHeading}>{t.drawing}</p>
            <PlanStateOverride
              value={
                drawing.kind === 'home'
                  ? drawing.state
                  : { status: 'ready', plan: EXAMPLE, home: drawing.home, version: 1 }
              }
            >
              <PlanActionsOverride value={NO_ACTIONS}>
                {drawing.kind === 'home' ? (
                  <HomeScreen key={drawing.key} />
                ) : (
                  <HomeCharts key={drawing.key} home={drawing.home} />
                )}
              </PlanActionsOverride>
            </PlanStateOverride>
            <Drawn count={count} onDrawn={onDrawn} />
          </section>
        )}
      </main>
      {/* Help in the same place as on every screen (WCAG 3.2.6, D603, D711). */}
      <SupportFooter helpHref={HELP_ROUTES.site.index} />
    </div>
  );
}
