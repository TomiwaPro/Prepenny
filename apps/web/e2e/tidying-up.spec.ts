// Step 4l: shared plans, tidying up (PLAN.md items 38, 52, 57, 62, 63 and
// 64, questions 15 and 16, D654 to D664), at 320px and 360px wide (the
// sign-in-320 and sign-in-360 projects), in light and dark, checked by axe,
// against the local Supabase. Start it first (README.md, "Checks").
//
// Two people on two phones for each change, and a person's own two phones
// for question 15:
// 1. Question 15: Jess removes Rent while Tom, with no signal, changes it.
//    Tom is told in the owner's words, with Got it, and Jess brings it back
//    from Activity.
// 2. Question 15 on a person's own two phones: the other phone removed it
//    first, so the words say "before", and Activity brings it back.
// 3. Item 52: Jess shares her own account with money kept as "From Jess":
//    told first, it becomes one move, every day's balance a year ahead the
//    same on both phones, and nothing private reaches Tom.
// 4. Item 57: Tom, in Jess's plan, signs in on a phone with a plan of its
//    own, and brings it in: private to him, on his other phone too, and
//    nothing of it on Jess's.
// 5. Item 62: Jess's change undone with the undo bar, with no signal, is
//    marked Undone in Activity, on her phone and Tom's.
// 6. Item 64: Jess and Tom each link the same shared payment to a debt of
//    their own; both are kept, each sees only their own, and each phone's
//    changes to it are saved.

import { randomUUID } from 'node:crypto';
import { expect, type Page, type TestInfo, test } from '@playwright/test';
import { derivedId } from '../lib/sync-ids.ts';
import { strings } from '../strings/en-GB.ts';
import { layoutProblems, named } from './coming-up.ts';
import {
  addAccount,
  allSentOn,
  entries,
  jessAndTom,
  openActivity,
  planOf,
  rentDayNow,
  rentDue,
} from './jess-and-tom.ts';
import {
  addPayment,
  comingUp,
  noSidewaysScroll,
  openHome,
  phoneDays,
  undoBar,
} from './journeys.ts';
import { helperInCharge } from './offline-helper.ts';
import { planOnPhone } from './phone-plan.ts';
import { noAxeProblems, radio } from './setup.ts';
import { makeAPlan, newEmail, TODAY } from './sign-in-helpers.ts';
import {
  everythingOnThePhone,
  personOn,
  quoted,
  secondPhone,
  signIn,
  signUpFromMore,
  sql,
} from './two-phones.ts';

const c = strings.clash;
const g = strings.together;
const s = strings.share;
const sh = strings.signIn.shared;
const SCREENS = '../../docs/screens/4l';
const YEAR_ON = '2027-10-25';
/** Dates are joined with non-breaking spaces, so they never split across two lines. */
const words = (text: string | null) => (text ?? '').replaceAll('\u00a0', ' ');

/** True for the one run that saves the screenshots: 360px, light. */
const shoots = (info: TestInfo, colorScheme: string) =>
  colorScheme === 'light' && info.project.name === 'sign-in-360';

/** The clash sheet, once it has opened by itself. */
async function clashSheet(page: Page) {
  const sheet = page.getByRole('dialog', { name: c.title });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  return sheet;
}

/** Rent on Sun 1 Nov, changed from Home's next three things due, just this one. */
async function changeRentOnHome(page: Page, amount: string) {
  await openHome(page);
  await rentDue(page).click();
  const sheet = page.getByRole('dialog', { name: 'Rent' });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel('Amount').fill(amount);
  await expect(sheet.getByRole('radio', { name: 'Just this one' })).toBeChecked();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(undoBar(page)).toContainText('Rent changed for just this one.');
}

/** Rent on Sun 1 Nov, removed just this once, from Home. */
async function skipRentOnHome(page: Page) {
  await openHome(page);
  await rentDue(page).click();
  const sheet = page.getByRole('dialog', { name: 'Rent' });
  await sheet.getByRole('button', { name: 'Skip this one' }).click();
  await expect(undoBar(page)).toContainText('Rent skipped.');
}

/** Checks a sheet or screen the way every screen is checked: axe, nothing wider than the phone, and 200% text. */
async function screenChecks(page: Page) {
  await noAxeProblems(page);
  await noSidewaysScroll(page);
  const big = await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  expect(await layoutProblems(page)).toEqual([]);
  await big.evaluate((node) => (node as Element).remove());
}

/** The removed payment in Activity, brought back with "Undo this change". */
async function bringBackRent(page: Page, removal: string) {
  await openActivity(page);
  const entry = entries(page).filter({ hasText: removal });
  await expect(entry).toHaveCount(1, { timeout: 20_000 });
  await entry.getByRole('button', { name: g.undo }).click();
  await expect(page.getByTestId('activity-said')).toHaveText(g.undoneDone, { timeout: 20_000 });
}

/** The address a person signed in with, from the database. */
const addressOf = (person: string) =>
  sql(`select email from auth.users where id = ${quoted(person)}`);

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Shared plans, tidying up, in ${colorScheme} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    test("1. question 15: Jess removed Rent while Tom changed it with no signal; he is told in the owner's words, and Jess brings it back from Activity", async ({
      page,
      browser,
    }, info) => {
      test.setTimeout(240_000);
      const tom = await jessAndTom(page, browser, info, colorScheme);
      // Something of Jess's own, which never reaches Tom.
      await addAccount(page, 'Jess savings', '1000');
      await addPayment(page, {
        name: 'Surprise for Tom',
        amount: '43.21',
        date: '2026-11-05',
        account: 'Jess savings',
      });
      await allSentOn(page);
      await expect(rentDue(tom.page)).toContainText('−£550.00', { timeout: 20_000 });
      await helperInCharge(tom.page);

      // Tom has no signal and changes Rent; then Jess removes it, just this once.
      await tom.context.setOffline(true);
      await changeRentOnHome(tom.page, '640');
      await skipRentOnHome(page);
      await allSentOn(page);

      // Tom's signal comes back: his change can't be made, and he's told who can bring it back.
      await tom.context.setOffline(false);
      const sheet = await clashSheet(tom.page);
      expect(words(await sheet.getByTestId('clash-message').textContent())).toBe(
        'Jess removed Rent on Sun 1 Nov after you changed it to £640. Jess can bring it back from Activity.',
      );
      await expect(sheet.getByRole('button', { name: c.putBack })).toHaveCount(0);
      await expect(sheet.getByRole('button', { name: c.gotIt })).toBeVisible();
      await screenChecks(tom.page);
      if (shoots(info, colorScheme)) {
        await tom.page.screenshot({ path: `${SCREENS}/removed-by-jess-360-light.png` });
      }
      // Nothing of Jess's own is in the message, or anywhere on Tom's phone.
      const kept = await everythingOnThePhone(tom.page);
      expect(kept).not.toContain('Surprise for Tom');
      expect(kept).not.toContain('Jess savings');
      await sheet.getByRole('button', { name: c.gotIt }).click();
      await expect(sheet).toBeHidden();
      await expect(tom.page.getByRole('dialog', { name: c.title })).toHaveCount(0);

      // Jess brings it back from Activity; it's back on Tom's phone, as it was.
      await bringBackRent(page, `You removed Rent on ${rentDayNow()}.`);
      await openHome(tom.page);
      await expect(rentDue(tom.page)).toContainText('−£550.00', { timeout: 20_000 });
      expect(
        sql(`select count(*) from public.payment_changes c join public.series s on s.id = c.series_id
          where s.name = 'Rent' and s.plan_id = ${quoted(await planOf(page))}
            and c.original_date = '2026-11-01' and not c.deleted and (c.skipped or c.amount = 64000)`),
      ).toBe('0');
      await tom.context.close();
    });

    test("2. question 15 on a person's own two phones: the other phone removed it first, so the words say before, and Activity brings it back", async ({
      page,
      context,
      browser,
    }, info) => {
      test.setTimeout(180_000);
      const address = newEmail('sam');
      await makeAPlan(page);
      await signUpFromMore(page, address);
      await addPayment(page, {
        name: 'Rent',
        amount: '550',
        date: '2026-11-01',
        often: 'Every month, or every few months',
      });
      await allSentOn(page);
      await helperInCharge(page);
      const other = await secondPhone(browser, info, colorScheme);
      await signIn(other.page, address);
      await expect(other.page).toHaveURL(/\/app\/$/);
      await expect(rentDue(other.page)).toContainText('−£550.00');

      // This phone has no signal. The other phone removes Rent first; then
      // this one, not knowing, changes it.
      await context.setOffline(true);
      await skipRentOnHome(other.page);
      await allSentOn(other.page);
      await changeRentOnHome(page, '640');
      await context.setOffline(false);
      const sheet = await clashSheet(page);
      expect(words(await sheet.getByTestId('clash-message').textContent())).toBe(
        'Your other phone removed Rent on Sun 1 Nov before this one changed it to £640. You can bring it back from Activity.',
      );
      await expect(sheet.getByRole('button', { name: c.putBack })).toHaveCount(0);
      await screenChecks(page);
      if (shoots(info, colorScheme)) {
        await page.screenshot({ path: `${SCREENS}/removed-by-other-phone-360-light.png` });
      }
      await sheet.getByRole('button', { name: c.gotIt }).click();
      await expect(sheet).toBeHidden();

      // Brought back from Activity, on this phone: it's back on both.
      await bringBackRent(page, `You removed Rent on ${rentDayNow()}.`);
      await openHome(page);
      await expect(rentDue(page)).toContainText('−£550.00', { timeout: 20_000 });
      await openHome(other.page);
      await expect(rentDue(other.page)).toContainText('−£550.00', { timeout: 20_000 });
      await other.context.close();
    });

    test('3. item 52: Jess shares her own account with money kept as From Jess; it becomes one move, every balance stays the same, and nothing private reaches Tom', async ({
      page,
      browser,
    }, info) => {
      test.setTimeout(240_000);
      const tom = await jessAndTom(page, browser, info, colorScheme);
      // Jess's own account, and £600 a month from it into the shared one:
      // "From Jess" on Tom's phone (D16).
      await addAccount(page, 'Jess savings', '1000');
      await addPayment(page, {
        kind: 'Between accounts',
        name: 'Bills money',
        amount: '600',
        date: '2026-10-30',
        account: 'Jess savings',
        to: 'Current account',
        often: 'Every month, or every few months',
      });
      // The first one paid early, today: a tick on both halves (D94).
      await comingUp(page, 'Jess savings');
      await page
        .getByRole('button', { name: named('Bills money') })
        .first()
        .click();
      const paid = page.getByRole('dialog', { name: 'Bills money' });
      await paid.getByRole('button', { name: strings.edit.markAsPaid }).click();
      await expect(undoBar(page)).toContainText('Bills money marked as paid.');
      await allSentOn(page);
      await expect(async () => {
        await tom.page.goto('/app/coming-up/');
        await expect(
          tom.page.getByRole('button', { name: named('From Jess') }).first(),
        ).toBeVisible({
          timeout: 2_000,
        });
      }).toPass({ timeout: 30_000 });

      // Every day's balance a year ahead, before sharing, on each phone. "From
      // Jess" was on Tom's phone before the tick, so his phone is read once
      // the tick has reached it too: the shared account is the same on both.
      const jessBefore = await phoneDays(page, TODAY, YEAR_ON);
      await expect
        .poll(async () => (await phoneDays(tom.page, TODAY, YEAR_ON))['Current account'], {
          timeout: 20_000,
        })
        .toEqual(jessBefore['Current account']);
      const tomBefore = await phoneDays(tom.page, TODAY, YEAR_ON);
      expect(Object.keys(tomBefore)).toEqual(['Current account']);

      // Told first, in the sheet that asks.
      await page.goto('/app/share/accounts/');
      await page.getByRole('checkbox', { name: 'Jess savings' }).check();
      await page.getByRole('button', { name: s.shareThese }).click();
      const ask = page.getByRole('dialog', { name: s.confirmTitle('Jess savings') });
      await expect(ask.getByTestId('share-moves')).toHaveText(
        'Bills money becomes one move from Jess savings to Current account, in place of From Jess. Tom will see its name and note.',
      );
      await screenChecks(page);
      if (shoots(info, colorScheme)) {
        await page.screenshot({ path: `${SCREENS}/share-from-jess-one-move-360-light.png` });
      }
      await ask.getByRole('button', { name: s.confirmYes }).click();
      await expect(page.getByTestId('share-said')).toHaveText(s.sharedDone('Jess savings'), {
        timeout: 20_000,
      });

      // On Tom's phone, within seconds: the move, and no From Jess.
      await expect(async () => {
        await tom.page.goto('/app/coming-up/');
        await expect(
          tom.page.getByRole('button', { name: named('Bills money') }).first(),
        ).toBeVisible({
          timeout: 2_000,
        });
      }).toPass({ timeout: 30_000 });
      await expect(tom.page.getByRole('button', { name: named('From Jess') })).toHaveCount(0);
      await screenChecks(tom.page);
      if (shoots(info, colorScheme)) {
        await tom.page.screenshot({ path: `${SCREENS}/one-move-on-toms-phone-360-light.png` });
      }

      // Every day's balance a year ahead is as it was, on both phones.
      await expect
        .poll(async () => phoneDays(page, TODAY, YEAR_ON), { timeout: 20_000 })
        .toEqual(jessBefore);
      await expect
        .poll(async () => (await phoneDays(tom.page, TODAY, YEAR_ON))['Current account'], {
          timeout: 20_000,
        })
        .toEqual(tomBefore['Current account']);
      expect((await phoneDays(tom.page, TODAY, YEAR_ON))['Jess savings']).toEqual(
        jessBefore['Jess savings'],
      );

      // On the server: one move, shared, with its tick; the shared half gone.
      const plan = await planOf(page);
      expect(
        sql(`select direction || ' ' || (private_to is null) || ' ' || (mirrored_by is null)
          from public.series where name = 'Bills money' and plan_id = ${quoted(plan)} and not deleted`),
      ).toBe('transfer true true');
      expect(
        sql(`select count(*) from public.series where name = 'From Jess' and plan_id = ${quoted(plan)}
          and not deleted`),
      ).toBe('0');
      expect(
        sql(`select count(*) from public.ticks t join public.series s on s.id = t.series_id
          where s.name = 'Bills money' and s.plan_id = ${quoted(plan)} and not t.deleted
            and t.private_to is null`),
      ).toBe('1');
      // Tom's Activity says Jess shared it, and nothing of before.
      await openActivity(tom.page);
      await expect(entries(tom.page).filter({ hasText: 'Jess shared Jess savings.' })).toHaveCount(
        1,
      );
      await expect(entries(tom.page).filter({ hasText: 'Bills money' })).toHaveCount(0);
      await tom.context.close();
    });

    test("4. item 57: Tom signs in on a phone with a plan of its own and brings it into Jess's plan; it's his alone, on his other phone too", async ({
      page,
      browser,
    }, info) => {
      test.setTimeout(300_000);
      const tom = await jessAndTom(page, browser, info, colorScheme);
      const tomId = await personOn(tom.page);
      const address = addressOf(tomId);

      // A third phone, Tom's, with a plan of its own made before signing in.
      // In dark mode it uses Scotland's bank holidays, so he's told what that changes.
      const scottish = colorScheme === 'dark';
      const phone = await secondPhone(browser, info, colorScheme);
      await planOnPhone(phone.page, 'Tom cash', 'Secret gift', scottish ? 'Scotland' : undefined);
      await signIn(phone.page, address);

      // The choice, now that his account is in a plan he shares with Jess.
      await expect(phone.page.getByRole('heading', { level: 1, name: sh.heading })).toBeVisible({
        timeout: 30_000,
      });
      await expect(phone.page.getByText(sh.purpose('Jess'))).toBeVisible();
      await expect(phone.page.getByText(sh.bringHint('Jess'))).toBeVisible();
      await screenChecks(phone.page);
      if (shoots(info, colorScheme)) {
        await phone.page.screenshot({ path: `${SCREENS}/bring-this-phones-plan-in-360-light.png` });
      }
      await phone.page.getByRole('button', { name: sh.carryOn }).click();
      await expect(phone.page.getByText(sh.chooseFirst)).toBeVisible();
      await radio(phone.page, sh.bring).check();
      await phone.page.getByRole('button', { name: sh.bringIn }).click();
      const confirm = phone.page.getByRole('dialog', { name: sh.title });
      await expect(confirm).toBeVisible();
      await expect(confirm).toContainText(sh.intro);
      if (scottish) {
        await expect(confirm).toContainText(sh.holidays('England and Wales', 'Scotland'));
      } else {
        await expect(confirm.getByText(/Bank holidays/)).toHaveCount(0);
      }
      await noAxeProblems(phone.page);
      await confirm.getByRole('button', { name: sh.yes }).click();

      // The shared plan, with his own account in it, on this phone.
      await expect(phone.page).toHaveURL(/\/app\/$/, { timeout: 30_000 });
      await phone.page.goto('/app/accounts/');
      await expect(phone.page.getByText('Tom cash').first()).toBeVisible({ timeout: 20_000 });
      await expect(phone.page.getByText('Current account').first()).toBeVisible();
      // And on his other phone, by itself.
      await expect(async () => {
        await tom.page.goto('/app/accounts/');
        await expect(tom.page.getByText('Tom cash').first()).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });

      // Nothing of it reaches Jess: not on her screen, nor anywhere on her phone.
      await page.goto('/app/accounts/');
      await expect(page.getByText('Current account').first()).toBeVisible();
      await page.waitForTimeout(3_000);
      const jessKeeps = await everythingOnThePhone(page);
      expect(jessKeeps).not.toContain('Tom cash');
      expect(jessKeeps).not.toContain('Secret gift');
      await openActivity(page);
      await expect(entries(page).filter({ hasText: /Tom cash|Secret gift/ })).toHaveCount(0);

      // On the server: private to Tom, and he's in one plan.
      const plan = await planOf(page);
      expect(
        sql(`select count(*) from public.accounts where name = 'Tom cash' and plan_id = ${quoted(plan)}
          and private_to = ${quoted(tomId)}`),
      ).toBe('1');
      expect(
        sql(`select count(*) from public.series where name = 'Secret gift' and plan_id = ${quoted(plan)}
          and private_to = ${quoted(tomId)}`),
      ).toBe('1');
      expect(
        sql(
          `select count(*) from public.plan_members where person_id = ${quoted(tomId)} and left_at is null`,
        ),
      ).toBe('1');
      await phone.context.close();
      await tom.context.close();
    });

    test("5. item 62: Jess's change undone with the undo bar, with no signal, is marked Undone in Activity on both phones", async ({
      page,
      context,
      browser,
    }, info) => {
      test.setTimeout(240_000);
      const tom = await jessAndTom(page, browser, info, colorScheme);
      await helperInCharge(page);
      await context.setOffline(true);
      await changeRentOnHome(page, '560');
      await undoBar(page).getByRole('button', { name: strings.undo.undo }).click();
      await expect(undoBar(page)).toContainText(strings.undo.undone);
      await context.setOffline(false);
      await allSentOn(page);

      await openActivity(page);
      const change = entries(page).filter({
        hasText: `You changed Rent on ${rentDayNow()} from £550.00 to £560.00.`,
      });
      await expect(change).toContainText(g.undone, { timeout: 20_000 });
      await expect(change.getByRole('button', { name: g.undo })).toHaveCount(0);
      const undo = entries(page).filter({ hasText: 'You undid a change to Rent.' });
      await expect(undo.getByRole('button', { name: g.undo })).toBeVisible();
      await screenChecks(page);
      if (shoots(info, colorScheme)) {
        await page.screenshot({ path: `${SCREENS}/undo-bar-marked-undone-360-light.png` });
      }

      await openActivity(tom.page);
      await expect(
        entries(tom.page).filter({
          hasText: `Jess changed Rent on ${rentDayNow()} from £550.00 to £560.00.`,
        }),
      ).toContainText(g.undone, { timeout: 20_000 });
      await tom.context.close();
    });

    test('6. item 64: Jess and Tom each link the same shared payment to a debt of their own; both are kept, and each sees only their own', async ({
      page,
      browser,
    }, info) => {
      test.setTimeout(240_000);
      const tom = await jessAndTom(page, browser, info, colorScheme);
      const plan = await planOf(page);
      const jessId = await personOn(page);
      const tomId = await personOn(tom.page);

      // Each has a debt of their own.
      for (const [phone, name] of [
        [page, 'Jess card'],
        [tom.page, 'Tom loan'],
      ] as const) {
        await phone.goto('/app/debts/');
        await phone.getByRole('button', { name: 'Add a debt' }).click();
        const sheet = phone.getByRole('dialog', { name: 'Add a debt' });
        await sheet.getByLabel('Name', { exact: true }).fill(name);
        await sheet.getByRole('radio', { name: 'Loan or something else', exact: true }).check();
        await sheet.getByLabel('What you owe now', { exact: true }).fill('1200');
        await sheet
          .getByRole('checkbox', { name: "I don't have payments planned for it yet" })
          .check();
        await sheet.getByRole('button', { name: 'Add this debt' }).click();
        await expect(sheet).toBeHidden();
        await allSentOn(phone);
      }

      // Each links shared Rent to their own debt, as their phone saves a link
      // kept apart (D291): no screen links a payment already made yet, so
      // each is written as that person's phone writes it, with its id.
      const rent =
        sql(`select family_id from public.series where name = 'Rent' and plan_id = ${quoted(plan)}
        and not deleted limit 1`);
      for (const [person, debt] of [
        [jessId, 'Jess card'],
        [tomId, 'Tom loan'],
      ] as const) {
        // The id the person's phone works out (lib/sync-rows.ts, linkId).
        const id = derivedId(plan, 'family-debt', rent, person);
        const edit = randomUUID();
        sql(`begin;
          select set_config('request.jwt.claims', json_build_object('sub', ${quoted(person)}, 'role', 'authenticated',
            'session_id', (select id from auth.sessions where user_id = ${quoted(person)} order by created_at desc limit 1))::text, true);
          select app.begin_edit(${quoted(plan)}, ${quoted(edit)}::uuid, '2026-10-25T10:00:00Z', 'test');
          select set_config('prepenny.edit', ${quoted(edit)}, true);
          insert into public.private_links (id, plan_id, family_id, debt_id)
            values (${quoted(id)}, ${quoted(plan)}, ${quoted(rent)},
              (select id from public.debts where name = ${quoted(debt)} and plan_id = ${quoted(plan)}));
          commit;`);
      }
      expect(
        sql(
          `select count(*) from public.private_links where family_id = ${quoted(rent)} and not deleted`,
        ),
      ).toBe('2');

      // Each phone brings its own link down: Rent goes towards their own debt.
      for (const [phone, debt] of [
        [page, 'Jess card'],
        [tom.page, 'Tom loan'],
      ] as const) {
        await expect(async () => {
          await phone.goto('/app/debts/');
          await phone.locator(`[data-debt="${debt}"]`).getByRole('link').click();
          await expect(phone.getByRole('button', { name: named('Rent') }).first()).toBeVisible({
            timeout: 2_000,
          });
        }).toPass({ timeout: 30_000 });
        await screenChecks(phone);
      }
      if (shoots(info, colorScheme)) {
        await tom.page.screenshot({ path: `${SCREENS}/rent-towards-toms-own-loan-360-light.png` });
      }
      // Neither sees the other's debt, anywhere on their phone.
      expect(await everythingOnThePhone(page)).not.toContain('Tom loan');
      expect(await everythingOnThePhone(tom.page)).not.toContain('Jess card');

      // Each changes Rent, and both changes are saved, with nothing refused.
      await changeRentOnHome(page, '560');
      await allSentOn(page);
      await openHome(tom.page);
      await expect(rentDue(tom.page)).toContainText('−£560.00', { timeout: 20_000 });
      await changeRentOnHome(tom.page, '570');
      await allSentOn(tom.page);
      await openHome(page);
      await expect(rentDue(page)).toContainText('−£570.00', { timeout: 20_000 });
      await expect(page.getByRole('dialog', { name: c.refusedTitle })).toHaveCount(0);
      await expect(tom.page.getByRole('dialog', { name: c.refusedTitle })).toHaveCount(0);
      expect(
        sql(
          `select count(*) from public.private_links where family_id = ${quoted(rent)} and not deleted`,
        ),
      ).toBe('2');
      await tom.context.close();
    });
  });
}
