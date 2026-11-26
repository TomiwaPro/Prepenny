'use client';

// Puts the offline helper on the phone (brief Part 6). Only in the built app:
// while developing, files change too often to keep copies.
//
// A page whose load started just before the helper took charge, and finished
// just after, isn't taken over by it: the helper takes over the pages open
// when it starts, and this one wasn't open yet. It would then work with no
// signal only once it's loaded again (PLAN.md item 37). So a page the helper
// hasn't taken over asks it to, once the helper is ready.
//
// It's put on the phone once the screen has what it came for (step 4p,
// D722): on the app's screens, once the figures show; anywhere else, once
// the page has loaded. Its first download is the whole app, 1.8 MB, which
// on a slow signal would otherwise share it with what the screen still
// needs.
//
// The speed page (step 4p, D724) never puts it on: on a phone that hasn't
// got PrePenny yet, its download would run while the check is timing, and
// the page leaves what's kept on the phone as it was.

import { useEffect } from 'react';
import { whenScreenReady } from '../lib/screen-ready.ts';
import { TAKE_CHARGE } from '../service-worker/messages.ts';

export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    if (window.location.pathname.startsWith('/speed/')) return;
    const helpers = navigator.serviceWorker;
    return whenScreenReady(() => {
      helpers
        .register('/sw.js', { scope: '/' })
        .then(() => helpers.ready)
        .then((registration) => {
          if (helpers.controller === null) registration.active?.postMessage(TAKE_CHARGE);
        })
        .catch(() => {
          // The app still works online without it.
        });
    });
  }, []);
  return null;
}
