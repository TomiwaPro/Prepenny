'use client';

// Parts of a screen fetched the first time they're needed, not before the
// screen can show (step 4p, D720). On a slow signal, every file Home waits
// for holds up its figures, and most of what Home's files held was sheets
// nobody had opened yet. So each sheet is fetched when it's first opened,
// and, once Home's figures are on screen, quietly fetched anyway (`warmUp`),
// so a tap a moment later opens it at once, as before. Once it has been
// opened, it stays, as it always did: closing it keeps what was typed.
//
// With the offline helper in charge, every part is on the phone already
// (serwist.config.js), so it opens with no signal too. If a part can't be
// fetched (the signal dropped on a very first visit, before the helper had
// everything), it closes again by itself, as if it had opened and closed,
// so the next tap tries again.

import { type ComponentType, useEffect, useReducer, useRef, useState } from 'react';

/** A part fetched the first time it's needed, and `fetch` to get it ahead of a tap. */
export type LaterPart<P> = ComponentType<P> & { readonly fetch: () => Promise<unknown> };

/**
 * `load` fetches the part; `needed` says from its props whether it's needed
 * now, such as a sheet that's open. Until it's first needed, nothing is drawn.
 */
export function later<P extends object>(
  load: () => Promise<ComponentType<P>>,
  needed: (props: P) => boolean,
): LaterPart<P> {
  let part: ComponentType<P> | null = null;
  let loading: Promise<ComponentType<P>> | null = null;
  const fetchPart = () => {
    loading ??= load().then(
      (loaded) => {
        part = loaded;
        return loaded;
      },
      (error: unknown) => {
        // Tried again the next time it's needed.
        loading = null;
        throw error;
      },
    );
    return loading;
  };

  // biome-ignore lint/correctness/noComponentHookFactories: made once for each part, as its file loads, never during a render
  function Later(props: P) {
    const now = needed(props);
    const [wanted, setWanted] = useState(now);
    const [, drawAgain] = useReducer((count: number) => count + 1, 0);
    useEffect(() => {
      if (now) setWanted(true);
    }, [now]);
    const show = wanted || now;
    const latest = useRef(props);
    latest.current = props;
    useEffect(() => {
      if (!show || part !== null) return;
      let live = true;
      fetchPart().then(
        () => {
          if (live) drawAgain();
        },
        () => {
          // It closes again, so the next tap tries again.
          if (!live) return;
          setWanted(false);
          const { onClose } = latest.current as { readonly onClose?: unknown };
          if (typeof onClose === 'function') onClose();
        },
      );
      return () => {
        live = false;
      };
    }, [show]);
    const Part = part;
    return show && Part !== null ? <Part {...props} /> : null;
  }

  return Object.assign(Later, { fetch: fetchPart });
}

/**
 * Fetches parts once the screen has what it came for and the phone is idle,
 * so a tap a moment later opens them at once (step 4p, D720).
 */
export function useWarmUp(ready: boolean, parts: readonly LaterPart<never>[]): void {
  useEffect(() => {
    if (!ready) return;
    const fetchAll = () => {
      for (const part of parts) part.fetch().catch(() => undefined);
    };
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(fetchAll, { timeout: 2000 });
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(fetchAll, 200);
    return () => clearTimeout(id);
  }, [ready, parts]);
}
