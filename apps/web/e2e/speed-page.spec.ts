// The speed page (step 4p, D724), at /speed/, linked from nowhere: after a
// run, at 320px and 360px, in light and dark, with axe and very large text.
// It never opens the phone's database, so it never reads or changes anyone's
// own plan; it sends nothing anywhere; its results are in plain words and
// copy as text. The page before a run is in the every-screen checks
// (e2e/every-screen.ts). Its times on a £150 to £250 phone are checked in
// e2e/speed.spec.ts.

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { strings } from '../strings/en-GB.ts';
import { layoutProblems } from './coming-up.ts';
import { noAxeProblems } from './every-screen.ts';
import { veryLargeTextProblems } from './large-text.ts';

const t = strings.speedCheck;
const APP = join(import.meta.dirname, '..');

/** Counts every time the page opens a database, from its very first moment. */
const COUNT_DATABASES = () => {
  const opened: string[] = [];
  Reflect.set(window, '__databasesOpened', opened);
  const open = indexedDB.open.bind(indexedDB);
  indexedDB.open = (name: string, version?: number) => {
    opened.push(name);
    return open(name, version);
  };
};

async function storedOnThePhone(page: Page) {
  return page.evaluate(async () => ({
    kept: Object.keys(localStorage).sort(),
    tab: Object.keys(sessionStorage).sort(),
    databases: (await indexedDB.databases()).map((one) => one.name).sort(),
  }));
}

async function runTheCheck(page: Page) {
  await page.getByRole('button', { name: t.start }).click();
  const results = page.getByTestId('speed-results');
  await expect(results).toBeVisible({ timeout: 120_000 });
  return results;
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the speed check runs, says each result in words, and copies them, in ${colorScheme} mode`, async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    // A phone with PrePenny on it already: its database, its offline helper and its settings.
    await context.addInitScript(() => {
      Reflect.set(window, '__prepennyTestSetting', { example: true });
    });
    await page.goto('/app/');
    await expect(page.getByTestId('balance')).toHaveText('£267.54');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });

    await context.addInitScript(COUNT_DATABASES);
    await page.goto('/speed/');
    await expect(page.getByRole('heading', { level: 1, name: t.heading })).toBeVisible();
    await expect(page.getByText(t.purpose)).toBeVisible();
    await page.waitForLoadState('networkidle');
    const before = await storedOnThePhone(page);
    expect(before.databases.length).toBeGreaterThan(0);

    // Nothing is sent anywhere: while it runs, only PrePenny's own files, read.
    const asked: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (request.method() !== 'GET' || url.origin !== new URL(page.url()).origin) {
        asked.push(`${request.method()} ${url.origin}${url.pathname}`);
      } else if (!/^\/(_next\/static\/|engine-worker-[0-9a-f]+\.js$)/.test(url.pathname)) {
        asked.push(`GET ${url.pathname}`);
      }
    });

    const results = await runTheCheck(page);
    await expect(page.getByTestId('speed-status')).toHaveText('');
    // The example's Home it timed is gone once it's done.
    await expect(page.getByTestId('speed-drawing')).toHaveCount(0);
    const words = (await results.textContent()) ?? '';
    for (const expected of [
      /This phone's speed score: [\d,]+\./,
      /A £150 to £250 phone, such as a Galaxy A15, scores about 900\./,
      /The engine, 24 months of 100 payments: [\d.]+ milliseconds\. Aim: under 50 milliseconds\. (Within|Slower than) the aim\./,
      /Home opening, charts included, the first time: [\d.]+ (milliseconds|seconds?)\. Aim: under 2 seconds\./,
      /Home opening again: [\d.]+ (milliseconds|seconds?)\. Aim: under 1 second\./,
      /The three charts drawn: [\d.]+ milliseconds\. Aim: under 50 milliseconds\./,
      /A change, Mark as paid, until the new figures show: [\d.]+ (milliseconds|seconds?)\. Aim: under 1 second\./,
      /Each time is the middle of several tries\./,
    ]) {
      expect(words).toMatch(expected);
    }

    await results.getByRole('button', { name: t.copy }).click();
    await expect(results.getByRole('status')).toHaveText(t.copied);
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.split('\n')[0]).toBe(t.heading);
    expect(copied).toMatch(/^PrePenny [\w.-]+, .+\.$/m);
    expect(copied).toContain('The engine, 24 months of 100 payments:');

    expect(asked).toEqual([]);
    // It never opened the phone's database, so it couldn't read or change a plan, and left everything as it was.
    expect(await page.evaluate(() => Reflect.get(window, '__databasesOpened'))).toEqual([]);
    expect(await storedOnThePhone(page)).toEqual(before);

    await noAxeProblems(page);
    expect(await layoutProblems(page)).toEqual([]);
    expect(await veryLargeTextProblems(page)).toEqual([]);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    expect(await layoutProblems(page)).toEqual([]);
  });
}

test('the speed page is linked from nowhere, and search engines are told to leave it out', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'phone-360', 'The build is the same at every size.');
  const out = join(APP, 'out');
  const pages = readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(html|txt)$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
  const linking = pages
    .filter((file) => !relative(out, file).startsWith('speed/'))
    .filter((file) => /href(=\\?"|\\?":\\?")\/speed\//.test(readFileSync(file, 'utf8')))
    .map((file) => relative(out, file));
  expect(linking).toEqual([]);
  await page.goto('/speed/');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
});
