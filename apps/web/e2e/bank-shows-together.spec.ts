// Step 4n (Ideas 2, question 19, D681 to D686) with two people on two
// phones, against the local Supabase, at 320px and 360px, in light and
// dark, checked by axe:
//
// Jess and Tom share Jess's current account, with £54.00 of spending money
// every week. Jess's bank shows £40.00 less, and she takes it off the
// shared spending money: Tom's phone shows the lower spending money and
// says so in Activity, as any change does, and Jess's Undo there shows as
// undone on his. Once Jess makes Tom "Can view only", his Update balance on
// the shared account says what the bank shows, but offers nothing: he
// can't change shared spending money, and the server refuses his balance
// too (D292). Nothing private to either reaches the other: the database
// test and security.spec.ts's step 4n prove it.

import { expect, type Page, test } from '@playwright/test';
import { strings } from '../strings/en-GB.ts';
import { axeOnceStill } from './axe.ts';
import { AXE_TAGS as tags } from './coming-up.ts';
import { allSentOn, entries, jessAndTom, openActivity, openShare, planOf } from './jess-and-tom.ts';
import { addPayment, noSidewaysScroll, openHome, undoBar } from './journeys.ts';
import { radio } from './setup.ts';
import { quoted, sql } from './two-phones.ts';

const t = strings.updateBalance;
const g = strings.together;
const c = strings.clash;
const s = strings.share;

async function noAxeProblems(page: Page) {
  expect((await (await axeOnceStill(page)).withTags(tags).analyze()).violations).toEqual([]);
}

/** Update balance on the shared current account: the bank's figure, today's spending money left unticked. */
async function updateTo(page: Page, balance: string) {
  await openHome(page);
  await page.getByRole('button', { name: 'Update balance', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Update balance' });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel('Type what your bank shows now').fill(balance);
  await sheet.getByRole('button', { name: 'Next' }).click();
  await sheet.getByRole('button', { name: 'Next' }).click();
  // This week's spending money is still to spend, so it stays unticked.
  await expect(sheet.getByTestId('to-tick').getByRole('checkbox')).toHaveCount(1);
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet.getByRole('heading', { name: 'Balance updated' })).toBeVisible();
  return sheet;
}

/** This person's role as their phone keeps it with the plan (step 3g). */
function roleOnPhone(page: Page): Promise<string | null> {
  return page.evaluate(
    () =>
      new Promise<string | null>((found, failed) => {
        const request = indexedDB.open('prepenny');
        request.onerror = () => failed(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const all = db.transaction('links').objectStore('links').getAll();
          all.onsuccess = () => {
            const links = all.result as { personId?: string; roles?: Record<string, string> }[];
            const link = links[0];
            found(link?.personId === undefined ? null : (link.roles?.[link.personId] ?? null));
            db.close();
          };
          all.onerror = () => failed(all.error);
        };
      }),
  );
}

const SCREENS = '../../docs/screens/4n';
const shoots = (info: { project: { name: string } }, colorScheme: string) =>
  colorScheme === 'light' && info.project.name === 'sign-in-360';

const sinceToday = (amount: string, which: 'less' | 'more') =>
  new RegExp(
    `^Your bank shows ${amount.replace('.', '\\.')} ${which} than PrePenny expected since \\d{1,2}:\\d{2}(am|pm) today\\.$`,
  );

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Your bank shows less, on two phones, in ${colorScheme} mode`, () => {
    test('Jess takes it off shared spending money, Tom sees it; "Can view only" sees the words but no offer', async ({
      page,
      browser,
    }, info) => {
      test.setTimeout(420_000);
      const tom = await jessAndTom(page, browser, info, colorScheme);
      await addPayment(page, {
        name: 'Spending money',
        amount: '54',
        date: '2026-10-25',
        often: 'Every week, or every few weeks',
        type: 'Spending money',
      });
      await allSentOn(page);
      const plan = await planOf(page);

      // Jess's bank shows £227.54: £40.00 less, this week's £54.00 still to spend.
      const sheet = await updateTo(page, '227.54');
      await expect(sheet.getByTestId('bank-shows')).toHaveText(sinceToday('£40.00', 'less'));
      const asked = sheet.getByRole('group', { name: t.takeOff('£40.00') });
      await asked.getByRole('radio', { name: t.takeOffYes }).check();
      // Jess has no main pay yet, so her plan goes by calendar month (D84).
      await expect(sheet.getByTestId('take-off-weeks').getByRole('listitem')).toHaveText([
        'This month: £14.00 instead of £54.00.',
      ]);
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      await sheet.getByRole('button', { name: 'Done' }).click();
      await expect(sheet).toBeHidden();
      await expect(undoBar(page)).toContainText('£40.00 taken off your spending money.');
      await allSentOn(page);
      expect(
        sql(`select amount from public.payment_changes where plan_id = ${quoted(plan)}
          and original_date = '2026-10-25' and not deleted and private_to is null`),
        'saved in the account, shared',
      ).toBe('1400');

      // Tom's phone: the lower spending money, and the change in Activity.
      await expect(async () => {
        await openActivity(tom.page);
        await expect(entries(tom.page).first()).toContainText(
          'Jess took £40.00 off Spending money.',
          { timeout: 5_000 },
        );
      }).toPass({ timeout: 45_000 });
      await noAxeProblems(tom.page);
      if (shoots(info, colorScheme)) {
        await tom.page.screenshot({ path: `${SCREENS}/activity-tom-360-light.png` });
      }
      await openHome(tom.page);
      await expect(tom.page.getByTestId('next-due')).toContainText('−£14.00');

      // Jess undoes it in Activity; Tom's says it's undone, and his spending money is back.
      await openActivity(page);
      const mine = entries(page).filter({ hasText: 'You took £40.00 off Spending money.' });
      await mine.getByRole('button', { name: g.undo }).click();
      await expect(page.getByTestId('activity-said')).toHaveText(g.undoneDone, { timeout: 20_000 });
      await expect(async () => {
        await openActivity(tom.page);
        await expect(
          entries(tom.page).filter({ hasText: 'Jess took £40.00 off Spending money.' }),
        ).toContainText(g.undone, { timeout: 5_000 });
      }).toPass({ timeout: 45_000 });
      await openHome(tom.page);
      await expect(tom.page.getByTestId('next-due')).toContainText('−£54.00');

      // Jess makes Tom "Can view only", and his phone hears it.
      await openShare(page);
      await page.getByRole('button', { name: g.changeRole('Tom') }).click();
      const role = page.getByRole('dialog', { name: g.roleTitle('Tom') });
      await radio(role, s.canView).check();
      await role.getByRole('button', { name: g.saveRole }).click();
      await expect(page.getByTestId('role-said')).toHaveText(g.roleSavedView('Tom'), {
        timeout: 20_000,
      });
      await expect(async () => {
        await openShare(tom.page);
        await expect(tom.page.getByTestId('my-role')).toHaveText(g.youCanView('Jess'), {
          timeout: 5_000,
        });
      }).toPass({ timeout: 45_000 });

      // His phone keeps the role with the plan when it next brings it down
      // (step 3g), and the sheet goes by that.
      await expect.poll(() => roleOnPhone(tom.page), { timeout: 60_000 }).toBe('viewer');

      // With no signal, so the server can't answer before he reads it: his
      // bank shows £10.00 less than since Jess's update. The words, no offer.
      await tom.context.setOffline(true);
      const his = await updateTo(tom.page, '217.54');
      await expect(his.getByTestId('bank-shows')).toHaveText(sinceToday('£10.00', 'less'));
      await expect(his.getByTestId('balance-lowest')).not.toContainText(strings.sheet.working);
      await expect(his.getByRole('radio')).toHaveCount(0);
      await noAxeProblems(tom.page);
      await noSidewaysScroll(tom.page);
      if (shoots(info, colorScheme)) {
        await his.screenshot({ path: `${SCREENS}/view-only-words-360-light.png` });
      }
      await his.getByRole('button', { name: 'Done' }).click();
      await expect(his).toBeHidden();

      // Back online, the server refuses his change to the shared account, as any (D292).
      await tom.context.setOffline(false);
      const refused = tom.page.getByRole('dialog', { name: c.refusedTitle });
      await expect(refused).toBeVisible({ timeout: 30_000 });
      await expect(refused).toContainText(c.notAllowed);
      await refused.getByRole('button', { name: c.gotIt }).click();
      expect(
        sql(`select count(*) from public.balance_updates where plan_id = ${quoted(plan)}
          and balance = 21754`),
        'his balance was never saved',
      ).toBe('0');
      await tom.context.close();
    });
  });
}
