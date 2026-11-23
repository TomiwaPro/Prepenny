// PrePenny's status (step 4k, brief 4.16, D644).
//
// Answers whether the app, signing in, saving changes and reminders are
// working, for PrePenny's status page at UptimeRobot, which asks every 5
// minutes, one part at a time (?part=sign-in: 200 working, 503 not), and for
// the support dashboard, which asks for every part at once.
//
// Anyone can ask, with no sign-in, as the status page is for everyone: the
// answer is four words' worth, working or not, and nothing it checks uses
// anyone's account or data. Nothing is written to the log.
//
// Since step 4l (D663), cheap to ask however often: each part's answer is
// kept in the database for 60 seconds, and only one request a minute for
// each part checks it afresh (public.status_look). So the reminders function
// is started for it at most once a minute, and the database saves a check at
// most once a minute. Saving changes is checked by that save itself
// (supabase/migrations, 20261126100000_shared_plans_tidying_up.sql).
//
// The rules are in ./checks.ts, tested with Node (scripts/status-function.test.ts).

import {
  checkedAtOf,
  everyPart,
  functionAnswers,
  HEADERS,
  isVersion,
  type Look,
  onePart,
  type Part,
  partAsked,
  readLook,
  type Working,
} from './checks.ts';

/** How long each check waits for an answer, well inside UptimeRobot's own wait. */
const CHECK_WITHIN_MS = 8_000;

/** The project's secret key: one of the new keys if there are any, or the older service key. */
function secretKey(): string | null {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys !== undefined && keys !== '') {
    try {
      const parsed = JSON.parse(keys) as Record<string, unknown>;
      const first = parsed.default ?? Object.values(parsed)[0];
      if (typeof first === 'string' && first !== '') return first;
    } catch {
      // Not as expected: the older key below.
    }
  }
  const older = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  return older === undefined || older === '' ? null : older;
}

const answer = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: HEADERS });

/** A request with a time limit: its answer, or null when there was none in time. */
async function ask(address: string, init: RequestInit = {}): Promise<Response | null> {
  try {
    return await fetch(address, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(CHECK_WITHIN_MS),
    });
  } catch {
    return null;
  }
}

async function readJson(response: Response | null): Promise<unknown> {
  if (response === null) return null;
  try {
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  } finally {
    if (!response.bodyUsed) await response.body?.cancel();
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { ...HEADERS, 'Access-Control-Allow-Methods': 'GET, HEAD' },
    });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return answer(405);
  const part = partAsked(new URL(request.url).search);
  if (part === undefined) return answer(404, { parts: ['app', 'sign-in', 'saving', 'reminders'] });
  const url = Deno.env.get('SUPABASE_URL');
  const key = secretKey();
  if (url === undefined || key === null) {
    return part === null ? answer(503) : answer(503, { part, working: false });
  }
  // A new secret key goes in "apikey" only, as Supabase asks; the older
  // service key, a token itself, goes in both.
  const headers: Record<string, string> = {
    apikey: key,
    ...(key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` }),
  };
  const rpc = (name: string, body: unknown) =>
    ask(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  const signInHealthy = async () => {
    const health = await ask(`${url}/auth/v1/health`, { headers });
    await health?.body?.cancel();
    return health?.ok === true;
  };

  /** A fresh check of a part, for the one request a minute the database lets check it. */
  const checks: Record<
    Exclude<Part, 'saving'>,
    (look: Extract<Look, { check: true }>) => Promise<boolean>
  > = {
    'sign-in': () => signInHealthy(),
    reminders: async (look) => {
      const answered = await ask(`${url}/functions/v1/reminders`);
      await answered?.body?.cancel();
      return look.remindersJob && functionAnswers(answered?.status ?? null);
    },
    app: async (look) => {
      if (look.site === null) return false;
      return isVersion(
        await readJson(await ask(`${look.site}/version.json`, { cache: 'no-store' })),
      );
    },
  };

  /** One part: the answer kept from the last 60 seconds, or a fresh check, kept for the next 60. */
  async function answerFor(one: Part): Promise<{ working: boolean; checkedAt: string | null }> {
    let look = readLook(await readJson(await rpc('status_look', { part: one })));
    // Another request is checking it now: its answer comes within seconds,
    // so it's waited for rather than an older one given (D665).
    for (let tries = 0; tries < 10 && look !== null && !look.check && look.underWay; tries += 1) {
      await new Promise((done) => setTimeout(done, 1_000));
      look = readLook(await readJson(await rpc('status_look', { part: one })));
    }
    if (look === null) {
      // The database didn't answer: saving and reminders can't be working,
      // nor can the app's address be read. Signing in is asked on its own.
      return { working: one === 'sign-in' ? await signInHealthy() : false, checkedAt: null };
    }
    if (!look.check) return { working: look.working, checkedAt: look.checkedAt };
    if (one === 'saving') return { working: false, checkedAt: null };
    const working = await checks[one](look);
    const kept = await rpc('status_answer', { part: one, working });
    await kept?.body?.cancel();
    return { working, checkedAt: new Date().toISOString() };
  }

  if (part !== null) {
    const done = onePart(part, (await answerFor(part)).working);
    return answer(done.status, request.method === 'HEAD' ? undefined : done.body);
  }
  const [app, signIn, saving, reminders] = await Promise.all([
    answerFor('app'),
    answerFor('sign-in'),
    answerFor('saving'),
    answerFor('reminders'),
  ]);
  const working: Working = {
    app: app.working,
    'sign-in': signIn.working,
    saving: saving.working,
    reminders: reminders.working,
  };
  const checkedAt = checkedAtOf(
    [app.checkedAt, signIn.checkedAt, saving.checkedAt, reminders.checkedAt],
    new Date().toISOString(),
  );
  const done = everyPart(working, checkedAt);
  return answer(done.status, request.method === 'HEAD' ? undefined : done.body);
});
