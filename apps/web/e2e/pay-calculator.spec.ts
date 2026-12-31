// The take-home pay calculator (brief 4.15, step 2g), the public page, at
// 320px and 360px wide, in light and dark, checked by axe: the owner's step
// 2g tests 3, 5 and 6. Since step 5b-4 it's only a public page, and it no
// longer fills in anything in the app (D855), so test 4, adding the result
// to the plan, went. Brief 8.6's payslips were paid on Fridays (D6).

import { test as fresh, type Locator, type Page } from '@playwright/test';
import { axeOnceStill } from './axe.ts';
import { AXE_TAGS, layoutProblems } from './coming-up.ts';
import { expect, test } from './fixtures.ts';
import { box, radio } from './setup.ts';

async function noAxeProblems(page: Page) {
  expect((await (await axeOnceStill(page)).withTags(AXE_TAGS).analyze()).violations).toEqual([]);
}

async function noSidewaysScroll(page: Page) {
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(wide).toBeLessThanOrEqual(0);
}

async function openCalculator(page: Page) {
  await page.goto('/pay-calculator/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Take-home pay calculator' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Work out take-home pay' })).toBeVisible();
}

interface Payslip {
  readonly hours: string;
  readonly premium: string;
  readonly payday?: string;
  readonly week: string;
  readonly gross: string;
  readonly tax: string;
}

/** Fills in the calculator as the owner's tests say, over whatever it started with. */
async function fillIn(page: Page, slip: Payslip) {
  const line = page.getByTestId('pay-line').first();
  await line.getByLabel('Kind of hours').selectOption('basic');
  await line.getByLabel('Hours', { exact: true }).fill(slip.hours);
  await line.getByLabel('Pay an hour').fill('12.71');
  if ((await page.getByTestId('extra').count()) === 0) {
    await page.getByRole('button', { name: 'Add a fixed amount, such as a shift premium' }).click();
  }
  const extra = page.getByTestId('extra').first();
  await extra.getByLabel("What it's for").fill('Shift premium');
  await extra.getByLabel('Amount').fill(slip.premium);
  if (slip.payday !== undefined) await page.getByLabel('Payday').fill(slip.payday);
  await radio(page, 'Every week').check();
  await page.getByLabel('Tax code').fill('1257L');
  await radio(page, 'The usual way, with all your pay so far this tax year').check();
  await page.getByRole('checkbox', { name: 'I pay into a workplace pension' }).check();
  await page.getByLabel('Percentage that comes off').fill('4');
  await page.getByLabel('Pension starts on pay over, each week').fill('120');
  await page.getByLabel('And stops at, each week').fill('967');
  await radio(page, 'Before tax').check();
  await radio(page, 'None').check();
  await page.getByLabel('The tax week on it').fill(slip.week);
  await page.getByLabel('Taxable pay so far this tax year').fill(slip.gross);
  await page.getByLabel('Tax paid so far this tax year').fill(slip.tax);
}

/** Week 26 from brief 8.6, with the year so far from week 25's payslip. */
const week26: Payslip = {
  hours: '34.5',
  premium: '114.69',
  week: '25',
  gross: '7927.57',
  tax: '375.80',
};

/** Week 27, paid on Fri 9 Oct 2026, with the year so far from week 26's payslip. */
const week27: Payslip = {
  hours: '46',
  premium: '210.23',
  payday: '2026-10-09',
  week: '26',
  gross: '8463.43',
  tax: '434.60',
};

async function workOut(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Work out take-home pay' }).click();
  const result = page.getByTestId('pay-result');
  await expect(result).toBeVisible();
  await expect(result.getByRole('heading', { name: 'Take-home pay' })).toBeFocused();
  return result;
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`The pay calculator, in ${colorScheme} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    test('test 3: week 26 from brief 8.6 gives £452.17, with tax £58.80, NI £24.89 and pension £17.33', async ({
      page,
    }) => {
      await openCalculator(page);
      await expect(page.getByText('An estimate, not tax advice.').first()).toBeVisible();
      await noAxeProblems(page);

      await fillIn(page, { ...week26, payday: '2026-10-30' });
      await expect(
        page.getByText("That's tax week 30 of the 2026 to 2027 tax year."),
      ).toBeVisible();
      const result = await workOut(page);
      await expect(result.getByTestId('take-home')).toHaveText('£452.17');
      await expect(result.getByTestId('breakdown')).toHaveText(
        'Tax £58.80, National Insurance £24.89, Pension £17.33',
      );
      await expect(result).toContainText('Gross pay £553.19');
      await expect(result).toContainText('An estimate, not tax advice.');
      // The last payslip is from week 25, and Fri 30 Oct is in week 30 (D124).
      await expect(result.getByTestId('pay-estimate')).toHaveText(
        'Your last payslip is from tax week 25, so weeks 26 to 29 are counted as the same pay as this one. That makes it an estimate.',
      );
      // Nothing offers to go into the app (D855).
      await expect(result.getByRole('button')).toHaveCount(0);
      await noAxeProblems(page);
      await noSidewaysScroll(page);

      // On Fri 2 Oct, tax week 26 itself, the same figures, and not an estimate.
      await page.getByLabel('Payday').fill('2026-10-02');
      await expect(page.getByTestId('pay-stale')).toHaveText(
        'You changed something, so work it out again.',
      );
      await expect(page.getByLabel('The tax week on it')).toHaveValue('25');
      const exact = await workOut(page);
      await expect(exact.getByTestId('take-home')).toHaveText('£452.17');
      await expect(exact.getByTestId('pay-estimate')).toHaveCount(0);
      await expect(exact).toContainText('An estimate, not tax advice.');
    });

    test('test 5: Check my payslip on week 27 with tax as £105.40 lists only tax, 20p more', async ({
      page,
    }) => {
      await openCalculator(page);
      await fillIn(page, week27);
      await page.getByRole('button', { name: 'Check my payslip' }).click();
      await expect(page.getByRole('button', { name: 'Check my payslip' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      const check = page.getByTestId('payslip-check');
      for (const [label, value] of [
        ['Gross pay', '794.89'],
        ['Pension', '27.00'],
        ['Tax', '105.40'],
        ['National Insurance', '44.23'],
        ['Take-home pay', '618.46'],
        ['Gross for tax so far', '9231.32'],
        ['Tax paid so far', '539.80'],
      ] as const) {
        await box(check, label).fill(value);
      }
      await check.getByRole('button', { name: 'Check these figures' }).click();
      const outcome = page.getByTestId('payslip-outcome');
      await expect(outcome).toBeFocused();
      await expect(outcome).toContainText('These are different from what PrePenny worked out:');
      await expect(outcome.getByTestId('payslip-differences').locator('li')).toHaveText([
        "Tax: £105.40 on your payslip, £105.20 worked out by PrePenny. That's £0.20 more on your payslip.",
      ]);
      await expect(outcome.locator('p').last()).toHaveText('Ask your payroll team.');
      await expect(page.locator('main')).not.toContainText('wrong');
      await noAxeProblems(page);
      await noSidewaysScroll(page);

      // With the tax as on the payslip, nothing is listed.
      await box(check, 'Tax').fill('105.20');
      await check.getByRole('button', { name: 'Check these figures' }).click();
      await expect(outcome).toHaveText('Every figure you typed is what PrePenny worked out.');
      // A change to the pay lines clears the check, so it never shows for other boxes.
      await page.getByTestId('pay-line').first().getByLabel('Hours', { exact: true }).fill('40');
      await expect(outcome).toHaveText('');
    });
  });
}

test("a new payday keeps the payslip's week when its figures are in (found by the outside review)", async ({
  page,
}) => {
  await openCalculator(page);
  await fillIn(page, { ...week26, payday: '2026-10-30' });
  await expect(page.getByLabel('The tax week on it')).toHaveValue('25');
  await page.getByLabel('Payday').fill('2026-11-06');
  await expect(page.getByLabel('The tax week on it')).toHaveValue('25');
  const result = await workOut(page);
  await expect(result.getByTestId('pay-estimate')).toContainText(
    'Your last payslip is from tax week 25,',
  );
});

for (const colorScheme of ['light', 'dark'] as const) {
  fresh(
    `test 6: the public page works with nothing saved and sends nothing, in ${colorScheme} mode`,
    async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto('/pay-calculator/');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Take-home pay calculator' }),
      ).toBeVisible();
      await expect(
        page.getByText('It all happens on this phone: nothing you type is sent anywhere.', {
          exact: false,
        }),
      ).toBeVisible();
      // Everything the page needs has arrived, the offline helper included.
      await page.waitForLoadState('networkidle');
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
        await document.fonts.ready;
      });
      await page.waitForLoadState('networkidle');
      const nothingSaved = async () =>
        page.evaluate(async () => ({
          stored: localStorage.length + sessionStorage.length,
          databases: (await indexedDB.databases()).length,
        }));
      expect(await nothingSaved()).toEqual({ stored: 0, databases: 0 });
      await noAxeProblems(page);

      const requests: string[] = [];
      page.on('request', (request) => requests.push(request.url()));
      page.context().on('request', (request) => requests.push(request.url()));
      await fillIn(page, { ...week26, payday: '2026-10-30' });
      const result = await workOut(page);
      await expect(result.getByTestId('take-home')).toHaveText('£452.17');
      await expect(result.getByTestId('breakdown')).toHaveText(
        'Tax £58.80, National Insurance £24.89, Pension £17.33',
      );
      await expect(result).toContainText('An estimate, not tax advice.');
      await page.getByRole('button', { name: 'Check my payslip' }).click();
      await box(page.getByTestId('payslip-check'), 'Tax').fill('58.80');
      await page.getByRole('button', { name: 'Check these figures' }).click();
      await expect(page.getByTestId('payslip-outcome')).toHaveText(
        'Every figure you typed is what PrePenny worked out.',
      );
      expect(requests).toEqual([]);
      expect(await nothingSaved()).toEqual({ stored: 0, databases: 0 });
      await noAxeProblems(page);
      await noSidewaysScroll(page);

      // It no longer offers to start a plan with this pay (D855).
      await expect(result.getByRole('button')).toHaveCount(0);
      await expect(result).not.toContainText('filled in');
    },
  );
}

test('stays readable with text at 200%, and every tap target is big enough', async ({ page }) => {
  await openCalculator(page);
  await fillIn(page, { ...week26, payday: '2026-10-30' });
  await workOut(page);
  await page.getByRole('button', { name: 'Check my payslip' }).click();
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expect(page.getByTestId('take-home')).toBeVisible();
  expect(await layoutProblems(page)).toEqual([]);
});

test('after Remove, focus goes to the Add button for that list, never the page itself (WCAG 2.4.3)', async ({
  page,
}) => {
  await openCalculator(page);
  const lists = [
    ['Add another kind of hours', 'Remove this line'],
    ['Add a fixed amount, such as a shift premium', 'Remove this amount'],
    ['Add another deduction, such as union fees', 'Remove this deduction'],
  ] as const;
  for (const [add, remove] of lists) {
    const addButton = page.getByRole('button', { name: add, exact: true });
    // Two of them, so Remove takes one and the list stays.
    await addButton.click();
    await addButton.click();
    await page.getByRole('button', { name: remove, exact: true }).last().click();
    await expect(addButton).toBeFocused();
  }
});
