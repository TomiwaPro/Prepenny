// Every gap on the 4px scale (DESIGN.md, step 4o, D713): the space between
// things and the padding inside them, in every style sheet of the app and
// the support dashboard, in px and in rem (16px). The only other values
// allowed are DESIGN.md's card padding, 14 to 18px, and the few listed
// below, which aren't gaps: an invisible tap area that keeps a small control
// 44px to tap, a nudge that lines a round button or tick box up with its
// first line of words, and the centring of a drawn arrow.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = new URL('../..', import.meta.url).pathname;
const FOLDERS = ['components', 'app', 'styles', 'admin/app'];

function sheets(folder: string): string[] {
  const found: string[] = [];
  const walk = (at: string) => {
    for (const name of readdirSync(at)) {
      if (name === 'node_modules' || name === 'out' || name === '.next') continue;
      const path = join(at, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.css')) found.push(path);
    }
  };
  walk(join(ROOT, folder));
  return found;
}

/** Spacing that isn't a gap, each with the reason. File, selector, declaration. */
const NOT_GAPS: readonly (readonly [string, string, string])[] = [
  // The "?" button's tap area, 44px, which the words around it don't move for (D596).
  ['components/Why.module.css', '.button {', 'padding: 0 11px;'],
  ['components/Why.module.css', '.button {', 'margin: calc((var(--tap) - 1.375rem) / -2) -11px;'],
  // The light and dark control's tap area, 44px, which the PrePenny name's line doesn't grow for (D694, D727).
  [
    'components/ColourSwitch.module.css',
    '.group {',
    'margin: -9px calc(-1 * var(--space-1)) -9px 0;',
  ],
  // Lines a round button up with the middle of its first line of words.
  ['components/ChoiceList.module.css', '.stacked input {', 'margin-top: 0.125rem;'],
  // Lines a tick box up with the middle of its first line of words.
  ['components/Form.module.css', '.tickRow input {', 'margin: 2px 0 0;'],
  // Centres the arrow on a list to choose from, drawn as a turned square (D715).
  ['components/Form.module.css', '.selectBox::after {', 'margin-top: -7px;'],
  // Words for screen readers only: the standard way to hide them from sight.
  ['styles/globals.css', '.visually-hidden {', 'margin: -1px;'],
];

/** DESIGN.md's card padding, 14 to 18px, the one exception to the scale. */
const CARD_PADDING = new Set([14, 18]);

interface Spacing {
  readonly file: string;
  readonly selector: string;
  readonly declaration: string;
  readonly property: string;
  readonly pixels: readonly number[];
}

function spacings(): Spacing[] {
  const found: Spacing[] = [];
  for (const folder of FOLDERS) {
    for (const path of sheets(folder)) {
      const file = relative(ROOT, path);
      let selector = '';
      for (const line of readFileSync(path, 'utf8').split('\n')) {
        if (line.includes('{')) selector = line.trim();
        const match =
          /^\s*((?:row-|column-)?gap|margin(?:-[a-z-]+)?|padding(?:-[a-z-]+)?)\s*:\s*([^;]+);/.exec(
            line,
          );
        if (match === null) continue;
        const pixels = [...(match[2] as string).matchAll(/(-?\d*\.?\d+)(px|rem)\b/g)].map(
          ([, amount, unit]) => Number(amount) * (unit === 'rem' ? 16 : 1),
        );
        found.push({
          file,
          selector,
          declaration: line.trim(),
          property: match[1] as string,
          pixels,
        });
      }
    }
  }
  return found;
}

describe('Every gap on the 4px scale (step 4o, D713)', () => {
  const all = spacings();

  it('finds the style sheets', () => {
    expect(all.length).toBeGreaterThan(300);
  });

  it('every gap, margin and padding is a multiple of 4px, apart from card padding and the listed few', () => {
    const off = all
      .filter(
        (one) =>
          !NOT_GAPS.some(
            ([file, selector, declaration]) =>
              one.file === file && one.selector === selector && one.declaration === declaration,
          ),
      )
      .filter((one) =>
        one.pixels.some(
          (pixels) =>
            Math.abs(pixels) % 4 !== 0 &&
            !(one.property.startsWith('padding') && CARD_PADDING.has(pixels)),
        ),
      )
      .map((one) => `${one.file} ${one.selector} ${one.declaration}`);
    expect(off).toEqual([]);
  });

  it("each spacing that isn't a gap is still there, so the list stays true", () => {
    for (const [file, selector, declaration] of NOT_GAPS) {
      expect(
        all.some(
          (one) =>
            one.file === file && one.selector === selector && one.declaration === declaration,
        ),
        `${file} ${selector} ${declaration}`,
      ).toBe(true);
    }
  });
});
