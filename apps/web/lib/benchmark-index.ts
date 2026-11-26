// Lighthouse's BenchmarkIndex, exactly as Chrome's DevTools runs it to match
// a phone (front_end/panels/mobile_throttling/CalibrationController.ts, in
// the chrome-devtools-frontend package; step 4p, D717): how many times a
// second the browser can build a long string and copy a long list, as one
// score. Chrome's own scores: 1,000 for its "mid-tier mobile", a Pixel 5,
// and 264 for its "low-tier mobile", a Moto G Power. The speed page shows a
// phone's own score beside a Galaxy A15's (PHONE_SCORE), and the speed
// tests use it to slow this computer's browser to that phone's.
//
// It uses nothing from outside itself, so the tests can run it inside a page
// or a worker as it is.

/** A Galaxy A15's score: 10% under Chrome's mid-tier Pixel 5's 1,000 (D717). */
export const PHONE_SCORE = 900;

/** The score, from `duration` milliseconds of work: DevTools uses 250. */
export function computeBenchmarkIndex(duration: number): number {
  const halfTime = duration / 2;
  function benchmarkIndexGC(): number {
    const start = Date.now();
    let iterations = 0;
    while (Date.now() - start < halfTime) {
      let s = '';
      for (let j = 0; j < 10000; j++) s += 'a';
      if (s.length === 1) throw new Error('will never happen, but prevents compiler optimizations');
      iterations++;
    }
    return Math.round(iterations / 10 / ((Date.now() - start) / 1000));
  }
  function benchmarkIndexNoGC(): number {
    const arrA: number[] = [];
    const arrB: number[] = [];
    for (let i = 0; i < 100000; i++) arrA[i] = arrB[i] = i;
    const start = Date.now();
    let iterations = 0;
    while (iterations % 10 !== 0 || Date.now() - start < halfTime) {
      const src = iterations % 2 === 0 ? arrA : arrB;
      const tgt = iterations % 2 === 0 ? arrB : arrA;
      for (let j = 0; j < src.length; j++) tgt[j] = src[j] as number;
      iterations++;
    }
    return Math.round(iterations / 10 / ((Date.now() - start) / 1000));
  }
  return (benchmarkIndexGC() + benchmarkIndexNoGC()) / 2;
}
