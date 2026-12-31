// End-to-end tests on phone-sized screens, 320px and 360px wide (brief 7.1,
// D37). They test the built app (`pnpm build` first), served by Wrangler the
// same way Cloudflare serves it (D68).
//
// PLAYWRIGHT_CHROMIUM_PATH can point at a Chromium already on the computer;
// otherwise run `pnpm exec playwright install chromium` once.

import { defineConfig } from '@playwright/test';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
/**
 * The tests that need the local Supabase: signing in (step 3b), the plan on
 * the server (step 3c), offline changes and clashes (step 3d), and signed-in
 * devices, two-step sign-in, email addresses and versions (step 3e), and
 * getting back in with a 24-hour wait (step 3e hardening), and living together
 * (step 3g), and download, import and delete (step 3h), and a shared plan's
 * bank holidays on two phones (step 4c), and reminders (step 4e), and
 * notifications in a shared plan (step 4f), and updating an open PrePenny
 * signed in (step 4h), and support (steps 4i and 4j), and the note when
 * PrePenny's server isn't answering (step 4k), and shared plans tidied up (step 4l),
 * and subscriptions, with the stand-in for Stripe (step 5b), and founders,
 * refer a friend and free months (step 5c), and places for organisations (step 5d).
 */
const SIGN_IN_TESTS =
  /(sign-in|your-plan|clashes|devices|two-step|emails|versions|recovery|sharing|together|your-data|security|brief-8-7|journeys-signed-in|shared-budgets|shared-bank-holidays|reminders|shared-notifications|updating-signed-in|support|support-tools|service-status|tidying-up|subscriptions|founders-referrals|organisations)\.spec\.ts$/;
const port = 4173;
/** The second copy, for the move from the old address (D428). */
const OLD_ADDRESS_PORT = 4174;
/** The third copy, with its rules in the live site's order (D559). */
const LIVE_ORDER_PORT = 4175;
/** The support dashboard, its own site (step 4j, D641). */
const DASHBOARD_PORT = 4176;
/**
 * A pull request's preview on Cloudflare, tried for real by the Deploy
 * workflow (step 3e-2, D408). Given, only that test runs, against it.
 */
const PREVIEW_URL = process.env.PREVIEW_URL;
const PREVIEW_TEST = /preview\.spec\.ts$/;

const phone = (width: number, height: number) => ({
  browserName: 'chromium' as const,
  viewport: { width, height },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
});

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: process.env.CI !== undefined,
  // No second tries, on GitHub either (step 3i, D498): a test that needs one
  // fails, with its trace kept, so its cause is found rather than hidden.
  retries: 0,
  reporter: process.env.CI === undefined ? 'list' : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    locale: 'en-GB',
    timezoneId: 'Europe/London',
    trace: 'retain-on-failure',
    // British English for the browser itself too, so a date box reads 25/10/2026, as on a UK phone.
    launchOptions: {
      args: ['--lang=en-GB'],
      ...(executablePath === undefined ? {} : { executablePath }),
    },
  },
  // The sign-in tests need the local Supabase (`supabase start`), so they're
  // projects of their own (step 3b). GitHub runs them in part 3, once it has
  // started.
  projects:
    PREVIEW_URL === undefined
      ? [
          { name: 'phone-320', use: phone(320, 640), testIgnore: [SIGN_IN_TESTS, PREVIEW_TEST] },
          { name: 'phone-360', use: phone(360, 780), testIgnore: [SIGN_IN_TESTS, PREVIEW_TEST] },
          { name: 'sign-in-320', use: phone(320, 640), testMatch: SIGN_IN_TESTS },
          { name: 'sign-in-360', use: phone(360, 780), testMatch: SIGN_IN_TESTS },
        ]
      : [
          {
            name: 'preview',
            use: { browserName: 'chromium', baseURL: PREVIEW_URL },
            testMatch: PREVIEW_TEST,
          },
        ],
  // The preview is online already; everything else uses this computer's own copy.
  ...(PREVIEW_URL === undefined
    ? {
        // Wrangler's debugger, which no test uses, gets its port from the
        // system as it opens it (--inspector-port 0). Left to choose, Wrangler
        // lets go of the port for a moment first, and on GitHub something else
        // took it (D908).
        webServer: [
          {
            command: `wrangler dev --port ${port} --ip 127.0.0.1 --inspector-port 0 --log-level warn`,
            url: `http://127.0.0.1:${port}/app/`,
            reuseExistingServer: process.env.CI === undefined,
            env: { WRANGLER_SEND_METRICS: 'false' },
            timeout: 60_000,
          },
          // The same app as Cloudflare serves it at any address, for the move
          // from the old address (e2e/old-address.spec.ts, D428). Over https,
          // as Cloudflare serves it, with Wrangler's own test certificate:
          // Chrome only ever opens a .dev address over https.
          {
            command: `wrangler dev --config e2e/old-address.wrangler.jsonc --port ${OLD_ADDRESS_PORT} --ip 127.0.0.1 --inspector-port 0 --local-protocol https --log-level warn`,
            url: `https://127.0.0.1:${OLD_ADDRESS_PORT}/app/`,
            ignoreHTTPSErrors: true,
            reuseExistingServer: process.env.CI === undefined,
            env: { WRANGLER_SEND_METRICS: 'false' },
            timeout: 60_000,
          },
          // The support dashboard, its own site (step 4j, D641): only its
          // page, with its own headers (e2e/admin.wrangler.jsonc).
          {
            command: `wrangler dev --config e2e/admin.wrangler.jsonc --port ${DASHBOARD_PORT} --ip 127.0.0.1 --inspector-port 0 --log-level warn`,
            url: `http://127.0.0.1:${DASHBOARD_PORT}/`,
            reuseExistingServer: process.env.CI === undefined,
            env: { WRANGLER_SEND_METRICS: 'false' },
            timeout: 60_000,
          },
          // A stand-in for Stripe (step 5b, e2e/fake-stripe.ts): the local
          // billing function talks to it in place of Stripe's API, so no test
          // ever needs the network to Stripe.
          {
            command: 'node e2e/fake-stripe.ts',
            url: 'http://127.0.0.1:4177/_ready',
            reuseExistingServer: process.env.CI === undefined,
            timeout: 30_000,
          },
          // The same app with its rules in the live site's order, the front
          // page's own before the general one (e2e/live-order.spec.ts, D559).
          {
            command: `node e2e/live-order.ts && wrangler dev --config e2e/live-order.wrangler.jsonc --port ${LIVE_ORDER_PORT} --ip 127.0.0.1 --inspector-port 0 --log-level warn`,
            url: `http://127.0.0.1:${LIVE_ORDER_PORT}/app/`,
            reuseExistingServer: process.env.CI === undefined,
            env: { WRANGLER_SEND_METRICS: 'false' },
            timeout: 60_000,
          },
        ],
      }
    : {}),
});
