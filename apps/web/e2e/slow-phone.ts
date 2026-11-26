// A £150 to £250 phone on a slow 4G signal, played by this computer's
// browser, for the speed tests (brief Part 3 principle 9, brief 5.8, step
// 4p, D717).
//
// **The processor.** Chrome's DevTools has a "Calibrate" button that works
// out how much to slow the browser on the computer it runs on to match a
// "mid-tier mobile" (a Pixel 5) or a "low-tier mobile" (a Moto G Power):
// it runs Lighthouse's BenchmarkIndex, then slows the page step by step
// until the score matches the phone's. Chrome's own code gives the scores:
// 1,000 for the Pixel 5, 264 for the Moto G Power
// (front_end/panels/mobile_throttling/CalibrationController.ts, in the
// chrome-devtools-frontend package). A Galaxy A15 is about 10% slower than
// a Pixel 5 on Geekbench 6's single-core test (664 against 737), and a
// £179 Moto G55 about 40% faster (1,017), so the browser is slowed to match
// the Galaxy A15, the slower of the owner's two: a score of 900. Done here
// exactly as DevTools does it, on whichever computer runs the tests, so a
// slower GitHub machine is slowed less.
//
// **The background worker.** Chrome can't slow a worker ("Operation is only
// supported for pages, not workers"), and the engine works in one. So the
// worker's own score is measured too, and the app's worker is told, through
// the tests' setting (D201, D718), to take as much longer as that phone
// would.
//
// **The signal.** Lighthouse's slow 4G (150 ms there and back, 1.6 Mbps
// down, 750 kbps up), as one link for everything the phone downloads, at
// the HTTP/2 front in front of the site (e2e/http2-front.ts, D719).

import { existsSync, readFileSync, rmSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type BrowserContext, type CDPSession, chromium, type Page } from '@playwright/test';
import { computeBenchmarkIndex, PHONE_SCORE } from '../lib/benchmark-index.ts';
import { TEST_SETTING_KEY } from '../lib/test-setting.ts';
import type { Http2Front } from './http2-front.ts';

export { PHONE_SCORE };

/** How much to slow this computer to play the phone. */
export interface Calibration {
  /** This computer's own score, the page's work unslowed. */
  readonly computerScore: number;
  /** Chrome's slowdown for the page: its score at this rate is the phone's. */
  readonly pageRate: number;
  /** The page's score at that rate: the closest to the phone's of the rates tried. */
  readonly pageScore: number;
  /** A worker's own score, unslowed. */
  readonly workerScore: number;
  /** How many times longer the engine's worker takes: its score over the phone's. */
  readonly workerSlower: number;
}

const launchOptions = () => {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  return {
    args: ['--lang=en-GB'],
    ...(executablePath === undefined ? {} : { executablePath }),
  };
};

let calibrated: Promise<Calibration> | null = null;

/** The slowdown for this computer, worked out once for all the speed tests. */
export function calibration(): Promise<Calibration> {
  calibrated ??= calibrate().catch((error: unknown) => {
    // Worked out afresh next time, so one failure doesn't fail every later test.
    calibrated = null;
    throw error;
  });
  return calibrated;
}

/** DevTools' calibration (CalibrationController.ts): a warm-up, then a bisect to the phone's score. */
async function calibrate(): Promise<Calibration> {
  const browser = await chromium.launch(launchOptions());
  try {
    const page = await browser.newPage();
    await page.goto('about:blank');
    await page.evaluate(`window.runBenchmark = () => (${computeBenchmarkIndex})(250)`);
    const cdp = await page.context().newCDPSession(page);
    const scores = new Map<number, number>();
    const run = async (rate: number) => {
      const known = scores.get(rate);
      if (known !== undefined) return known;
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      // The middle of three: one run of 250 ms varied by up to 40% on a busy computer.
      const runs: number[] = [];
      for (let one = 0; one < 3; one += 1)
        runs.push((await page.evaluate('runBenchmark()')) as number);
      const score = middle(runs);
      scores.set(rate, score);
      return score;
    };
    // A warm-up, as DevTools gives V8 a chance to optimise, then the computer's own score.
    await page.evaluate('runBenchmark()');
    const computerScore = await run(1);
    const truncate = (n: number) => Number(n.toFixed(2));
    let lower = 1;
    let upper = Math.max(2, (computerScore / PHONE_SCORE) * 1.5);
    if (computerScore > PHONE_SCORE) {
      // DevTools' bisect, with two changes for a busy computer: a score
      // within 5% of the phone's is close enough (DevTools asks within 10
      // points of 264 or 1,000), and the rate kept is the closest tried.
      for (let step = 0; step < 8; step += 1) {
        const rate = truncate((upper + lower) / 2);
        const score = await run(rate);
        if (Math.abs(PHONE_SCORE - score) < PHONE_SCORE * 0.05) break;
        if (score < PHONE_SCORE) upper = rate;
        else lower = rate;
      }
    }
    const [pageRate, pageScore] = [...scores].reduce((best, one) =>
      Math.abs(one[1] - PHONE_SCORE) < Math.abs(best[1] - PHONE_SCORE) ? one : best,
    );
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    // A worker can't be slowed by Chrome, so its own score says how much longer to make it take.
    const workerScore = (await page.evaluate(async (source) => {
      const code = `const run = ${source}; onmessage = () => { run(250); const runs = [run(250), run(250), run(250)].sort((a, b) => a - b); postMessage(runs[1]); };`;
      const worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
      const score = await new Promise<number>((resolve) => {
        worker.onmessage = (event) => resolve(event.data as number);
        worker.postMessage(null);
      });
      worker.terminate();
      return score;
    }, computeBenchmarkIndex.toString())) as number;
    return {
      computerScore,
      pageRate,
      pageScore,
      workerScore,
      workerSlower: Math.min(20, Math.max(1, workerScore / PHONE_SCORE)),
    };
  } finally {
    await browser.close();
  }
}

/** What the phone downloaded, by part, in bytes as sent over the signal. */
export interface Downloads {
  page: number;
  pageFiles: number;
  helper: number;
  helperFiles: number;
  /** When the offline helper asked for its first file, in milliseconds since `since`. */
  helperFirstAt: number | null;
  since: number;
}

/**
 * The browser's DevTools connection, for what Playwright can't do: counting
 * the offline helper's downloads, and when it starts. Chrome treats it as a
 * target of its own. (The signal itself is slowed at the HTTP/2 front.)
 */
class Devtools {
  private next = 1;
  private readonly waiting = new Map<number, (message: unknown) => void>();
  private readonly socket: WebSocket;
  readonly downloads: Downloads = {
    page: 0,
    pageFiles: 0,
    helper: 0,
    helperFiles: 0,
    helperFirstAt: null,
    since: Date.now(),
  };
  private readonly kinds = new Map<string, string>();
  readonly timeline = new Map<string, [number, number]>();

  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as {
        id?: number;
        method?: string;
        sessionId?: string;
        params?: Record<string, unknown>;
      };
      if (message.id !== undefined) {
        this.waiting.get(message.id)?.(message);
        this.waiting.delete(message.id);
        return;
      }
      void this.heard(message);
    });
  }

  static async open(context: BrowserContext, folder: string): Promise<Devtools> {
    // Chrome writes its DevTools port and address into the profile folder as
    // it starts (an old one is taken away before each opening).
    const file = join(folder, 'DevToolsActivePort');
    for (let waited = 0; !existsSync(file); waited += 50) {
      if (waited > 10_000) throw new Error('Chrome gave no DevTools port.');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const [port, path] = readFileSync(file, 'utf8').split('\n');
    const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    const devtools = new Devtools(socket);
    await devtools.send('Target.setAutoAttach', {
      autoAttach: true,
      waitForDebuggerOnStart: true,
      flatten: true,
      filter: [{ type: 'service_worker', exclude: false }, { exclude: true }],
    });
    void context;
    return devtools;
  }

  private async heard(message: {
    method?: string;
    sessionId?: string;
    params?: Record<string, unknown>;
  }) {
    const params = message.params ?? {};
    if (message.method === 'Target.attachedToTarget') {
      const sessionId = params.sessionId as string;
      const info = params.targetInfo as { type: string };
      this.kinds.set(sessionId, info.type);
      await this.send('Network.enable', {}, sessionId);
      if (params.waitingForDebugger === true)
        await this.send('Runtime.runIfWaitingForDebugger', {}, sessionId);
      return;
    }
    const kind = message.sessionId === undefined ? undefined : this.kinds.get(message.sessionId);
    if (kind === 'service_worker' && message.method === 'Network.requestWillBeSent') {
      this.downloads.helperFirstAt ??= Date.now() - this.downloads.since;
      if (process.env.LAB_TIMELINE)
        this.timeline.set(params.requestId as string, [Date.now() - this.downloads.since, 0]);
    }
    if (
      process.env.LAB_TIMELINE &&
      kind === 'service_worker' &&
      message.method === 'Network.loadingFinished'
    ) {
      const one = this.timeline.get(params.requestId as string);
      if (one) one[1] = Date.now() - this.downloads.since;
    }
    if (message.method === 'Network.loadingFinished') {
      const bytes = params.encodedDataLength as number;
      if (kind === 'service_worker') {
        this.downloads.helper += bytes;
        this.downloads.helperFiles += 1;
      }
    }
  }

  send(method: string, params: object = {}, sessionId?: string): Promise<unknown> {
    const id = this.next;
    this.next += 1;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  close() {
    this.socket.close();
  }
}

/** A phone: its own browser and profile, kept between openings, as a real phone keeps PrePenny. */
export class SlowPhone {
  private context: BrowserContext | null = null;
  private devtools: Devtools | null = null;
  private readonly folder: string;
  readonly calibrated: Calibration;
  private readonly front: Http2Front;
  private readonly setting: object;

  private constructor(folder: string, calibrated: Calibration, front: Http2Front, setting: object) {
    this.folder = folder;
    this.calibrated = calibrated;
    this.front = front;
    this.setting = setting;
  }

  /** A new phone with nothing on it yet, reaching the site through `front`. */
  static async make(front: Http2Front, setting: object = {}): Promise<SlowPhone> {
    const folder = await mkdtemp(join(tmpdir(), 'prepenny-slow-phone-'));
    return new SlowPhone(folder, await calibration(), front, setting);
  }

  /**
   * Opens the phone's browser, as after the phone has been switched on: nothing
   * in memory, everything PrePenny kept still on it. The page's processor is
   * slowed to the phone's, the worker told to be as slow, and, with `slow4g`,
   * every download goes over the slow signal.
   */
  async open({ slow4g }: { readonly slow4g: boolean }): Promise<Page> {
    await this.close();
    this.front.slow4g = slow4g;
    this.front.freshLink();
    // Chrome doesn't always take its port's file away when it closes.
    rmSync(join(this.folder, 'DevToolsActivePort'), { force: true });
    const context = await chromium.launchPersistentContext(this.folder, {
      ...launchOptions(),
      // Its own DevTools port, and the HTTP/2 front's own certificate accepted (e2e/http2-front.ts).
      args: [...launchOptions().args, '--remote-debugging-port=0', '--ignore-certificate-errors'],
      ignoreHTTPSErrors: true,
      baseURL: this.front.origin,
      viewport: { width: 360, height: 780 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      locale: 'en-GB',
      timezoneId: 'Europe/London',
    });
    this.context = context;
    const setting = { ...this.setting, workerSlower: this.calibrated.workerSlower };
    await context.addInitScript(
      ([key, value]) => {
        const now = Reflect.get(window, key);
        Reflect.set(window, key, {
          ...(typeof now === 'object' && now !== null ? now : {}),
          ...value,
        });
      },
      [TEST_SETTING_KEY, setting] as const,
    );
    this.devtools = await Devtools.open(context, this.folder);
    const page = context.pages()[0] ?? (await context.newPage());
    await this.slowDown(page);
    return page;
  }

  /** The page's processor slowed to the phone's, and its own downloads counted. */
  async slowDown(page: Page): Promise<CDPSession> {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: this.calibrated.pageRate });
    await cdp.send('Network.enable');
    cdp.on('Network.loadingFinished', (event) => {
      if (this.devtools === null) return;
      this.devtools.downloads.page += event.encodedDataLength;
      this.devtools.downloads.pageFiles += 1;
    });
    return cdp;
  }

  /** What's been downloaded since `startCounting`. */
  downloads(): Downloads {
    if (this.devtools === null) throw new Error('The phone is closed.');
    return { ...this.devtools.downloads };
  }

  timeline(): [number, number][] {
    return [...(this.devtools?.timeline.values() ?? [])];
  }

  /** Starts counting downloads from nothing, with times from now. */
  startCounting(): void {
    if (this.devtools === null) throw new Error('The phone is closed.');
    Object.assign(this.devtools.downloads, {
      page: 0,
      pageFiles: 0,
      helper: 0,
      helperFiles: 0,
      helperFirstAt: null,
      since: Date.now(),
    });
  }

  /** Closes the phone's browser, keeping everything on the phone. */
  async close(): Promise<void> {
    this.devtools?.close();
    this.devtools = null;
    await this.context?.close();
    this.context = null;
  }

  /** Closes it and forgets everything on it. */
  async throwAway(): Promise<void> {
    await this.close();
    await rm(this.folder, { recursive: true, force: true });
  }
}

/** The middle of some times: the middle one, or the average of the two middle ones. */
export function middle(times: readonly number[]): number {
  const sorted = [...times].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[half] as number)
    : ((sorted[half - 1] as number) + (sorted[half] as number)) / 2;
}
