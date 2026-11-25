// Three more ways the every-screen checks look at a screen since step 4o
// (D712), on top of 200% text (WCAG 1.4.4): text at 400%, wider spacing
// between letters, words, lines and paragraphs (WCAG 1.4.12), and a laptop's
// browser zoomed to 400%, which is a window 320 by 256 (WCAG 1.4.10). In
// each, nothing may go off the side, be cut off or be under 44px to tap, and
// the page may never scroll sideways. Each puts the screen back as it was.

import type { Page } from '@playwright/test';
import { layoutProblems } from './coming-up.ts';

/** Text at 400% of the phone's usual size. */
export const VERY_LARGE_TEXT = 'html { font-size: 400% !important; }';

/** WCAG 1.4.12's spacing: lines 1.5 times the text, paragraphs 2 times, letters 0.12, words 0.16. */
export const WIDER_SPACING = `
  * {
    line-height: 1.5 !important;
    letter-spacing: 0.12em !important;
    word-spacing: 0.16em !important;
  }
  p {
    margin-bottom: 2em !important;
  }
`;

/** A 1280 by 1024 laptop screen with the browser zoomed to 400%. */
export const ZOOMED = { width: 320, height: 256 } as const;

/** Adds a style for as long as the check takes, then takes it away. */
async function withStyle<T>(page: Page, css: string, check: () => Promise<T>): Promise<T> {
  const tag = await page.addStyleTag({ content: css });
  await settled(page);
  try {
    return await check();
  } finally {
    await tag.evaluate((element) => (element as HTMLElement).remove());
    await settled(page);
  }
}

/** Two frames, so the page has laid itself out again and run what a resize starts. */
async function settled(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

/** "the page scrolls sideways by 12px", or nothing. */
export async function sideways(page: Page): Promise<string[]> {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  return extra > 0 ? [`the page scrolls sideways by ${extra}px`] : [];
}

export async function veryLargeTextProblems(page: Page): Promise<string[]> {
  return withStyle(page, VERY_LARGE_TEXT, async () => [
    ...(await layoutProblems(page)),
    ...(await sideways(page)),
  ]);
}

export async function widerSpacingProblems(page: Page): Promise<string[]> {
  return withStyle(page, WIDER_SPACING, async () => [
    ...(await layoutProblems(page)),
    ...(await sideways(page)),
  ]);
}

/**
 * How much of the screen what stays at the bottom covers: the navigation,
 * the undo bar and the update note. As a share of the screen's height.
 */
export async function bottomCover(page: Page): Promise<number> {
  return page.evaluate(() => {
    let top = window.innerHeight;
    for (const part of document.querySelectorAll(
      'nav[aria-label="Main"], [data-undo-bar], [data-update-note]',
    )) {
      const box = part.getBoundingClientRect();
      if (box.height > 0) top = Math.min(top, box.top);
    }
    return (window.innerHeight - top) / window.innerHeight;
  });
}

export async function zoomedProblems(page: Page): Promise<string[]> {
  const before = page.viewportSize();
  await page.setViewportSize(ZOOMED);
  await settled(page);
  try {
    const cover = await bottomCover(page);
    return [
      ...(await layoutProblems(page)),
      ...(await sideways(page)),
      ...(cover < 0.5 ? [] : [`the bars at the bottom cover ${Math.round(cover * 100)}%`]),
    ];
  } finally {
    if (before !== null) await page.setViewportSize(before);
    await settled(page);
  }
}
