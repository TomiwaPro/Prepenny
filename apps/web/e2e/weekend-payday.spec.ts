// D840, the owner's answer to PLAN.md question 69 (Way B), at 320px and
// 360px wide, in light and dark, checked by axe. Setup plans pay a working
// day early when payday is on a weekend or bank holiday. When that early
// day has already gone, Your pay says so under Next payday, "Paid early on
// Fri 23 Oct, so your plan starts with the next one, Wed 25 Nov.", and Next
// moves on with the plan starting from that next payday. Before, every Next
// said "That couldn't be saved, so nothing was changed. Try again." and
// nobody could get past Your pay. Set up on every day of the week, around
// Christmas and Easter, and through to Home's "It's payday" on a weekend
// payday. The people are made up; "today" is the test-only today (D201).

import { expect, type Page, test } from '@playwright/test';
import { TEST_SETTING_KEY } from '../lib/test-setting.ts';
import { settingScript } from './fixtures.ts';
import { noSidewaysScroll } from './journeys.ts';
import {
  back,
  box,
  expectStep,
  fillBalance,
  fillPay,
  goToMyPlan,
  next,
  noAxeProblems,
  noDebts,
  ownRecords,
  radio,
  skip,
  startSetup,
} from './setup.ts';

/** The line under Next payday (D840). */
const paidEarly = (page: Page) => page.getByRole('status').filter({ hasText: 'Paid early on' });
const NOT_SAVED = "That couldn't be saved, so nothing was changed. Try again.";

/** Your balance, then Your pay's three boxes, as anyone sets up. */
async function toYourPay(
  page: Page,
  today: string,
  pay: { readonly often: string; readonly date: string; readonly amount: string },
) {
  await startSetup(page, today);
  await fillBalance(page, { balance: '267.54' });
  await next(page);
  await expectStep(page, 2, 'Your pay');
  if (pay.often.startsWith('It changes')) {
    // A weekly estimate asks "About how much comes in each week" (D784).
    await radio(page, pay.often).check();
    await box(page, 'Next payday').fill(pay.date);
    await box(page, 'About how much comes in each week').fill(pay.amount);
  } else {
    await fillPay(page, pay);
  }
}

/** The pay setup saved: its first date from the schedule. */
async function payStart(page: Page): Promise<string | undefined> {
  const records = await ownRecords(page);
  return records.series.find((one) => one.direction === 'in')?.start;
}

/** The line as it's seen under Next payday. */
const paidEarlyShown = (page: Page) => page.getByTestId(/-date-note-shown$/);

/** Says the line under Next payday, on screen and to a screen reader. */
async function expectPaidEarly(page: Page, line: string) {
  await expect(paidEarlyShown(page)).toHaveText(line);
  await expect(paidEarlyShown(page)).toBeVisible();
  // Read out as it comes, from a place that was there before the words.
  await expect(paidEarly(page)).toHaveText(line);
  // Heard with the date box, so a screen reader says it there too.
  await expect(box(page, 'Next payday')).toHaveAccessibleDescription(
    new RegExp(line.replaceAll(' ', '\\s').replaceAll('.', '\\.')),
  );
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`A weekend payday whose early day has gone, in setup, ${colorScheme}`, () => {
    test.describe.configure({ timeout: 120_000 });
    test.use({ colorScheme });

    test("Sam's £1,900 on the 25th, set up on Sat 24 Oct: paid early on Fri 23 Oct, so the plan starts on Wed 25 Nov (question 69)", async ({
      page,
    }) => {
      await toYourPay(page, '2026-10-24', {
        often: 'Monthly, on a date',
        date: '2026-10-25',
        amount: '1900',
      });
      await expectPaidEarly(
        page,
        'Paid early on Fri 23 Oct, so your plan starts with the next one, Wed 25 Nov.',
      );
      await noSidewaysScroll(page);
      await noAxeProblems(page);

      // Next moves on: nothing to type, and no "couldn't be saved".
      await next(page);
      await expectStep(page, 3, 'Home and bills');
      await expect(page.getByText(NOT_SAVED)).toHaveCount(0);
      expect(await payStart(page)).toBe('2026-11-25');

      // Back on Your pay, the pay saved says its next payday.
      await back(page);
      await expectStep(page, 2, 'Your pay');
      await expect(
        page.getByText(/^£1,900\.00, monthly on the 25th, next Wed\s25\sNov$/),
      ).toBeVisible();
      await skip(page);
      await expectStep(page, 3, 'Home and bills');
      await skip(page);
      await noDebts(page);
      await goToMyPlan(page);
      // Today isn't payday, so Home doesn't start with the payday card.
      await expect(page.getByTestId('payday')).toHaveCount(0);
    });

    // Mon 19 Oct to Sun 25 Oct 2026, each with Sun 25 Oct as the next payday,
    // and a different way of being paid each day.
    const week = [
      ['Mon', '2026-10-19', 'Every week', null],
      ['Tue', '2026-10-20', 'Every 2 weeks', null],
      ['Wed', '2026-10-21', 'Every 4 weeks', null],
      ['Thu', '2026-10-22', 'Monthly, on a date', null],
      // The early day itself: the pay comes today.
      ['Fri', '2026-10-23', 'Every week', null],
      ['Sat', '2026-10-24', 'Every 2 weeks', ['2026-11-08', 'Fri 6 Nov']],
      [
        'Sun',
        '2026-10-25',
        'It changes: plan with a weekly estimate',
        ['2026-11-01', 'Fri 30 Oct'],
      ],
    ] as const;
    for (const [name, today, often, moved] of week) {
      test(`set up on ${name} ${today.slice(8)} Oct, ${often.toLowerCase()}, with Sun 25 Oct as the next payday`, async ({
        page,
      }) => {
        await toYourPay(page, today, { often, date: '2026-10-25', amount: '520' });
        if (moved === null) {
          await expect(paidEarly(page)).toHaveCount(0);
          await expect(paidEarlyShown(page)).toHaveCount(0);
        } else {
          await expectPaidEarly(
            page,
            `Paid early on Fri 23 Oct, so your plan starts with the next one, ${moved[1]}.`,
          );
          await noAxeProblems(page);
        }
        await next(page);
        await expectStep(page, 3, 'Home and bills');
        await expect(page.getByText(NOT_SAVED)).toHaveCount(0);
        expect(await payStart(page)).toBe(moved === null ? '2026-10-25' : moved[0]);
      });
    }

    test('Christmas: monthly on the 28th, set up on Sun 27 Dec, was paid on Thu 24 Dec, so the plan starts on Thu 28 Jan 2027', async ({
      page,
    }) => {
      await toYourPay(page, '2026-12-27', {
        often: 'Monthly, on a date',
        date: '2026-12-28',
        amount: '1200',
      });
      await expectPaidEarly(
        page,
        'Paid early on Thu 24 Dec, so your plan starts with the next one, Thu 28 Jan 2027.',
      );
      await next(page);
      await expectStep(page, 3, 'Home and bills');
      expect(await payStart(page)).toBe('2027-01-28');
    });

    test('Easter: every week on Mondays, set up on Good Friday with Easter Monday next, was paid on Thu 25 Mar, so Mon 5 Apr', async ({
      page,
    }) => {
      await toYourPay(page, '2027-03-26', {
        often: 'Every week',
        date: '2027-03-29',
        amount: '410',
      });
      await expectPaidEarly(
        page,
        'Paid early on Thu 25 Mar, so your plan starts with the next one, Mon 5 Apr.',
      );
      await noAxeProblems(page);
      await next(page);
      await expectStep(page, 3, 'Home and bills');
      expect(await payStart(page)).toBe('2027-04-05');
    });

    test("pay due on Sundays, set up on Sat 24 Oct: no payday card until Fri 30 Oct, then It's payday (D785)", async ({
      page,
    }) => {
      await toYourPay(page, '2026-10-24', {
        often: 'Every week',
        date: '2026-10-25',
        amount: '520',
      });
      await expectPaidEarly(
        page,
        'Paid early on Fri 23 Oct, so your plan starts with the next one, Fri 30 Oct.',
      );
      await next(page);
      await expectStep(page, 3, 'Home and bills');
      await skip(page);
      await noDebts(page);
      await goToMyPlan(page);
      await expect(page.getByTestId('payday')).toHaveCount(0);

      // Fri 30 Oct: Sunday's pay comes early, and Home starts with the card.
      await page.addInitScript(settingScript, [TEST_SETTING_KEY, { today: '2026-10-30' }] as const);
      await page.goto('/app/');
      const card = page.getByTestId('payday');
      await expect(card.getByRole('heading', { name: "It's payday" })).toBeVisible();
      await expect(card).toContainText('About £520.00 was planned.');
      await noSidewaysScroll(page);
      await noAxeProblems(page);
    });
  });
}
