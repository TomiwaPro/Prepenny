// Step 4n-2 (D627, D694, D727): the light and dark control at the top right
// of Home follows the phone until it's tapped, then keeps Light or Dark on
// this phone, exactly as the choice on More does, and "Match this phone" goes
// back to the phone.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  COLOURS_EVENT,
  COLOURS_KEY,
  chooseColours,
  followOtherTab,
  showingColours,
  showingDark,
  storedColours,
} from '../../lib/theme.ts';

let phoneDark = false;
let events: string[] = [];
const kept = new Map<string, string>();
const root = { dataset: {} as Record<string, string> };

beforeEach(() => {
  phoneDark = false;
  events = [];
  kept.clear();
  root.dataset = {};
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
      removeItem: (key: string) => kept.delete(key),
    },
    document: { documentElement: root, querySelectorAll: () => [] },
    window: {
      matchMedia: () => ({ matches: phoneDark }),
      dispatchEvent: (event: Event) => events.push(event.type),
    },
  });
});

afterEach(() => {
  for (const name of ['localStorage', 'document', 'window'])
    Reflect.deleteProperty(globalThis, name);
});

describe('The light and dark switch', () => {
  it("follows the phone until it's tapped", () => {
    expect(storedColours()).toBe('phone');
    expect(showingDark()).toBe(false);
    phoneDark = true;
    expect(showingDark()).toBe(true);
    expect(root.dataset.theme).toBeUndefined();
  });

  it('keeps the choice a tap makes, as More does, and tells More', () => {
    phoneDark = true;
    chooseColours(showingDark() ? 'light' : 'dark');
    expect(kept.get(COLOURS_KEY)).toBe('light');
    expect(root.dataset.theme).toBe('light');
    expect(showingDark()).toBe(false);
    expect(events).toEqual([COLOURS_EVENT]);
    // The phone changing doesn't change a choice that's been made.
    phoneDark = false;
    chooseColours(showingDark() ? 'light' : 'dark');
    expect(storedColours()).toBe('dark');
    expect(root.dataset.theme).toBe('dark');
  });

  it('goes back to following the phone with "Match this phone" on More', () => {
    chooseColours('dark');
    chooseColours('phone');
    expect(kept.has(COLOURS_KEY)).toBe(false);
    expect(root.dataset.theme).toBeUndefined();
    phoneDark = true;
    expect(showingDark()).toBe(true);
  });
});

describe('The switch when the browser keeps nothing (D702)', () => {
  it('goes by the colours showing, so each tap changes them', () => {
    Object.assign(globalThis, {
      localStorage: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
        removeItem: () => {
          throw new Error('blocked');
        },
      },
    });
    expect(showingColours()).toBe('phone');
    chooseColours(showingDark() ? 'light' : 'dark');
    expect(showingColours()).toBe('dark');
    expect(showingDark()).toBe(true);
    chooseColours(showingDark() ? 'light' : 'dark');
    expect(showingColours()).toBe('light');
    expect(showingDark()).toBe(false);
  });

  it("takes another tab's choice, so the colours and the switch agree", () => {
    kept.set(COLOURS_KEY, 'dark');
    followOtherTab({ key: COLOURS_KEY } as StorageEvent);
    expect(root.dataset.theme).toBe('dark');
    expect(showingDark()).toBe(true);
  });
});
