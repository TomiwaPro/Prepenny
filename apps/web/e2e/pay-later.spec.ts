// Step 5b-3's pay later made easy (D843 to D849), at 320px and 360px wide,
// in light and dark, checked by axe: a pay-later purchase typed in setup's
// Debts step and on the Debts tab as the pay-later app shows it, PrePenny
// counting its payments; Klarna's purchases together on Debts; Change its
// payments, which also changes a pay-later debt made before; and each
// payment on its own line on Coming up and the "It's payday" card.
//
// The owner's made-up Klarna example: Temu £39.00 every month on the 25th,
// last Sat 25 Dec 2027 (13 payments, £507.00); Samsung £45.00 every month
// on the 3rd, last Wed 3 Nov 2027 (11 payments, £495.00); and Amazon
// £128.00 on Sat 19 Dec and a different last payment of £111.00 on Tue 19
// Jan 2027 (£239.00). £1,241.00 in all.

import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  type Budget,
  type Debt,
  type PlanRecords,
  parsePounds,
  type Series,
} from '@prepenny/engine';
import { examplePlan } from '../data/example-plan.ts';
import { PAY_LATER_EXAMPLE_TODAY, payLaterExample } from '../data/pay-later-example.ts';
import { TEST_SETTING_KEY, type TestSetting } from '../lib/test-setting.ts';
import { openPeriod, rowIn } from './coming-up.ts';
import { settingScript } from './fixtures.ts';
import { day, nav, noSidewaysScroll, undoBar } from './journeys.ts';
import {
  back,
  box,
  countTaps,
  expectStep,
  fillBalance,
  fillDebts,
  fillPurchase,
  next,
  noAxeProblems,
  ownRecords,
  type Purchase,
  radio,
  skip,
  startSetup,
  tapsSoFar,
} from './setup.ts';

/** Tue 8 Dec 2026: the setup day, before any of the Klarna payments. */
const SETUP_DAY = '2026-12-08';

const TEMU: Purchase = {
  name: 'Temu',
  kind: 'Pay later',
  company: 'Klarna',
  amount: '39.00',
  every: 'Every month',
  next: '2026-12-25',
  last: '2027-12-25',
};
const SAMSUNG: Purchase = {
  name: 'Samsung',
  kind: 'Pay later',
  company: 'Klarna',
  amount: '45.00',
  every: 'Every month',
  next: '2027-01-03',
  last: '2027-11-03',
};
const AMAZON: Purchase = {
  name: 'Amazon',
  kind: 'Pay later',
  company: 'Klarna',
  amount: '128.00',
  every: 'Every month',
  next: '2026-12-19',
  last: '2027-01-19',
  lastAmount: '111.00',
};

/** A balance, then Your pay and Home and bills skipped: straight to Debts. */
async function straightToDebts(page: Page) {
  await startSetup(page, SETUP_DAY);
  await fillBalance(page, { balance: '86.40' });
  await next(page);
  await expectStep(page, 2, 'Your pay');
  await skip(page);
  await expectStep(page, 3, 'Home and bills');
  await skip(page);
  await expectStep(page, 4, 'Debts');
}

/** Another purchase on the Debts step, after the first. */
async function addAnother(page: Page, purchase: Purchase) {
  await page.getByRole('button', { name: 'Add another debt' }).click();
  const form = page.getByTestId('debt-form').last();
  await box(form, 'Name').fill(purchase.name);
  await radio(form.getByRole('group', { name: 'What kind?' }), purchase.kind).check();
  await fillPurchase(form, purchase);
  return form;
}

const worksOut = (where: Locator) => where.getByTestId('purchase-works-out');

/** Opens a page with a test plan and today in place of Sam's example (D201). */
async function openWith(page: Page, setting: TestSetting, path: string) {
  await page.addInitScript(settingScript, [TEST_SETTING_KEY, setting] as const);
  await page.goto(path);
}

const KLARNA = { plan: payLaterExample, today: PAY_LATER_EXAMPLE_TODAY } as const;

async function openDebts(page: Page, setting: TestSetting = KLARNA) {
  await openWith(page, setting, '/app/debts/');
  await expect(page.getByTestId('owed-now')).toBeVisible();
}

const group = (page: Page, company: string) =>
  page.locator(`[data-testid="company"][data-company="${company}"]`);

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Pay later, ${colorScheme}`, () => {
    test.describe.configure({ timeout: 150_000 });
    test.use({ colorScheme });

    test('setup: a purchase is its payments, in 9 taps, and PrePenny works out the rest (D843)', async ({
      page,
    }) => {
      await countTaps(page);
      await straightToDebts(page);
      const before = await tapsSoFar(page);
      await fillDebts(page, [TEMU]);
      const temu = page.getByTestId('debt-form').last();
      await expect(worksOut(temu)).toHaveText(
        `13 payments: £507.00 left, paid off on ${day('Sat 25 Dec 2027')}.`,
      );
      // Nothing about what's owed is asked.
      await expect(box(temu, 'What you owe now')).toHaveCount(0);
      await expect(box(temu, 'Paid each month')).toHaveCount(0);
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      await next(page);
      await expectStep(page, 6, "Here's your plan");
      // Yes, its name, its kind, its company, each payment, how often, the
      // next and last payment, and Next.
      expect((await tapsSoFar(page)) - before).toBe(9);
      const records = await ownRecords(page);
      expect(records.debts?.map((one) => [one.name, one.kind, one.company, one.balance])).toEqual([
        ['Temu', 'pay-later', 'Klarna', 50700],
      ]);
      expect(
        records.series.map((one) => [one.name, one.amount, one.start, one.end, one.holidayRule]),
      ).toEqual([['Temu (Klarna)', 3900, '2026-12-25', { kind: 'after', payments: 13 }, 'keep']]);

      // Back on Debts: what it works out, then Samsung and Amazon. A
      // different last payment is two taps more: its tick and its amount.
      await back(page);
      await expectStep(page, 4, 'Debts');
      await expect(page.getByTestId('added').getByRole('listitem').first()).toContainText(
        `TemuKlarna. £507.00 left, paid off on ${day('Sat 25 Dec 2027')}.`,
      );
      let taps = await tapsSoFar(page);
      const samsung = await addAnother(page, SAMSUNG);
      expect((await tapsSoFar(page)) - taps).toBe(8);
      await expect(worksOut(samsung)).toHaveText(
        `11 payments: £495.00 left, paid off on ${day('Wed 3 Nov 2027')}.`,
      );
      taps = await tapsSoFar(page);
      const amazon = await addAnother(page, AMAZON);
      expect((await tapsSoFar(page)) - taps).toBe(10);
      await expect(worksOut(amazon)).toHaveText(
        `2 payments: £239.00 left, paid off on ${day('Tue 19 Jan 2027')}.`,
      );
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      await next(page);
      await expectStep(page, 6, "Here's your plan");
      expect(
        (await ownRecords(page)).debts?.map((one) => [one.name, one.company, one.balance]),
      ).toEqual([
        ['Temu', 'Klarna', 50700],
        ['Samsung', 'Klarna', 49500],
        ['Amazon', 'Klarna', 23900],
      ]);
    });

    test('setup: every mistake at once, in plain words, with the first one focused', async ({
      page,
    }) => {
      await straightToDebts(page);
      await page.getByRole('button', { name: 'Yes', exact: true }).click();
      const form = page.getByTestId('debt-form').last();
      await radio(form.getByRole('group', { name: 'What kind?' }), TEMU.kind).check();
      await expect(form.getByText('What you bought, for example Trainers.')).toBeVisible();
      await next(page);
      for (const words of [
        'Type what you bought, for example Trainers.',
        'Choose the company.',
        'Type each payment, for example 39.00.',
        "Choose how often it's paid.",
      ]) {
        await expect(form.getByText(words, { exact: true })).toBeVisible();
      }
      await expect(form.getByText('Choose a date.', { exact: true })).toHaveCount(2);
      await expect(box(form, 'Name')).toBeFocused();
      await noAxeProblems(page);
      await box(form, 'Name').fill('Temu');
      await fillPurchase(form, { ...TEMU, company: 'Another company', last: '2026-12-24' });
      await next(page);
      await expect(
        form.getByText('Pick the next payment or a later date.', { exact: true }),
      ).toBeVisible();
      await expect(box(form, 'Last payment')).toBeFocused();
      await box(form, 'Last payment').fill(TEMU.last);
      await next(page);
      await expectStep(page, 6, "Here's your plan");
      expect((await ownRecords(page)).debts?.map((one) => one.company)).toEqual([
        'Another company',
      ]);
    });

    test('Debts: Klarna together, "£1,241.00 left in all", each still saying when it ends (D847)', async ({
      page,
    }) => {
      await openDebts(page);
      await expect(page.getByTestId('owed-now')).toContainText('£1,241.00');
      const klarna = group(page, 'Klarna');
      await expect(klarna.getByRole('heading', { name: 'Klarna' })).toBeVisible();
      await expect(klarna).toContainText('£1,241.00 left in all');
      const each = klarna.getByTestId('debt');
      await expect(each).toHaveCount(3);
      for (const [index, [name, left, paidOff]] of [
        ['Amazon', '£239.00', 'Tue 19 Jan 2027'],
        ['Samsung', '£495.00', 'Wed 3 Nov 2027'],
        ['Temu', '£507.00', 'Sat 25 Dec 2027'],
      ].entries()) {
        await expect(each.nth(index)).toHaveAttribute('data-debt', name ?? '');
        await expect(each.nth(index)).toContainText(`${name}${left}`);
        await expect(each.nth(index)).toContainText(`Paid off on ${day(paidOff ?? '')}`);
      }
      await noAxeProblems(page);
      await noSidewaysScroll(page);

      // One purchase: its company, and Change its payments in place of Update from statement.
      await page.getByRole('link', { name: /^Temu/ }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Temu' })).toBeVisible();
      await expect(page.getByText('Pay later from Klarna', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Update from statement' })).toHaveCount(0);
      await expect(page.getByTestId('left-now')).toContainText('£507.00');
      await noAxeProblems(page);
      await noSidewaysScroll(page);
    });

    test("Debts: a Klarna card with step 4m's limit and a budget sits with the purchases, and stays a card (D851)", async ({
      page,
    }) => {
      // A made-up Klarna card: £120.00 owed of its £500.00 limit, £20.00 a
      // month, with the Food budget spent on it.
      const card: Debt = {
        id: 'klarna-card',
        name: 'Klarna card',
        kind: 'pay-later',
        currency: 'GBP',
        balance: parsePounds('120.00'),
        balanceOn: '2026-12-17',
        balanceAt: '2026-12-07T09:00:00Z',
        startingBalance: parsePounds('120.00'),
        limit: parsePounds('500.00'),
        company: 'Klarna',
      };
      const cardPayment: Series = {
        id: 'klarna-card-payments',
        accountId: 'current',
        name: 'Klarna card',
        direction: 'out',
        amount: parsePounds('20.00'),
        start: '2026-12-28',
        schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 28 } },
        end: { kind: 'never' },
        holidayRule: 'keep',
        type: 'debt',
        isEstimate: false,
        familyId: 'klarna-card-payments',
        familyCreatedAt: '2026-12-07T09:00:00Z',
        debtId: 'klarna-card',
      };
      const food: Budget = {
        id: 'food',
        accountId: 'current',
        name: 'Food',
        amount: parsePounds('50.00'),
        every: 'month',
        leaves: 'pay-later',
        rollOver: false,
        startsOn: '2026-12-18',
        billDay: 28,
        cardId: 'klarna-card',
        createdAt: '2026-12-07T09:00:00Z',
      };
      await openDebts(page, {
        today: PAY_LATER_EXAMPLE_TODAY,
        plan: {
          ...payLaterExample,
          debts: [...(payLaterExample.debts ?? []), card],
          series: [...payLaterExample.series, cardPayment],
          budgets: [food],
        },
      });
      // With Klarna's purchases: what's owed on it, not its limit.
      const klarna = group(page, 'Klarna');
      await expect(klarna).toContainText('£1,361.00 left in all');
      await expect(klarna.getByTestId('debt')).toHaveCount(4);
      await expect(klarna.locator('[data-debt="Klarna card"]').getByTestId('card-used')).toHaveText(
        '£120.00 of £500.00 used',
      );
      await noAxeProblems(page);
      await noSidewaysScroll(page);

      // A card keeps Update from statement, and has no Change its payments.
      await page.getByRole('link', { name: /^Klarna card/ }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Klarna card' })).toBeVisible();
      // Made as a pay-later card, it shows as a card with a limit (D856).
      await expect(page.getByText('Card with a limit from Klarna', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Update from statement' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Change its payments' })).toHaveCount(0);

      // A budget can be on the card, never on a purchase.
      await nav(page, 'More').click();
      await page.getByRole('link', { name: /^Budgets/ }).click();
      await page.getByRole('button', { name: 'Change Food' }).click();
      const sheet = page.getByRole('dialog', { name: 'Change this budget' });
      const which = sheet.getByRole('group', { name: 'Which card is it on?' });
      await expect(which.getByRole('radio', { name: 'Klarna card', exact: true })).toBeChecked();
      for (const name of ['Temu', 'Samsung', 'Amazon']) {
        await expect(which.getByRole('radio', { name, exact: true })).toHaveCount(0);
      }
      await noAxeProblems(page);
      await noSidewaysScroll(page);
    });

    test('Debts: Change its payments starts from what is planned, and one Undo puts it back (D848)', async ({
      page,
    }) => {
      await openDebts(page);
      await page.getByRole('link', { name: /^Temu/ }).click();
      await page.getByRole('button', { name: 'Change its payments', exact: true }).click();
      const sheet = page.getByRole('dialog', { name: 'Change its payments' });
      await expect(sheet).toContainText(
        "Type its payments as your pay-later app shows them. PrePenny works out what's left.",
      );
      await expect(radio(sheet, 'Klarna')).toBeChecked();
      await expect(box(sheet, 'Each payment')).toHaveValue('39.00');
      await expect(radio(sheet, 'Every month')).toBeChecked();
      await expect(box(sheet, 'Next payment')).toHaveValue('2026-12-25');
      await expect(box(sheet, 'Last payment')).toHaveValue('2027-12-25');
      await expect(worksOut(sheet)).toHaveText(
        `13 payments: £507.00 left, paid off on ${day('Sat 25 Dec 2027')}.`,
      );
      await noAxeProblems(page);
      await noSidewaysScroll(page);

      // Paid off sooner: 7 payments, to Fri 25 Jun 2027.
      await box(sheet, 'Last payment').fill('2027-06-25');
      await expect(worksOut(sheet)).toHaveText(
        `7 payments: £273.00 left, paid off on ${day('Fri 25 Jun 2027')}.`,
      );
      await sheet.getByRole('button', { name: 'Save its payments' }).click();
      await expect(sheet).toBeHidden();
      await expect(undoBar(page)).toContainText("Temu's payments changed.");
      const left = page.getByTestId('left-now');
      await expect(left).toContainText('£273.00');
      await expect(left).toContainText(`Paid off on ${day('Fri 25 Jun 2027')}`);
      // Nothing has been paid yet, so what it started at follows its payments (D848).
      await expect(left).toContainText('£0.00 paid of £273.00');

      // One Undo puts every payment back.
      await undoBar(page).getByRole('button', { name: 'Undo' }).click();
      await expect(left).toContainText('£507.00');
      await expect(left).toContainText(`Paid off on ${day('Sat 25 Dec 2027')}`);
      await page.getByRole('button', { name: 'Change its payments', exact: true }).click();
      await expect(box(sheet, 'Last payment')).toHaveValue('2027-12-25');

      // Saved again, Klarna's "left in all" goes down by what's no longer to pay.
      await box(sheet, 'Last payment').fill('2027-06-25');
      await sheet.getByRole('button', { name: 'Save its payments' }).click();
      await expect(sheet).toBeHidden();
      await page.getByRole('link', { name: 'Back to Debts' }).click();
      await expect(group(page, 'Klarna')).toContainText('£1,007.00 left in all');
      await expect(page.getByTestId('owed-now')).toContainText('£1,007.00');
    });

    test('Debts: Add a debt, Pay later, with a company typed in', async ({ page }) => {
      await openDebts(page);
      await page.getByRole('button', { name: 'Add a debt', exact: true }).click();
      const sheet = page.getByRole('dialog', { name: 'Add a debt' });
      await box(sheet, 'Name').fill('Shoes');
      await radio(sheet, 'Pay later').check();
      await expect(sheet.getByText('What you bought, for example Trainers.')).toBeVisible();
      await expect(box(sheet, 'What you owe now')).toHaveCount(0);
      await sheet.getByRole('button', { name: 'Add this debt' }).click();
      await expect(sheet.getByText('Choose the company.', { exact: true })).toBeVisible();
      await noAxeProblems(page);
      await fillPurchase(sheet, {
        company: 'Zilch',
        amount: '25',
        every: 'Every 2 weeks',
        next: '2026-12-22',
        last: '2027-01-19',
      });
      await expect(worksOut(sheet)).toHaveText(
        `3 payments: £75.00 left, paid off on ${day('Tue 19 Jan 2027')}.`,
      );
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      await sheet.getByRole('button', { name: 'Add this debt' }).click();
      await expect(sheet).toBeHidden();
      await expect(undoBar(page)).toContainText('Shoes added.');
      await expect(group(page, 'Zilch')).toContainText('£75.00 left in all');
      await expect(group(page, 'Zilch').getByTestId('debt')).toContainText('Shoes£75.00');
      await expect(page.getByTestId('owed-now')).toContainText('£1,316.00');
      await noAxeProblems(page);
    });

    test('Coming up and the payday card: each payment on its own line, on its own day (D849)', async ({
      page,
    }) => {
      await openWith(page, KLARNA, '/app/');
      const card = page.getByTestId('payday');
      await expect(card).toBeVisible();
      await expect(card.getByTestId('payday-due')).toHaveText([
        `Amazon (Klarna)£128.00${day('Sat 19 Dec')}Mark paid`,
      ]);
      await noAxeProblems(page);
      await noSidewaysScroll(page);

      await page.goto('/app/coming-up/');
      await expect(rowIn(page, '2026-12-18', 'Amazon (Klarna)')).toBeVisible();
      await openPeriod(page, '2026-12-24');
      await expect(rowIn(page, '2026-12-24', 'Temu (Klarna)')).toBeVisible();
      await noAxeProblems(page);
      await noSidewaysScroll(page);
    });

    test('a pay-later debt made before changes into the new form, with nothing paid lost (D848)', async ({
      page,
    }) => {
      // Sam's Sofa finance on Thu 12 Nov: £77.00 on Tue 10 Nov not ticked
      // yet, then £37.88 every month from Mon 23 Nov, the last £35.85.
      const sam: TestSetting = { plan: examplePlan as PlanRecords, today: '2026-11-12' };
      await openWith(page, sam, '/app/debts/');
      await page.getByRole('link', { name: /^Sofa finance/ }).click();
      await expect(page.getByText('Pay later', { exact: true })).toBeVisible();
      // Made before, it keeps Update from statement, with Change its payments too.
      await expect(page.getByRole('button', { name: 'Update from statement' })).toBeVisible();
      await page.getByRole('button', { name: 'Change its payments', exact: true }).click();
      const sheet = page.getByRole('dialog', { name: 'Change its payments' });
      await expect(box(sheet, 'Each payment')).toHaveValue('37.88');
      await expect(box(sheet, 'Next payment')).toHaveValue('2026-11-23');
      await expect(box(sheet, 'Last payment')).toHaveValue('2027-08-23');
      await expect(
        sheet.getByRole('checkbox', { name: 'The last payment is a different amount' }),
      ).toBeChecked();
      await expect(box(sheet, 'Amount of the last payment')).toHaveValue('35.85');
      await expect(sheet).toContainText(
        "Any you don't tick are taken off: the payments you type are all that's left.",
      );
      await radio(sheet, 'Klarna').check();
      await sheet.getByRole('checkbox', { name: /Sofa finance, £77\.00$/ }).check();
      await expect(worksOut(sheet)).toHaveText(
        `10 payments: £376.77 left, paid off on ${day('Mon 23 Aug 2027')}.`,
      );
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      await sheet.getByRole('button', { name: 'Save its payments' }).click();
      await expect(sheet).toBeHidden();
      await expect(undoBar(page)).toContainText("Sofa finance's payments changed.");
      await expect(page.getByText('Pay later from Klarna', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Update from statement' })).toHaveCount(0);
      const left = page.getByTestId('left-now');
      await expect(left).toContainText('£376.77');
      // What it started at, and the £77.00 ticked, are kept.
      await expect(left).toContainText('£77.00 paid of £453.77');
      await expect(left).toContainText(`Paid off on ${day('Mon 23 Aug 2027')}`);
      await noAxeProblems(page);

      await undoBar(page).getByRole('button', { name: 'Undo' }).click();
      await expect(page.getByText('Pay later', { exact: true })).toBeVisible();
      await expect(left).toContainText('£453.77');
    });
  });
}
