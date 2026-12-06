// Speed (brief Part 3 principle 9, brief 5.8, ARCHITECTURE.md 2.8, step 4p):
// PrePenny on a £150 to £250 phone such as a Galaxy A15, on a slow 4G signal,
// played by this computer (e2e/slow-phone.ts, e2e/http2-front.ts, D717 to
// D719). Each time is measured against its aim, which says where it comes
// from (D725), and the test fails when one is missed. The times are written
// to the test's notes and to test-results/.../speed.json.
//
// Every fix step 4p made has a check here that fails if it slips back
// (D720 to D723): what Home downloads before its figures, the engine's
// worker starting with the page, the offline helper waiting for Home and
// leaving out what no browser asks for, and its downloads within a minute.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { expect, type Page, type TestInfo, test } from '@playwright/test';
import { AIMS } from '../lib/speed-check.ts';
import { Http2Front } from './http2-front.ts';
import { type Downloads, middle, SlowPhone } from './slow-phone.ts';
import { NEW_BUILD, OLD_BUILD, Site } from './updating.ts';

/** The aims step 4p measures on the building computer (D725), in milliseconds. */
const AIM = {
  /** RAIL: a first visit usable within 5 seconds on a mid-range phone. */
  firstVisit: 5000,
  /** Brief Part 1: in under a minute someone knows what this pay covers; by then it works offline. */
  helper: 60_000,
  /** RAIL: opened again, within 2 seconds. */
  cold: AIMS.homeFirst,
  /** Nielsen: within 1 second the train of thought isn't broken. */
  warm: AIMS.homeAgain,
  /** INP: a tap's answer on screen within 200 ms is good. */
  tap: 200,
  /** Nielsen's 1 second, for a change's new figures. */
  change: AIMS.change,
} as const;

/**
 * What Home's own scripts may weigh as sent, compressed, before its figures:
 * 258 KB once step 4p's fixes were in (D720), with room for a little more.
 */
const HOME_SCRIPTS_MOST_KB = 280;

const APP = join(import.meta.dirname, '..');

/** The site and its HTTP/2 front, at addresses of their own for each worker running at once. */
const portsFor = (index: number) => ({ site: 4300 + 2 * index, front: 4301 + 2 * index });

/** Home's figures for the example plan. */
const FIGURES = { balance: '£267.54', lowest: '£4.53' } as const;

async function homeShown(page: Page) {
  await expect(page.getByTestId('balance')).toHaveText(FIGURES.balance, { timeout: 60_000 });
  await expect(page.getByTestId('lowest-point')).toContainText(FIGURES.lowest);
}

/**
 * Opens Home and gives the milliseconds until the test sees its figures, then
 * its charts. Opening waits for the page's load as well, so where the figures
 * are drawn before it, the test sees them a little after they're drawn: the
 * page itself notes when that was (`__figuresDrawn`, in WATCH).
 */
async function timeHome(page: Page, open: () => Promise<unknown>) {
  const started = Date.now();
  await open();
  await homeShown(page);
  const figures = Date.now() - started;
  await expect(page.getByTestId('chart-months')).toBeVisible();
  return { figures, charts: Date.now() - started };
}

/**
 * Watches the page from its first moment: the skeleton, anything that spins,
 * when Home's figures are first drawn, and each tap's time to its answer.
 */
const WATCH = (figures: typeof FIGURES) => {
  const seen: string[] = [];
  const taps: number[] = [];
  Reflect.set(window, '__spinners', seen);
  Reflect.set(window, '__taps', taps);
  Reflect.set(window, '__skeleton', false);
  Reflect.set(window, '__figuresDrawn', null);
  new MutationObserver(() => {
    if (document.querySelector('[data-testid="home-skeleton"]') !== null) {
      Reflect.set(window, '__skeleton', true);
    }
    // The frame that first draws Home's figures, on the same clock as the
    // test's own: the offline helper starts after it (D722, D800).
    if (
      Reflect.get(window, '__figuresDrawn') === null &&
      document.querySelector('[data-testid="balance"]')?.textContent?.includes(figures.balance) &&
      document.querySelector('[data-testid="lowest-point"]')?.textContent?.includes(figures.lowest)
    ) {
      Reflect.set(window, '__figuresDrawn', 0);
      requestAnimationFrame(() => Reflect.set(window, '__figuresDrawn', Date.now()));
    }
    for (const element of document.querySelectorAll(
      // The skeleton tells screen readers it's busy (aria-busy); that's a skeleton, not a spinner.
      '[role="progressbar"], [class*="spin" i], [class*="loader" i]',
    )) {
      seen.push(element.outerHTML.slice(0, 80));
    }
  }).observe(document, { childList: true, subtree: true, attributes: true });
  // Each tap, from the finger to the next frame drawn after it: what INP measures.
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (['pointerup', 'click', 'keydown'].includes(entry.name)) taps.push(entry.duration);
    }
  }).observe({ type: 'event', durationThreshold: 16, buffered: true } as PerformanceObserverInit);
};

function note(
  info: { outputPath: (name: string) => string; annotations: object[] },
  report: object,
) {
  info.annotations.push({ type: 'speed', description: JSON.stringify(report) });
  writeFileSync(info.outputPath('speed.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Speed on a £150 to £250 phone: ${JSON.stringify(report)}`);
}

const kb = (bytes: number) => Math.round(bytes / 1024);
const summary = (d: Downloads) => ({
  pageKb: kb(d.page),
  pageFiles: d.pageFiles,
  helperKb: kb(d.helper),
  helperFiles: d.helperFiles,
});

/**
 * A phone and the site it reaches, for one test: everything started is
 * stopped afterwards, whatever fails, so no address stays taken.
 */
async function onASlowPhone(
  info: TestInfo,
  setting: object,
  use: (on: { readonly site: Site; readonly phone: SlowPhone }) => Promise<void>,
) {
  const ports = portsFor(info.parallelIndex);
  const site = new Site(ports.site);
  let front: Http2Front | null = null;
  let phone: SlowPhone | null = null;
  let failed: { readonly reason: unknown } | null = null;
  try {
    await site.serve(OLD_BUILD);
    front = await Http2Front.start(ports.front, site.origin);
    phone = await SlowPhone.make(front, setting);
    await use({ site, phone });
  } catch (reason) {
    failed = { reason };
  }
  const stopped = await Promise.allSettled([phone?.throwAway(), front?.stop()]);
  await site.stop();
  // The test's own failure first; then anything that couldn't be stopped.
  if (failed !== null) throw failed.reason;
  for (const one of stopped) if (one.status === 'rejected') throw one.reason;
}

test.describe('on a £150 to £250 phone, on slow 4G (step 4p)', () => {
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a hook's first argument to know what it uses, here nothing.
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== 'phone-360', 'Timed once, at 360px.');
  });
  test.setTimeout(600_000);

  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a test's first argument to know what it uses, here nothing.
  test('a first visit, Home from cold and warm, a change, and the offline helper after an update, each within its aim', async ({}, info) => {
    await onASlowPhone(info, { example: true }, async ({ site, phone }) => {
      // 1. The first visit on slow 4G: nothing on the phone yet.
      let page = await phone.open({ slow4g: true });
      await page.context().addInitScript(WATCH, FIGURES);
      phone.startCounting();
      const first = await timeHome(page, () => page.goto('/app/'));
      const beforeFigures = phone.downloads();
      const drawnAt = async () =>
        (await page.evaluate(() => Reflect.get(window, '__figuresDrawn'))) as number | null;
      await expect
        .poll(drawnAt, { message: "the frame Home's figures were first drawn in" })
        .toBeGreaterThan(0);
      const figuresDrawn = ((await drawnAt()) ?? Number.POSITIVE_INFINITY) - beforeFigures.since;
      // The engine's worker started with the page, so its file came alongside the app's own (D721).
      const { workerStart, loaded } = await page.evaluate(() => {
        const worker = (
          performance.getEntriesByType('resource') as PerformanceResourceTiming[]
        ).find((one) => new URL(one.name).pathname.startsWith('/engine-worker-'));
        const page = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
        return { workerStart: worker?.startTime ?? null, loaded: page.loadEventStart };
      });
      expect(workerStart, 'the engine worker file').not.toBeNull();
      // Before the app's own scripts had all arrived; it used to wait until after.
      expect(workerStart ?? Number.POSITIVE_INFINITY).toBeLessThan(loaded);
      // On a slowed phone the skeleton shows first, in the shape of Home's cards, and never a spinner.
      expect(await page.evaluate(() => Reflect.get(window, '__skeleton'))).toBe(true);
      expect(await page.evaluate(() => Reflect.get(window, '__spinners'))).toEqual([]);
      // The offline helper waits until Home is usable, then has everything within a minute (D722, D723).
      await expect
        .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), {
          timeout: 120_000,
        })
        .toBe(true);
      const firstHelper = phone.downloads();
      const helperStarted = firstHelper.helperFirstAt ?? Number.POSITIVE_INFINITY;
      const helperTook = Date.now() - firstHelper.since - helperStarted;

      // 2. Home from cold: the phone's browser closed and opened again, three times.
      const cold: number[] = [];
      for (let run = 0; run < 3; run += 1) {
        page = await phone.open({ slow4g: true });
        await page.context().addInitScript(WATCH, FIGURES);
        cold.push((await timeHome(page, () => page.goto('/app/'))).charts);
      }

      // 3. Home from warm: opened again while the browser is still running, five times.
      const warm: number[] = [];
      for (let run = 0; run < 5; run += 1)
        warm.push((await timeHome(page, () => page.reload())).charts);

      // 4. A change: Mark as paid on a payment in Next due, until Home shows the new figures.
      const change: number[] = [];
      for (let run = 0; run < 5; run += 1) {
        await page
          .getByTestId('next-due')
          .getByRole('button', { name: /^Family loan/ })
          .click();
        const sheet = page.getByRole('dialog', { name: 'Family loan' });
        await expect(sheet).toBeVisible();
        const started = Date.now();
        await sheet.getByRole('button', { name: 'Mark as paid' }).click();
        await expect(page.getByTestId('undo-bar')).toContainText('Family loan marked as paid.');
        await expect(page.getByTestId('next-due')).not.toContainText('Family loan');
        change.push(Date.now() - started);
        await page.getByTestId('undo-bar').getByRole('button', { name: 'Undo' }).click();
        await expect(page.getByTestId('next-due')).toContainText('Family loan');
      }
      const taps = (await page.evaluate(() => Reflect.get(window, '__taps'))) as number[];

      // 5. An update: the new version put live, and the offline helper fetching what changed.
      await site.serve(NEW_BUILD);
      phone.startCounting();
      const updateStarted = Date.now();
      await page.evaluate(async () => {
        await (await navigator.serviceWorker.getRegistration())?.update();
      });
      // The phone loads the new version by itself once it's here (D594): its helper says so.
      await expect
        .poll(
          () =>
            page
              .evaluate(async () => {
                const registration = await navigator.serviceWorker.getRegistration();
                if (registration?.installing !== null || registration.waiting !== null) return null;
                const answer = await fetch('/offline-version.json');
                return ((await answer.json()) as { build: string }).build;
              })
              .catch(() => null),
          { timeout: 120_000, intervals: [500] },
        )
        .toBe('update-test');
      const updateTook = Date.now() - updateStarted;
      const update = phone.downloads();

      const report = {
        phone: phone.calibrated,
        firstVisit: { ...first, drawn: figuresDrawn, ...summary(beforeFigures) },
        helperFirstVisit: { startedAt: helperStarted, took: helperTook, ...summary(firstHelper) },
        cold,
        coldMiddle: middle(cold),
        warm,
        warmMiddle: middle(warm),
        change,
        changeMiddle: middle(change),
        longestTap: Math.max(0, ...taps),
        update: { took: updateTook, ...summary(update) },
      };
      note(info, report);

      expect(first.figures).toBeLessThan(AIM.firstVisit);
      // After the frame that drew the figures; the test itself may see them a little later (D800).
      expect(helperStarted).toBeGreaterThanOrEqual(figuresDrawn);
      expect(helperTook).toBeLessThan(AIM.helper);
      expect(middle(cold)).toBeLessThan(AIM.cold);
      expect(middle(warm)).toBeLessThan(AIM.warm);
      expect(middle(change)).toBeLessThan(AIM.change);
      expect(Math.max(0, ...taps)).toBeLessThan(AIM.tap);
      expect(updateTook).toBeLessThan(AIM.helper);
    });
  });

  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a test's first argument to know what it uses, here nothing.
  test('Coming up scrolls smoothly with a year of paydays open', async ({}, info) => {
    await onASlowPhone(info, { example: true }, async ({ phone }) => {
      const page = await phone.open({ slow4g: false });
      await page.goto('/app/coming-up/');
      await expect(page.getByTestId('period').first()).toBeVisible();
      // A year ahead, every payday open: the longest Coming up most people would ever scroll.
      for (let month = 3; month < 12; month += 1) {
        await page.getByRole('button', { name: 'Show another month' }).click();
      }
      const closed = page.locator(
        '[data-testid="period"][data-open="false"] > :is(h3, h4) > button',
      );
      for (let left = await closed.count(); left > 0; left -= 1) await closed.first().click();
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        const frames: number[] = [];
        const long: {
          duration: number;
          blocking: number;
          script: number;
          scripts: string[];
        }[] = [];
        Reflect.set(window, '__frames', frames);
        Reflect.set(window, '__long', long);
        // A frame over 50 ms is a long one (W3C Long Animation Frames); its scripts say whose work it was.
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & {
            blockingDuration: number;
            scripts: { duration: number; invoker: string; sourceURL: string }[];
          })[]) {
            long.push({
              duration: entry.duration,
              blocking: entry.blockingDuration,
              script: entry.scripts.reduce((sum, one) => sum + one.duration, 0),
              scripts: entry.scripts.map(
                (one) =>
                  `${one.invoker} ${one.sourceURL.split('/').pop()} ${Math.round(one.duration)}ms`,
              ),
            });
          }
        }).observe({ type: 'long-animation-frame' });
        const tick = (time: number) => {
          frames.push(time);
          if (Reflect.get(window, '__stop') !== true) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      // A finger's scroll as the browser plays it: a wheel, as headless Chrome plays no touch scroll.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.synthesizeScrollGesture', {
        x: 180,
        y: 400,
        yDistance: -(height - 780),
        speed: 2000,
        gestureSourceType: 'mouse',
      });
      const scrolled = await page.evaluate(() => {
        Reflect.set(window, '__stop', true);
        return {
          frames: Reflect.get(window, '__frames') as number[],
          long: Reflect.get(window, '__long') as { blocking: number; script: number }[],
          y: window.scrollY,
        };
      });
      const gaps = scrolled.frames
        .slice(1)
        .map((time, at) => time - (scrolled.frames[at] as number));
      // On time for a 60 Hz screen: a frame every 16.7 ms, with 3 ms for the timer's own wobble.
      const onTime = gaps.filter((gap) => gap <= 20).length / Math.max(1, gaps.length);
      // A long frame is PrePenny's when its own work in it was long: a task over 50 ms, or scripts taking a frame's 16 ms.
      const ours = scrolled.long.filter((frame) => frame.blocking > 0 || frame.script >= 16);
      note(info, {
        phone: phone.calibrated,
        height,
        scrolledTo: scrolled.y,
        frames: gaps.length,
        onTime,
        longestGap: Math.max(...gaps),
        longFrames: scrolled.long,
      });
      expect(scrolled.y).toBeGreaterThan(height - 780 - 100);
      // RAIL: each frame in its 16 ms; the aim is 95% on time (D725). Chrome's
      // slowdown itself pauses the page now and then, which a phone doesn't,
      // so the share can dip there on a busy computer: below 90% means
      // something else holds the frames up. And no long frame may be
      // PrePenny's own work.
      expect(onTime).toBeGreaterThanOrEqual(0.9);
      expect(ours).toEqual([]);
    });
  });

  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a test's first argument to know what it uses, here nothing.
  test('the speed page: the engine, Home, the charts and a change, each within its aim', async ({}, info) => {
    await onASlowPhone(info, {}, async ({ phone }) => {
      const page = await phone.open({ slow4g: false });
      await page.goto('/speed/');
      await page.getByRole('button', { name: 'Start the speed check' }).click();
      const results = page.getByTestId('speed-results');
      await expect(results).toBeVisible({ timeout: 300_000 });
      const times = JSON.parse((await results.getAttribute('data-results')) ?? '{}') as Record<
        keyof typeof AIMS,
        number
      > & { score: number };
      note(info, { phone: phone.calibrated, speedPage: times });
      // Brief 5.8: 24 months of 100 payments in under 50 milliseconds, in the app's own worker.
      for (const measure of Object.keys(AIMS) as (keyof typeof AIMS)[]) {
        expect(times[measure], measure).toBeLessThan(AIMS[measure]);
      }
      await expect(results).not.toContainText('Slower than the aim.');
    });
  });
});

test('Home shows a skeleton while the plan is worked out, never a spinner', async ({ browser }) => {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    Reflect.set(window, '__prepennyTestSetting', { example: true });
  });
  const page = await context.newPage();
  await page.addInitScript(WATCH, FIGURES);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto('/app/');
  await expect(page.getByTestId('balance')).toHaveText(FIGURES.balance);
  expect(await page.evaluate(() => Reflect.get(window, '__spinners'))).toEqual([]);
  expect(await page.evaluate(() => Reflect.get(window, '__skeleton'))).toBe(true);
  await context.close();
});

// biome-ignore lint/correctness/noEmptyPattern: Playwright reads a test's first argument to know what it uses, here nothing.
test("what Home downloads before its figures stays small, and holds none of the engine's editing or the support form (D720)", async ({}, info) => {
  test.skip(info.project.name !== 'phone-360', 'The build is the same at every size.');
  const html = readFileSync(join(APP, 'out', 'app', 'index.html'), 'utf8');
  const scripts = [
    ...new Set(
      [...html.matchAll(/<script\b[^>]*\bsrc="(\/_next\/static\/[^"]+\.js)"[^>]*>/g)]
        .filter((match) => !/\bnoModule\b/i.test(match[0]))
        .map((match) => match[1] as string),
    ),
  ];
  const code = scripts.map((path) => readFileSync(join(APP, 'out', path)));
  const sent = code.reduce((sum, file) => sum + brotliCompressSync(file).length, 0);
  console.log(`Home's scripts: ${scripts.length} files, ${kb(sent)} KB as sent.`);
  expect(kb(sent)).toBeLessThanOrEqual(HOME_SCRIPTS_MOST_KB);
  const all = code.map((file) => file.toString('utf8')).join('\n');
  // The engine's editing, by its own refusal for a broken plan: it works in the worker.
  expect(all).not.toContain('edit-breaks-plan');
  // Something looks wrong's form, by the pictures it accepts: fetched when it's first opened.
  expect(all).not.toContain('image/png,image/jpeg');
});

// biome-ignore lint/correctness/noEmptyPattern: Playwright reads a test's first argument to know what it uses, here nothing.
test('the offline helper leaves out what no browser asks for, and fetches 32 files at once (D723)', async ({}, info) => {
  test.skip(info.project.name !== 'phone-360', 'The build is the same at every size.');
  const helper = readFileSync(join(APP, 'out', 'sw.js'), 'utf8');
  const urls = [...helper.matchAll(/url:"([^"]+)"/g)].map((match) => match[1] as string);
  expect(urls.length).toBeGreaterThan(200);
  expect(urls.filter((url) => url.endsWith('__next._full.txt'))).toEqual([]);
  // Every page opens with no signal after one visit (D269, D270), the speed page too.
  expect(urls).toContain('speed/index.html');
  const html = readFileSync(join(APP, 'out', 'app', 'index.html'), 'utf8');
  const oldBrowsers = [...html.matchAll(/<script\b[^>]*\bsrc="\/([^"]+)"[^>]*\bnoModule\b/gi)].map(
    (match) => match[1] as string,
  );
  expect(oldBrowsers.length).toBeGreaterThan(0);
  for (const old of oldBrowsers) expect(urls).not.toContain(old);
  // Every screen's own data the app asks for is still kept: its tree, its page and index.txt.
  expect(urls).toContain('app/coming-up/__next._tree.txt');
  expect(urls).toContain('app/coming-up/index.txt');
  expect(helper).toContain('concurrency:32');
});

test("an app screen at rest doesn't keep reading the phone's database (D728)", async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'phone-360', 'Once, at 360px.');
  const context = await browser.newContext();
  await context.addInitScript(() => {
    Reflect.set(window, '__prepennyTestSetting', { example: true });
    const opened: number[] = [];
    Reflect.set(window, '__opened', opened);
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name: string, version?: number) => {
      opened.push(performance.now());
      return open(name, version);
    };
  });
  const page = await context.newPage();
  for (const path of ['/app/', '/app/coming-up/', '/app/debts/', '/app/more/']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeAttached();
    await page.waitForTimeout(2000);
    const from = await page.evaluate(() => performance.now());
    await page.waitForTimeout(3000);
    const during = await page.evaluate(
      (start) => (Reflect.get(window, '__opened') as number[]).filter((at) => at >= start).length,
      from,
    );
    // Step 4p found every app screen opening it about 600 times a second, all the time.
    expect(during, path).toBeLessThanOrEqual(3);
  }
  await context.close();
});
