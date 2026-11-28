// From the outside review of Phase 4 (step 4q): an update that loads
// PrePenny afresh while it's in the background keeps the app lock, and a tick
// box or round button that saves the moment it's tapped doesn't hold an
// update back.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', () => ({
  useSyncExternalStore: (subscribe: (listener: () => void) => void, snapshot: () => unknown) => {
    subscribe(() => {});
    return snapshot();
  },
}));
vi.mock('../../data/db.ts', () => ({ openDb: () => null }));

const MINUTE = 60_000;
const NOW = Date.parse('2026-11-27T10:00:00Z');

function store(initial: Record<string, string> = {}) {
  const kept = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, String(value)),
    removeItem: (key: string) => kept.delete(key),
    clear: () => kept.clear(),
  };
}

/** A page, as the browser gives it to PrePenny's code. */
function page(visibilityState: 'hidden' | 'visible') {
  const listeners = new Map<string, ((event: unknown) => void)[]>();
  const doc = {
    visibilityState,
    querySelector: () => null,
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    fire(type: string, event: unknown = {}) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
  };
  vi.stubGlobal('document', doc);
  return doc;
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('The app lock, when an update loads PrePenny afresh in the background', () => {
  /** The PIN typed a minute ago, then an update loaded the page afresh just now. */
  function unlockedThenUpdated(extra: Record<string, string> = {}) {
    vi.stubGlobal('localStorage', store({ 'prepenny-app-lock': '1' }));
    vi.stubGlobal(
      'sessionStorage',
      store({
        'prepenny-app-lock-opened': String(NOW - MINUTE),
        'prepenny-updated-at': String(NOW - 1000),
        ...extra,
      }),
    );
  }

  it('keeps the plan covered, and asks for the PIN when it comes back 5 minutes or more later', async () => {
    unlockedThenUpdated();
    const doc = page('hidden');
    const { useLockState } = await import('../../lib/app-lock.ts');
    expect(useLockState()).toBe('covered');
    vi.setSystemTime(NOW + 2 * 60 * MINUTE);
    doc.visibilityState = 'visible';
    doc.fire('visibilitychange');
    expect(useLockState()).toBe('locked');
  });

  it('counts the time away from when the page before it went into the background', async () => {
    unlockedThenUpdated({ 'prepenny-app-lock-hidden': String(NOW - 4 * MINUTE) });
    const doc = page('hidden');
    const { useLockState } = await import('../../lib/app-lock.ts');
    expect(useLockState()).toBe('covered');
    vi.setSystemTime(NOW + 2 * MINUTE);
    doc.visibilityState = 'visible';
    doc.fire('visibilitychange');
    expect(useLockState()).toBe('locked');
  });

  it('stays open after a short time away, as before', async () => {
    unlockedThenUpdated({ 'prepenny-app-lock-hidden': String(NOW - MINUTE) });
    const doc = page('hidden');
    const { useLockState } = await import('../../lib/app-lock.ts');
    expect(useLockState()).toBe('covered');
    vi.setSystemTime(NOW + MINUTE);
    doc.visibilityState = 'visible';
    doc.fire('visibilitychange');
    expect(useLockState()).toBe('open');
  });

  it('opens at once on screen, as when the update loads while PrePenny is open', async () => {
    unlockedThenUpdated();
    page('visible');
    const { useLockState } = await import('../../lib/app-lock.ts');
    expect(useLockState()).toBe('open');
  });
});

describe('A safe moment to load an update', () => {
  class FakeElement {
    isConnected = true;
    closest() {
      return null;
    }
  }

  async function afterInput(box: Partial<HTMLInputElement>) {
    vi.stubGlobal('Element', FakeElement);
    const doc = page('visible');
    const update = await import('../../lib/update.ts');
    update.noteTyping();
    expect(update.safeToReload()).toBe(true);
    doc.fire('input', { target: Object.assign(new FakeElement(), box) });
    return update.safeToReload();
  }

  it('is still safe after a tap on Light or Dark, or a reminder’s tick box, which save at once', async () => {
    expect(await afterInput({ tagName: 'INPUT', type: 'radio', form: null })).toBe(true);
    vi.resetModules();
    expect(await afterInput({ tagName: 'INPUT', type: 'checkbox', form: null })).toBe(true);
  });

  it('waits for a box with something typed in it, or a choice in a form not sent yet', async () => {
    expect(await afterInput({ tagName: 'INPUT', type: 'text', form: null })).toBe(false);
    vi.resetModules();
    expect(
      await afterInput({
        tagName: 'INPUT',
        type: 'radio',
        form: {} as HTMLFormElement,
      }),
    ).toBe(false);
  });
});

describe('Signing out, deleting or forgetting the PIN (step 4q)', () => {
  it('closes every notification PrePenny has shown, as they can name payments and amounts', async () => {
    const closed: string[] = [];
    const shown = ['Rent goes out tomorrow.', 'Tom added Car MOT, −£54.85 on Fri 13 Nov.'].map(
      (title) => ({ title, close: () => closed.push(title) }),
    );
    let unsubscribed = false;
    vi.stubGlobal('navigator', {
      serviceWorker: {
        getRegistration: async () => ({
          getNotifications: async () => shown,
          pushManager: {
            getSubscription: async () => ({
              unsubscribe: async () => {
                unsubscribed = true;
                return true;
              },
            }),
          },
        }),
      },
    });
    const { unsubscribeHere } = await import('../../lib/push-here.ts');
    await unsubscribeHere();
    expect(closed).toEqual(shown.map((one) => one.title));
    expect(unsubscribed).toBe(true);
  });
});
