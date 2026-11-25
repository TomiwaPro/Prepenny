// Step 4n-2's pictures for the owner (D629): Home with its three charts and
// the light and dark switch, Debts with its debt-free chart, Budgets with a
// bar for each budget, and Coming up and More with fewer words, at 360px in
// light and dark, with Coming up's "How to read this" and Debts' "? Why"
// sheets open. Budgets uses Sam's example with two budgets added, since the
// example has none (D180). Taken only when asked, into docs/screens/4n-2:
//
//   SCREENS=1 pnpm e2e --project phone-360 screens-4n-2

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { type PlanRecords, parsePounds } from '@prepenny/engine';
import { examplePlan } from '../data/example-plan.ts';
import { TEST_SETTING_KEY } from '../lib/test-setting.ts';
import { openOnExample, settingScript } from './fixtures.ts';

const folder = join(import.meta.dirname, '..', '..', '..', 'docs', 'screens', '4n-2');

test.skip(process.env.SCREENS === undefined, 'Screenshots are taken only when asked.');

/** Sam's example with Travel at £25 a week, £4.00 spent, and Food at £60 a week, £41.50 spent. */
const withBudgets: PlanRecords = {
  ...examplePlan,
  budgets: [
    {
      id: 'travel',
      accountId: 'current',
      name: 'Travel',
      amount: parsePounds('25.00'),
      every: 'week',
      leaves: 'at-start',
      rollOver: false,
      startsOn: '2026-10-23',
      createdAt: '2026-10-23T09:00:00Z',
    },
    {
      id: 'food',
      accountId: 'current',
      name: 'Food',
      amount: parsePounds('60.00'),
      every: 'week',
      leaves: 'at-start',
      rollOver: false,
      startsOn: '2026-10-23',
      createdAt: '2026-10-23T09:05:00Z',
    },
  ],
  spends: [
    {
      id: 'bus-24-oct',
      budgetId: 'travel',
      amount: parsePounds('4.00'),
      spentOn: '2026-10-24',
      recordedAt: '2026-10-24T17:00:00Z',
    },
    {
      id: 'shop-24-oct',
      budgetId: 'food',
      amount: parsePounds('41.50'),
      spentOn: '2026-10-24',
      recordedAt: '2026-10-24T18:00:00Z',
    },
  ],
};

const shots: readonly {
  readonly name: string;
  readonly path: string;
  readonly ready: string;
  readonly plan?: PlanRecords;
  /** Opens a sheet; the picture is then the phone's screen, not the whole page. */
  readonly open?: (page: Page) => Promise<void>;
}[] = [
  { name: 'home', path: '/app/', ready: 'chart-months' },
  { name: 'coming-up', path: '/app/coming-up/', ready: 'plan-lowest' },
  {
    name: 'coming-up-how-to-read',
    path: '/app/coming-up/',
    ready: 'plan-lowest',
    open: async (page) => {
      await page.getByRole('button', { name: 'How to read this' }).click();
      await expect(page.getByTestId('how-to-read')).toBeVisible();
    },
  },
  { name: 'debts', path: '/app/debts/', ready: 'debt-free-chart' },
  {
    name: 'debts-owed-why',
    path: '/app/debts/',
    ready: 'debt-free-chart',
    open: async (page) => {
      await page.getByTestId('owed-why').click();
      await expect(page.getByTestId('why-sheet')).toBeVisible();
    },
  },
  { name: 'budgets', path: '/app/budgets/', ready: 'budget-meter', plan: withBudgets },
  { name: 'more', path: '/app/more/', ready: 'more-links' },
];

for (const colorScheme of ['light', 'dark'] as const) {
  for (const shot of shots) {
    test(`Step 4n-2: ${shot.name} at 360px in ${colorScheme}`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width: 360, height: 780 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        colorScheme,
        // Sheets open at once, so a picture never catches one rising.
        reducedMotion: 'reduce',
        locale: 'en-GB',
        timezoneId: 'Europe/London',
      });
      await openOnExample(context);
      if (shot.plan !== undefined) {
        await context.addInitScript(settingScript, [
          TEST_SETTING_KEY,
          { plan: shot.plan },
        ] as const);
      }
      const page = await context.newPage();
      await page.goto(shot.path);
      await expect(page.getByTestId(shot.ready).first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      mkdirSync(folder, { recursive: true });
      const file = join(folder, `${shot.name}-360-${colorScheme}.png`);
      if (shot.open === undefined) {
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.setViewportSize({ width: 360, height: Math.max(height, 780) });
        await page.screenshot({ path: file });
      } else {
        await shot.open(page);
        await page.screenshot({ path: file });
      }
      await context.close();
    });
  }
}

test('Step 4n-2: the top of Home at 320px, with the switch beside the name', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 568 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: 'light',
    locale: 'en-GB',
    timezoneId: 'Europe/London',
  });
  await openOnExample(context);
  const page = await context.newPage();
  await page.goto('/app/');
  await expect(page.getByTestId('lowest-point')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  mkdirSync(folder, { recursive: true });
  await page.screenshot({ path: join(folder, 'home-top-320-light.png') });
  await context.close();
});
