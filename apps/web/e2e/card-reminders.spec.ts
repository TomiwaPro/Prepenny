// Card limits signed in (step 4m, questions 17 and 18, D667 to D675), at
// 320px and 360px wide (the sign-in-320 and sign-in-360 projects), in light
// and dark, checked by axe, against the local Supabase with its reminders
// function and the stand-in push service (e2e/push-service.ts), as step 4e's
// reminders are tested.
//
// 1. The reminder 3 days before a card's statement day: off until it's
//    turned on; at 9am on Thu 12 Nov, "Credit card statement on Sun 15 Nov.
//    £420.99 of £1,200.00 used."; never twice; nothing before 9am or in
//    quiet hours; with amounts hidden, the first sentence only; turned off,
//    nothing more.
// 2. Jess and Tom on two phones: a shared card's limit on both, changed by
//    Tom and seen on Jess's phone; Jess's private card and its limit never on
//    Tom's phone; and each one's card reminder: Tom's never names her card.

import { expect, type Page, type TestInfo, test } from '@playwright/test';
import { strings } from '../strings/en-GB.ts';
import { layoutProblems } from './coming-up.ts';
import { allSentOn, jessAndTom } from './jess-and-tom.ts';
import { noSidewaysScroll } from './journeys.ts';
import {
  givePushAddress,
  phoneKeys,
  type StandIn,
  signingKeyReady,
  standInPushService,
  startReminders,
  wordsFor,
} from './push-service.ts';
import { noAxeProblems } from './setup.ts';
import { makeAPlan, newEmail } from './sign-in-helpers.ts';
import {
  DEVICES,
  everythingOnThePhone,
  openMore,
  personOn,
  quoted,
  signUpFromMore,
  sql,
} from './two-phones.ts';

const t = strings.reminders;
const g = strings.together;
const SCREENS = '../../docs/screens/4m';

/** True for the one run that saves the screenshots: 360px, light. */
const shoots = (info: TestInfo, colorScheme: string) =>
  colorScheme === 'light' && info.project.name === 'sign-in-360';

/** Starts the reminders function as the scheduled job does, at a test time, for one person only. */
async function runReminders(person: string, at: string) {
  const response = await startReminders(person, at);
  expect(response.status, 'the reminders function ran').toBe(200);
  const counts = (await response.json()) as { problems: number };
  expect(counts.problems, 'with no problems').toBe(0);
}

async function openReminders(page: Page) {
  await openMore(page);
  await page.getByTestId('reminders-card').getByRole('link', { name: t.more.link }).click();
  await expect(page.getByRole('heading', { level: 1, name: t.heading })).toBeVisible();
}

const box = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });

/** Ticks or unticks a reminder, and waits for it to be saved. */
async function choose(page: Page, name: string, on: boolean) {
  const tick = box(page, name);
  if (on) await tick.check();
  else await tick.uncheck();
  await expect(page.getByTestId('reminders-said')).toHaveText(t.saved);
  await expect(tick).toBeChecked({ checked: on });
}

/** The words of every reminder this phone has been sent so far. */
const bodies = async (
  service: StandIn,
  endpoint: string,
  phone: Awaited<ReturnType<typeof phoneKeys>>,
) => (await wordsFor(service, endpoint, phone)).map((one) => one.body.replaceAll(' ', ' '));

/** Adds a credit card on the Debts tab, with its statement day and limit, and no payments. */
async function addCard(
  page: Page,
  card: { name: string; owed: string; statementDay: string; limit: string },
) {
  await page.goto('/app/debts/');
  await page.getByRole('button', { name: 'Add a debt' }).click();
  const sheet = page.getByRole('dialog', { name: strings.debtSheet.addTitle });
  await sheet.getByLabel('Name', { exact: true }).fill(card.name);
  await sheet.getByRole('radio', { name: 'Card with a limit', exact: true }).check();
  await sheet.getByLabel('What you owe now', { exact: true }).fill(card.owed);
  await sheet.getByLabel(strings.setup.debts.statementDay, { exact: true }).fill(card.statementDay);
  await sheet.getByLabel(strings.debtSheet.limit, { exact: true }).fill(card.limit);
  await sheet.getByRole('checkbox', { name: "I don't have payments planned for it yet" }).check();
  await sheet.getByRole('button', { name: strings.debtSheet.save }).click();
  await expect(sheet).toBeHidden();
}

const used = (page: Page, name: string) =>
  page.locator(`[data-debt="${name}"]`).getByTestId('card-used');

test.beforeAll(signingKeyReady);

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Card limits signed in, in ${colorScheme} mode`, () => {
    test.use({ userAgent: DEVICES.androidChrome });

    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    test('1. the card statement reminder: on and off, at 9am 3 days before, quiet hours and hidden amounts', async ({
      page,
      context,
    }, info) => {
      test.setTimeout(240_000);
      const service = await standInPushService();
      try {
        const phone = await phoneKeys();
        const endpoint = service.address(`card-${info.project.name}-${colorScheme}`);
        await givePushAddress(context, endpoint, phone);

        // Sam's plan, today Sun 25 Oct 2026, with his Credit card: £420.99
        // owed, a £1,200.00 limit, the statement on the 15th.
        await makeAPlan(page);
        await addCard(page, {
          name: 'Credit card',
          owed: '420.99',
          statementDay: '15',
          limit: '1200',
        });
        await expect(used(page, 'Credit card')).toHaveText('£420.99 of £1,200.00 used');
        await signUpFromMore(page, newEmail('card'));
        const person = await personOn(page);
        await allSentOn(page);
        expect(
          sql(
            `select d.card_limit from public.debts d join public.plan_members m on m.plan_id = d.plan_id where m.person_id = ${quoted(person)} and d.name = 'Credit card'`,
          ),
          'the limit is saved in the account',
        ).toBe('120000');

        // Off until it's turned on (D560), with its words.
        await openReminders(page);
        await expect(box(page, t.card)).not.toBeChecked();
        await expect(page.getByText(t.cardLine)).toBeVisible();
        await runReminders(person, '2026-11-12T09:00:00Z');
        expect(await bodies(service, endpoint, phone)).toEqual([]);
        await choose(page, t.card, true);
        expect(
          sql(`select card from app.reminder_choices where person_id = ${quoted(person)}`),
        ).toBe('t');
        await noAxeProblems(page);
        await noSidewaysScroll(page);
        if (shoots(info, colorScheme)) {
          await box(page, t.card).scrollIntoViewIfNeeded();
          await page.screenshot({ path: `${SCREENS}/reminder-choice-360-light.png` });
        }
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
        expect(await layoutProblems(page)).toEqual([]);
        await page.reload();
        await expect(box(page, t.card)).toBeChecked();

        // Before 9am, nothing; at 9am, the owner's words; never twice.
        await runReminders(person, '2026-11-12T08:30:00Z');
        expect(await bodies(service, endpoint, phone)).toEqual([]);
        await runReminders(person, '2026-11-12T09:00:00Z');
        expect(await bodies(service, endpoint, phone)).toEqual([
          'Credit card statement on Sun 15 Nov. £420.99 of £1,200.00 used.',
        ]);
        const sealed = service.arrived[0];
        expect(Buffer.from(sealed?.body ?? []).toString('latin1')).not.toContain('Credit card');
        await runReminders(person, '2026-11-12T09:15:00Z');
        expect(await bodies(service, endpoint, phone)).toHaveLength(1);

        // Quiet hours (D560): on Sat 12 Dec, 3 days before Tue 15 Dec,
        // nothing at 7:30am or 9:30pm that day; with amounts hidden, at 9am, the
        // first sentence only (D561).
        await choose(page, t.hideAmounts, true);
        await runReminders(person, '2026-12-12T07:30:00Z');
        await runReminders(person, '2026-12-12T21:30:00Z');
        expect(await bodies(service, endpoint, phone)).toHaveLength(1);
        await runReminders(person, '2026-12-12T09:00:00Z');
        expect((await bodies(service, endpoint, phone)).at(-1)).toBe(
          'Credit card statement on Tue 15 Dec.',
        );

        // Turned off, nothing more: Tue 12 Jan, 3 days before Fri 15 Jan.
        await choose(page, t.card, false);
        await runReminders(person, '2027-01-12T09:00:00Z');
        expect(await bodies(service, endpoint, phone)).toHaveLength(2);
      } finally {
        await service.close();
      }
    });

    test("2. Jess and Tom: a shared card's limit on both phones, Jess's private card never on Tom's, and each one's card reminder", async ({
      page,
      browser,
      context,
    }, info) => {
      test.setTimeout(360_000);
      const service = await standInPushService();
      try {
        const jessPhone = await phoneKeys();
        const jessAddress = service.address(`card-jess-${info.project.name}-${colorScheme}`);
        await givePushAddress(context, jessAddress, jessPhone);
        const tom = await jessAndTom(page, browser, info, colorScheme);
        const tomPhone = await phoneKeys();
        const tomAddress = service.address(`card-tom-${info.project.name}-${colorScheme}`);
        await givePushAddress(tom.context, tomAddress, tomPhone);
        await tom.page.reload();
        await expect(tom.page.getByTestId('balance')).toBeVisible();

        // Jess adds the Joint card with a £1,200.00 limit, and shares it.
        await addCard(page, {
          name: 'Joint card',
          owed: '420.99',
          statementDay: '15',
          limit: '1200',
        });
        await page.locator('[data-debt="Joint card"]').getByRole('link').click();
        const who = page.getByTestId('who-sees');
        await who.getByRole('button', { name: g.shareDebt('Tom') }).click();
        await page
          .getByRole('dialog', { name: g.shareDebtTitle('Joint card', 'Tom') })
          .getByRole('button', { name: g.shareYes })
          .click();
        await expect(who).toContainText(g.sharedWith('Tom'), { timeout: 20_000 });

        // Tom sees its limit, and changes it to £1,500.00.
        await expect(async () => {
          await tom.page.goto('/app/debts/');
          await expect(used(tom.page, 'Joint card')).toHaveText('£420.99 of £1,200.00 used', {
            timeout: 5_000,
          });
        }).toPass({ timeout: 45_000 });
        await noAxeProblems(tom.page);
        await tom.page.locator('[data-debt="Joint card"]').getByRole('link').click();
        await tom.page.getByRole('button', { name: 'Change its details' }).click();
        const sheet = tom.page.getByRole('dialog', { name: strings.debtSheet.changeTitle });
        await sheet.getByLabel(strings.debtSheet.limit, { exact: true }).fill('1500');
        await sheet.getByRole('button', { name: strings.debtSheet.saveChanges }).click();
        await expect(sheet).toBeHidden();
        await expect(tom.page.getByTestId('card-limit')).toContainText('£420.99 of £1,500.00 used');
        // Jess's phone has Tom's change within seconds (brief 8.7 test 1).
        await page.goto('/app/debts/');
        await expect(used(page, 'Joint card')).toHaveText('£420.99 of £1,500.00 used', {
          timeout: 20_000,
        });
        if (shoots(info, colorScheme)) {
          await page.screenshot({ path: `${SCREENS}/shared-card-360-light.png`, fullPage: true });
        }

        // Jess's own Store card, private to her, with a £300.00 limit.
        await addCard(page, { name: 'Store card', owed: '40', statementDay: '15', limit: '300' });
        await expect(
          page.locator('[data-debt="Store card"]').getByTestId('debt-who-sees'),
        ).toHaveText(g.onlyYou);
        await expect(used(page, 'Store card')).toHaveText('£40.00 of £300.00 used');
        await allSentOn(page);
        const jess = await personOn(page);
        const storeCard = sql(
          `select d.id from public.debts d join public.plan_members m on m.plan_id = d.plan_id where m.person_id = ${quoted(jess)} and m.left_at is null and d.name = 'Store card'`,
        );
        expect(storeCard).toMatch(/^[0-9a-f-]{36}$/);
        await tom.page.goto('/app/debts/');
        await expect(used(tom.page, 'Joint card')).toBeVisible();
        await expect(tom.page.getByText('Store card')).toHaveCount(0);
        const onTomsPhone = await everythingOnThePhone(tom.page);
        expect(onTomsPhone).not.toContain('Store card');
        expect(onTomsPhone).not.toContain(storeCard);

        // Each turns on the card reminder; both run at 9am on Thu 12 Nov.
        const tomPerson = await personOn(tom.page);
        for (const [whose, phonePage] of [
          [jess, page],
          [tomPerson, tom.page],
        ] as const) {
          await openReminders(phonePage);
          await choose(phonePage, t.card, true);
          await runReminders(whose, '2026-11-12T09:00:00Z');
        }
        const toTom = await bodies(service, tomAddress, tomPhone);
        expect(toTom).toEqual(['Joint card statement on Sun 15 Nov. £420.99 of £1,500.00 used.']);
        for (const words of toTom) expect(words).not.toMatch(/Store card|£300|£40\.00/);
        expect(await bodies(service, jessAddress, jessPhone)).toEqual([
          'Joint card statement on Sun 15 Nov. £420.99 of £1,500.00 used. Store card statement on Sun 15 Nov. £40.00 of £300.00 used.',
        ]);
        await noAxeProblems(tom.page);
        await tom.context.close();
      } finally {
        await service.close();
      }
    });
  });
}
