// Card limits on one phone (step 4m, questions 17 and 18, D667 to D675), at
// 320px and 360px wide, in light and dark, checked by axe. "Today" is Sun 25
// Oct 2026 on Sam's example unless a test says otherwise; tests that need a
// test plan use the test-only setting (D201).
//
// 1. Typing a limit on the Credit card, in Change its details: "£420.99 of
//    £1,200.00 used" on the Debts tab and the card's own page; a limit that
//    isn't an amount says what to do; a loan has no limit box; Undo.
// 2. Going over the limit: over it now ("£20.99 over the limit now."), and
//    the plan taking it over on a statement day and back under on payday
//    ("£4.73 over the limit on Tue 10 Nov.").
// 3. The owner's pay-later card: £40.00 of food bought on it since it was
//    paid off on Thu 29 Oct, "£40.00 of £500.00 used", and the budget's
//    "Which card is it on?", which takes it off the card.

import type { Page, TestInfo } from '@playwright/test';
import {
  type Budget,
  type Debt,
  type PlanRecords,
  parsePounds,
  type Spend,
} from '@prepenny/engine';
import { examplePlan } from '../data/example-plan.ts';
import { TEST_SETTING_KEY, type TestSetting } from '../lib/test-setting.ts';
import { strings } from '../strings/en-GB.ts';
import { layoutProblems } from './coming-up.ts';
import { expect, settingScript, test } from './fixtures.ts';
import { noSidewaysScroll, undoBar } from './journeys.ts';
import { noAxeProblems } from './setup.ts';

const SCREENS = '../../docs/screens/4m';
const sheetWords = strings.debtSheet;

/** True for the one run that saves the screenshots: 360px, light. */
const shoots = (info: TestInfo, colorScheme: string) =>
  colorScheme === 'light' && info.project.name === 'phone-360';

async function useSetting(page: Page, setting: TestSetting) {
  await page.addInitScript(settingScript, [TEST_SETTING_KEY, setting] as const);
}

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });

async function openDebts(page: Page) {
  await page.goto('/app/');
  await expect(page.getByTestId('balance')).toBeVisible();
  await nav(page, 'Debts').click();
  await expect(page.getByTestId('owed-now')).toBeVisible();
}

async function openDebt(page: Page, name: string) {
  await openDebts(page);
  await page.getByRole('link', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByTestId('left-now')).toBeVisible();
}

const debtItem = (page: Page, name: string) => page.locator(`[data-debt="${name}"]`);

/** Dates and amounts keep their parts together with no-break characters: plain here, for reading. */
const plain = (text: string | null) => (text ?? '').replace(/[ ⁠]/g, (c) => (c === ' ' ? ' ' : ''));

/** Sam's example with his Credit card changed. */
function samCard(fields: Partial<Debt>): PlanRecords {
  return {
    ...examplePlan,
    debts: (examplePlan.debts ?? []).map((debt) =>
      debt.id === 'credit-card' ? { ...debt, ...fields } : debt,
    ),
  };
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Card limits, in ${colorScheme} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    test('1. typing a limit: "£420.99 of £1,200.00 used", mistakes, no box for a loan, and Undo', async ({
      page,
    }, info) => {
      await useSetting(page, { example: true });
      // A card with no limit looks as it did.
      await openDebts(page);
      await expect(page.getByTestId('card-used')).toHaveCount(0);
      await openDebt(page, 'Credit card');
      await expect(page.getByTestId('card-limit')).toHaveCount(0);

      await page.getByRole('button', { name: 'Change its details' }).click();
      const sheet = page.getByRole('dialog', { name: sheetWords.changeTitle });
      const limit = sheet.getByLabel(sheetWords.limit, { exact: true });
      await expect(limit).toBeVisible();
      await expect(sheet.getByText(sheetWords.limitHint)).toBeVisible();
      // A limit that isn't an amount above £0.00 says what to do.
      await limit.fill('0');
      await sheet.getByRole('button', { name: sheetWords.saveChanges }).click();
      await expect(sheet.getByText(sheetWords.limitError)).toBeVisible();
      await expect(limit).toBeFocused();
      await noAxeProblems(page);
      await limit.fill('1200');
      await noSidewaysScroll(page);
      if (shoots(info, colorScheme)) {
        await limit.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENS}/limit-box-360-light.png` });
      }
      await sheet.getByRole('button', { name: sheetWords.saveChanges }).click();
      await expect(sheet).toBeHidden();
      await expect(undoBar(page)).toContainText(sheetWords.changed('Credit card'));

      // The card's own page.
      const card = page.getByTestId('card-limit');
      await expect(card.getByRole('heading', { name: strings.debt.limit })).toBeVisible();
      await expect(card).toContainText('£420.99 of £1,200.00 used');
      await expect(card).toContainText(strings.debt.usedOwed);
      await expect(card.getByTestId('over-limit')).toHaveCount(0);
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      if (shoots(info, colorScheme)) {
        await page.screenshot({ path: `${SCREENS}/card-page-used-360-light.png`, fullPage: true });
      }

      // The Debts tab.
      await openDebts(page);
      await expect(debtItem(page, 'Credit card').getByTestId('card-used')).toHaveText(
        '£420.99 of £1,200.00 used',
      );
      await expect(page.getByTestId('card-used')).toHaveCount(1);
      await noAxeProblems(page);
      if (shoots(info, colorScheme)) {
        await page.screenshot({ path: `${SCREENS}/debts-used-360-light.png`, fullPage: true });
      }
      // With text at 200%, nothing is cut off or wider than the screen.
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      expect(await layoutProblems(page)).toEqual([]);

      // One Undo takes it off again.
      await page.reload();
      await expect(page.getByTestId('owed-now')).toBeVisible();
      await openDebt(page, 'Credit card');
      await page.getByRole('button', { name: 'Change its details' }).click();
      const again = page.getByRole('dialog', { name: sheetWords.changeTitle });
      await expect(again.getByLabel(sheetWords.limit, { exact: true })).toHaveValue('1200.00');
      await again.getByLabel(sheetWords.limit, { exact: true }).fill('');
      await again.getByRole('button', { name: sheetWords.saveChanges }).click();
      await expect(again).toBeHidden();
      await expect(page.getByTestId('card-limit')).toHaveCount(0);
      await undoBar(page).getByRole('button', { name: 'Undo' }).click();
      await expect(undoBar(page)).toHaveText('Change undone.');
      await expect(page.getByTestId('card-limit')).toContainText('£420.99 of £1,200.00 used');

      // A loan has no limit box.
      await openDebt(page, 'Laptop loan');
      await page.getByRole('button', { name: 'Change its details' }).click();
      const loan = page.getByRole('dialog', { name: sheetWords.changeTitle });
      await expect(loan.getByLabel('Name', { exact: true })).toBeVisible();
      await expect(loan.getByLabel(sheetWords.limit, { exact: true })).toHaveCount(0);
    });

    test('2. going over the limit: over it now, and over on a statement day then back under', async ({
      page,
    }, info) => {
      // £420.99 owed with a £400.00 limit: over it now.
      await useSetting(page, { plan: samCard({ limit: parsePounds('400.00') }) });
      await openDebts(page);
      const item = debtItem(page, 'Credit card');
      await expect(item.getByTestId('card-used')).toHaveText('£420.99 of £400.00 used');
      expect(plain(await item.getByTestId('over-limit').textContent())).toBe(
        '£20.99 over the limit now.',
      );
      await noAxeProblems(page);
      await openDebt(page, 'Credit card');
      expect(
        plain(await page.getByTestId('card-limit').getByTestId('over-limit').textContent()),
      ).toBe('£20.99 over the limit now.');
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      if (shoots(info, colorScheme)) {
        await page.screenshot({ path: `${SCREENS}/over-now-360-light.png`, fullPage: true });
      }
    });

    test('2b. the plan takes it over on Tue 10 Nov with £8.74 of interest, and the payment on Sun 15 Nov brings it back under', async ({
      page,
    }) => {
      // Step 1d's card: 24.9% a year, statement on the 10th, £25.00 on the 15th,
      // with a £425.00 limit. Tue 10 Nov: £420.99 + £8.74 = £429.73, £4.73 over.
      await useSetting(page, {
        plan: samCard({
          interestRate: '24.9',
          statementDay: 10,
          minimumRule: { kind: 'rule', percent: '1', atLeast: parsePounds('5.00') },
          limit: parsePounds('425.00'),
        }),
      });
      await openDebts(page);
      const item = debtItem(page, 'Credit card');
      await expect(item.getByTestId('card-used')).toHaveText('£420.99 of £425.00 used');
      expect(plain(await item.getByTestId('over-limit').textContent())).toBe(
        '£4.73 over the limit on Tue 10 Nov.',
      );
      await noAxeProblems(page);
    });

    test('3. the pay-later card: £40.00 of food bought on it since it was paid off, and which card the budget is on', async ({
      page,
    }, info) => {
      const food: Budget = {
        id: 'food',
        accountId: 'current',
        name: 'Food',
        amount: parsePounds('200.00'),
        every: 'month',
        leaves: 'pay-later',
        rollOver: false,
        startsOn: '2026-10-29',
        billDay: 29,
        cardId: 'pay-later-card',
        createdAt: '2026-10-25T08:49:00Z',
      };
      const shop: Spend = {
        id: 'shop',
        budgetId: 'food',
        amount: parsePounds('40.00'),
        spentOn: '2026-10-31',
        recordedAt: '2026-10-31T18:00:00Z',
      };
      const plan: PlanRecords = {
        ...examplePlan,
        series: examplePlan.series.filter((one) => one.id !== 'pay-later-card-food'),
        debts: (examplePlan.debts ?? []).map((debt) =>
          debt.id === 'pay-later-card' ? { ...debt, limit: parsePounds('500.00') } : debt,
        ),
        budgets: [food],
        spends: [shop],
        ticks: [
          {
            seriesId: 'pay-later-card-in-full',
            originalDate: '2026-10-29',
            tickedAt: '2026-10-29T10:00:00Z',
            paidOn: '2026-10-29',
          },
        ],
      };
      await useSetting(page, { today: '2026-11-01', plan });
      await openDebts(page);
      await expect(debtItem(page, 'Pay-later card').getByTestId('card-used')).toHaveText(
        '£40.00 of £500.00 used',
      );
      await openDebt(page, 'Pay-later card');
      const card = page.getByTestId('card-limit');
      await expect(card).toContainText('£40.00 of £500.00 used');
      await expect(card).toContainText(
        "What you owe on it now, plus £40.00 spent on it from Food that its bill hasn't paid yet.",
      );
      await noAxeProblems(page);
      if (shoots(info, colorScheme)) {
        await page.screenshot({ path: `${SCREENS}/pay-later-used-360-light.png`, fullPage: true });
      }

      // The budget says which card it's on, and can be taken off it.
      await nav(page, 'More').click();
      await page.getByRole('link', { name: /^Budgets/ }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Budgets' })).toBeVisible();
      await page.getByRole('button', { name: 'Change Food' }).click();
      const sheet = page.getByRole('dialog', { name: strings.budgetSheet.changeTitle });
      const which = sheet.getByRole('group', { name: strings.budgetSheet.whichCard });
      await expect(which.getByRole('radio', { name: 'Pay-later card', exact: true })).toBeChecked();
      // Only cards: no loan.
      await expect(which.getByRole('radio', { name: 'Laptop loan', exact: true })).toHaveCount(0);
      await expect(which.getByRole('radio', { name: 'Credit card', exact: true })).toBeVisible();
      await expect(sheet.getByText(strings.budgetSheet.whichCardLine)).toBeVisible();
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      if (shoots(info, colorScheme)) {
        await which.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENS}/which-card-360-light.png` });
      }
      await which.getByRole('radio', { name: strings.budgetSheet.noCard, exact: true }).check();
      await sheet.getByRole('button', { name: strings.budgetSheet.saveChanges }).click();
      await expect(sheet).toBeHidden();
      await expect(undoBar(page)).toContainText(strings.budgetSheet.changed('Food'));
      await openDebts(page);
      await expect(debtItem(page, 'Pay-later card').getByTestId('card-used')).toHaveText(
        '£0.00 of £500.00 used',
      );
    });

    test('4. Update from statement on a card with budgets on it says to leave their spending out (question 36)', async ({
      page,
    }, info) => {
      const budget = (id: string, name: string, cardId: string): Budget => ({
        id,
        accountId: 'current',
        name,
        amount: parsePounds('50.00'),
        every: 'month',
        leaves: 'pay-later',
        rollOver: false,
        startsOn: '2026-10-29',
        billDay: 29,
        cardId,
        createdAt: '2026-10-25T08:49:00Z',
      });
      await useSetting(page, {
        plan: {
          ...examplePlan,
          budgets: [
            budget('food', 'Food', 'pay-later-card'),
            budget('treats', 'Treats', 'credit-card'),
            budget('petrol', 'Petrol', 'credit-card'),
          ],
        },
      });
      const statement = async (name: string) => {
        await openDebt(page, name);
        await page.getByRole('button', { name: strings.debt.updateFromStatement }).click();
        const sheet = page.getByRole('dialog', { name: strings.statement.title });
        await expect(sheet.getByLabel(strings.statement.amount)).toBeVisible();
        return sheet;
      };

      // One budget on the card.
      const one = await statement('Pay-later card');
      const box = one.getByLabel(strings.statement.amount);
      await expect(box).toHaveAccessibleDescription(
        "Leave out what's spent from Food: PrePenny counts it from your budget.",
      );
      await expect(
        one.getByText("Leave out what's spent from Food: PrePenny counts it from your budget."),
      ).toBeVisible();
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      if (shoots(info, colorScheme)) {
        await page.screenshot({ path: `${SCREENS}/statement-hint-360-light.png` });
      }
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      expect(await layoutProblems(page)).toEqual([]);

      // Two budgets on the card, named in the order they were added.
      await page.reload();
      const two = await statement('Credit card');
      await expect(
        two.getByText(
          "Leave out what's spent from Treats and Petrol: PrePenny counts it from your budgets.",
        ),
      ).toBeVisible();
      await noAxeProblems(page);

      // A card with no budget on it, and a loan: no line.
      for (const name of ['Sofa finance', 'Laptop loan']) {
        const none = await statement(name);
        await expect(none.getByText("Leave out what's spent from")).toHaveCount(0);
      }
    });
  });
}
