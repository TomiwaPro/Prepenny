// Step 4o: the accessibility check against WCAG 2.2 AA (docs/ACCESSIBILITY-CHECK.md),
// at 320px and 360px wide, in light and dark. The every-screen checks
// (e2e/checks.spec.ts) run axe, the keyboard all the way round, 200% and
// 400% text, wider spacing and a laptop zoomed to 400% on every screen and
// sheet. These are the points they don't cover:
//
// - item 21: the Tab order with the undo bar showing, and nothing under the
//   undo bar or the navigation, at the usual text size, 200% and 400% text
//   and zoomed to 400% (WCAG 2.4.3, 2.4.11, D708);
// - nothing moves with reduced motion, on any screen or sheet (WCAG 2.3.3's
//   AA cousin in the brief, Part 6);
// - help in the same place on every screen of the app, setup and the website
//   (WCAG 3.2.6, D603, D711);
// - every page's title and language (WCAG 2.4.2, 3.1.1, D710);
// - the headings' sizes (DESIGN.md, D713);
// - the navigation's words at 200% and 400% text (WCAG 1.4.4, D708);
// - the app lock's PIN, which a password manager can fill in and which can
//   be pasted (WCAG 3.3.8, D709);
// - "%" inside its box, and PrePenny's own arrow on a list (D714, D715);
// - setup's six screens, with every check the other screens have.

// Setup starts from a phone with nothing on it, not the example (D201).
import { expect, test as fresh, type Locator, type Page } from '@playwright/test';
import { TEST_SETTING_KEY } from '../lib/test-setting.ts';
import { strings } from '../strings/en-GB.ts';
import { layoutProblems, openPeriod, period } from './coming-up.ts';
import { keyboardGoesRound, noAxeProblems, openScreen, SCREENS, SHEETS } from './every-screen.ts';
import { settingScript, test } from './fixtures.ts';
import {
  bottomCover,
  VERY_LARGE_TEXT,
  veryLargeTextProblems,
  widerSpacingProblems,
  ZOOMED,
  zoomedProblems,
} from './large-text.ts';
import { box, expectStep, startSetup } from './setup.ts';

/** The ways the undo bar is checked: the text size, and the window. */
const SIZES = [
  { name: 'the usual text size', css: null, viewport: null },
  { name: '200% text', css: 'html { font-size: 200% !important; }', viewport: null },
  { name: '400% text', css: VERY_LARGE_TEXT, viewport: null },
  { name: 'a laptop zoomed to 400%', css: null, viewport: ZOOMED },
] as const;

/** A change on each kind of screen, which leaves the undo bar showing. */
const CHANGES: readonly {
  readonly name: string;
  readonly path: string;
  readonly heading: string;
  readonly change: (page: Page) => Promise<void>;
}[] = [
  {
    name: 'ticking a payment on Home',
    path: '/app/',
    heading: 'Home',
    change: async (page) => {
      await page
        .getByTestId('next-due')
        .getByRole('button', { name: /^Spending money until payday/ })
        .click();
      await page.getByRole('dialog').getByRole('button', { name: 'Mark as paid' }).click();
    },
  },
  {
    name: 'marking pay as arrived on Coming up',
    path: '/app/coming-up/',
    heading: 'Coming up',
    change: async (page) => {
      await openPeriod(page, '2026-10-30');
      await period(page, '2026-10-30')
        .getByRole('button', { name: /^Pay Fri/ })
        .click();
      await page.getByRole('dialog').getByRole('button', { name: 'Mark as arrived' }).click();
    },
  },
  {
    name: 'adding a budget',
    path: '/app/budgets/',
    heading: 'Budgets',
    change: async (page) => {
      await page.getByRole('button', { name: 'Add a budget' }).click();
      const sheet = page.getByRole('dialog', { name: 'Add a budget' });
      await sheet.getByLabel('Name').fill('Travel');
      await sheet.getByLabel('Amount').fill('25');
      await sheet.getByRole('radio', { name: 'Week', exact: true }).check();
      await sheet.getByRole('button', { name: 'Add budget' }).click();
      await expect(page.locator('[data-budget="Travel"]')).toBeVisible();
    },
  },
  {
    name: "changing a debt's rate",
    path: '/app/debt/#id=family-loan',
    heading: 'Family loan',
    change: async (page) => {
      await page.getByRole('button', { name: 'Change the rate', exact: true }).click();
      const sheet = page.getByRole('dialog', { name: 'Change the rate' });
      await sheet.getByRole('textbox').first().fill('1.2');
      await sheet.getByRole('button', { name: /^Save/ }).click();
    },
  },
];

/**
 * Waits until the page has stopped changing height, as the plan's figures
 * are worked out again after a change, which takes longer on a busy machine.
 */
async function pageStill(page: Page) {
  await expect(page.getByText(/^Working out/)).toHaveCount(0);
  let last = -1;
  await expect
    .poll(
      async () => {
        const now = await page.evaluate(() => document.documentElement.scrollHeight);
        const still = now === last;
        last = now;
        return still;
      },
      { intervals: [250] },
    )
    .toBe(true);
}

/**
 * Tabs all the way round the page. For each stop, its words, whether all
 * of it or only part is under the undo bar or the navigation, and whether
 * it's short enough to fit in the space above them.
 */
interface Stop {
  readonly name: string;
  readonly under: 'none' | 'part' | 'all';
  readonly fits: boolean;
}

async function tabRound(page: Page): Promise<Stop[]> {
  const stops: Stop[] = [];
  for (let tab = 0; tab < 200; tab += 1) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate((): Stop | null => {
      const element = document.activeElement as HTMLElement | null;
      if (element === null || element === document.body) return null;
      const bars = [
        ...document.querySelectorAll('nav[aria-label="Main"], [data-bottom-notes] > * > *'),
      ];
      const inBar = (one: Element) => bars.some((bar) => bar.contains(one));
      let barTop = window.innerHeight;
      for (const bar of bars) {
        const box = bar.getBoundingClientRect();
        if (box.height > 0) barTop = Math.min(barTop, box.top);
      }
      const box = element.getBoundingClientRect();
      let seen = 0;
      let under = 0;
      if (!inBar(element)) {
        for (let i = 0; i <= 4; i += 1) {
          for (let j = 0; j <= 4; j += 1) {
            const x = Math.min(box.left + (box.width * i) / 4, box.right - 1);
            const y = Math.min(box.top + (box.height * j) / 4, box.bottom - 1);
            if (y < 0 || y >= window.innerHeight || x < 0 || x >= window.innerWidth) continue;
            const hit = document.elementFromPoint(x, y);
            if (hit !== null && inBar(hit)) under += 1;
            else seen += 1;
          }
        }
      }
      const words = (element.getAttribute('aria-label') ?? element.textContent ?? '').trim();
      return {
        name: `${element.tagName} ${words.slice(0, 40)}`,
        under: under === 0 ? 'none' : seen === 0 ? 'all' : 'part',
        fits: box.height <= barTop,
      };
    });
    if (stop === null) continue;
    if (stops.length > 2 && stop.name === stops[0]?.name) return stops;
    stops.push(stop);
  }
  throw new Error(`Focus never came back round: ${stops.slice(-5).map((one) => one.name)}`);
}

test.describe('Item 21: the Tab order with the undo bar showing', () => {
  for (const [index, change] of CHANGES.entries()) {
    for (const size of SIZES) {
      const colorScheme = index % 2 === 0 ? 'light' : 'dark';
      test(`after ${change.name}, at ${size.name}, in ${colorScheme}: Undo comes after the page and Help, nothing is under the bars, and they cover less than half`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme });
        if (size.viewport !== null) await page.setViewportSize(size.viewport);
        await openScreen(page, change.path, change.heading);
        if (size.css !== null) await page.addStyleTag({ content: size.css });
        await change.change(page);
        const bar = page.getByTestId('undo-bar');
        await expect(bar).toBeVisible();
        await expect(page.locator('dialog[open]')).toHaveCount(0);
        await pageStill(page);
        // The bar and the navigation never cover half the screen (D284, D708).
        expect(await bottomCover(page)).toBeLessThan(0.5);

        const stops = await tabRound(page);
        // Nothing the keyboard reaches is ever wholly under the bar or the
        // navigation (WCAG 2.4.11), and nothing that fits above them is even
        // partly under them: only a row taller than that space can be.
        expect(
          stops
            .filter((one) => one.under === 'all' || (one.under === 'part' && one.fits))
            .map((one) => `${one.name}: ${one.under}`),
        ).toEqual([]);
        // The page, then Help and Something looks wrong, then Undo, then the
        // navigation: the order they're in on the screen (WCAG 2.4.3). The
        // round may start anywhere, so it's read twice over.
        const names = [...stops, ...stops].map((one) => one.name);
        const help = names.indexOf(`A ${strings.support.help}`);
        expect(help).toBeGreaterThanOrEqual(0);
        expect(names.slice(help, help + 7)).toEqual([
          `A ${strings.support.help}`,
          `BUTTON ${strings.support.somethingWrong}`,
          `BUTTON ${strings.undo.undo}`,
          `A ${strings.nav.home}`,
          `A ${strings.nav.comingUp}`,
          `A ${strings.nav.debts}`,
          `A ${strings.nav.more}`,
        ]);
      });
    }
  }

  test('with a long name at 200% text on a small phone, the bar says "Change made." rather than cover half the screen', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'phone-320', 'The small phone.');
    const bar = page.getByTestId('undo-bar');
    await openScreen(page, '/app/', 'Home');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await CHANGES[0]?.change(page);
    await expect(bar).toContainText(strings.undo.short.made);
    await expect(bar.getByRole('button', { name: strings.undo.undo })).toBeVisible();
    expect(await bottomCover(page)).toBeLessThan(0.5);
    // Its full words are still there for moving focus to it.
    await expect(bar).toHaveAttribute(
      'data-words',
      strings.undo.markedPaid('Spending money until payday'),
    );
  });

  test('at the usual text size, the bar has its full words', async ({ page }) => {
    await openScreen(page, '/app/', 'Home');
    await CHANGES[0]?.change(page);
    await expect(page.getByTestId('undo-bar')).toContainText(
      strings.undo.markedPaid('Spending money until payday'),
    );
  });

  test('nothing at the end of a page is under the undo bar, however long its words', async ({
    page,
  }) => {
    // A payment with a very long name: "… added." takes many lines at the usual text size.
    const name = [
      'Car MOT and the new tyres, booked at the garage on the corner of the high street,',
      'paid in two parts, the first after payday and the second at the end of the month,',
      'with the tracking and the wheel alignment the garage said it needed this time',
    ].join(' ');
    await openScreen(page, '/app/', 'Home');
    await page.getByRole('button', { name: 'Add a payment', exact: true }).click();
    const add = page.getByRole('dialog', { name: 'Add a payment' });
    await add.getByLabel('Name', { exact: true }).fill(name);
    await add.getByLabel('Amount', { exact: true }).fill('54.85');
    await add.getByRole('button', { name: 'Add payment' }).click();
    await expect(page.getByTestId('undo-bar')).toContainText(strings.undo.added(name));
    const gap = () =>
      page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
        const ends = [...document.querySelectorAll('[data-support-footer] > button')].map(
          (one) => one.getBoundingClientRect().bottom,
        );
        const bar = document.querySelector('[data-testid="undo-bar"]')?.getBoundingClientRect();
        return (bar?.top ?? 0) - Math.max(...ends);
      });
    await expect.poll(gap).toBeGreaterThanOrEqual(0);
  });
});

/**
 * The update note and the undo bar together (D202, D708). With no offline
 * helper, the new version is never on the phone, so PrePenny never loads it
 * by itself: the note is found and stays, as on a weak signal, for as long as
 * the test looks. With a helper, it would load the new version at the first
 * quiet moment, taking the note and the bar with it (step 4h, D594).
 */
test.describe('With a new version waiting', () => {
  test.use({ serviceWorkers: 'block' });

  for (const size of SIZES.filter((one) => one.name !== '400% text')) {
    const usual = size.css === null && size.viewport === null;
    test(`with a new version waiting, at ${size.name}: the update note ${usual ? 'shows with' : 'waits behind'} the undo bar, and they cover less than half`, async ({
      page,
    }) => {
      if (size.viewport !== null) await page.setViewportSize(size.viewport);
      await openScreen(page, '/app/', 'Home');
      if (size.css !== null) await page.addStyleTag({ content: size.css });
      // This phone now plays an older version, and PrePenny comes back on screen.
      await page.evaluate(settingScript, [
        TEST_SETTING_KEY,
        { version: { database: '20261121100000', build: 'older' } },
      ] as const);
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      const note = page.getByTestId('update-note');
      await expect(note).toBeVisible();
      await CHANGES[0]?.change(page);
      await expect(page.getByTestId('undo-bar')).toBeVisible();
      if (usual) {
        // At the usual text size there's room for both (D202).
        await expect(note).toBeVisible();
      } else {
        // With very large text, one at a time: the bar first (D708).
        await expect(note).toHaveCount(0);
      }
      expect(await bottomCover(page)).toBeLessThan(0.5);
      // Once the bar has gone, the note is back.
      await page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: strings.nav.comingUp })
        .click();
      await expect(page.getByTestId('undo-bar')).toHaveCount(0);
      await expect(note).toBeVisible();
    });
  }
});

/** Whatever is moving: animations running, and transitions that would run. */
async function moving(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    for (const one of document.getAnimations()) {
      if (one.playState === 'running') found.push(`animation on ${one.effect?.constructor.name}`);
    }
    for (const element of document.querySelectorAll('*')) {
      const style = getComputedStyle(element);
      if (style.transitionDuration.split(',').some((one) => Number.parseFloat(one) > 0)) {
        found.push(`transition on ${element.tagName}.${String(element.className).slice(0, 30)}`);
      }
      if (style.animationName !== 'none') {
        found.push(`animation ${style.animationName} on ${element.tagName}`);
      }
    }
    return found;
  });
}

test.describe('With reduced motion, nothing moves', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('on any screen', async ({ page }) => {
    test.setTimeout(240_000);
    for (const screen of SCREENS) {
      await openScreen(page, screen.path, screen.heading);
      expect(await moving(page), screen.path).toEqual([]);
    }
  });

  test('on any sheet', async ({ page }) => {
    test.setTimeout(240_000);
    for (const sheet of SHEETS) {
      await openScreen(page, sheet.path, sheet.heading);
      await sheet.open(page);
      const dialog = page.locator('dialog[open]');
      await expect(dialog).toBeVisible();
      expect(await moving(page), `${sheet.title} from ${sheet.path}`).toEqual([]);
      // Closed before the next, which may be on the same screen.
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    }
  });
});

/**
 * The last thing in the page, after everything else: Help, then Something
 * looks wrong, in that order (WCAG 3.2.6, D603). Only the navigation, the
 * undo bar and closed sheets may come after it.
 */
async function expectHelpLast(page: Page, where: string) {
  const footer = page.locator('footer[data-support-footer]');
  await expect(footer, where).toHaveCount(1);
  await expect(footer.locator(':scope > a, :scope > button'), where).toHaveText([
    strings.support.help,
    strings.support.somethingWrong,
  ]);
  const after = await footer.evaluate((element) => {
    const all = [...document.body.querySelectorAll('*')];
    const at = all.indexOf(element);
    return all
      .slice(at + 1)
      .filter((one) => !element.contains(one))
      .filter(
        (one) =>
          one.closest('nav[aria-label="Main"], [data-bottom-notes], dialog, script') === null &&
          one.getClientRects().length > 0 &&
          (one.textContent ?? '').trim() !== '',
      )
      .map((one) => `${one.tagName} ${(one.textContent ?? '').trim().slice(0, 30)}`);
  });
  expect(after, `nothing after Help on ${where}`).toEqual([]);
}

test.describe('Help in the same place on every screen', () => {
  test('every screen of the app and the website', async ({ page }) => {
    test.setTimeout(240_000);
    for (const screen of SCREENS) {
      await openScreen(page, screen.path, screen.heading);
      await expectHelpLast(page, screen.path);
    }
  });

  fresh("every one of setup's screens", async ({ page }) => {
    await startSetup(page, '2026-11-04');
    for (const [screen, title] of [
      [1, 'Your balance'],
      [2, 'Your pay'],
      [3, 'Home and bills'],
      [4, 'Debts'],
    ] as const) {
      await expectStep(page, screen, title);
      await expectHelpLast(page, `setup screen ${screen}`);
      if (screen === 1) {
        await box(page.getByTestId('account-form').last(), 'Type what your bank shows today').fill(
          '800',
        );
        await page.getByRole('button', { name: 'Next', exact: true }).click();
      } else {
        await page.getByRole('button', { name: 'Skip this step', exact: true }).click();
      }
    }
    await expectStep(page, 6, "Here's your plan");
    await expectHelpLast(page, 'setup screen 6');
  });
});

test('every page has its own title, saying what it is, is in British English, and has each landmark once', async ({
  page,
}) => {
  test.setTimeout(240_000);
  for (const screen of SCREENS) {
    await openScreen(page, screen.path, screen.heading);
    const heading = await page.getByRole('heading', { level: 1 }).first().textContent();
    // The sign-in page is the sign-up page too, so its title says both (D710).
    const expected = screen.path.startsWith('/sign-in/')
      ? strings.app.title(strings.signIn.pageTitle)
      : heading === strings.app.name
        ? strings.app.name
        : strings.app.title(heading ?? '');
    await expect(page, screen.path).toHaveTitle(expected);
    expect(await page.evaluate(() => document.documentElement.lang), screen.path).toBe('en-GB');
    // One main part, and at most one header and one footer for the whole page,
    // so a screen reader moving by landmarks finds each once (D711).
    await expect(page.getByRole('main'), screen.path).toHaveCount(1);
    expect(await page.getByRole('contentinfo').count(), screen.path).toBeLessThanOrEqual(1);
    expect(await page.getByRole('banner').count(), screen.path).toBeLessThanOrEqual(1);
  }
});

test("every screen's heading is 22px, and setup's first screen's line 20px (DESIGN.md)", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const size = (where: Locator) => where.evaluate((element) => getComputedStyle(element).fontSize);
  for (const screen of SCREENS) {
    await openScreen(page, screen.path, screen.heading);
    // Home's heading is for screen readers only: PrePenny's name, at the
    // same 22px, is what shows at its top.
    const heading =
      screen.path === '/app/'
        ? page.getByText(strings.app.name, { exact: true }).first()
        : page.getByRole('heading', { level: 1 }).first();
    // The welcome's heading is PrePenny's name, at the key figure's size;
    // the not-found page's is the size of setup's first line.
    const expected =
      screen.path === '/' ? '30px' : screen.path === '/app/no-such-page/' ? '20px' : '22px';
    expect(await size(heading), screen.path).toBe(expected);
  }
  await page.goto('/setup/');
  await expect(page.getByText(strings.app.tagline, { exact: true })).toBeVisible();
  expect(await size(page.getByText(strings.app.tagline, { exact: true }))).toBe('20px');
});

test("the tour's panel at 400% text, with wider spacing and zoomed: nothing off the side or cut off", async ({
  page,
}) => {
  await page.goto('/app/#tour');
  await expect(page.getByRole('dialog', { name: /Tour of Home/ })).toBeVisible();
  expect(await layoutProblems(page), 'usual text').toEqual([]);
  expect(await veryLargeTextProblems(page), '400% text').toEqual([]);
  expect(await widerSpacingProblems(page), 'wider spacing').toEqual([]);
  expect(await zoomedProblems(page), 'zoomed').toEqual([]);
});

test.describe('The navigation with large text', () => {
  for (const percent of [200, 300, 400]) {
    test(`at ${percent}% text, each place's word stays inside its own place, and the bar covers under a quarter`, async ({
      page,
    }) => {
      await openScreen(page, '/app/', 'Home');
      await page.addStyleTag({ content: `html { font-size: ${percent}% !important; }` });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const places = await page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link')
        .evaluateAll((links) =>
          links.map((link) => {
            const own = link.getBoundingClientRect();
            const word = (link.lastElementChild as HTMLElement).getBoundingClientRect();
            return {
              name: link.textContent,
              inside: word.left >= own.left - 0.5 && word.right <= own.right + 0.5,
            };
          }),
        );
      expect(places.filter((one) => !one.inside)).toEqual([]);
      expect(await bottomCover(page)).toBeLessThan(0.25);
      expect(await layoutProblems(page)).toEqual([]);
    });
  }
});

test.describe('The app lock: a password manager can fill in the PIN, and pasting works', () => {
  /** Pastes words into a box as a phone does, and says whether anything stopped it. */
  async function paste(where: Locator, words: string): Promise<boolean> {
    await where.focus();
    const allowed = await where.evaluate((element, typed) => {
      const data = new DataTransfer();
      data.setData('text/plain', typed);
      const event = new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      });
      element.dispatchEvent(event);
      return !event.defaultPrevented;
    }, words);
    // The browser itself puts pasted words in: here, as typing them in one go.
    if (allowed) await where.page().keyboard.insertText(words);
    return allowed;
  }

  test('choosing a PIN, then opening PrePenny with it', async ({ page }) => {
    const t = strings.lock;
    await openScreen(page, '/app/lock/', t.heading);
    const settings = page.getByTestId('lock-settings');
    await expect(settings.getByLabel(t.pinLabel)).toHaveAttribute('autocomplete', 'new-password');
    await expect(settings.getByLabel(t.againLabel)).toHaveAttribute('autocomplete', 'new-password');
    // A browser that suggests a new password keeps to 4 to 8 numbers.
    await expect(settings.getByLabel(t.pinLabel)).toHaveAttribute(
      'passwordrules',
      /minlength: 4; maxlength: 8;.*allowed: digit/,
    );
    // The name a password manager saves it under, which nobody sees.
    const name = settings.locator('input[autocomplete="username"]');
    await expect(name).toHaveValue(t.savedAs);
    await expect(name).toBeHidden();
    expect(await paste(settings.getByLabel(t.pinLabel), '2580')).toBe(true);
    expect(await paste(settings.getByLabel(t.againLabel), '2580')).toBe(true);
    await settings.getByRole('button', { name: t.turnOn }).click();
    await expect(page.getByTestId('lock-said')).toHaveText(t.turnedOn);

    await page.reload();
    const lock = page.getByRole('dialog', { name: t.screenHeading });
    await expect(lock).toBeVisible();
    const pin = lock.getByLabel(t.screenLabel);
    await expect(pin).toHaveAttribute('autocomplete', 'current-password');
    await expect(lock.locator('input[autocomplete="username"]')).toHaveValue(t.savedAs);
    expect(await paste(pin, '2580')).toBe(true);
    await lock.getByRole('button', { name: t.open }).click();
    await expect(lock).toBeHidden();
    // Changing it: the PIN now is the current one, the new one new.
    await expect(page.getByRole('heading', { level: 1, name: t.heading })).toBeVisible();
    await page.getByRole('button', { name: t.changePin }).click();
    const change = page.getByRole('dialog', { name: t.changeTitle });
    await expect(change.getByLabel(t.currentLabel)).toHaveAttribute(
      'autocomplete',
      'current-password',
    );
    await expect(change.getByLabel(t.newLabel)).toHaveAttribute('autocomplete', 'new-password');
  });

  test('signing in: the email box says it is an email address, and pasting works', async ({
    page,
  }) => {
    await openScreen(page, '/sign-in/', strings.signIn.signInHeading);
    const email = page.getByLabel(strings.signIn.emailLabel);
    await expect(email).toHaveAttribute('autocomplete', 'email');
    expect(await paste(email, 'sam@example.com')).toBe(true);
    await expect(email).toHaveValue('sam@example.com');
  });
});

test.describe('Boxes and lists', () => {
  /** The box's border, and where the sign sits: inside it, after the number for "%". */
  async function signPlace(field: Locator, sign: string) {
    return field.evaluate((element, wanted) => {
      const input = element.querySelector('input') as HTMLInputElement;
      const border = input.parentElement as HTMLElement;
      const mark = [...border.querySelectorAll('span')].find((one) => one.textContent === wanted) as
        | HTMLElement
        | undefined;
      if (mark === undefined) return 'no sign in the box';
      const outer = border.getBoundingClientRect();
      const at = mark.getBoundingClientRect();
      const inside =
        at.left >= outer.left && at.right <= outer.right && getComputedStyle(border).borderStyle;
      const after = at.left >= input.getBoundingClientRect().right - 1;
      return `${inside === 'solid' ? 'inside' : 'outside'}, ${after ? 'after' : 'before'}`;
    }, sign);
  }

  test('"%" sits inside its box, after the number, as "£" sits inside before it', async ({
    page,
  }) => {
    await openScreen(page, '/pay-calculator/', strings.pay.publicHeading);
    await page.getByRole('checkbox', { name: strings.pay.pension }).check();
    const pension = page.getByLabel(strings.pay.pensionPercent);
    const field = pension.locator('xpath=ancestor::div[1]/..');
    expect(await signPlace(field, '%')).toBe('inside, after');
    const rate = page.getByLabel('Pay an hour').first();
    expect(await signPlace(rate.locator('xpath=ancestor::div[1]/..'), '£')).toBe('inside, before');

    await openScreen(page, '/app/debt/#id=credit-card', 'Credit card');
    await page.getByRole('button', { name: 'Change its details', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Change this debt' });
    const interest = sheet.getByLabel(strings.setup.debts.interest);
    expect(await signPlace(interest.locator('xpath=ancestor::div[1]/..'), '%')).toBe(
      'inside, after',
    );
  });

  test("a list to choose from has PrePenny's own arrow, and the browser's with high contrast colours", async ({
    page,
  }) => {
    await openScreen(page, '/pay-calculator/', strings.pay.publicHeading);
    const kind = page.getByLabel(strings.pay.kind).first();
    const looks = () =>
      kind.evaluate((element) => ({
        own: getComputedStyle(element).appearance,
        arrow: getComputedStyle(element.parentElement as Element, '::after').borderRightStyle,
        arrowShown: getComputedStyle(element.parentElement as Element, '::after').display,
      }));
    expect(await looks()).toEqual({ own: 'none', arrow: 'solid', arrowShown: 'block' });
    await page.emulateMedia({ forcedColors: 'active' });
    expect((await looks()).own).toBe('auto');
    expect((await looks()).arrowShown).toBe('none');
  });
});

fresh.describe("Setup's five screens pass every check", () => {
  for (const colorScheme of ['light', 'dark'] as const) {
    fresh(`in ${colorScheme} mode`, async ({ page }) => {
      fresh.setTimeout(240_000);
      await page.emulateMedia({ colorScheme });
      await startSetup(page, '2026-11-04');
      const checkScreen = async (screen: 1 | 2 | 3 | 4 | 6, title: string) => {
        await expectStep(page, screen, title);
        await noAxeProblems(page);
        await keyboardGoesRound(page);
        expect(await layoutProblems(page), `${title}, usual text`).toEqual([]);
        expect(await veryLargeTextProblems(page), `${title}, 400% text`).toEqual([]);
        expect(await widerSpacingProblems(page), `${title}, wider spacing`).toEqual([]);
        expect(await zoomedProblems(page), `${title}, zoomed`).toEqual([]);
        const tag = await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
        expect(await layoutProblems(page), `${title}, 200% text`).toEqual([]);
        await tag.evaluate((element) => (element as HTMLElement).remove());
        // Back at the screen's title, for the next step.
        await page.getByRole('heading', { level: 1 }).focus();
      };
      await checkScreen(1, 'Your balance');
      await box(page.getByTestId('account-form').last(), 'Type what your bank shows today').fill(
        '800',
      );
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await checkScreen(2, 'Your pay');
      await page.getByRole('button', { name: 'Skip this step', exact: true }).click();
      await checkScreen(3, 'Home and bills');
      await page.getByRole('button', { name: 'Skip this step', exact: true }).click();
      // Debts asks first, then shows a debt's name, kind and three boxes after Yes (D798, D811): both checked.
      await checkScreen(4, 'Debts');
      await page.getByRole('button', { name: 'Yes', exact: true }).click();
      // Yes takes the cursor to the new debt's name; the checks start from the title.
      await expect(page.getByTestId('debt-form').getByLabel('Name', { exact: true })).toBeFocused();
      await page.getByRole('heading', { level: 1 }).focus();
      await checkScreen(4, 'Debts');
      await page.getByRole('button', { name: 'Skip this step', exact: true }).click();
      await checkScreen(6, "Here's your plan");
    });
  }
});
