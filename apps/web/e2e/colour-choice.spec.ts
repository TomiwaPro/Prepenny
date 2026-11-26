// The light and dark control at the top right of Home, as the owner asked
// (step 4p, D727): "Light" with a sun and "Dark" with a moon, the icon of the
// colours showing in a filled circle and the words plain; a tap on either
// side changes to it, lighting up only the icon tapped, with no box over the
// icon and its word, and the words can't be picked up as text. It follows
// the phone until tapped. Screen readers hear "Light" or "Dark", selected,
// and the keyboard reaches and changes it. At 320px and 360px, in light and
// dark, with axe and text at 200%.

import type { Page } from '@playwright/test';
import { layoutProblems } from './coming-up.ts';
import { noAxeProblems } from './every-screen.ts';
import { expect, test } from './fixtures.ts';

/** The colours from DESIGN.md, as the browser gives them. */
const NAVY = 'rgb(20, 33, 61)';
const CREAM = 'rgb(244, 239, 230)';
const NONE = 'rgba(0, 0, 0, 0)';
const PRESSED = { light: 'rgb(230, 226, 214)', dark: 'rgb(43, 55, 87)' } as const;
const PAPER = { light: 'rgb(244, 239, 230)', dark: 'rgb(14, 20, 36)' } as const;

type Mode = 'light' | 'dark';
const WORD: Record<Mode, string> = { light: 'Light', dark: 'Dark' };

const choice = (page: Page) => page.getByRole('radiogroup', { name: 'Colours' });
const side = (page: Page, mode: Mode) =>
  page.locator(`[data-testid="colour-switch"] label:has(input[value="${mode}"])`);

/** The computed colours of one side: its icon's circle, the whole side, and its words. */
function looks(page: Page, mode: Mode) {
  return side(page, mode).evaluate((label) => {
    const icon = label.querySelector('span[aria-hidden="true"]') as HTMLElement;
    const words = label.querySelector('span:not([aria-hidden])') as HTMLElement;
    return {
      icon: getComputedStyle(icon).backgroundColor,
      side: getComputedStyle(label).backgroundColor,
      words: getComputedStyle(words).backgroundColor,
      picture: label.querySelector('svg') !== null,
    };
  });
}

const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme ?? null);
const paper = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** The icon of `mode`, filled, and the other plain, both with words and pictures. */
async function expectShowing(page: Page, mode: Mode) {
  const other: Mode = mode === 'light' ? 'dark' : 'light';
  expect(await looks(page, mode)).toEqual({
    icon: mode === 'light' ? NAVY : CREAM,
    side: NONE,
    words: NONE,
    picture: true,
  });
  expect(await looks(page, other)).toEqual({ icon: NONE, side: NONE, words: NONE, picture: true });
  await expect(choice(page).getByRole('radio', { name: WORD[mode] })).toBeChecked();
  await expect(choice(page).getByRole('radio', { name: WORD[other] })).not.toBeChecked();
  expect(await paper(page)).toBe(PAPER[mode]);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the light and dark control: both words, a filled circle for the colours showing, a tap on either side, in ${colorScheme} mode (D727)`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme });
    await page.goto('/app/');
    await expect(page.getByTestId('balance')).toHaveText('£267.54');
    const phone: Mode = colorScheme;
    const other: Mode = phone === 'light' ? 'dark' : 'light';

    // Both words, each with its picture; it follows the phone until tapped.
    await expect(choice(page)).toContainText('Light');
    await expect(choice(page)).toContainText('Dark');
    expect(await theme(page)).toBeNull();
    await expectShowing(page, phone);
    // Beside the PrePenny name, without making its line taller (D442).
    const wordmark = await page.getByText('PrePenny', { exact: true }).first().boundingBox();
    expect(wordmark?.height ?? 99).toBeLessThanOrEqual(28);
    await noAxeProblems(page);

    // No flash or box over a side as it's tapped, and its words can't be picked up as text.
    for (const mode of ['light', 'dark'] as const) {
      expect(
        await side(page, mode).evaluate((label) => {
          const style = getComputedStyle(label);
          return [
            style.getPropertyValue('-webkit-tap-highlight-color'),
            style.userSelect || style.getPropertyValue('-webkit-user-select'),
          ];
        }),
      ).toEqual([NONE, 'none']);
    }

    // Pressing the other side lights up only its icon; letting go changes the colours.
    const box = await side(page, other).boundingBox();
    if (box === null) throw new Error('The other side is not on screen.');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    expect(await looks(page, other)).toEqual({
      icon: PRESSED[phone],
      side: NONE,
      words: NONE,
      picture: true,
    });
    expect((await looks(page, phone)).icon).toBe(phone === 'light' ? NAVY : CREAM);
    await page.mouse.up();
    await expect.poll(() => theme(page)).toBe(other);
    await expectShowing(page, other);

    // A finger on the first side's word changes back: the whole side is the tap.
    const word = await side(page, phone).getByText(WORD[phone], { exact: true }).boundingBox();
    if (word === null) throw new Error('The word is not on screen.');
    await page.touchscreen.tap(word.x + word.width / 2, word.y + word.height / 2);
    await expect.poll(() => theme(page)).toBe(phone);
    await expectShowing(page, phone);

    // The keyboard reaches it, shows where it is, and changes it with the arrow keys.
    // From the top of Home, opened afresh, as someone arriving with a keyboard would.
    await page.reload();
    await expect(page.getByTestId('balance')).toHaveText('£267.54');
    let reached = false;
    for (let press = 0; press < 12 && !reached; press += 1) {
      await page.keyboard.press('Tab');
      reached = await page.evaluate(() =>
        Boolean(document.activeElement?.closest('[data-testid="colour-switch"]')),
      );
    }
    expect(reached).toBe(true);
    await expect(choice(page).getByRole('radio', { name: WORD[phone] })).toBeFocused();
    expect(
      await side(page, phone).evaluate((label) => {
        const style = getComputedStyle(label);
        return [style.outlineStyle, style.outlineWidth];
      }),
    ).toEqual(['solid', '3px']);
    await page.keyboard.press(phone === 'light' ? 'ArrowRight' : 'ArrowLeft');
    await expect.poll(() => theme(page)).toBe(other);
    await expectShowing(page, other);
    await noAxeProblems(page);

    // With text at 200%, nothing is cut off, wider than the screen, or too small to tap.
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect(choice(page)).toBeVisible();
    expect(await layoutProblems(page)).toEqual([]);
  });
}
