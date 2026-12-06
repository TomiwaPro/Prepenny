// Step 4n-2 (D626 to D628, D693 to D698): Home's three charts, the light and
// dark switch, the debt-free chart, each budget's bar, the payment icons and
// every screen with fewer words, on Sam's example, at 320px and 360px (the
// two phone projects) in light and dark, with axe, 200% text and the
// keyboard. The figures are the ones brief 8.3 and the rest of the app show.

import type { Page } from '@playwright/test';
import { type PlanRecords, parsePounds } from '@prepenny/engine';
import { examplePlan } from '../data/example-plan.ts';
import { TEST_SETTING_KEY, type TestSetting } from '../lib/test-setting.ts';
import { strings } from '../strings/en-GB.ts';
import { layoutProblems } from './coming-up.ts';
import { expect, settingScript, test } from './fixtures.ts';
import { day, nav, noAxeProblems, noSidewaysScroll } from './journeys.ts';

const BIG = 'html { font-size: 200% !important; }';

async function useSetting(page: Page, setting: TestSetting) {
  await page.addInitScript(settingScript, [TEST_SETTING_KEY, setting] as const);
}

async function openHome(page: Page) {
  await page.goto('/app/');
  await expect(page.getByTestId('chart-months')).toBeVisible();
}

/** Where an element's top is on the page. */
async function topOf(page: Page, testId: string): Promise<number> {
  const box = await page.getByTestId(testId).first().boundingBox();
  if (box === null) throw new Error(`${testId} isn't drawn.`);
  return box.y;
}

/** Sam's example with Travel at £25 a week and £4.00 spent, and Food at £60 a week and £72.00 spent. */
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
      id: 'bus',
      budgetId: 'travel',
      amount: parsePounds('4.00'),
      spentOn: '2026-10-24',
      recordedAt: '2026-10-24T17:00:00Z',
    },
    {
      id: 'shop',
      budgetId: 'food',
      amount: parsePounds('72.00'),
      spentOn: '2026-10-24',
      recordedAt: '2026-10-24T18:00:00Z',
    },
  ],
};

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Step 4n-2, in ${colorScheme} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    test('1. Home: the top as it was, then the three charts under the buttons, each with its words', async ({
      page,
    }) => {
      await openHome(page);
      // Nothing above moves: the charts come after Next due, the buttons and "+ Add an account" (D693, D698).
      const order = [
        await topOf(page, 'lowest-point'),
        await topOf(page, 'next-due'),
        (await page.locator('[data-tour="actions"]').boundingBox())?.y ?? 0,
        await topOf(page, 'chart-balance'),
        await topOf(page, 'chart-pay'),
        await topOf(page, 'chart-months'),
      ];
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      // Home's Next due has no payment icons (D698).
      await expect(page.getByTestId('next-due').locator('svg')).toHaveCount(0);

      const balance = page.getByTestId('chart-balance');
      await expect(balance.getByRole('heading', { level: 2 })).toHaveText(
        'Your balance, next 8 weeks',
      );
      await expect(balance).toContainText('Warn me under £20');
      const figures = balance.locator('dl');
      await expect(figures.locator('dt')).toHaveText(['Now', 'Lowest', day('Sat 19 Dec')]);
      await expect(figures.locator('dd')).toHaveText([
        '£237.54',
        `£4.53${day('Sun 1 Nov')}Tight`,
        '£1,014.31',
      ]);
      // The picture is only a picture: its figures are in the words.
      await expect(balance.locator('[aria-hidden="true"] svg')).toHaveCount(1);

      const pay = page.getByTestId('chart-pay');
      await expect(pay.getByRole('heading', { level: 2 })).toHaveText('Where this pay goes');
      await expect(pay).toContainText(`£721.07 going out by ${day('Thu 29 Oct')}.`);
      await expect(pay.getByRole('listitem')).toHaveText([
        'Debt£591.07',
        'Other£100.00',
        'Spending money£30.00',
        'Left at the end£46.47',
      ]);
      // The same as "This pay has to cover" above it.
      await expect(page.getByTestId('this-pay')).toContainText('£721.07');

      const months = page.getByTestId('chart-months');
      await expect(months.getByRole('heading', { level: 2 })).toHaveText(
        'Next 6 months, in and out',
      );
      await expect(months).toContainText('More coming in than going out every month.');
      await noAxeProblems(page);
      await noSidewaysScroll(page);
    });

    test('2. Show the figures opens each chart as a table, by touch or keyboard', async ({
      page,
    }) => {
      await openHome(page);
      const balance = page.getByTestId('chart-balance');
      const show = balance.getByRole('button', { name: 'Show the figures' });
      await expect(show).toHaveAttribute('aria-expanded', 'false');
      await expect(balance.getByRole('table')).toBeHidden();
      await show.focus();
      await page.keyboard.press('Enter');
      const hide = balance.getByRole('button', { name: 'Hide the figures' });
      await expect(hide).toHaveAttribute('aria-expanded', 'true');
      const table = balance.getByRole('table', { name: 'Your balance, next 8 weeks' });
      await expect(table).toBeVisible();
      await expect(table.locator('thead th')).toHaveText(['Week from', 'Lowest', 'At the end']);
      await expect(table.locator('tbody tr')).toHaveCount(8);
      // Sun 25 Oct to Sat 31 Oct: £12.54 after Driving lesson, £604.53 at October's end (brief 8.3).
      await expect(table.locator('tbody tr').first()).toHaveText(
        `${day('Sun 25 Oct')}£12.54£604.53`,
      );
      await expect(table.locator('tbody tr').nth(1)).toContainText('£4.53');
      await page.keyboard.press('Space');
      await expect(show).toHaveAttribute('aria-expanded', 'false');
      await expect(table).toBeHidden();

      const months = page.getByTestId('chart-months');
      await months.getByRole('button', { name: 'Show the figures' }).click();
      const rows = months.getByRole('table').locator('tbody tr');
      await expect(rows).toHaveCount(6);
      await expect(rows.first().locator('th')).toHaveText(`October, from ${day('Sun 25 Oct')}`);
      await expect(rows.nth(1).locator('th')).toHaveText('November');
      await noAxeProblems(page);

      // With text at 200%, nothing is cut off, wider than the screen, or too small to tap.
      await page.addStyleTag({ content: BIG });
      expect(await layoutProblems(page)).toEqual([]);
    });

    test('3. the light and dark control follows the phone until tapped, and More stays the same as it', async ({
      page,
    }) => {
      await openHome(page);
      const dark = colorScheme === 'dark';
      // Its look since the owner's change (D727); what it does is as before (D694).
      const choice = page.getByRole('radiogroup', { name: 'Colours' });
      const showing = choice.getByRole('radio', { name: dark ? 'Dark' : 'Light' });
      const other = choice.getByRole('radio', { name: dark ? 'Light' : 'Dark' });
      await expect(showing).toBeChecked();
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBeUndefined();
      // The control doesn't make the line with the PrePenny name taller (D442).
      const wordmark = await page.getByText('PrePenny', { exact: true }).first().boundingBox();
      expect(wordmark?.height ?? 99).toBeLessThanOrEqual(28);

      // By keyboard: an arrow key changes it.
      await showing.focus();
      await page.keyboard.press(dark ? 'ArrowLeft' : 'ArrowRight');
      await expect(other).toBeChecked();
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(
        dark ? 'light' : 'dark',
      );
      const paper = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expect(paper).toBe(dark ? 'rgb(244, 239, 230)' : 'rgb(14, 20, 36)');
      await noAxeProblems(page);

      // It stays, and More shows the same choice.
      await page.reload();
      await expect(page.getByTestId('chart-months')).toBeVisible();
      await expect(
        page
          .getByRole('radiogroup', { name: 'Colours' })
          .getByRole('radio', { name: dark ? 'Light' : 'Dark' }),
      ).toBeChecked();
      await nav(page, 'More').click();
      const colours = page.getByRole('group', { name: 'Colours' });
      await expect(colours.getByRole('radio', { name: dark ? 'Light' : 'Dark' })).toBeChecked();
      await colours.getByRole('radio', { name: 'Match this phone' }).check();
      await nav(page, 'Home').click();
      await expect(
        page
          .getByRole('radiogroup', { name: 'Colours' })
          .getByRole('radio', { name: dark ? 'Dark' : 'Light' }),
      ).toBeChecked();
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBeUndefined();
    });

    test('4. Debts: Owed now with its "? Why", and the debt-free chart', async ({ page }) => {
      await page.goto('/app/debts/');
      const owed = page.getByTestId('owed-now');
      await expect(owed).toContainText('£3,214.86');
      await expect(page.getByText(strings.debts.purpose, { exact: true })).toBeVisible();
      const chart = page.getByTestId('debt-free-chart');
      await expect(chart.locator('p').first()).toHaveText(
        `Debt-free on ${day('Wed 15 Mar 2028')}Estimate`,
      );
      await chart.getByRole('button', { name: 'Show the figures' }).click();
      const rows = chart.getByRole('table').locator('tbody tr');
      await expect(rows).toHaveCount(7);
      await expect(rows.first()).toHaveText('Today£3,214.86');
      await expect(rows.nth(1).locator('td').first()).toHaveText('Pay-later card');
      await expect(rows.last()).toHaveText(`${day('Wed 15 Mar 2028')}Credit card£0.00`);

      // "? Why", by keyboard: it opens its sheet, and Escape closes it.
      const why = page.getByTestId('owed-why');
      await why.focus();
      await page.keyboard.press('Enter');
      const sheet = page.getByRole('dialog', { name: 'Why Owed now is £3,214.86' });
      await expect(sheet).toBeVisible();
      await expect(sheet).toContainText('You have 6 debts still owed.');
      await expect(sheet).toContainText('Family loan is counted at €1.1612 to £1.');
      await noAxeProblems(page);
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      await expect(why).toBeFocused();
      await noAxeProblems(page);
      await page.addStyleTag({ content: BIG });
      expect(await layoutProblems(page)).toEqual([]);
    });

    test('5. Budgets: a bar for each, spent against what the week has', async ({ page }) => {
      await useSetting(page, { plan: withBudgets });
      await page.goto('/app/budgets/');
      const meters = page.getByTestId('budget-meter');
      await expect(meters).toHaveCount(2);
      await expect(meters.first().locator('p')).toHaveText('£4.00 spent£21.00 left');
      // Spent more than it has: how much over, never Short's red (D696).
      await expect(meters.nth(1).locator('p')).toHaveText('£72.00 spent£12.00 over');
      const fill = meters.nth(1).locator('[class*="trackFill"]');
      const colour = await fill.evaluate((one) => getComputedStyle(one).backgroundColor);
      expect(colour).toBe(colorScheme === 'dark' ? 'rgb(242, 236, 224)' : 'rgb(20, 33, 61)');
      await noAxeProblems(page);
      await page.addStyleTag({ content: BIG });
      expect(await layoutProblems(page)).toEqual([]);
    });

    test('6. Coming up: a small picture for each payment, and "How to read this" as a sheet', async ({
      page,
    }) => {
      await page.goto('/app/coming-up/');
      const first = page.getByTestId('period').first();
      await expect(first.getByRole('button')).toHaveCount(5);
      // Each row's line under its name starts with its type's picture, hidden from screen readers.
      await expect(first.locator('li svg[aria-hidden="true"]')).toHaveCount(5);
      await page.getByRole('button', { name: 'How to read this' }).click();
      const sheet = page.getByRole('dialog', { name: 'How to read this' });
      await expect(sheet).toBeVisible();
      await noAxeProblems(page);
      await sheet.getByRole('button', { name: 'Got it' }).click();
      await expect(sheet).toBeHidden();
      await page.addStyleTag({ content: BIG });
      expect(await layoutProblems(page)).toEqual([]);
    });
  });
}

/**
 * Every screen with fewer words (D695): it starts with its one short line,
 * passes axe, fits at 200% text, and its first link or button is reached by
 * the keyboard.
 */
const screens: readonly { path: string; heading: string; purpose: string }[] = [
  { path: '/app/more/', heading: strings.more.heading, purpose: strings.more.purpose },
  { path: '/app/accounts/', heading: strings.accounts.heading, purpose: strings.accounts.purpose },
  { path: '/app/budgets/', heading: strings.budgets.heading, purpose: strings.budgets.purpose },
  { path: '/app/goals/', heading: strings.goals.heading, purpose: strings.goals.purpose },
  { path: '/app/pay/', heading: strings.pay.heading, purpose: strings.pay.purpose },
  { path: '/app/job/', heading: strings.job.heading, purpose: strings.job.purpose },
  { path: '/app/share/', heading: strings.share.heading, purpose: strings.share.purpose },
  { path: '/app/lock/', heading: strings.lock.heading, purpose: strings.lock.purpose },
  {
    path: '/app/home-screen/',
    heading: strings.homeScreen.heading,
    purpose: strings.homeScreen.purpose,
  },
  {
    path: '/app/download/',
    heading: strings.yourData.download,
    purpose: strings.yourData.downloadPurpose,
  },
  {
    path: '/app/import/',
    heading: strings.yourData.import,
    purpose: strings.yourData.importPurpose,
  },
];

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Step 4n-2, fewer words, in ${colorScheme} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    for (const screen of screens) {
      test(`${screen.path} starts with its short line, and fits at 200% text`, async ({ page }) => {
        await page.goto(screen.path);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(screen.heading);
        await expect(page.getByText(screen.purpose, { exact: true })).toBeVisible();
        // One short line: no more than about two lines on a phone.
        expect(screen.purpose.length).toBeLessThanOrEqual(90);
        await noAxeProblems(page);
        // The keyboard reaches the screen's first link or button.
        await page.keyboard.press('Tab');
        const focused = await page.evaluate(() => document.activeElement?.tagName ?? '');
        expect(['A', 'BUTTON', 'INPUT']).toContain(focused);
        await page.addStyleTag({ content: BIG });
        expect(await layoutProblems(page)).toEqual([]);
      });
    }

    test('More: one short line for each row, and Colours without its sentence', async ({
      page,
    }) => {
      await page.goto('/app/more/');
      const lines = page.getByTestId('more-links').locator('li [class*="second"]');
      // 9 rows since step 5b-2 added Your pay (D789).
      await expect(lines).toHaveCount(9);
      for (const words of await lines.allTextContents()) {
        expect(words.length).toBeLessThanOrEqual(40);
      }
      const colours = page.getByRole('group', { name: 'Colours' });
      await expect(colours.getByRole('radio')).toHaveCount(3);
      await expect(colours.locator('p')).toHaveCount(0);
    });
  });
}
