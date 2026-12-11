// Step 5b-4 (D857): an update that gets stuck doesn't stop PrePenny updating.
//
// Main's checks failed once when a phone waited more than 48 seconds for a
// new version whose download had started. Two ways a phone could wait like
// that, each forced here with a pretend browser:
//
// - Chrome's own update can be left with no answer (seen once in eleven
//   runs on the building computer). Every later look waited for it, until
//   the page was loaded again. Now it has the same 30 seconds as every
//   request (D404), and the next look goes ahead.
// - The new version's download can fail part-way, as when one file gets no
//   answer in 30 seconds (service-worker/sw.ts). The next look was up to a
//   minute away. Now it's 5 seconds, once a minute at most, keeping every
//   file already fetched.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lookForUpdate, TRY_AGAIN_AFTER_MS } from '../../lib/update.ts';
import { forgetLiveVersion } from '../../lib/version.ts';

const OLD = { database: '', build: '' };
const NEW = { database: '', build: 'new' };

/** A pretend offline helper: a state, and what's listening for it to change. */
class Helper {
  state: ServiceWorkerState = 'installing';
  private readonly listeners: (() => void)[] = [];
  addEventListener(_type: 'statechange', listener: () => void) {
    this.listeners.push(listener);
  }
  becomes(state: ServiceWorkerState) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}

/** A pretend browser, with a site that has a new version live. */
function browser(update: () => Promise<void>) {
  const registration = {
    installing: null as Helper | null,
    waiting: null as Helper | null,
    active: {},
    update,
  };
  const looks: string[] = [];
  vi.stubGlobal('window', { addEventListener: () => {}, location: { reload: () => {} } });
  vi.stubGlobal('navigator', {
    webdriver: false,
    serviceWorker: {
      controller: {},
      getRegistration: async () => registration,
      addEventListener: () => {},
    },
  });
  vi.stubGlobal('fetch', async (input: string) => {
    looks.push(input);
    return new Response(JSON.stringify(input === '/version.json' ? NEW : OLD), { status: 200 });
  });
  return { registration, looks };
}

describe('An update that gets stuck never stops PrePenny updating (D857)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    forgetLiveVersion();
  });

  it("Chrome's update left with no answer: the look gives up after 30 seconds, and the next one goes ahead", async () => {
    let asked = 0;
    const { looks } = browser(() => {
      asked += 1;
      return new Promise<void>(() => {});
    });
    const first = lookForUpdate();
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toBe(1);
    expect(looks).toEqual(['/version.json', '/offline-version.json']);
    // Before step 5b-4 this never ended, and every look after it waited on it.
    await vi.advanceTimersByTimeAsync(30_000);
    await first;
    const second = lookForUpdate();
    await vi.advanceTimersByTimeAsync(0);
    expect(looks).toHaveLength(4);
    expect(asked).toBe(2);
    await vi.advanceTimersByTimeAsync(30_000);
    await second;
  });

  it('a download that fails part-way: the next look starts within 5 seconds, not a minute, and only once a minute', async () => {
    const helpers: Helper[] = [];
    const { registration, looks } = browser(async () => {
      const helper = new Helper();
      helpers.push(helper);
      registration.installing = helper;
    });
    await lookForUpdate();
    expect(helpers).toHaveLength(1);
    expect(looks).toHaveLength(2);

    // A file got no answer in 30 seconds: the new helper gives up.
    registration.installing = null;
    helpers[0]?.becomes('redundant');
    await vi.advanceTimersByTimeAsync(TRY_AGAIN_AFTER_MS - 1);
    expect(looks).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    // It asks again: the live version, the phone's, and a new helper.
    expect(looks).toHaveLength(4);
    expect(helpers).toHaveLength(2);

    // Failing again straight away waits for the look every minute instead.
    registration.installing = null;
    helpers[1]?.becomes('redundant');
    await vi.advanceTimersByTimeAsync(TRY_AGAIN_AFTER_MS * 2);
    expect(looks).toHaveLength(4);
    expect(TRY_AGAIN_AFTER_MS).toBe(5_000);
  });
});
