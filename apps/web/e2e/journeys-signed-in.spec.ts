// The six people's journeys again (step 3i), now signed in, on two phones,
// against the local Supabase (README.md, "Checks"): brief Part 2's six
// people, as in e2e/people.spec.ts (step 2h, D268), with sign-in, sync
// between two phones, sharing where it fits and changes made offline.
//
// Each person sets PrePenny up through the screens on their phone, exactly
// as in people.spec.ts, and signs up. A second phone signs in and brings the
// plan down; Jess and Tom instead share their three accounts, and Tom joins
// on his own phone. The first phone loses its signal and adds a payment,
// which waits on it, then goes when the signal is back and reaches the
// second phone. The second phone adds one, which reaches the first.
//
// After every step, the plan on each phone is read back and every day's
// balance, a year ahead (Sam's to the end of February 2027), is checked
// against the person's fixture, with the same changes made by plain
// arithmetic (journeys.ts). Each person runs at 320px in light and 360px in
// dark (D497), with axe.
//
// Since step 4q, each journey goes on with what Phase 4 added, signed in, on
// the same two phones: the weekly summary reminder, sent by the real
// reminders function with the words the person's own plan gives; for Jess
// and Tom, Jess told when Tom changes something; help, searched and read;
// Contact us from the second phone, kept for support; "Let support see my
// plan", seen by support exactly as the person's plan, and ended; for Sam, a
// limit on his credit card, on both phones; and "your bank shows less" on
// the second phone, taken off the spending money, with both phones agreeing
// on every day's balance a year ahead.

import { expect, type Page, test } from '@playwright/test';
import type { PlanRecords } from '@prepenny/engine';
import { build, kofiSteps } from '../../../packages/engine/test/fixtures/from-empty.ts';
import {
  aliPlan,
  deePlan,
  jessAndTomPlan,
  priyaPlan,
} from '../../../packages/engine/test/fixtures/people.ts';
import { samPlan } from '../../../packages/engine/test/fixtures/sam.ts';
import { formatMoney } from '../lib/money.ts';
import { NO_REMINDERS, workOutReminders } from '../lib/reminders.ts';
import { LOCAL_SUPABASE } from '../lib/sign-in-config.ts';
import { strings } from '../strings/en-GB.ts';
import { allSentOn, inviteTom } from './jess-and-tom.ts';
import {
  addPayment,
  type Days,
  daysOf,
  expectDays,
  noAxeProblems,
  noSidewaysScroll,
  openAction,
  openHome,
  phoneDays,
  recordsOfFixture,
  type Shift,
  undoBar,
  withShifts,
} from './journeys.ts';
import { helperInCharge } from './offline-helper.ts';
import { onTheServer, sayDay, serverNow, testTimes } from './partner-times.ts';
import {
  ALI_TODAY,
  COUPLE_TODAY,
  DEE_TODAY,
  SAM_TO,
  SAM_TODAY,
  setUpAli,
  setUpDee,
  setUpJessAndTom,
  setUpSam,
} from './people.ts';
import {
  givePushAddress,
  phoneKeys,
  signingKeyReady,
  standInPushService,
  startReminders,
  wordsFor,
} from './push-service.ts';
import { ownRecords, radio, setUpKofi, setUpPriya } from './setup.ts';
import {
  KOFI_ALREADY_SPENT,
  KOFI_TODAY,
  PRIYA_ALREADY_SPENT,
  PRIYA_TODAY,
  withSetupRules,
} from './setup-answers.ts';
import { newEmail } from './sign-in-helpers.ts';
import { supportToken } from './support-account.ts';
import {
  openMore,
  personOn,
  quoted,
  secondPhone,
  signIn,
  signUpFromMore,
  sql,
} from './two-phones.ts';

const t = strings.account;

interface Person {
  readonly name: string;
  readonly today: string;
  readonly to: string;
  /** Sets the plan up on a phone with nothing on it, ending on Home. */
  readonly setUp: (page: Page) => Promise<void>;
  /** The plan just after setup, from the person's fixture. */
  readonly records: () => PlanRecords;
  /** The account the payments are added to, when there's more than one to choose from. */
  readonly account: string;
  readonly chooseAccount: boolean;
}

/**
 * Home, after Priya's or Kofi's setup (setup.ts): from Here's your plan with
 * "Go to my plan", or, once they've added what setup no longer asks on the
 * app's own screens (step 5b-2), with the Home tab.
 */
const goToPlan = async (page: Page) => {
  const go = page.getByRole('button', { name: 'Go to my plan' });
  if (await go.isVisible()) await go.click();
  else await openHome(page);
  await expect(page.getByTestId('balance')).toBeVisible();
};

const PEOPLE: readonly Person[] = [
  {
    name: 'Sam',
    today: SAM_TODAY,
    to: SAM_TO,
    setUp: setUpSam,
    records: () => recordsOfFixture(samPlan()),
    account: 'Current account',
    chooseAccount: true,
  },
  {
    name: 'Priya',
    today: PRIYA_TODAY,
    to: '2027-10-25',
    setUp: async (page) => {
      await setUpPriya(page);
      await goToPlan(page);
    },
    records: () => withSetupRules(recordsOfFixture(priyaPlan()), PRIYA_TODAY, PRIYA_ALREADY_SPENT),
    account: 'Current account',
    chooseAccount: true,
  },
  {
    name: 'Dee',
    today: DEE_TODAY,
    to: '2027-11-02',
    setUp: setUpDee,
    records: () => withSetupRules(recordsOfFixture(deePlan()), DEE_TODAY, {}),
    account: 'Current account',
    chooseAccount: false,
  },
  {
    name: 'Kofi',
    today: KOFI_TODAY,
    to: '2027-10-27',
    setUp: async (page) => {
      await setUpKofi(page);
      await goToPlan(page);
    },
    records: () => {
      const steps = kofiSteps();
      const atSetup = build(
        steps.slice(0, steps.findIndex((one) => one.command.kind === 'choose-main-pay') + 1),
      );
      return withSetupRules(atSetup.records, KOFI_TODAY, KOFI_ALREADY_SPENT);
    },
    account: 'Current account',
    chooseAccount: true,
  },
  {
    name: 'Jess and Tom',
    today: COUPLE_TODAY,
    to: '2027-10-25',
    setUp: setUpJessAndTom,
    records: () => withSetupRules(recordsOfFixture(jessAndTomPlan()), COUPLE_TODAY, {}),
    account: 'Joint account',
    chooseAccount: true,
  },
  {
    name: 'Ali',
    today: ALI_TODAY,
    to: '2027-11-02',
    setUp: setUpAli,
    records: () => {
      // His fixture, without the books people.spec.ts adds later.
      const fixture = recordsOfFixture(aliPlan());
      return withSetupRules(
        { ...fixture, series: fixture.series.filter((one) => one.id !== 'books') },
        ALI_TODAY,
        {},
      );
    },
    account: 'Student account',
    chooseAccount: false,
  },
];

/** A date `days` after `from`. */
function after(from: string, days: number): string {
  return new Date(Date.parse(`${from}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Starts the reminders function as the database's scheduled job does, for one person, at a moment. */
async function runReminders(person: string, at: Date) {
  const response = await startReminders(person, at.toISOString());
  expect(response.status, 'the reminders function ran').toBe(200);
  expect(((await response.json()) as { problems: number }).problems, 'with no problems').toBe(0);
}

/** Ticks a reminder on the Reminders screen, and waits for it to be saved. */
async function turnOn(page: Page, name: string) {
  await page.goto('/app/reminders/');
  await expect(
    page.getByRole('heading', { level: 1, name: strings.reminders.heading }),
  ).toBeVisible();
  await page.getByRole('checkbox', { name, exact: true }).check();
  await expect(page.getByTestId('reminders-said')).toHaveText(strings.reminders.saved);
}

/** A request to the local Supabase's Data API as someone signed in. */
async function asSignedIn(token: string, step: string, args: unknown) {
  const response = await fetch(`${LOCAL_SUPABASE.url}/rest/v1/rpc/${step}`, {
    method: 'POST',
    headers: {
      apikey: LOCAL_SUPABASE.key,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'x-prepenny-version': sql('select app.database_version()'),
    },
    body: JSON.stringify(args),
  });
  return { status: response.status, text: await response.text() };
}

/** "£310.00" in "Your bank shows £310.00 less than PrePenny expected since ...", in pence, less as minus. */
function bankShowsPence(words: string): number {
  if (/shows exactly what/.test(words)) return 0;
  const found = /shows (£[\d,]+\.\d{2}) (less|more)/.exec(words);
  if (found === null) throw new Error(`No amount in: ${words}`);
  const pence = Math.round(Number((found[1] ?? '').replace(/[£,]/g, '')) * 100);
  return found[2] === 'less' ? -pence : pence;
}

/** Waits until a phone's plan has these balances, however long the change takes to reach it. */
async function arrives(page: Page, expected: Days, person: Person) {
  await expect(async () => {
    await expectDays(page, expected, person.today, person.to);
  }).toPass({ timeout: 70_000 });
}

test.beforeAll(signingKeyReady);

for (const person of PEOPLE) {
  test(`${person.name}: set up, signed up, on two phones, with a change made offline, then reminders, help, support and Phase 4's money`, async ({
    page,
    context,
    browser,
  }, info) => {
    const colorScheme = info.project.name === 'sign-in-320' ? 'light' : 'dark';
    test.setTimeout(720_000);
    await page.emulateMedia({ colorScheme });
    // This phone can get reminders, from a stand-in push service (step 4e).
    const service = await standInPushService();
    const keys = await phoneKeys();
    const endpoint = service.address(
      `journey-${person.name.replaceAll(' ', '-')}-${info.project.name}`,
    );
    await givePushAddress(context, endpoint, keys);
    const records = person.records();
    const shifts: Shift[] = [];
    const expected = () => withShifts(daysOf(records, person.today, person.to), shifts);
    // Since step 4a, a shared budget follows the paydays of the person who
    // added it on both phones (D508, D512): Tom, with no main pay of his
    // own, sees the joint account's food month leave on Jess's payday, as
    // she does, so his phone shows every account exactly as hers, every day.
    // Before, it ran by calendar month on his phone (D497). Everyone else's
    // second phone is the same person's, with the same main pay.
    const otherExpected = expected;

    // Set up on the screens, exactly as in people.spec.ts, then sign up.
    await person.setUp(page);
    await expectDays(page, expected(), person.today, person.to);
    const address = newEmail(person.name.toLowerCase().replaceAll(' ', '-'));
    await signUpFromMore(page, address);

    // The second phone: Jess and Tom share their accounts and Tom joins on
    // his own; everyone else signs in on a second phone of their own.
    let other: Awaited<ReturnType<typeof secondPhone>>;
    if (person.name === 'Jess and Tom') {
      await page.goto('/app/share/accounts/');
      for (const name of ['Jess current account', 'Tom current account', 'Joint account']) {
        await page.getByRole('checkbox', { name }).check();
      }
      await page.getByRole('button', { name: strings.share.shareThese }).click();
      await page
        .getByRole('dialog', { name: /^Share .*\?$/ })
        .getByRole('button', { name: strings.share.confirmYes })
        .click();
      await expect(page.getByTestId('share-said')).toContainText('Shared:', { timeout: 20_000 });
      other = await inviteTom(page, browser, info, colorScheme, 'Tom', person.today);
    } else {
      other = await secondPhone(browser, info, colorScheme, person.today);
      await signIn(other.page, address);
      await expect(other.page).toHaveURL(/\/app\/$/);
    }
    await arrives(other.page, otherExpected(), person);
    await openHome(other.page);
    await noAxeProblems(other.page);
    await noSidewaysScroll(other.page);

    // No signal on the first phone: a payment added there waits on it.
    await helperInCharge(page);
    await context.setOffline(true);
    const firstDate = after(person.today, 5);
    await addPayment(page, {
      name: 'Dentist',
      amount: '45',
      date: firstDate,
      often: 'Once',
      ...(person.chooseAccount ? { account: person.account } : {}),
    });
    const beforeIt = otherExpected();
    shifts.push([person.account, firstDate, -4500]);
    await expectDays(page, expected(), person.today, person.to);
    await openMore(page);
    await expect(page.getByTestId('where-kept')).toHaveText(t.unsent(1));
    await noAxeProblems(page);
    // Nothing of it reaches the other phone while there's no signal.
    await expectDays(other.page, beforeIt, person.today, person.to);

    // The signal comes back: it goes, and reaches the other phone.
    await context.setOffline(false);
    await allSentOn(page);
    await arrives(other.page, otherExpected(), person);

    // Reminders (step 4e): the weekly summary on this phone, and for Jess,
    // when Tom changes something (step 4f).
    await turnOn(page, strings.reminders.weekly);
    const shared = person.name === 'Jess and Tom';
    if (shared) await turnOn(page, strings.reminders.partner('Tom'));
    const before = serverNow();
    const { uk, placeChanges, daysToSunday } = testTimes();

    // A payment added on the other phone reaches the first.
    const secondDate = after(person.today, 6);
    await addPayment(other.page, {
      name: 'Window cleaner',
      amount: '12',
      date: secondDate,
      often: 'Once',
      ...(person.chooseAccount ? { account: person.account } : {}),
    });
    shifts.push([person.account, secondDate, -1200]);
    await allSentOn(other.page);
    await arrives(page, expected(), person);
    await expectDays(other.page, otherExpected(), person.today, person.to);
    await openHome(page);
    await noAxeProblems(page);
    await noSidewaysScroll(page);

    // -----------------------------------------------------------------------
    // Phase 4, signed in, on the same two phones.
    const me = await personOn(page);
    const theOther = await personOn(other.page);

    // For Jess: Tom's change, a few minutes on, in Activity's words, and only to her (step 4f).
    if (shared) {
      await onTheServer(theOther, 'Window cleaner');
      placeChanges(theOther, before, uk(1, 10));
      const told = uk(1, 10, 3);
      await runReminders(me, told);
      const toJess = (await wordsFor(service, endpoint, keys)).map((one) => one.body);
      expect(toJess.map((one) => one.replaceAll('\u00a0', ' '))).toContain(
        `Tom added Window cleaner, ${formatMoney(-1200)} on ${sayDay(secondDate, told)}.`,
      );
    }

    // The weekly summary, on the next Sunday at 6pm, from the real reminders
    // function, which reads the plan as this phone does (D564): its words are
    // exactly those the plan on this phone gives.
    const sunday = uk(daysToSunday, 18);
    await runReminders(me, sunday);
    const expectedSummary = workOutReminders({
      records: await ownRecords(page),
      now: sunday.toISOString(),
      choices: { ...NO_REMINDERS, weekly: true },
      knownShortfalls: [],
    }).due.find((one) => one.kind === 'weekly')?.text;
    expect(expectedSummary, 'the plan gives a weekly summary').toBeDefined();
    const sent = (await wordsFor(service, endpoint, keys)).map((one) => one.body);
    expect(sent).toContain(expectedSummary);
    await service.close();

    // Help (step 4g): searched and read, on this phone.
    await page.goto('/app/help/');
    await page.getByTestId('help-search').fill('balance');
    await expect(page.getByTestId('help-found')).not.toBeEmpty();
    await page.getByTestId('help-list').getByRole('link').first().click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await noAxeProblems(page);

    // Contact us from the other phone (step 4i): kept for support, with
    // its person, and nothing about money from the phone.
    await other.page.goto('/app/contact/');
    const contact = other.page.getByRole('main');
    await contact
      .getByLabel(strings.support.contact.wordsLabel)
      .fill(`${person.name} asks about reminders`);
    await contact.getByRole('button', { name: strings.support.send, exact: true }).click();
    await expect(contact.getByTestId('support-sent')).toBeVisible();
    expect(
      sql(`select count(*) from app.support_messages where person_id = ${quoted(theOther)}
        and kind = 'contact' and words = ${quoted(`${person.name} asks about reminders`)}`),
    ).toBe('1');

    // "Let support see my plan" (step 4j): support sees exactly this plan,
    // every account in it, while it's on, and nothing once it's ended.
    await page.goto('/app/support-access/');
    await page.getByRole('button', { name: strings.supportAccess.give }).click();
    await expect(page.getByTestId('support-access')).toContainText(
      'PrePenny support can see your plan until',
    );
    const support = await supportToken();
    const seen = await asSignedIn(support, 'support_plan', { person: me });
    expect(seen.status, seen.text).toBe(200);
    for (const account of (await ownRecords(page)).accounts) {
      expect(seen.text, `support sees ${account.name}`).toContain(account.id);
    }
    if (shared) {
      // Tom is told, in Activity (D617).
      await other.page.goto('/app/activity/');
      await expect(other.page.getByText(/let PrePenny support see the plan until/)).toBeVisible({
        timeout: 30_000,
      });
    }
    await page.getByRole('button', { name: strings.supportAccess.end }).click();
    await expect(page.getByText(strings.supportAccess.ended)).toBeVisible();
    await expect(page.getByTestId('support-access')).toContainText(strings.supportAccess.off);
    expect(
      (await asSignedIn(support, 'support_plan', { person: me })).status,
      'and nothing once it has ended',
    ).toBeGreaterThanOrEqual(400);

    // Sam's credit card gets a limit on this phone, and both phones say so (step 4m).
    if (person.name === 'Sam') {
      await page.goto('/app/debts/');
      await page.getByRole('link', { name: /^Credit card/ }).click();
      await page.getByRole('button', { name: 'Change its details' }).click();
      const sheet = page.getByRole('dialog', { name: strings.debtSheet.changeTitle });
      await sheet.getByLabel(strings.debtSheet.limit, { exact: true }).fill('1200');
      await sheet.getByRole('button', { name: strings.debtSheet.saveChanges }).click();
      await expect(sheet).toBeHidden();
      await allSentOn(page);
      for (const phone of [page, other.page]) {
        await expect(async () => {
          await phone.goto('/app/debts/');
          await expect(phone.getByTestId('card-used')).toContainText(
            strings.debts.used('£420.99', '£1,200.00'),
            { timeout: 5_000 },
          );
        }).toPass({ timeout: 70_000 });
      }
    }

    // "Your bank shows less" on the other phone (step 4n): the bank shows
    // £10.00 less than the plan's end of today; the money is taken off the
    // spending money if there's any to take; and both phones then agree on
    // every day's balance, a year ahead.
    const daysBefore = await phoneDays(other.page, person.today, person.to);
    const endOfToday = daysBefore[person.account]?.[person.today] ?? 0;
    await openHome(other.page);
    const update = await openAction(other.page, 'Update balance');
    if (person.chooseAccount) await radio(update, person.account).check();
    await update
      .getByLabel('Type what your bank shows now')
      .fill(((endOfToday - 1000) / 100).toFixed(2).replace(/^-/, ''));
    if (endOfToday - 1000 < 0) {
      await update.getByRole('checkbox', { name: "It's overdrawn, below £0.00" }).check();
    }
    await update.getByRole('button', { name: 'Next' }).click();
    await update.getByRole('button', { name: 'Next' }).click();
    const toTick = update.getByTestId('to-tick').getByRole('checkbox');
    if ((await toTick.count()) > 0) await update.getByRole('button', { name: 'Tick all' }).click();
    await update.getByRole('button', { name: 'Done' }).click();
    await expect(update.getByRole('heading', { name: 'Balance updated' })).toBeVisible();
    await expect(update.getByTestId('bank-shows-area')).toHaveAttribute('aria-busy', 'false');
    const moved = bankShowsPence((await update.getByTestId('bank-shows').textContent()) ?? '');
    expect(moved, 'the bank shows less').toBeLessThan(0);
    const yes = update.getByRole('radio', { name: strings.updateBalance.takeOffYes });
    let taken = 0;
    if ((await yes.count()) > 0) {
      await yes.check();
      await expect(update.getByTestId('take-off-weeks')).toBeVisible();
      await noAxeProblems(other.page);
      await update.getByRole('button', { name: 'Done' }).click();
      await expect(update).toBeHidden();
      const words = (await undoBar(other.page).textContent()) ?? '';
      const found = /(£[\d,]+\.\d{2}) taken off your spending money/.exec(words);
      expect(found, words).not.toBeNull();
      taken = Math.round(Number((found?.[1] ?? '').replace(/[£,]/g, '')) * 100);
      expect(taken).toBeGreaterThan(0);
      expect(taken).toBeLessThanOrEqual(-moved);
    } else {
      await update.getByRole('button', { name: 'Done' }).click();
      await expect(update).toBeHidden();
    }
    await allSentOn(other.page);
    const daysAfter = await phoneDays(other.page, person.today, person.to);
    const last = (days: Days) => {
      const one = Object.entries(days[person.account] ?? {}).sort(([a], [b]) => (a < b ? -1 : 1));
      return one.at(-1)?.[1] ?? 0;
    };
    // Every balance from today moved by what the bank shows, and what was
    // taken off the spending money is back by the end.
    expect(last(daysAfter)).toBe(last(daysBefore) + moved + taken);
    await arrives(page, daysAfter, person);
    await other.context.close();
  });
}
