// Every screen and every sheet the every-screen checks go through (step 2h,
// D269), shared since step 4o by e2e/checks.spec.ts and
// e2e/accessibility.spec.ts: where each is, its heading, the sentence that
// says what it's for, how a sheet opens, and the checks both use.

import { expect, type Locator, type Page } from '@playwright/test';
import { helpArticle } from '../lib/help-articles.ts';
import { MONEY_TIGHT_SLUG } from '../lib/help-routes.ts';
import { strings } from '../strings/en-GB.ts';
import { axeOnceStill } from './axe.ts';
import { AXE_TAGS, openPeriod, period } from './coming-up.ts';

export async function noAxeProblems(page: Page, where?: string) {
  const builder = (await axeOnceStill(page)).withTags(AXE_TAGS);
  const found = (await (where === undefined ? builder : builder.include(where)).analyze())
    .violations;
  expect(
    found.map((one) => `${one.id}: ${one.nodes.map((node) => node.target).join(', ')}`),
  ).toEqual([]);
}

/** Each screen: where it is, its heading, and the sentence that says what it's for (D213). */
export const SCREENS = [
  { path: '/app/', heading: 'Home', purpose: strings.home.purpose },
  { path: '/app/coming-up/', heading: 'Coming up', purpose: strings.comingUp.purpose },
  { path: '/app/debts/', heading: 'Debts', purpose: strings.debts.purpose },
  { path: '/app/debt/#id=family-loan', heading: 'Family loan', purpose: strings.debt.purpose },
  { path: '/app/debt/#id=credit-card', heading: 'Credit card', purpose: strings.debt.purpose },
  { path: '/app/more/', heading: 'More', purpose: strings.more.purpose },
  { path: '/app/accounts/', heading: 'Accounts', purpose: strings.accounts.purpose },
  { path: '/app/budgets/', heading: 'Budgets', purpose: strings.budgets.purpose },
  { path: '/app/goals/', heading: 'Savings goals', purpose: strings.goals.purpose },
  { path: '/app/pay/', heading: 'Pay calculator', purpose: strings.pay.purpose },
  { path: '/app/job/', heading: 'Your job', purpose: strings.job.purpose },
  { path: '/app/what-if/', heading: 'What if', purpose: strings.whatIf.purpose },
  {
    path: '/pay-calculator/',
    heading: 'Take-home pay calculator',
    purpose: strings.pay.publicPurpose,
  },
  // The speed check (step 4p), linked from nowhere: before it's run (e2e/speed-page.spec.ts has it after).
  { path: '/speed/', heading: strings.speedCheck.heading, purpose: strings.speedCheck.purpose },
  { path: '/sign-in/', heading: 'Sign in', purpose: strings.signIn.signInPurpose },
  {
    path: '/sign-in/?to=sign-up&from=more',
    heading: 'Sign up',
    purpose: strings.signIn.signUpPurpose,
  },
  // Getting back in with a backup email, and the stop link's page (step 3e hardening).
  { path: '/get-back-in/', heading: strings.getBackIn.heading, purpose: strings.getBackIn.purpose },
  {
    path: '/stop-get-back-in/',
    heading: strings.stopGetBackIn.heading,
    purpose: strings.stopGetBackIn.purpose,
  },
  // Shared plans (step 3f), as the example plan and a phone with no invite see them.
  { path: '/app/share/', heading: strings.share.heading, purpose: strings.share.purpose },
  {
    path: '/app/share/accounts/',
    heading: strings.share.accountsTitle,
    purpose: strings.share.accountsPurpose,
  },
  { path: '/join/', heading: strings.join.heading, purpose: strings.join.purpose },
  // Activity (step 3g), as the example plan sees it.
  { path: '/app/activity/', heading: strings.together.heading, purpose: strings.together.purpose },
  // Leave this plan (step 3g, D468), as the example plan sees it.
  {
    path: '/app/share/leave/',
    heading: strings.together.leave.heading,
    purpose: strings.together.leave.purpose(strings.together.yourPartner),
  },
  // Your data (step 3h), as the example plan sees them, signed out.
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
  {
    path: '/app/delete/',
    heading: strings.yourData.deleteHeading,
    purpose: strings.yourData.deletePurpose,
  },
  // Add to home screen, under More (step 4d), as a laptop sees it.
  {
    path: '/app/home-screen/',
    heading: strings.homeScreen.heading,
    purpose: strings.homeScreen.purpose,
  },
  // Reminders, under More (step 4e), as a laptop sees them, signed out.
  {
    path: '/app/reminders/',
    heading: strings.reminders.heading,
    purpose: strings.reminders.purpose,
  },
  // Subscription, under More (step 5b), as the example plan sees it.
  {
    path: '/app/subscription/',
    heading: strings.billing.heading,
    purpose: strings.billing.purpose,
  },
  // Refer a friend, under More (step 5c), signed out: it asks to sign in first.
  { path: '/app/refer/', heading: strings.refer.heading, purpose: strings.refer.purpose },
  // The help centre, under More (step 4g), and an article, with its first
  // paragraph as the sentence saying what it's for.
  { path: '/app/help/', heading: strings.help.heading, purpose: strings.help.purpose },
  {
    path: `/app/help/${MONEY_TIGHT_SLUG}/`,
    heading: helpArticle(MONEY_TIGHT_SLUG).title,
    purpose: helpArticle(MONEY_TIGHT_SLUG).summary,
  },
  // Contact us and Suggest a feature, under More, and Contact us on the
  // website, for anyone (step 4i, D601).
  {
    path: '/app/contact/',
    heading: strings.support.contact.heading,
    purpose: strings.support.contact.purpose,
  },
  {
    path: '/app/suggest/',
    heading: strings.support.idea.heading,
    purpose: strings.support.idea.purpose,
  },
  {
    path: '/contact/',
    heading: strings.support.contact.heading,
    purpose: strings.support.contact.purpose,
  },
  // Step 4j (D618, D621): Let support see my plan, signed out, and the stop
  // link's page for support's 7-day wait to turn off two-step sign-in. The
  // support dashboard isn't in the app at all (D641, e2e/support-dashboard.spec.ts).
  {
    path: '/app/support-access/',
    heading: strings.supportAccess.heading,
    purpose: strings.supportAccess.purpose,
  },
  {
    path: '/stop-two-step-off/',
    heading: strings.stopTwoStepOff.heading,
    purpose: strings.stopTwoStepOff.purpose,
  },
  // Step 4o: the welcome (the website's front page and setup's first screen),
  // the help centre on the website, and the screens under More that are
  // for signed-in people, as someone signed out sees them.
  { path: '/', heading: strings.app.name, purpose: strings.app.tagline },
  { path: '/help/', heading: strings.help.heading, purpose: strings.help.purpose },
  {
    path: `/help/${MONEY_TIGHT_SLUG}/`,
    heading: helpArticle(MONEY_TIGHT_SLUG).title,
    purpose: helpArticle(MONEY_TIGHT_SLUG).summary,
  },
  { path: '/app/devices/', heading: strings.devices.heading, purpose: strings.devices.purpose },
  { path: '/app/email/', heading: strings.emails.heading, purpose: strings.emails.purpose },
  { path: '/app/lock/', heading: strings.lock.heading, purpose: strings.lock.purpose },
  { path: '/app/two-step/', heading: strings.twoStep.heading, purpose: strings.twoStep.purpose },
  {
    path: '/app/no-such-page/',
    heading: strings.notFound.heading,
    purpose: strings.notFound.purpose,
  },
] as const;

/** Opens a screen and waits for it to be drawn with the plan's own figures. */
export async function openScreen(page: Page, path: string, heading: string) {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeAttached();
  // Wait for the plan's figures, never a loading line.
  await expect(page.getByText(/^Working out/)).toHaveCount(0);
}

/**
 * Tabs through the page with the keyboard alone: every stop shows a focus
 * outline 2px or wider (WCAG 2.4.7), and focus goes all the way round, back
 * to the start, without getting stuck (WCAG 2.1.2).
 */
export async function keyboardGoesRound(page: Page, within: Locator | null = null) {
  const stops: string[] = [];
  for (let tab = 0; tab < 150; tab += 1) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (element === null || element === document.body)
        return { name: 'body', outlined: true, inDialog: false };
      // A date box's own calendar button, inside the box: the browser draws its focus.
      if (
        element instanceof HTMLInputElement &&
        element.type === 'date' &&
        !element.matches(':focus')
      ) {
        return {
          name: `calendar button of ${element.id}`,
          outlined: true,
          inDialog: element.closest('dialog[open]') !== null,
        };
      }
      // The outline is on the control or the box it sits in (DESIGN.md).
      let outlined = false;
      for (
        let at: HTMLElement | null = element, up = 0;
        at !== null && up < 3;
        at = at.parentElement, up += 1
      ) {
        const style = getComputedStyle(at);
        if (style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) >= 2)
          outlined = true;
      }
      const name = `${element.getAttribute('type') ?? ''}#${element.id} ${
        element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 40) ?? ''
      }`;
      return {
        name: `${element.tagName} ${name}`,
        outlined,
        inDialog: element.closest('dialog[open]') !== null,
      };
    });
    // Past a sheet's last control, focus goes to the browser's own buttons, then
    // back to the sheet's first: a modal sheet never lets it reach the page behind.
    if (within !== null && stop.name === 'body') continue;
    expect(stop.outlined, `focus shows on ${stop.name}`).toBe(true);
    if (within !== null) expect(stop.inDialog, `focus stays in the sheet: ${stop.name}`).toBe(true);
    if (stops.length > 2 && stop.name === stops[0]) return stops;
    stops.push(stop.name);
  }
  throw new Error(`Focus never came back round: ${stops.slice(-5).join(' | ')}`);
}

/** Each sheet: the screen it's on, how it opens, and its title. */
export const SHEETS: readonly {
  readonly path: string;
  readonly heading: string;
  readonly open: (page: Page) => Promise<void>;
  readonly title: string;
}[] = [
  // Each button and the title of the sheet it opens (D282).
  ...(
    [
      ['Update balance', 'Update balance'],
      ['I spent', 'I spent'],
      ['Add a payment', 'Add a payment'],
      ['Overtime or missed shift', 'I did overtime'],
    ] as const
  ).map(([name, title]) => ({
    path: '/app/',
    heading: 'Home',
    title,
    open: (page: Page) => page.getByRole('button', { name, exact: true }).click(),
  })),
  {
    path: '/app/',
    heading: 'Home',
    title: 'Spending money until payday',
    open: (page) =>
      page
        .getByTestId('next-due')
        .getByRole('button', { name: /^Spending money until payday/ })
        .click(),
  },
  // "Change view" opens the sheet titled View (D277).
  ...(
    [
      ['Change view', 'View'],
      ['Switch account', 'Switch account'],
    ] as const
  ).map(([name, title]) => ({
    path: '/app/coming-up/',
    heading: 'Coming up',
    title,
    open: (page: Page) => page.getByRole('button', { name, exact: true }).click(),
  })),
  {
    path: '/app/coming-up/',
    heading: 'Coming up',
    title: 'Pay',
    open: async (page) => {
      await openPeriod(page, '2026-10-30');
      await period(page, '2026-10-30')
        .getByRole('button', { name: /^Pay Fri/ })
        .click();
    },
  },
  ...(
    [
      ['Update from statement', 'Update from statement'],
      ['Change the rate', 'Change the rate'],
      ['Add a payment', 'Add a payment'],
      ['Change its details', 'Change this debt'],
      ['Close this debt', 'Close this debt'],
    ] as const
  ).map(([name, title]) => ({
    path: '/app/debt/#id=family-loan',
    heading: 'Family loan',
    title,
    open: (page: Page) => page.getByRole('button', { name, exact: true }).click(),
  })),
  // A pay-later debt's payments, typed as a purchase's (step 5b-3, D848).
  {
    path: '/app/debt/#id=sofa-finance',
    heading: 'Sofa finance',
    title: 'Change its payments',
    open: (page: Page) =>
      page.getByRole('button', { name: 'Change its payments', exact: true }).click(),
  },
  {
    path: '/app/more/',
    heading: 'More',
    title: 'Start again with the example',
    open: (page) => page.getByRole('button', { name: 'Start again with the example' }).click(),
  },
  ...(
    [
      ['Add an account', 'Add an account'],
      ['Change Current account', 'Change this account'],
      ['Change where you live', 'Where you live'],
    ] as const
  ).map(([name, title]) => ({
    path: '/app/accounts/',
    heading: 'Accounts',
    title,
    open: (page: Page) => page.getByRole('button', { name, exact: true }).click(),
  })),
  {
    path: '/app/budgets/',
    heading: 'Budgets',
    title: 'Add a budget',
    open: (page) => page.getByRole('button', { name: 'Add a budget' }).click(),
  },
  {
    path: '/app/goals/',
    heading: 'Savings goals',
    title: 'Add a savings goal',
    open: (page) => page.getByRole('button', { name: 'Add a savings goal' }).click(),
  },
  {
    path: '/app/pay/',
    heading: 'Pay calculator',
    title: 'Save as a usual week',
    open: async (page) => {
      await page.getByRole('button', { name: 'Work out take-home pay' }).click();
      await page.getByRole('button', { name: 'Save as a usual week' }).click();
    },
  },
  {
    path: '/app/job/',
    heading: 'Your job',
    title: 'Your job details',
    open: (page) => page.getByRole('button', { name: 'Change these details' }).click(),
  },
  ...(
    [
      ['Add a payment', 'Add a payment'],
      ['Overtime or missed shift', 'I did overtime'],
      ['Update balance', 'Update balance'],
    ] as const
  ).map(([name, title]) => ({
    path: '/app/what-if/',
    heading: 'What if',
    title,
    open: (page: Page) => page.getByRole('button', { name, exact: true }).click(),
  })),
  // The help sheets beside what can confuse (step 4h, D596; step 4n-2,
  // D695), in the every-screen checks since step 4o.
  {
    path: '/app/',
    heading: 'Home',
    title: 'Why your lowest point is on Sun 1 Nov',
    open: (page: Page) => page.getByTestId('lowest-why').click(),
  },
  {
    path: '/app/coming-up/',
    heading: 'Coming up',
    title: strings.comingUp.howToRead,
    open: (page: Page) =>
      page.getByRole('button', { name: strings.comingUp.howToReadButton, exact: true }).click(),
  },
  {
    path: '/app/debts/',
    heading: 'Debts',
    title: 'Why Owed now is £3,214.86',
    open: (page: Page) => page.getByTestId('owed-why').click(),
  },
  // Something looks wrong, from the end of a screen (step 4i, D603), with
  // the consent message for a picture showing.
  ...(
    [
      ['/app/', 'Home'],
      ['/app/coming-up/', 'Coming up'],
    ] as const
  ).map(([path, heading]) => ({
    path,
    heading,
    title: strings.support.problem.title,
    open: async (page: Page) => {
      await page.getByRole('button', { name: strings.support.somethingWrong, exact: true }).click();
      await page.getByRole('radio', { name: strings.support.problem.picture }).check();
    },
  })),
];
