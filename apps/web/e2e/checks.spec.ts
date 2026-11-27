// Every check, across the whole app (step 2h), at 320px and 360px wide, in
// light and dark: every screen and every sheet, on Sam's example plan, is
// checked by axe against WCAG 2.2 AA (contrast included); says what it's for
// in one plain sentence (D213); stays readable with text at 200% with every
// tap target 44px or more, and since step 4o (D712) with text at 400%, with
// wider spacing and zoomed to 400% on a laptop; can be used with the keyboard alone, with focus
// always shown; gives every control a name screen readers say; and sends
// nothing anywhere: every request is PrePenny loading its own files, and no
// amount, payment name or note is written to the browser's console. With
// reduced motion on, nothing moves.

import { expect, type Page, type Request } from '@playwright/test';
import { layoutProblems, openPeriod, period } from './coming-up.ts';
import { keyboardGoesRound, noAxeProblems, openScreen, SCREENS, SHEETS } from './every-screen.ts';
import { openOnExample, test } from './fixtures.ts';
import { veryLargeTextProblems, widerSpacingProblems, zoomedProblems } from './large-text.ts';
import { helperInCharge } from './offline-helper.ts';

/**
 * Amounts, names and notes from Sam's example, and what the tests type, that
 * must never reach a log or a request (CLAUDE.md, brief 7.2): amounts as
 * people read them and as whole pence, as they're stored.
 */
const PRIVATE = [
  '267.54',
  '26754',
  '£4.53',
  '603.06',
  '60306',
  '54.85',
  '5485',
  '452.17',
  '45217',
  '503.06',
  'Family loan',
  'Driving lesson',
  'Rent',
  'Pay-later card',
  'Car MOT',
  'Warehouse job',
];

/** Notes any load the security policy blocks, from the page's very first moment. */
const WATCH_POLICY = () => {
  const blocked: string[] = [];
  Reflect.set(window, '__blocked', blocked);
  document.addEventListener('securitypolicyviolation', (event) => {
    blocked.push(`${event.violatedDirective} ${event.blockedURI}`);
  });
};

/**
 * Watches everything the browser sends and writes while a test runs: every
 * page and the offline helper too (the context, not one page), and every
 * console message, page error and blocked load.
 */
function watch(page: Page) {
  const requests: Request[] = [];
  const console: string[] = [];
  page.context().on('request', (request) => requests.push(request));
  page.on('console', (message) => console.push(`${message.type()}: ${message.text()}`));
  page.on('pageerror', (error) => console.push(`pageerror: ${error.message}`));
  void page.addInitScript(WATCH_POLICY);
  return {
    /** Every request is a GET or HEAD of PrePenny's own files, with nothing private in it. */
    async expectNothingSent({ notFound = false } = {}) {
      for (const request of requests) {
        const url = new URL(request.url());
        expect(url.origin, request.url()).toBe('http://127.0.0.1:4173');
        // GET for its files, and HEAD when Next.js checks a page it links to exists.
        expect(['GET', 'HEAD'], request.url()).toContain(request.method());
        expect(request.postData(), request.url()).toBeNull();
        for (const word of PRIVATE) {
          expect(decodeURIComponent(request.url()), request.url()).not.toContain(word);
        }
      }
      // PrePenny writes nothing to the console: no warning, no error, and so no amount or name.
      // The not-found page is answered "404, not found", which the browser notes itself.
      const own = (line: string) =>
        !line.startsWith('log: ') &&
        !line.startsWith('debug: ') &&
        !(notFound && line.includes('status of 404')) &&
        // The browser's own note that the computer's network changed, as when
        // GitHub's part 3 starts the local Supabase beside its first tests
        // (D344). It names nothing of PrePenny's and holds no data.
        line !== 'error: Failed to load resource: net::ERR_NETWORK_CHANGED' &&
        // The browser's own note when Next.js preloads a later screen's style sheet: no data in it.
        !/^warning: The resource \S+\/_next\/static\/\S+\.css was preloaded using link preload but not used/.test(
          line,
        );
      expect(console.filter(own)).toEqual([]);
      for (const line of console) {
        for (const word of PRIVATE) expect(line).not.toContain(word);
      }
      expect(await page.evaluate(() => Reflect.get(window, '__blocked') ?? [])).toEqual([]);
    },
  };
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Every screen, in ${colorScheme} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    for (const screen of SCREENS) {
      test(`${screen.path} passes every check`, async ({ page }) => {
        const watching = watch(page);
        await openScreen(page, screen.path, screen.heading);
        // It says what it's for, in one plain sentence (D213).
        if (screen.purpose !== null) {
          await expect(page.getByText(screen.purpose, { exact: true }).first()).toBeVisible();
        }
        await noAxeProblems(page);
        await keyboardGoesRound(page);
        // Every tap target 44px or more at the usual text size too (step 4o).
        expect(await layoutProblems(page), 'at the usual text size').toEqual([]);
        // Text at 400%, wider spacing (WCAG 1.4.12) and a laptop zoomed to 400% (WCAG 1.4.10), step 4o (D712).
        expect(await veryLargeTextProblems(page), 'with text at 400%').toEqual([]);
        expect(await widerSpacingProblems(page), 'with wider spacing').toEqual([]);
        expect(await zoomedProblems(page), 'zoomed to 400%').toEqual([]);
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
        expect(await layoutProblems(page), 'with text at 200%').toEqual([]);
        await watching.expectNothingSent({ notFound: screen.path === '/app/no-such-page/' });
      });
    }
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Every sheet, in ${colorScheme} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    for (const sheet of SHEETS) {
      test(`${sheet.title}, from ${sheet.path}, passes every check`, async ({ page }) => {
        const watching = watch(page);
        await openScreen(page, sheet.path, sheet.heading);
        await sheet.open(page);
        const dialog = page.locator('dialog[open]');
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole('heading').first()).toHaveText(sheet.title);
        // Its first line says what it's for (D213), and screen readers hear it.
        const describedBy = await dialog.getAttribute('aria-describedby');
        expect(describedBy).not.toBeNull();
        await expect(page.locator(`[id="${describedBy}"]`)).not.toHaveText('');
        // Focus goes into the sheet, stays there, and shows.
        await expect
          .poll(() => page.evaluate(() => document.activeElement?.closest('dialog[open]') !== null))
          .toBe(true);
        await noAxeProblems(page);
        await keyboardGoesRound(page, dialog);
        expect(await layoutProblems(page), 'at the usual text size').toEqual([]);
        // Text at 400%, wider spacing (WCAG 1.4.12) and a laptop zoomed to 400% (WCAG 1.4.10), step 4o (D712).
        expect(await veryLargeTextProblems(page), 'with text at 400%').toEqual([]);
        expect(await widerSpacingProblems(page), 'with wider spacing').toEqual([]);
        expect(await zoomedProblems(page), 'zoomed to 400%').toEqual([]);
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
        expect(await layoutProblems(page), 'with text at 200%').toEqual([]);
        // Escape closes it, and focus goes back to what opened it (D188, WCAG 2.4.3).
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect
          .poll(() => page.evaluate(() => document.activeElement !== document.body))
          .toBe(true);
        await watching.expectNothingSent();
      });
    }
  });
}

test('with reduced motion, nothing on screen moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/app/coming-up/');
  await expect(page.getByTestId('period').first()).toBeVisible();
  await page.getByRole('button', { name: 'Change view', exact: true }).click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  expect(
    await page.evaluate(
      () => document.getAnimations().filter((one) => one.playState === 'running').length,
    ),
  ).toBe(0);
  // Without it, the sheet rises into place.
  await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'Change view', exact: true }).click();
  expect(
    await page.evaluate(
      () => getComputedStyle(document.querySelector('dialog[open]') as Element).animationName,
    ),
  ).not.toBe('none');
});

/**
 * Keeps count of the page's requests still open, from before it opens, so a
 * test can wait until it has been quiet a while. Playwright's own
 * "networkidle" is reached once only, on the first load, and doesn't wait
 * for anything after it.
 */
function quietWatch(page: Page) {
  const open = new Set<Request>();
  let lastAt = Date.now();
  page.on('request', (request) => {
    open.add(request);
    lastAt = Date.now();
  });
  const finished = (request: Request) => {
    open.delete(request);
    lastAt = Date.now();
  };
  page.on('requestfinished', finished);
  page.on('requestfailed', finished);
  /**
   * Waits until no request has been open for half a second from now: one the
   * page has just started can reach the test a moment after it starts.
   */
  return () => {
    const from = Date.now();
    return expect
      .poll(() => open.size === 0 && Date.now() - Math.max(lastAt, from) >= 500, {
        intervals: [50],
      })
      .toBe(true);
  };
}

test('making changes sends nothing anywhere', async ({ page }) => {
  const quiet = quietWatch(page);
  await page.goto('/app/');
  await expect(page.getByTestId('balance')).toBeVisible();
  // At rest first, as a phone is a moment after PrePenny opens: the offline
  // helper in charge, and the look for a newer version it starts as it takes
  // charge finished (lib/update.ts). Since step 4p the helper starts once
  // Home's figures show (D722), so on a busy machine it could take charge
  // while the changes below were being made, and its look was counted (D730).
  await helperInCharge(page);
  await quiet();
  const sent: string[] = [];
  page.on('request', (request) => sent.push(`${request.method()} ${request.url()}`));
  // A new payment, I spent with a new budget, a tick, and an undo.
  await page.getByRole('button', { name: 'Add a payment', exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add a payment' });
  await add.getByLabel('Name', { exact: true }).fill('Car MOT');
  await add.getByLabel('Amount', { exact: true }).fill('54.85');
  await add.getByRole('button', { name: 'Add payment' }).click();
  await expect(add).toBeHidden();
  await page.getByTestId('undo-bar').getByRole('button', { name: 'Undo' }).click();
  await page
    .getByTestId('next-due')
    .getByRole('button', { name: /^Spending money until payday/ })
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark as paid' }).click();
  await expect(page.getByTestId('undo-bar')).toContainText('marked as paid');
  // Pages the app opens next are its own files (Next.js fetches each screen's part as a file).
  for (const line of sent) expect(line).toMatch(/^GET http:\/\/127\.0\.0\.1:4173\//);
  expect(sent).toEqual([]);
});

test("every page is sent with its security rules: only PrePenny's own files, and no referrer", async ({
  request,
}) => {
  for (const path of ['/', '/setup/', '/app/', '/app/debt/#id=family-loan', '/pay-calculator/']) {
    const response = await request.get(path);
    const headers = response.headers();
    expect(headers['content-security-policy'], path).toContain("default-src 'self'");
    expect(headers['content-security-policy'], path).toContain("connect-src 'self'");
    expect(headers['content-security-policy'], path).toContain("font-src 'self'");
    expect(headers['referrer-policy'], path).toBe('no-referrer');
    expect(headers['x-content-type-options'], path).toBe('nosniff');
    expect(headers['permissions-policy'], path).toContain('camera=()');
  }
});

/** The keys in the browser's two small stores, and the phone database's device settings. */
async function keptOnPhone(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const keys = [
      ...Object.keys(localStorage).map((key) => `local: ${key}`),
      ...Object.keys(sessionStorage).map((key) => `session: ${key}`),
    ];
    const device = await new Promise<string[]>((resolve) => {
      const open = indexedDB.open('prepenny');
      open.onerror = () => resolve([]);
      open.onsuccess = () => {
        const db = open.result;
        if (!db.objectStoreNames.contains('device')) {
          db.close();
          resolve([]);
          return;
        }
        const all = db.transaction('device').objectStore('device').getAllKeys();
        all.onsuccess = () => {
          db.close();
          resolve((all.result as string[]).map((key) => `device: ${key}`));
        };
      };
    });
    return [...keys, ...device];
  });
}

test.describe("what's kept on the phone", () => {
  test("the public calculator's pay is forgotten once setup has it, or when the example is chosen instead", async ({
    browser,
  }) => {
    for (const next of ['setup', 'example'] as const) {
      // A phone with nothing on it, not the example.
      const context = await browser.newContext({ viewport: { width: 360, height: 780 } });
      const page = await context.newPage();
      const watching = watch(page);
      await page.goto('/pay-calculator/');
      await page.getByLabel('Hours', { exact: true }).fill('34.5');
      await page.getByLabel('Pay an hour', { exact: true }).fill('12.71');
      await page.getByRole('button', { name: 'Work out take-home pay' }).click();
      await page.getByRole('button', { name: 'Start a free plan with this pay' }).click();
      await expect(page.getByRole('button', { name: 'Make my plan' })).toBeVisible();
      // Kept for this tab only, never in the web address.
      expect(await keptOnPhone(page)).toContain('session: prepenny-pay-draft');
      expect(page.url()).not.toContain('438');
      if (next === 'setup') {
        await page.getByRole('button', { name: 'Make my plan' }).click();
        await page.getByLabel('Type what your bank shows today').fill('100');
        await page.getByRole('button', { name: 'Next', exact: true }).click();
        await expect(
          page.getByText('Your take-home pay from the calculator is filled in below'),
        ).toBeVisible();
      } else {
        await page.getByRole('button', { name: 'Look at an example plan' }).click();
        await expect(page.getByTestId('balance')).toBeVisible();
      }
      const kept = await keptOnPhone(page);
      expect(kept.filter((key) => key.includes('pay-draft'))).toEqual([]);
      await watching.expectNothingSent();
      await context.close();
    }
  });

  test("practice changes are forgotten once they're kept, thrown away, or the example starts again", async ({
    page,
  }) => {
    const practiseOnce = async (amount: string) => {
      await page.goto('/app/what-if/');
      await expect(page.getByTestId('side-by-side')).toBeVisible();
      await openPeriod(page, '2026-10-30');
      await period(page, '2026-10-30')
        .getByRole('button', { name: /^Pay Fri/ })
        .click();
      const sheet = page.getByRole('dialog', { name: 'Pay' });
      await sheet.getByLabel('Amount').fill(amount);
      await sheet.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByTestId('practice-list')).toBeVisible();
      await expect.poll(() => keptOnPhone(page)).toContain('device: what-if|example');
    };
    const gone = async () =>
      expect
        .poll(async () => (await keptOnPhone(page)).filter((key) => key.includes('what-if')))
        .toEqual([]);

    await practiseOnce('503.06');
    await page.getByRole('button', { name: 'Throw them away' }).click();
    await page
      .getByRole('dialog', { name: 'Throw them away' })
      .getByRole('button', { name: 'Throw them away' })
      .click();
    await gone();

    await practiseOnce('503.06');
    await page.getByRole('button', { name: 'Keep these changes' }).click();
    await expect(page.getByTestId('undo-bar')).toBeVisible();
    await gone();

    await practiseOnce('490');
    await page.goto('/app/more/');
    await page.getByRole('button', { name: 'Start again with the example' }).click();
    await page
      .getByRole('dialog', { name: 'Start again with the example' })
      .getByRole('button', { name: 'Start again', exact: true })
      .click();
    await gone();
  });
});

// On a laptop: the same app in a centred column (brief Part 6). The owner saw
// the welcome sit right of the middle at about 1150 to 1330px wide (step 3c),
// so every screen is checked once, at 1280px in light: its column is in the
// middle, to the pixel, and nothing makes the page scroll sideways.
const LAPTOP_SCREENS = [
  { path: '/', heading: 'PrePenny' },
  { path: '/setup/', heading: 'PrePenny' },
  { path: '/sign-in/', heading: 'Sign in' },
  { path: '/pay-calculator/', heading: 'Take-home pay calculator' },
  { path: '/app/', heading: 'Home' },
  { path: '/app/coming-up/', heading: 'Coming up' },
  { path: '/app/debts/', heading: 'Debts' },
  { path: '/app/debt/#id=family-loan', heading: 'Family loan' },
  { path: '/app/more/', heading: 'More' },
  { path: '/app/accounts/', heading: 'Accounts' },
  { path: '/app/what-if/', heading: 'What if' },
] as const;

test('on a laptop, 1280px wide, every screen sits in the middle', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-360', 'One width, once.');
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    colorScheme: 'light',
    locale: 'en-GB',
    timezoneId: 'Europe/London',
    ...(info.project.use.baseURL === undefined ? {} : { baseURL: info.project.use.baseURL }),
  });
  await openOnExample(context);
  const page = await context.newPage();
  for (const { path, heading } of LAPTOP_SCREENS) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    const placed = await page.evaluate(() => {
      const main = document.querySelector('main') as HTMLElement;
      const box = main.getBoundingClientRect();
      const page = document.documentElement;
      return {
        left: Math.round(box.left),
        right: Math.round(page.clientWidth - box.right),
        sideways: page.scrollWidth - page.clientWidth,
      };
    });
    expect(Math.abs(placed.left - placed.right), `${path} is in the middle`).toBeLessThanOrEqual(1);
    expect(placed.sideways, `${path} doesn't scroll sideways`).toBe(0);
  }
  await context.close();
});
