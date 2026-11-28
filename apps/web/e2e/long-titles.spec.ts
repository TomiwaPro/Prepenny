// A sheet's title that's one long word wraps onto the next line rather than
// running off the screen (D758). A payment's sheet is titled with its name,
// and a bank statement often shows a payment as one long word, as the
// support dashboard's sheets show a person's email address. Found on the
// support dashboard at 200% text on a 320px screen, with one of its test
// addresses, in step 4q-2. At 320px and 360px, in light and dark, by axe.

import type { PlanRecords } from '@prepenny/engine';
import { examplePlan } from '../data/example-plan.ts';
import { TEST_SETTING_KEY } from '../lib/test-setting.ts';
import { layoutProblems } from './coming-up.ts';
import { noAxeProblems } from './every-screen.ts';
import { expect, settingScript, test } from './fixtures.ts';

/** Sam's example with his driving lesson named as a bank statement might show it: one word of 26 letters. */
const NAME = 'PAYPALSPOTIFYPREMIUMFAMILY';
const plan: PlanRecords = {
  ...examplePlan,
  series: examplePlan.series.map((one) =>
    one.id === 'driving-lessons' ? { ...one, name: NAME } : one,
  ),
};

for (const colorScheme of ['light', 'dark'] as const) {
  test(`a payment's sheet titled with one long word wraps it, at 200% text too, in ${colorScheme} mode (D758)`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.addInitScript(settingScript, [TEST_SETTING_KEY, { plan }] as const);
    await page.goto('/app/');
    await expect(page.getByTestId('balance')).toBeVisible();
    await page
      .getByTestId('next-due')
      .getByRole('button', { name: new RegExp(`^${NAME} `) })
      .click();
    const sheet = page.getByRole('dialog', { name: NAME });
    await expect(sheet).toBeVisible();
    expect(await layoutProblems(page)).toEqual([]);
    await noAxeProblems(page);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    expect(await layoutProblems(page)).toEqual([]);
    // Every letter of it is still there, over more than one line.
    const title = sheet.getByRole('heading', { level: 2, name: NAME });
    await expect(title).toHaveText(NAME);
    const lines = await title.evaluate((element) => {
      const height = Number.parseFloat(getComputedStyle(element).lineHeight);
      return Math.round(element.getBoundingClientRect().height / height);
    });
    expect(lines).toBeGreaterThan(1);
  });
}
