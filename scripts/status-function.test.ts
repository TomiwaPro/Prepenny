// The rules of PrePenny's status function (step 4k, D644):
// supabase/functions/status/checks.ts, which the function itself runs in Deno.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkedAtOf,
  everyPart,
  functionAnswers,
  HEADERS,
  isVersion,
  onePart,
  partAsked,
  readLook,
} from '../supabase/functions/status/checks.ts';

test('each part is asked for by its name, and no name means every part', () => {
  assert.equal(partAsked('?part=sign-in'), 'sign-in');
  assert.equal(partAsked('?part=saving'), 'saving');
  assert.equal(partAsked('?part=reminders'), 'reminders');
  assert.equal(partAsked('?part=app'), 'app');
  assert.equal(partAsked(''), null);
  assert.equal(partAsked('?part='), null);
  assert.equal(partAsked('?part=everything'), undefined);
  assert.equal(partAsked('?part=SIGN-IN'), undefined);
});

test('one part answers 200 when working and 503 when not, which is all UptimeRobot reads', () => {
  assert.deepEqual(onePart('saving', true), {
    status: 200,
    body: { part: 'saving', working: true },
  });
  assert.deepEqual(onePart('saving', false), {
    status: 503,
    body: { part: 'saving', working: false },
  });
});

test('every part at once answers 200, with a word for each, for the support dashboard', () => {
  const working = { app: true, 'sign-in': false, saving: true, reminders: false };
  assert.deepEqual(everyPart(working, '2026-11-21T14:05:00.000Z'), {
    status: 200,
    body: { working, checked_at: '2026-11-21T14:05:00.000Z' },
  });
});

test("the database's first look is read with care: anything unexpected counts as no answer (step 4l)", () => {
  // An answer kept from the last 60 seconds.
  assert.deepEqual(
    readLook({ part: 'saving', working: true, checked_at: '2026-11-22T14:05:00Z', check: false }),
    { check: false, working: true, checkedAt: '2026-11-22T14:05:00Z', underWay: false },
  );
  // A check under way elsewhere, with nothing kept yet: worth waiting for (D665).
  assert.deepEqual(
    readLook({
      part: 'reminders',
      working: false,
      checked_at: null,
      check: false,
      under_way: true,
    }),
    { check: false, working: false, checkedAt: null, underWay: true },
  );
  // This request checks, with what only the database knows.
  assert.deepEqual(
    readLook({ part: 'app', check: true, reminders_job: true, site: 'https://prepenny.co.uk' }),
    { check: true, remindersJob: true, site: 'https://prepenny.co.uk' },
  );
  assert.deepEqual(
    readLook({ part: 'app', check: true, reminders_job: false, site: 'https://example.com/x' }),
    { check: true, remindersJob: false, site: null },
  );
  assert.equal(readLook({ check: true }), null);
  assert.equal(readLook({ check: false, working: 'yes' }), null);
  assert.equal(readLook({ working: true }), null);
  assert.equal(readLook(null), null);
  assert.equal(readLook('saving'), null);
});

test('the dashboard\'s "Checked at" is the oldest of the four checks, or now', () => {
  const now = '2026-11-22T14:06:00.000Z';
  assert.equal(
    checkedAtOf(['2026-11-22T14:05:30Z', null, '2026-11-22T14:05:10Z', now], now),
    '2026-11-22T14:05:10Z',
  );
  assert.equal(checkedAtOf([null, null, null, null], now), now);
  assert.equal(checkedAtOf(['not a time', now], now), now);
});

test('the app is working when its /version.json says which version it is', () => {
  assert.equal(isVersion({ database: '20261125200000', build: '2398b8758b76' }), true);
  assert.equal(isVersion({ database: '2026112520000', build: 'x' }), false);
  assert.equal(isVersion({ database: '20261125200000', build: '' }), false);
  assert.equal(isVersion('<html>PrePenny</html>'), false);
  assert.equal(isVersion(null), false);
});

test('the reminders function answers when it gives any answer of its own, never a server error', () => {
  assert.equal(functionAnswers(405), true);
  assert.equal(functionAnswers(200), true);
  assert.equal(functionAnswers(503), false);
  assert.equal(functionAnswers(546), false);
  assert.equal(functionAnswers(null), false);
});

test('answers are never kept, and the dashboard at its own address can read them', () => {
  assert.equal(HEADERS['Cache-Control'], 'no-store');
  assert.equal(HEADERS['Access-Control-Allow-Origin'], '*');
});
