// The speed check (step 4p, D717 to D725): its aims and words, the phone's
// score beside a Galaxy A15's, the worker the page starts as it arrives, the
// offline helper waiting for the screen, and the test-only slowdown that
// only test software can reach.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeBenchmarkIndex, PHONE_SCORE } from '../../lib/benchmark-index.ts';
import { EARLY_WORKER_KEY, earlyWorkerScript, takeEarlyWorker } from '../../lib/early-worker.ts';
import { noteScreenReady, whenScreenReady } from '../../lib/screen-ready.ts';
import {
  AIMS,
  middleOf,
  resultLines,
  resultText,
  type SpeedResults,
  scoreWords,
  timesAsFast,
  timeWords,
} from '../../lib/speed-check.ts';
import { TEST_SETTING_KEY, testSetting } from '../../lib/test-setting.ts';
import { strings } from '../../strings/en-GB.ts';

const t = strings.speedCheck;

const RESULTS: SpeedResults = {
  score: 2070,
  engine: 6.35,
  homeFirst: 226.2,
  homeAgain: 57.1,
  charts: 19,
  change: 1200,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the aims', () => {
  it('are the ones step 4p set, each with its source (D725)', () => {
    expect(AIMS).toEqual({
      engine: 50,
      homeFirst: 2000,
      homeAgain: 1000,
      charts: 50,
      change: 1000,
    });
  });
});

describe('the words', () => {
  it('say each time in milliseconds under a second, and in seconds from one', () => {
    expect(timeWords(6.35)).toBe('6.3 milliseconds');
    expect(timeWords(57.1)).toBe('57 milliseconds');
    expect(timeWords(999.4)).toBe('999 milliseconds');
    expect(timeWords(1000)).toBe('1 second');
    expect(timeWords(1240)).toBe('1.2 seconds');
    expect(timeWords(2000)).toBe('2 seconds');
  });

  it('give the middle of several tries, as the speed tests do', () => {
    expect(middleOf([5, 1, 3])).toBe(3);
    expect(middleOf([4, 1, 3, 2])).toBe(2.5);
    expect(middleOf([])).toBeNaN();
  });

  it('compare the phone with a Galaxy A15, never as 0 times', () => {
    expect(PHONE_SCORE).toBe(900);
    expect(scoreWords(2070.4)).toBe('2,070');
    expect(timesAsFast(2070)).toBe(2.3);
    expect(timesAsFast(450)).toBe(0.5);
    expect(timesAsFast(1)).toBe(0.1);
  });

  it('say each result with its aim and whether it was within it, a slower one plainly', () => {
    expect(resultLines(RESULTS).map((group) => group.join(' '))).toEqual([
      "This phone's speed score: 2,070. A £150 to £250 phone, such as a Galaxy A15, scores about 900. So this phone is about 2.3 times as fast, and on that phone each time below would be about 2.3 times longer.",
      'The engine, 24 months of 100 payments: 6.3 milliseconds. Aim: under 50 milliseconds. Within the aim.',
      'Home opening, charts included, the first time: 226 milliseconds. Aim: under 2 seconds. Within the aim.',
      'Home opening again: 57 milliseconds. Aim: under 1 second. Within the aim.',
      'The three charts drawn: 19 milliseconds. Aim: under 50 milliseconds. Within the aim.',
      'A change, Mark as paid, until the new figures show: 1.2 seconds. Aim: under 1 second. Slower than the aim.',
      'Each time is the middle of several tries.',
    ]);
  });

  it('say a phone slower than a Galaxy A15 is slower', () => {
    expect(resultLines({ ...RESULTS, score: 450 })[0]?.[2]).toBe(t.timesSlower('2.0'));
  });

  it('copy as plain text, with the version and the phone, and nothing of anyone’s plan', () => {
    const text = resultText(RESULTS, 'c09a7a3b7d3e', 'Chrome on an Android phone');
    expect(text.split('\n').slice(0, 3)).toEqual([
      'Speed check',
      'PrePenny c09a7a3b7d3e, Chrome on an Android phone.',
      '',
    ]);
    expect(text).toContain('The engine, 24 months of 100 payments: 6.3 milliseconds.');
    // No figure or name from the plan it timed.
    expect(text).not.toContain('£267.54');
    expect(text).not.toContain('Family loan');
  });
});

describe("the phone's speed score", () => {
  it('is Lighthouse’s BenchmarkIndex: the two halves’ average, a positive number', () => {
    const score = computeBenchmarkIndex(40);
    expect(score).toBeGreaterThan(0);
    expect(Number.isFinite(score)).toBe(true);
  });
});

describe('the worker the page starts as it arrives (D721)', () => {
  class FakeWorker {
    failed?: number;
    terminated = false;
    terminate() {
      this.terminated = true;
    }
  }

  it('is a few words of script, naming only the worker file', () => {
    // Without the build's worker file name there's nothing to start.
    expect(earlyWorkerScript).toBe('');
  });

  it('is taken over once, and never twice', () => {
    const window: Record<string, unknown> = {};
    vi.stubGlobal('window', window);
    vi.stubGlobal('Worker', FakeWorker);
    const early = new FakeWorker();
    window[EARLY_WORKER_KEY] = early;
    expect(takeEarlyWorker()).toBe(early);
    expect(takeEarlyWorker()).toBeNull();
  });

  it('that failed before the app took it over is ended, so the app starts its own', () => {
    const window: Record<string, unknown> = {};
    vi.stubGlobal('window', window);
    vi.stubGlobal('Worker', FakeWorker);
    const early = new FakeWorker();
    early.failed = 1;
    window[EARLY_WORKER_KEY] = early;
    expect(takeEarlyWorker()).toBeNull();
    expect(early.terminated).toBe(true);
  });

  it('is never something else left on the page under its name', () => {
    vi.stubGlobal('window', { [EARLY_WORKER_KEY]: { postMessage: () => {} } });
    vi.stubGlobal('Worker', FakeWorker);
    expect(takeEarlyWorker()).toBeNull();
  });
});

describe('the offline helper waits for the screen (D722)', () => {
  function page(path: string, readyState: string) {
    const listeners = new Map<string, Set<() => void>>();
    vi.stubGlobal('window', {
      location: { pathname: path },
      addEventListener: (type: string, listener: () => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)?.add(listener);
      },
      removeEventListener: (type: string, listener: () => void) =>
        listeners.get(type)?.delete(listener),
      dispatchEvent: (event: { type: string }) => {
        for (const listener of listeners.get(event.type) ?? []) listener();
        return true;
      },
    });
    vi.stubGlobal('document', { readyState });
    vi.stubGlobal('requestIdleCallback', undefined);
    return (type: string) => {
      for (const listener of listeners.get(type) ?? []) listener();
    };
  }

  it("on any page but the app's, once it has loaded", () => {
    vi.useFakeTimers();
    const fire = page('/pay-calculator/', 'interactive');
    const started = vi.fn();
    whenScreenReady(started);
    vi.advanceTimersByTime(5000);
    expect(started).not.toHaveBeenCalled();
    fire('load');
    vi.advanceTimersByTime(300);
    expect(started).toHaveBeenCalledTimes(1);
  });

  it("on the app's screens, once their figures are worked out, and not at the page's load", () => {
    vi.useFakeTimers();
    const fire = page('/app/', 'complete');
    const started = vi.fn();
    whenScreenReady(started);
    fire('load');
    vi.advanceTimersByTime(5000);
    expect(started).not.toHaveBeenCalled();
    noteScreenReady();
    vi.advanceTimersByTime(300);
    expect(started).toHaveBeenCalledTimes(1);
  });

  it('by 15 seconds at the latest, however the screen gets on, and only once', () => {
    vi.useFakeTimers();
    const fire = page('/pay-calculator/', 'interactive');
    const started = vi.fn();
    whenScreenReady(started);
    vi.advanceTimersByTime(15_300);
    expect(started).toHaveBeenCalledTimes(1);
    fire('load');
    vi.advanceTimersByTime(300);
    expect(started).toHaveBeenCalledTimes(1);
  });
});

describe('the worker as slow as the phone, for the speed tests only (D718)', () => {
  it('is read only in a browser driven by test software, from 1 to 20 times', () => {
    vi.stubGlobal('navigator', { webdriver: false });
    vi.stubGlobal('window', { [TEST_SETTING_KEY]: { workerSlower: 2.2 } });
    expect(testSetting()).toBeNull();
    vi.stubGlobal('navigator', { webdriver: true });
    expect(testSetting()?.workerSlower).toBe(2.2);
    for (const wrong of [0.5, 21, Number.NaN, '2']) {
      vi.stubGlobal('window', { [TEST_SETTING_KEY]: { workerSlower: wrong } });
      expect(testSetting()?.workerSlower).toBeUndefined();
    }
  });
});
