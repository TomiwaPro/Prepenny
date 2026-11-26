// The engine's background worker, started by the page itself as it arrives
// on the app's screens (step 4p, D721), so its file downloads alongside the
// app's own scripts instead of after them. On a first visit on a slow
// signal, the figures waited for the worker's file to be asked for once
// everything else had arrived: about 1 second. The app takes this worker
// over when it first needs one (worker/client.ts); anywhere it can't start,
// the app starts its own then, as before.

/** Where the page leaves the worker it started, for the app to take over. */
export const EARLY_WORKER_KEY = '__prepennyEngineWorker';

/** The worker's file, named by scripts/build-worker.ts after its contents (D170). */
const WORKER_FILE = process.env.NEXT_PUBLIC_ENGINE_WORKER;

/**
 * The few words of script written into the app's pages, with nothing from
 * the plan in them. It runs before React does, as the page is read. A
 * worker that fails before the app takes it over says so, so the app starts
 * its own instead of waiting for answers that won't come.
 */
export const earlyWorkerScript =
  WORKER_FILE === undefined
    ? ''
    : `try{var w=new Worker(${JSON.stringify(WORKER_FILE)});w.addEventListener("error",function(){w.failed=1});window[${JSON.stringify(EARLY_WORKER_KEY)}]=w}catch(e){}`;

/** The worker the page started, once: the app takes it over, or null when there's none or it failed. */
export function takeEarlyWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker !== 'function') return null;
  const early: unknown = Reflect.get(window, EARLY_WORKER_KEY);
  Reflect.deleteProperty(window, EARLY_WORKER_KEY);
  if (!(early instanceof Worker)) return null;
  if (Reflect.get(early, 'failed') === 1) {
    early.terminate();
    return null;
  }
  return early;
}
