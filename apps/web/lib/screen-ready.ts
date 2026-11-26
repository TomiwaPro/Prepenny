// When a screen has what it came for (step 4p, D722): on the app's screens,
// the moment the plan's figures are first worked out; on every other page,
// once it has loaded. The offline helper waits for it before it downloads
// the whole app, so on a first visit on a slow signal its 1.8 MB never
// competes with what the screen itself is still waiting for.

const READY_EVENT = 'prepenny:screen-ready';
/** However a screen gets on, the helper starts by then. */
const AT_THE_LATEST_MS = 15_000;

let ready = false;
let appScreen = false;

/**
 * The app's screens say they are one as they're first drawn (PlanProvider),
 * before the helper looks: an address under /app/ that isn't one, such as a
 * mistyped one showing the not-found page, waits for its load as any page.
 */
export function noteAppScreen(): void {
  appScreen = true;
}

/** The app's screens call this once the plan's figures are first worked out, or can't be. */
export function noteScreenReady(): void {
  if (ready || typeof window === 'undefined') return;
  ready = true;
  window.dispatchEvent(new Event(READY_EVENT));
}

/**
 * Runs `then` once the screen has what it came for: on the app's screens
 * (`noteAppScreen`), its first figures; anywhere else, the page's own load.
 * Gives back a way to stop waiting.
 */
export function whenScreenReady(then: () => void): () => void {
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    stop();
    // After the figures are drawn, once the phone has a moment.
    if (typeof requestIdleCallback === 'function') requestIdleCallback(then, { timeout: 1000 });
    else setTimeout(then, 200);
  };
  const event = appScreen ? READY_EVENT : 'load';
  window.addEventListener(event, go);
  const latest = setTimeout(go, AT_THE_LATEST_MS);
  function stop() {
    window.removeEventListener(event, go);
    clearTimeout(latest);
  }
  if (appScreen ? ready : document.readyState === 'complete') go();
  return () => {
    done = true;
    stop();
  };
}
