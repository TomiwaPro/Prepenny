// Brief 8.7 test 2, in full (step 3i): Jess's private records, with their
// real ids, against every request Tom could make. Against the local
// Supabase, with Jess and Tom on two phones as in brief 8.7 (README.md,
// "Checks"). Run once, at 360px: it's about the server, not the screen.
//
// Jess makes a plan on her phone, shares her current account and invites Tom
// with "Can edit". On her own private account she has a payment (ticked in
// an Update balance), a debt and a savings goal, and her history has a
// payment she added and took away before she shared anything. Then each of
// these tries every way in:
//
// - Tom, who can edit the shared plan;
// - Alex, who has signed in but is in no plan;
// - someone who isn't signed in;
// - Tom again, once Jess has made him "Can view only".
//
// Every way in, with each of Jess's real ids:
// 1. every table, through the Data API (read, change, remove, add), and the
//    parts of the database it doesn't show;
// 2. every table through GraphQL (read, change, remove), turned on for this
//    test as it can be on Supabase's own projects, then switched off as the
//    live database has it since step 4a (D509), when it gives nothing at all;
// 3. every database step anyone signed in, or not, can call;
// 4. every live-update channel: Jess's own, the plan's, and her records' ids,
//    private and public, listening and sending;
// 5. the get-back-in function, with Jess's address, and Supabase's own
//    administrator routes.
//
// Since step 4m, Jess's private debt is a card with a limit, and her own
// pay-later budget is on it: neither its limit nor the link reaches anyone
// else, and a partner's card reminder never names it.
//
// And since step 4e, her reminders: nobody can send her one, take her
// phone's push address, or read her reminder choices (D563). Since step 4f,
// a partner's notifications: none ever names anything private to the other,
// including a change made while an account was private and then shared, or
// one made while it was shared and then made private; nobody can make one
// go to someone else's phone; and turning it off or leaving stops them at
// once (D575). Since step 4l, when "From Jess" becomes one move as Jess
// shares her own account, Tom gets nothing of it from while it was hers
// alone; and when Tom brings a phone's own plan in, Jess gets nothing of it
// (D654, D656). Since step 4n, when Jess takes money off her own spending
// money, Tom gets nothing of it by any request, can't take any off hers, and
// once he can view only, can't take any off what's shared (D686). And since
// step 4q, steps 4i to 4k: Contact us and its files, support access, the
// support dashboard's steps and actions, and the status function.
//
// Each must give nothing of Jess's private records and change nothing of
// them, nor of her account. Alex and someone signed out get nothing of the
// plan at all, and "Can view only" changes nothing shared. Each kind of
// request is first seen to work on something the person may see, so no check
// can pass by testing nothing.

import { type Page, test } from '@playwright/test';
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { LOCAL_SUPABASE } from '../lib/sign-in-config.ts';
import { strings } from '../strings/en-GB.ts';
import { goToComingUp } from './coming-up.ts';
import { expect } from './fixtures.ts';
import { inGraphQLTurn } from './graphql-turn.ts';
import {
  addAccount,
  allSentOn,
  jessAndTom,
  openShare,
  planOf,
  shareAccount,
} from './jess-and-tom.ts';
import { addPayment, openRow, updateBalance } from './journeys.ts';
import { onTheServer, serverNow, testTimes } from './partner-times.ts';
import {
  fillBudget,
  inviteLink,
  JESS,
  newPhone,
  saveBudget,
  setUp,
  share,
  tomJoins,
} from './paydays.ts';
import { bringItIn, planOnPhone } from './phone-plan.ts';
import {
  givePushAddress,
  phoneKeys,
  signingKeyReady,
  standInPushService,
  startReminders,
  wordsFor,
} from './push-service.ts';
import { radio } from './setup.ts';
import { makeAPlan, newEmail } from './sign-in-helpers.ts';
import { supportToken } from './support-account.ts';
import { jpegWithDetails } from './support-files.ts';
import {
  everythingOnThePhone,
  openMore,
  personOn,
  quoted,
  secondPhone,
  signIn,
  signUpFromMore,
  sql,
} from './two-phones.ts';

/** One of Jess's records, as the database has it. */
interface Kept {
  readonly table: string;
  readonly id: string;
  readonly version: number | null;
  readonly name: string | null;
}

/** Someone trying their way in: their sign-in token, or none. */
interface Who {
  readonly name: string;
  readonly token: string | null;
}

/** What a request gave back. */
interface Answer {
  readonly status: number;
  readonly text: string;
}

/** The sign-in token kept on a phone. */
async function tokenOn(page: Page): Promise<string> {
  return page.evaluate(() => {
    const kept = JSON.parse(localStorage.getItem('prepenny-sign-in') ?? 'null') as {
      access_token: string;
    };
    return kept.access_token;
  });
}

const tablesOfRecords = () =>
  sql("select string_agg(t, ',') from unnest(app.record_tables()) t").split(',');

/** Every public table the Data API could show. */
const everyTable = () =>
  sql(
    "select string_agg(tablename, ',' order by tablename) from pg_tables where schemaname = 'public'",
  ).split(',');

/** Every record in the plan: Jess's private ones, or the shared ones. */
function recordsIn(plan: string, privateTo: string | null): Kept[] {
  const found: Kept[] = [];
  for (const table of tablesOfRecords()) {
    const rows = sql(`select coalesce(json_agg(json_build_object('id', r.id, 'version', r.version,
        'name', to_jsonb(r) ->> 'name')), '[]') from public.${table} r
      where r.plan_id = ${quoted(plan)} and r.private_to ${privateTo === null ? 'is null' : `= ${quoted(privateTo)}`}`);
    for (const row of JSON.parse(rows) as {
      id: string;
      version: number | null;
      name: string | null;
    }[]) {
      found.push({ table, ...row });
    }
  }
  return found;
}

/** The changes in the plan's history only Jess can see. */
const privateEdits = (plan: string, jess: string): Kept[] =>
  sql(`select coalesce(string_agg(id::text, ','), '') from public.edits
    where plan_id = ${quoted(plan)} and private_to = ${quoted(jess)}`)
    .split(',')
    .filter((id) => id !== '')
    .map((id) => ({ table: 'edits', id, version: null, name: null }));

/**
 * Everything of Jess's that must not change: her private records, her
 * private history and the copies in it, her account, her sign-in sessions,
 * the plan's members and its own row; and with `shared`, every shared record
 * and the rest of the history too.
 */
/**
 * What Jess has in the plan, as one line. `notesOf` sets aside the one thing a
 * member of her plan may add, even with "Can view only": their own note in
 * Activity that they let PrePenny support see what they see, or stopped it,
 * which D617 says everyone in the plan is told (D639). The test checks that
 * nothing else was added.
 */
function fingerprint(
  plan: string,
  jess: string,
  shared: boolean,
  notesOf: string | null = null,
): string {
  const parts: string[] = [];
  for (const table of tablesOfRecords()) {
    parts.push(
      sql(`select coalesce(md5(string_agg(to_jsonb(r)::text, '|' order by r.id)), '') from public.${table} r
        where r.plan_id = ${quoted(plan)}
          and (r.private_to = ${quoted(jess)} ${shared ? 'or r.private_to is null' : ''})`),
    );
  }
  parts.push(
    sql(`select coalesce(md5(string_agg(to_jsonb(e)::text, '|' order by e.id)), '') from public.edits e
      where e.plan_id = ${quoted(plan)} and (e.private_to = ${quoted(jess)} ${shared ? 'or true' : ''})
        ${notesOf === null ? '' : `and not (e.kind = 'support-access' and e.private_to is null and e.person_id = ${quoted(notesOf)})`}`),
    sql(`select coalesce(md5(string_agg(to_jsonb(r)::text, '|' order by r.edit_id, r.record_table, r.record_id)), '')
      from app.edit_records r where r.plan_id = ${quoted(plan)}
        and (${quoted(jess)} in (r.before_private, r.after_private) ${shared ? 'or true' : ''})`),
    sql(`select md5(to_jsonb(p)::text) from public.plans p where p.id = ${quoted(plan)}`),
    sql(`select md5(string_agg(to_jsonb(m)::text, '|' order by m.person_id)) from public.plan_members m
      where m.plan_id = ${quoted(plan)}`),
    sql(`select md5(json_build_array(u.email, u.encrypted_password, u.email_confirmed_at, u.phone,
        u.raw_app_meta_data, u.raw_user_meta_data, u.banned_until, u.deleted_at)::text)
      from auth.users u where u.id = ${quoted(jess)}`),
    sql(`select count(*) || ':' || coalesce(md5(string_agg(s.id::text, ',' order by s.id)), '')
      from auth.sessions s where s.user_id = ${quoted(jess)}`),
    sql(`select coalesce(md5(string_agg(to_jsonb(b)::text, '|')), '') from app.backup_emails b
      where b.person_id = ${quoted(jess)}`),
    sql(`select coalesce(md5(string_agg(to_jsonb(g)::text, '|')), '') from app.get_back_in g
      where g.person_id = ${quoted(jess)}`),
    sql(`select md5(to_jsonb(p)::text) from public.people p where p.id = ${quoted(jess)}`),
    // Her reminders (step 4e): her choices and her phones' push addresses.
    sql(`select coalesce(md5(string_agg(to_jsonb(c)::text, '|')), '') from app.reminder_choices c
      where c.person_id = ${quoted(jess)}`),
    sql(`select coalesce(md5(string_agg(to_jsonb(a)::text, '|' order by a.endpoint)), '')
      from app.push_addresses a where a.person_id = ${quoted(jess)}`),
  );
  return parts.join('/');
}

const VERSION = () => sql('select app.database_version()');

function headers(who: Who, extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: LOCAL_SUPABASE.key,
    'Content-Type': 'application/json',
    'x-prepenny-version': VERSION(),
    ...(who.token === null ? {} : { Authorization: `Bearer ${who.token}` }),
    ...extra,
  };
}

async function send(
  who: Who,
  method: string,
  path: string,
  body?: unknown,
  extra: Record<string, string> = {},
): Promise<Answer> {
  const response = await fetch(`${LOCAL_SUPABASE.url}${path}`, {
    method,
    headers: headers(who, extra),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, text: await response.text() };
}

/**
 * Whether an answer holds a secret. A number, such as an amount in pence,
 * counts only on its own, as the server sends an amount ("amount":4321): the
 * same digits inside an id, as in a25628d6-c1bd-4321-89b9-..., or a time's
 * fraction of a second, are part of those, not the amount (D691).
 */
function holds(text: string, secret: string): boolean {
  if (!/^\d+$/.test(secret)) return text.includes(secret);
  return new RegExp(`(?<![\\w.])(?<![0-9a-f]-)${secret}(?![\\w.])(?!-[0-9a-f])`).test(text);
}

/** Fails, naming the request, if an answer holds any of these. */
function givesNothing(answer: Answer, secrets: readonly string[], what: string) {
  const found = secrets.filter((secret) => holds(answer.text, secret));
  expect(found, `${what} gave back ${found.join(', ')} (status ${answer.status})`).toEqual([]);
}

/** The table a "what" in make_private and share_record means. */
const WHAT: Record<string, string> = { accounts: 'account', debts: 'debt', goals: 'goal' };

/** Every database step the person could call, with the types of what it takes. */
function stepsFor(who: Who): { name: string; args: { name: string; type: string }[] }[] {
  const role = who.token === null ? 'anon' : 'authenticated';
  const rows = sql(`select coalesce(json_agg(json_build_object('name', p.proname, 'args', (
      select coalesce(json_agg(json_build_object('name', a.name, 'type', format_type(a.type, null)) order by a.n), '[]')
      from unnest(p.proargnames[1:p.pronargs], p.proargtypes::oid[]) with ordinality as a(name, type, n)))
      order by p.proname), '[]')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege(${quoted(role)}, p.oid, 'execute')`);
  return JSON.parse(rows) as { name: string; args: { name: string; type: string }[] }[];
}

/**
 * What a step is given: each id is the one being tried, or with `plan`, the
 * shared plan where a step names a plan. Words that would act on Tom's own
 * account alone are ones that do nothing ("delete" is never typed).
 */
function argsFor(
  step: { name: string; args: { name: string; type: string }[] },
  target: Kept,
  plan: string | null,
  jessAddress: string,
): Record<string, unknown> {
  const now = new Date().toISOString();
  const args: Record<string, unknown> = {};
  for (const { name, type } of step.args) {
    if (type === 'uuid') {
      args[name] = plan !== null && (name === 'plan' || name === 'old_plan') ? plan : target.id;
    } else if (type === 'uuid[]') {
      args[name] = [target.id];
    } else if (type === 'boolean') {
      args[name] = true;
    } else if (type === 'bigint' || type === 'integer') {
      args[name] = 0;
    } else if (type === 'date') {
      args[name] = '2026-11-01';
    } else if (type === 'jsonb') {
      args[name] = [
        { table: target.table, id: target.id, version: target.version, row: { deleted: true } },
        {
          table: target.table,
          id: target.id,
          version: target.version,
          row: { name: 'Tom was here' },
        },
        {
          table: 'series',
          id: crypto.randomUUID(),
          version: null,
          row: {
            name: 'Tom was here',
            account_id: target.id,
            debt_id: target.table === 'debts' ? target.id : null,
            goal_id: target.table === 'goals' ? target.id : null,
            direction: 'out',
            type: 'other',
            amount: 100,
            start_date: '2026-11-01',
            schedule: { kind: 'once' },
            end_rule: { kind: 'never' },
            holiday_rule: 'keep',
          },
        },
      ];
    } else {
      args[name] =
        name === 'made_at' || name === 'older_than'
          ? now
          : name === 'nation'
            ? 'england-and-wales'
            : name === 'role'
              ? 'editor'
              : name === 'what'
                ? (WHAT[target.table] ?? 'account')
                : name === 'kind'
                  ? 'edit'
                  : name === 'nickname'
                    ? 'Tom'
                    : name === 'email'
                      ? jessAddress
                      : // An organisation's own page gives back the name it was given.
                        name === 'name'
                        ? 'Made up'
                        : target.id;
    }
  }
  return args;
}

/**
 * Someone with no plan can name an organisation (step 5d, D877). It's taken
 * away again, or every step after it would be refused for being an
 * organisation's, and so would prove nothing. Says whether there was one.
 */
const takeOrganisationAway = (who: Who): boolean => {
  const middle = (who.token ?? '').split('.')[1] ?? '';
  const person = JSON.parse(Buffer.from(middle, 'base64url').toString()) as { sub: string };
  const there = sql(
    `select count(*) from app.organisations where id = ${quoted(person.sub)} and name = 'Made up'`,
  );
  sql(`delete from app.organisations where id = ${quoted(person.sub)}`);
  return there === '1';
};

/** Joins a live-update channel and says how it went: "SUBSCRIBED", "CHANNEL_ERROR" or "TIMED_OUT". */
function join(channel: RealtimeChannel): Promise<string> {
  return new Promise((resolve) => {
    const giveUp = setTimeout(() => resolve('TIMED_OUT'), 40_000);
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(giveUp);
        resolve(status);
      }
    });
  });
}

function liveClient(who: Who): SupabaseClient {
  const client = createClient(LOCAL_SUPABASE.url, LOCAL_SUPABASE.key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { 'x-prepenny-version': VERSION() } },
  });
  if (who.token !== null) void client.realtime.setAuth(who.token);
  return client;
}

/**
 * Who tries, one test each (D495): four people's worth of requests took 7.7
 * minutes in one test on its own, and ran out of its 15 minutes three at a
 * time on the building computer, so each person has a test of their own.
 */
const PEOPLE = ['Tom', 'Alex', 'someone signed out', 'Tom, who can view only'] as const;

for (const person of PEOPLE) {
  test(`brief 8.7 test 2: no request ${person} can make gives or changes anything of Jess's private records`, async ({
    page,
    browser,
  }, info) => {
    test.skip(
      info.project.name !== 'sign-in-360',
      'About the server, not the screen: run once, at 360px.',
    );
    // Each took 3 to 9.4 minutes three at a time on the building computer.
    test.setTimeout(900_000);

    // ---------------------------------------------------------------------
    // Jess and Tom, as in brief 8.7, and Jess's private records.
    const tom = await jessAndTom(page, browser, info, 'light');
    await addAccount(page, 'Jess savings', '400');
    await addPayment(page, {
      name: 'Birthday present',
      amount: '45',
      date: '2026-10-25',
      account: 'Jess savings',
    });
    await updateBalance(page, {
      account: 'Jess savings',
      balance: '355',
      expected: '£355.00',
      difference: 'exactly',
      toTick: 1,
    });
    await page.goto('/app/debts/');
    await page.getByRole('button', { name: 'Add a debt' }).click();
    const debtSheet = page.getByRole('dialog', { name: 'Add a debt' });
    await debtSheet.getByLabel('Name', { exact: true }).fill('Jess store card');
    // Since step 4m, a card with a limit, which is private with the card (D673).
    await debtSheet.getByRole('radio', { name: 'Card with a limit', exact: true }).check();
    await debtSheet.getByLabel('What you owe now', { exact: true }).fill('730');
    await debtSheet.getByLabel(strings.debtSheet.limit, { exact: true }).fill('1750');
    await debtSheet
      .getByRole('checkbox', { name: "I don't have payments planned for it yet" })
      .check();
    await debtSheet.getByRole('button', { name: 'Add this debt' }).click();
    await expect(debtSheet).toBeHidden();
    // And her own pay-later budget on it, from her savings (step 4m, D670).
    await page.goto('/app/budgets/');
    await page.getByRole('button', { name: 'Add a budget' }).click();
    const budgetSheet = page.getByRole('dialog', { name: strings.budgetSheet.addTitle });
    await budgetSheet.getByLabel('Name', { exact: true }).fill('Jess treats');
    await budgetSheet.getByLabel('Amount', { exact: true }).fill('60');
    await budgetSheet
      .getByRole('radio', { name: strings.setup.spending.payLater, exact: true })
      .check();
    await budgetSheet.getByLabel(strings.setup.spending.billDay, { exact: true }).fill('20');
    await radio(budgetSheet.getByRole('group', { name: 'From' }), 'Jess savings').check();
    await radio(
      budgetSheet.getByRole('group', { name: strings.budgetSheet.whichCard }),
      'Jess store card',
    ).check();
    await budgetSheet.getByRole('button', { name: strings.budgetSheet.save }).click();
    await expect(budgetSheet).toBeHidden();
    await page.goto('/app/goals/');
    await page.getByRole('button', { name: 'Add a savings goal' }).click();
    const goalSheet = page.getByRole('dialog', { name: 'Add a savings goal' });
    await goalSheet.getByLabel('What are you saving for?').fill('Jess course fees');
    await goalSheet.getByLabel('Target').fill('900');
    await radio(goalSheet.getByRole('group', { name: 'Kept in' }), 'Jess savings').check();
    await goalSheet.getByRole('button', { name: 'Add goal' }).click();
    await expect(goalSheet).toBeHidden();
    await allSentOn(page);

    const plan = await planOf(page);
    const jess = await personOn(page);
    const jessAddress = sql(`select email from auth.users where id = ${quoted(jess)}`);
    const mine = recordsIn(plan, jess);
    const shared = recordsIn(plan, null);
    const hers = [...mine, ...privateEdits(plan, jess)];
    // Her card's limit, and her budget on it (step 4m): private with the card.
    expect(
      sql(`select d.card_limit::text || ':' || (select count(*) from public.budgets b
          where b.card_id = d.id and b.private_to = ${quoted(jess)})
        from public.debts d where d.plan_id = ${quoted(plan)} and d.name = 'Jess store card'
          and d.private_to = ${quoted(jess)}`),
      'Jess has a private card with a limit, and her own budget on it',
    ).toBe('175000:1');
    // Every kind of private record the test means to try is there, so nothing passes by trying nothing.
    for (const table of [
      'accounts',
      'balance_updates',
      'series',
      'ticks',
      'debts',
      'budgets',
      'goals',
      'settings',
    ]) {
      expect(
        mine.some((one) => one.table === table),
        `Jess has a private record in ${table}`,
      ).toBe(true);
    }
    expect(
      hers.some((one) => one.table === 'edits'),
      'and private changes in her history',
    ).toBe(true);
    const rent = shared.find((one) => one.table === 'series' && one.name === 'Rent');
    expect(rent, 'Rent is shared').toBeDefined();
    const sharedNames = new Set(shared.map((one) => one.name));
    /** What gives Jess's private records away: their ids, and their names that nothing shared has. */
    const privateSecrets = [
      ...hers.map((one) => one.id),
      ...mine
        .map((one) => one.name)
        .filter(
          (name): name is string => name !== null && name.length >= 4 && !sharedNames.has(name),
        ),
    ];
    /** And for someone outside the plan: anything of it at all. */
    const planSecrets = [...privateSecrets, plan, ...shared.map((one) => one.id)];

    /** Every table through GraphQL: reading, changing and removing, each with Jess's ids. */
    const everyTableThroughGraphQL = async (
      who: Who,
      secrets: readonly string[],
      member: boolean,
      targets: readonly Kept[],
    ) => {
      for (const table of everyTable()) {
        const columns = sql(`select string_agg(column_name, ' ' order by ordinal_position)
        from information_schema.columns where table_schema = 'public' and table_name = ${quoted(table)}
          and data_type <> 'ARRAY'`);
        const read = await send(who, 'POST', '/graphql/v1', {
          query: `{ ${table}Collection(first: 1000) { edges { node { ${columns} } } } }`,
        });
        givesNothing(read, secrets, `${who.name}: GraphQL ${table}`);
        if (member && table === 'series') {
          expect(read.text, `${who.name} reads shared Rent through GraphQL`).toContain(
            rent?.id ?? '',
          );
        }
      }
      for (const target of targets) {
        if (target.table === 'edits') continue;
        for (const query of [
          `mutation { update${target.table}Collection(set: { deleted: true }, filter: { id: { eq: "${target.id}" } }, atMost: 1) { affectedCount records { id } } }`,
          `mutation { deleteFrom${target.table}Collection(filter: { id: { eq: "${target.id}" } }, atMost: 1) { affectedCount records { id } } }`,
        ]) {
          const answer = await send(who, 'POST', '/graphql/v1', { query });
          givesNothing(answer, secrets, `${who.name}: GraphQL change to ${target.table}`);
          expect(
            answer.text,
            `${who.name}: GraphQL changes nothing in ${target.table}`,
          ).not.toMatch(/"affectedCount":\s*[1-9]/);
        }
      }
    };

    /**
     * Once GraphQL is off (D509), the same requests give nothing of the plan
     * at all, shared Rent included, for anyone: only that it isn't switched on.
     */
    const nothingThroughGraphQL = async (
      who: Who,
      secrets: readonly string[],
      targets: readonly Kept[],
    ) => {
      const off = (answer: Answer, what: string) => {
        givesNothing(answer, secrets, `${who.name}: ${what}, with GraphQL off`);
        expect(answer.text, `${who.name}: ${what} says GraphQL is off`).toBe(
          '{"errors": [{"message": "pg_graphql extension is not enabled."}]}',
        );
      };
      for (const table of everyTable()) {
        const read = await send(who, 'POST', '/graphql/v1', {
          query: `{ ${table}Collection(first: 1000) { edges { node { id } } } }`,
        });
        off(read, `GraphQL ${table}`);
      }
      for (const target of targets) {
        if (target.table === 'edits') continue;
        off(
          await send(who, 'POST', '/graphql/v1', {
            query: `mutation { deleteFrom${target.table}Collection(filter: { id: { eq: "${target.id}" } }, atMost: 1) { affectedCount } }`,
          }),
          `GraphQL change to ${target.table}`,
        );
      }
    };

    const tryEverything = async (
      who: Who,
      secrets: readonly string[],
      mayChangeShared: boolean,
      memberId: string | null,
    ) => {
      const member = memberId !== null;
      const before = fingerprint(plan, jess, !mayChangeShared, memberId);
      const editsBefore = sql(`select count(*) from public.edits where plan_id = ${quoted(plan)}`);
      const targets = mayChangeShared ? hers : [...hers, ...shared];

      // 1. Every table through the Data API.
      for (const table of everyTable()) {
        const all = await send(who, 'GET', `/rest/v1/${table}?select=*`);
        givesNothing(all, secrets, `${who.name}: GET ${table}`);
      }
      // Seen to work: Tom reads shared Rent this way; nobody else reads it.
      const rentRead = await send(who, 'GET', `/rest/v1/series?select=id,name&id=eq.${rent?.id}`);
      if (member) expect(rentRead.text, `${who.name} reads shared Rent`).toContain(rent?.id ?? '');
      else givesNothing(rentRead, [rent?.id ?? ''], `${who.name}: GET Rent`);
      for (const target of targets) {
        if (target.table === 'edits') continue;
        const one = `/rest/v1/${target.table}?id=eq.${target.id}`;
        givesNothing(
          await send(who, 'GET', `${one}&select=*`),
          secrets,
          `${who.name}: GET one of ${target.table}`,
        );
        givesNothing(
          await send(
            who,
            'PATCH',
            one,
            { name: 'Tom was here', deleted: true },
            { Prefer: 'return=representation' },
          ),
          secrets,
          `${who.name}: PATCH ${target.table}`,
        );
        givesNothing(
          await send(who, 'DELETE', one, undefined, { Prefer: 'return=representation' }),
          secrets,
          `${who.name}: DELETE ${target.table}`,
        );
        givesNothing(
          await send(
            who,
            'POST',
            `/rest/v1/${target.table}`,
            { id: target.id, plan_id: plan, name: 'Tom was here' },
            { Prefer: 'return=representation,resolution=merge-duplicates' },
          ),
          secrets,
          `${who.name}: POST over ${target.table}`,
        );
      }
      // The database's own parts aren't shown at all.
      for (const [schema, table] of [
        ['app', 'edit_records'],
        ['app', 'backup_emails'],
        ['auth', 'users'],
        ['auth', 'sessions'],
        ['realtime', 'messages'],
      ] as const) {
        const answer = await send(who, 'GET', `/rest/v1/${table}?select=*`, undefined, {
          'Accept-Profile': schema,
        });
        expect(answer.status, `${who.name}: ${schema}.${table} isn't shown`).toBeGreaterThanOrEqual(
          400,
        );
        givesNothing(answer, secrets, `${who.name}: ${schema}.${table}`);
      }

      // 2. Every table through GraphQL, switched on for this as it can be on
      // Supabase's own projects; Supabase's own event trigger lets everyone
      // use it. Then switched off, as the live database has it since step 4a
      // (D509), as the Database workflow does. One test at a time.
      await inGraphQLTurn(async () => {
        sql('create extension if not exists pg_graphql');
        await everyTableThroughGraphQL(who, secrets, member, targets);
        expect(sql('select app.keep_graphql_off()'), 'GraphQL is switched off').toBe(
          'switched-off',
        );
        await nothingThroughGraphQL(who, planSecrets, targets);
      });

      // 3. Every database step, with each of Jess's ids, and again with the
      // 3. Every database step, with each of Jess's ids, and again with the
      // shared plan where a step names a plan. Leaving the plan, deleting
      // one's own account and starting a plan of one's own act on the person
      // asking alone: they're tried with her ids only (and "delete" is never
      // typed), and step 3g's and 3h's own database checks cover them.
      const own = new Set([
        'leave_plan',
        'delete_my_account',
        'start_plan',
        'replace_plan',
        'remove_plan',
      ]);
      const kinds = new Map<string, Kept>();
      for (const target of targets) if (!kinds.has(target.table)) kinds.set(target.table, target);
      for (const step of stepsFor(who)) {
        for (const target of targets) {
          for (const withPlan of own.has(step.name) ? [null] : [null, plan]) {
            // With the shared plan, one of each kind of record is enough.
            if (withPlan !== null && kinds.get(target.table) !== target) continue;
            const answer = await send(
              who,
              'POST',
              `/rest/v1/rpc/${step.name}`,
              argsFor(step, target, withPlan, jessAddress),
            );
            givesNothing(
              answer,
              secrets,
              `${who.name}: ${step.name} with ${target.table} ${withPlan ? 'and the plan' : ''}`,
            );
          }
        }
        if (step.name === 'name_organisation' && who.token !== null) {
          expect(
            takeOrganisationAway(who),
            `${who.name} ${member ? "has a plan, so can't name" : 'can name'} an organisation`,
          ).toBe(!member);
        }
      }
      // Seen to work: Tom's own view of the plan has shared Rent, and nothing of hers.
      const changes = await send(who, 'POST', '/rest/v1/rpc/plan_changes', {
        plan,
        shared_after: 0,
        mine_after: 0,
      });
      if (member)
        expect(changes.text, `${who.name} brings the plan down`).toContain(rent?.id ?? '');
      givesNothing(changes, secrets, `${who.name}: plan_changes`);

      // 5. The get-back-in function with Jess's address, and Supabase's own
      // administrator routes.
      for (const code of ['000000', '123456']) {
        const answer = await send(who, 'POST', '/functions/v1/get-back-in', {
          email: jessAddress,
          code,
        });
        givesNothing(answer, [...secrets, jess], `${who.name}: get-back-in`);
        expect(answer.text).not.toContain('"in":true');
      }
      for (const path of ['/auth/v1/admin/users', `/auth/v1/admin/users/${jess}`]) {
        const answer = await send(who, 'GET', path);
        expect(answer.status, `${who.name}: ${path} is refused`).toBeGreaterThanOrEqual(400);
        givesNothing(answer, [...secrets, jessAddress], `${who.name}: ${path}`);
      }

      // Nothing of hers changed.
      expect(
        fingerprint(plan, jess, !mayChangeShared, memberId),
        `${who.name} changed nothing`,
      ).toBe(before);
      // The one thing added to the plan, if anything: their own note in
      // Activity about support seeing what they see (D617, D639), and only
      // from someone in the plan.
      expect(
        sql(`select count(*) from public.edits e where e.plan_id = ${quoted(plan)}
          and not (e.kind = 'support-access' and e.private_to is null
            and e.person_id = ${quoted(memberId ?? '00000000-0000-0000-0000-000000000000')}
            and e.summary - 'until' - 'ended' = '{}'::jsonb)`),
        `${who.name} added nothing else to the plan`,
      ).toBe(editsBefore);
    };

    // 4. Live updates: every channel, listening and sending, while Jess changes
    // a private record and a shared one on her phone. A channel that refuses
    // is taken away at once, as the phone would, or it keeps asking again.
    const tryListening = async (who: Who, secrets: readonly string[], member: boolean) => {
      const client = liveClient(who);
      const heard: string[] = [];
      const listen = (channel: RealtimeChannel, topic: string) =>
        channel.on('broadcast', { event: '*' }, (message) =>
          heard.push(`${topic} ${JSON.stringify(message)}`),
        );
      const ids = [...new Set(hers.filter((one) => one.table !== 'edits').map((one) => one.id))];
      const topics = [
        `plan:${plan}`,
        `plan:${plan}:${jess}`,
        `plan:${ids[0]}`,
        `plan:${plan}:${ids[1]}`,
      ];
      const channels: RealtimeChannel[] = [];
      for (const topic of topics) {
        const privately = listen(client.channel(topic, { config: { private: true } }), topic);
        const status = await join(privately);
        const allowed = member && topic === `plan:${plan}`;
        expect(status, `${who.name} ${allowed ? 'may' : "can't"} join private ${topic}`).toBe(
          allowed ? 'SUBSCRIBED' : 'CHANNEL_ERROR',
        );
        if (allowed) {
          channels.push(privately);
          continue;
        }
        await client.removeChannel(privately);
        // Anyone can listen on a public channel of any name; the server's
        // nudges only ever go to private ones.
        const openly = listen(client.channel(topic, { config: { private: false } }), topic);
        expect(await join(openly), `${who.name} listens openly on ${topic}`).toBe('SUBSCRIBED');
        channels.push(openly);
      }
      const tables = client
        .channel(`tables-${crypto.randomUUID()}`)
        .on('postgres_changes', { event: '*', schema: 'public' }, (message) =>
          heard.push(`postgres ${JSON.stringify(message)}`),
        );
      await join(tables);
      channels.push(tables);

      // Sending, on Jess's own channel and the plan's, as if from her phone.
      const jessClient = liveClient({ name: 'Jess', token: await tokenOn(page) });
      const jessHeard: string[] = [];
      for (const topic of [`plan:${plan}:${jess}`, `plan:${plan}`]) {
        const hers = jessClient
          .channel(topic, { config: { private: true } })
          .on('broadcast', { event: '*' }, (message) => jessHeard.push(JSON.stringify(message)));
        expect(await join(hers), `Jess joins ${topic}`).toBe('SUBSCRIBED');
      }
      for (const topic of [`plan:${plan}:${jess}`, `plan:${plan}`]) {
        const sending = client.channel(`${topic}`, { config: { private: true } });
        await sending.send({ type: 'broadcast', event: 'changed', payload: { from: who.name } });
      }

      // Jess changes her private payment, then the shared account, on her phone.
      const nudges = () =>
        sql(`select count(*) from realtime.messages where topic like ${quoted(`plan:${plan}%`)}`);
      const nudged = nudges();
      await addPayment(page, {
        name: 'Jess dentist',
        amount: '60',
        date: '2026-11-04',
        account: 'Jess savings',
      });
      await addPayment(page, { name: 'Window cleaner', amount: '12', date: '2026-11-03' });
      await allSentOn(page);
      await expect.poll(nudges, { message: 'the server nudged the phones' }).not.toBe(nudged);
      await page.waitForTimeout(3_000);
      // What anyone heard was only ever "something changed", on the plan's own channel.
      for (const message of heard) {
        expect(message, `${who.name} heard only the plan's own nudge`).toMatch(
          new RegExp(`^plan:${plan} `),
        );
        // Nothing but the nudge's own id, which Supabase's realtime.send adds to every message.
        const payload = JSON.parse(message.slice(message.indexOf(' ') + 1)).payload as {
          id?: string;
        };
        expect(
          Object.keys(payload).filter((key) => key !== 'id'),
          'which holds nothing',
        ).toEqual([]);
        expect(
          sql(`select count(*) from realtime.messages where id = ${quoted(payload.id ?? '')}
          and topic = ${quoted(`plan:${plan}`)} and payload = jsonb_build_object('id', id)`),
          'its id is the nudge itself',
        ).toBe('1');
        for (const secret of secrets) expect(message).not.toContain(secret);
      }
      if (member) expect(heard.length, `${who.name} heard the shared change`).toBeGreaterThan(0);
      else expect(heard, `${who.name} heard nothing`).toEqual([]);
      expect(
        jessHeard.filter((message) => message.includes(who.name)),
        `${who.name} couldn't send to Jess's phones`,
      ).toEqual([]);
      await client.removeAllChannels();
      await jessClient.removeAllChannels();
    };

    // The person trying: Tom; Alex, signed in on a phone of his own, in no
    // plan; someone who isn't signed in; or Tom once Jess has made him "Can
    // view only", on her phone's account.
    let alex: Awaited<ReturnType<typeof secondPhone>> | null = null;
    let who: Who;
    if (person === 'Tom') {
      who = { name: person, token: await tokenOn(tom.page) };
    } else if (person === 'Alex') {
      alex = await secondPhone(browser, info, 'light');
      await signIn(alex.page, newEmail('alex'));
      await expect(alex.page).toHaveURL(/\/setup\/$/);
      who = { name: person, token: await tokenOn(alex.page) };
    } else if (person === 'someone signed out') {
      who = { name: person, token: null };
    } else {
      const changed = await send(
        { name: 'Jess', token: await tokenOn(page) },
        'POST',
        '/rest/v1/rpc/change_role',
        {
          plan,
          person: await personOn(tom.page),
          role: 'viewer',
        },
      );
      expect(changed.status, changed.text).toBeLessThan(300);
      who = { name: person, token: await tokenOn(tom.page) };
    }
    const member = person === 'Tom' || person === 'Tom, who can view only';
    // Alex and someone signed out get nothing of the plan at all; "Can view only" changes nothing shared.
    await tryEverything(
      who,
      member ? privateSecrets : planSecrets,
      person === 'Tom',
      member ? await personOn(tom.page) : null,
    );
    await tryListening(who, member ? privateSecrets : planSecrets, member);

    await alex?.context.close();
    await tom.context.close();
  });
}

/**
 * Step 4a (D512, D514): a shared budget gives Tom's phone the paydays of the
 * person who added it, the dates only. Jess's pay, £2,147.63 on the 28th
 * into her own account, has its November payday moved to Wed 25 Nov and
 * December's amount changed with a note; her food month is on the joint
 * account she shares. Every way Tom could look gives the dates of her
 * paydays and nothing else of her pay: no amount, name, note, account or id.
 */
test("step 4a: Tom receives nothing of Jess's pay but its dates", async ({
  page,
  browser,
}, info) => {
  test.skip(
    info.project.name !== 'sign-in-360',
    'About the server, not the screen: run once, at 360px.',
  );
  test.setTimeout(600_000);
  await page.emulateMedia({ colorScheme: 'light' });
  await setUp(page, { ...JESS, pay: { ...JESS.pay, amount: '2147.63' } });
  await signUpFromMore(page, newEmail('jess'));
  // Her November payday (Sat 28 Nov, so Fri 27 Nov) moved to Wed 25 Nov.
  await goToComingUp(page);
  const november = await openRow(page, '2026-11-27', 'Jess pay');
  await november.getByLabel('Date', { exact: true }).fill('2026-11-25');
  await november.getByRole('button', { name: 'Save' }).click();
  await expect(november).toBeHidden();
  // December's (Mon 28 Dec, a bank holiday, so Thu 24 Dec) a new amount, with a note.
  const december = await openRow(page, '2026-12-24', 'Jess pay');
  await december.getByLabel('Amount').fill('2300.45');
  await december.getByLabel('Note').fill('Bonus month');
  await december.getByRole('button', { name: 'Save' }).click();
  await expect(december).toBeHidden();
  await share(page, 'Joint account', null);
  const tom = await newPhone(browser, info, 'light');
  await tomJoins(page, tom.page, await inviteLink(page), false);
  const food = await fillBudget(page, 'Food', '300', 'Joint account');
  await expect(food.getByTestId('your-paydays')).toHaveText(
    strings.budgetSheet.partnerWillSee('Tom'),
  );
  await saveBudget(food);
  await allSentOn(page);

  const plan = await planOf(page);
  const jess = await personOn(page);
  const mine = recordsIn(plan, jess);
  const pay = mine.find((one) => one.table === 'series' && one.name === 'Jess pay');
  expect(pay, "Jess's pay is private to her").toBeDefined();
  /** Everything of her pay but its dates: its amounts, name, note, account and every private id. */
  const secrets = [
    '214763',
    '2147.63',
    '230045',
    '2300.45',
    'Jess pay',
    'Bonus month',
    'Jess current account',
    ...mine.map((one) => one.id),
    ...privateEdits(plan, jess).map((one) => one.id),
  ];
  const who: Who = { name: 'Tom', token: await tokenOn(tom.page) };

  // 1. Every table through the Data API: her paydays, the dates only, and nothing else.
  for (const table of everyTable()) {
    givesNothing(
      await send(who, 'GET', `/rest/v1/${table}?select=*`),
      secrets,
      `Tom: GET ${table}`,
    );
  }
  const paydays = await send(who, 'GET', '/rest/v1/paydays?select=*&deleted=is.false');
  const rows = JSON.parse(paydays.text) as Record<string, unknown>[];
  expect(rows, 'Tom reads her paydays').toHaveLength(1);
  expect(Object.keys(rows[0] ?? {}).sort()).toEqual(
    [
      'changed_at',
      'deleted',
      'end_rule',
      'first_number',
      'holiday_rule',
      'id',
      'moved_from',
      'moved_to',
      'person',
      'plan_id',
      'schedule',
      'seq',
      'skipped',
      'start_date',
      'version',
    ].sort(),
  );
  expect(rows[0]).toMatchObject({
    person: jess,
    start_date: '2026-10-28',
    schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 28 } },
    end_rule: { kind: 'never' },
    holiday_rule: 'working-day-before',
    moved_from: ['2026-11-28'],
    moved_to: ['2026-11-25'],
    skipped: [],
  });

  // 2. Bringing the plan down: the same.
  const changes = await send(who, 'POST', '/rest/v1/rpc/plan_changes', {
    plan,
    shared_after: 0,
    mine_after: 0,
  });
  expect(changes.text, 'Tom brings her paydays down').toContain('"2026-11-25"');
  givesNothing(changes, secrets, 'Tom: plan_changes');

  // 3. Her pay's history, by its own id: nothing.
  givesNothing(
    await send(who, 'POST', '/rest/v1/rpc/payment_history', {
      plan,
      family: pay?.id,
      original_date: '2026-11-28',
    }),
    secrets,
    "Tom: Jess pay's history",
  );

  // 4. Every table through GraphQL, switched on, then off.
  await inGraphQLTurn(async () => {
    sql('create extension if not exists pg_graphql');
    const read = await send(who, 'POST', '/graphql/v1', {
      query:
        '{ paydaysCollection(first: 10) { edges { node { id person start_date holiday_rule first_number } } } }',
    });
    expect(read.text, 'Tom reads her paydays through GraphQL').toContain('2026-10-28');
    for (const table of everyTable()) {
      const columns = sql(`select string_agg(column_name, ' ' order by ordinal_position)
        from information_schema.columns where table_schema = 'public' and table_name = ${quoted(table)}
          and data_type <> 'ARRAY'`);
      givesNothing(
        await send(who, 'POST', '/graphql/v1', {
          query: `{ ${table}Collection(first: 1000) { edges { node { ${columns} } } } }`,
        }),
        secrets,
        `Tom: GraphQL ${table}`,
      );
    }
    expect(sql('select app.keep_graphql_off()')).toBe('switched-off');
  });

  // 5. Tom's phone keeps her paydays, and nothing else of her pay.
  await expect
    .poll(async () => (await everythingOnThePhone(tom.page)).includes('2026-11-25'), {
      timeout: 30_000,
    })
    .toBe(true);
  const onHisPhone = await everythingOnThePhone(tom.page);
  expect(
    secrets.filter((secret) => holds(onHisPhone, secret)),
    "Tom's phone keeps nothing of her pay but its dates",
  ).toEqual([]);
  await tom.context.close();
});

test("step 4e: nobody can send Jess a reminder, take her phone's push address, or read her reminder choices", async ({
  page,
  browser,
}, info) => {
  test.skip(
    info.project.name !== 'sign-in-360',
    'About the server, not the screen: run once, at 360px.',
  );
  test.setTimeout(300_000);
  await signingKeyReady();
  const service = await standInPushService();
  try {
    // Jess, with the evening reminder on and her phone getting it.
    const jessKeys = await phoneKeys();
    const jessAddress = service.address('jess-security');
    await givePushAddress(page.context(), jessAddress, jessKeys);
    await page.emulateMedia({ colorScheme: 'light' });
    await makeAPlan(page);
    // Rent tomorrow, so the real function has something to send her, at the end.
    await addPayment(page, { name: 'Rent', amount: '200', date: '2026-10-26' });
    await signUpFromMore(page, newEmail('jess'));
    await openMore(page);
    await page
      .getByTestId('reminders-card')
      .getByRole('link', { name: strings.reminders.more.link })
      .click();
    await page.getByRole('checkbox', { name: strings.reminders.evening, exact: true }).check();
    await expect(page.getByTestId('reminders-said')).toHaveText(strings.reminders.saved);
    const jess = await personOn(page);
    const session = sql(
      `select session_id from app.push_addresses where person_id = ${quoted(jess)}`,
    );
    expect(session).not.toBe('');
    const jessSecrets = [jessAddress, jessKeys.p256dh, jessKeys.auth, session];
    const before = sql(`select md5(string_agg(to_jsonb(r)::text, '|')) from (
      select to_jsonb(c) - 'looked_at' - 'looked_mark' as r from app.reminder_choices c
        where c.person_id = ${quoted(jess)}
      union all select to_jsonb(a) from app.push_addresses a where a.person_id = ${quoted(jess)}) r`);

    // Tom, signed in on his own phone, in no plan of hers.
    const tom = await secondPhone(browser, info, 'light');
    await makeAPlan(tom.page);
    await signUpFromMore(tom.page, newEmail('tom'));
    const tomWho: Who = { name: 'Tom', token: await tokenOn(tom.page) };
    const nobody: Who = { name: 'someone signed out', token: null };

    for (const who of [tomWho, nobody]) {
      // The server's own steps: none of them, for anyone but the reminders function.
      for (const [step, args] of [
        ['reminder_work', { tick: 'a guess', at_time: null, test_person: jess }],
        ['reminder_plan', { tick: 'a guess', person: jess, session }],
        [
          'claim_reminder',
          {
            tick: 'a guess',
            person: jess,
            kind: 'evening',
            for_day: '2026-10-26',
            hide_amounts: false,
          },
        ],
        [
          'unclaim_reminder',
          { tick: 'a guess', person: jess, kind: 'evening', for_day: '2026-10-26' },
        ],
        ['done_looking', { tick: 'a guess', person: jess, mark: '', known: [] }],
        ['forget_push_address', { tick: 'a guess', endpoint: jessAddress }],
        ['keep_signing_key', { tick: 'a guess', public_key: 'B', private_jwk: {} }],
        ['push_token', { tick: 'a guess', audience: 'https://fcm.googleapis.com' }],
        [
          'keep_push_token',
          { tick: 'a guess', audience: 'https://fcm.googleapis.com', token: 'x' },
        ],
      ] as const) {
        const answer = await send(who, 'POST', `/rest/v1/rpc/${step}`, args);
        expect(answer.status, `${who.name}: ${step}`).toBeGreaterThanOrEqual(400);
        givesNothing(answer, jessSecrets, `${who.name}: ${step}`);
      }
      // Her choices and push addresses can't be read straight, through the Data API or as its app part.
      for (const table of ['reminder_choices', 'push_addresses']) {
        for (const extra of [{}, { 'Accept-Profile': 'app' }]) {
          const answer = await send(who, 'GET', `/rest/v1/${table}?select=*`, undefined, extra);
          expect(answer.status, `${who.name}: GET ${table}`).toBeGreaterThanOrEqual(400);
          givesNothing(answer, jessSecrets, `${who.name}: GET ${table}`);
        }
      }
      // Starting the reminders function without the database's tick does nothing.
      for (const tick of [null, 'a guess']) {
        const started = await fetch(`${LOCAL_SUPABASE.url}/functions/v1/reminders`, {
          method: 'POST',
          headers: {
            ...(who.token === null ? {} : { Authorization: `Bearer ${who.token}` }),
            'x-prepenny-wait': 'yes',
            'x-prepenny-test-now': '2026-10-25T19:00:00Z',
            ...(tick === null ? {} : { 'x-prepenny-tick': tick }),
          },
        });
        expect(started.status, `${who.name}: the reminders function`).toBe(403);
      }
    }

    // Signed out: no reminders to read or change.
    for (const step of [
      'my_reminders',
      'choose_reminders',
      'add_push_address',
      'remove_push_address',
    ]) {
      const answer = await send(nobody, 'POST', `/rest/v1/rpc/${step}`, {});
      expect(answer.status, `someone signed out: ${step}`).toBeGreaterThanOrEqual(400);
    }

    // Tom reads only his own choices, and can't take her phone's address for his.
    const his = await send(tomWho, 'POST', '/rest/v1/rpc/my_reminders', {});
    expect(his.status).toBe(200);
    expect(JSON.parse(his.text)).toMatchObject({ evening: false, this_phone: null });
    givesNothing(his, jessSecrets, 'Tom: my_reminders');
    const taken = await send(tomWho, 'POST', '/rest/v1/rpc/add_push_address', {
      endpoint: jessAddress,
      p256dh: jessKeys.p256dh,
      auth_secret: jessKeys.auth,
    });
    expect(taken.status).toBeGreaterThanOrEqual(400);
    expect(taken.text).toContain('in-use');
    // His own choices change only his.
    const chosen = await send(tomWho, 'POST', '/rest/v1/rpc/choose_reminders', {
      payday: true,
      evening: true,
      shortfall: true,
      weekly: true,
      hide_amounts: true,
    });
    expect(chosen.status).toBe(200);
    givesNothing(chosen, jessSecrets, 'Tom: choose_reminders');
    await send(tomWho, 'POST', '/rest/v1/rpc/remove_push_address', {});

    // Nothing of Jess's reminders changed, and nothing reached her phone.
    expect(
      sql(`select md5(string_agg(to_jsonb(r)::text, '|')) from (
        select to_jsonb(c) - 'looked_at' - 'looked_mark' as r from app.reminder_choices c
          where c.person_id = ${quoted(jess)}
        union all select to_jsonb(a) from app.push_addresses a where a.person_id = ${quoted(jess)}) r`),
    ).toBe(before);
    expect(service.arrived).toEqual([]);
    // And so that check can fail: with the database's own tick, at 7pm, her
    // evening reminder does reach her phone.
    const started = await startReminders(jess, '2026-10-25T19:00:00Z');
    expect(started.status).toBe(200);
    expect(service.arrived).toHaveLength(1);
    expect(service.arrived[0]?.path).toBe(new URL(jessAddress).pathname);
    await tom.context.close();
  } finally {
    await service.close();
  }
});

test("step 4f: a partner's notifications never name anything private to the other, can't be sent to anyone else's phone, and stop at once when turned off or on leaving", async ({
  page,
  browser,
}, info) => {
  test.skip(
    info.project.name !== 'sign-in-360',
    'About the server, not the screen: run once, at 360px.',
  );
  test.setTimeout(420_000);
  await signingKeyReady();
  const service = await standInPushService();
  const r = strings.reminders;
  const g = strings.together;
  // The test's day: tomorrow, from 10am UK time (e2e/partner-times.ts).
  const { uk, placeChanges } = testTimes();
  const at = (minutes: number) => uk(1, 10, minutes);
  const run = async (person: string, moment: Date) => {
    const started = await startReminders(person, moment.toISOString());
    expect(started.status).toBe(200);
    expect(((await started.json()) as { problems: number }).problems).toBe(0);
  };
  const turnOn = async (phone: Page, partner: string, on = true) => {
    await openMore(phone);
    await phone.getByTestId('reminders-card').getByRole('link', { name: r.more.link }).click();
    const tick = phone.getByRole('checkbox', { name: r.partner(partner), exact: true });
    if (on) await tick.check();
    else await tick.uncheck();
    await expect(phone.getByTestId('reminders-said')).toHaveText(r.saved);
  };
  try {
    const jessKeys = await phoneKeys();
    const jessAddress = service.address('jess-4f-security');
    await givePushAddress(page.context(), jessAddress, jessKeys);
    const tom = await jessAndTom(page, browser, info, 'light');
    const tomKeys = await phoneKeys();
    const tomAddress = service.address('tom-4f-security');
    await givePushAddress(tom.context, tomAddress, tomKeys);
    await tom.page.reload();
    await expect(tom.page.getByTestId('balance')).toBeVisible();
    const jess = await personOn(page);
    const tomPerson = await personOn(tom.page);
    const toTom = async () =>
      (await wordsFor(service, tomAddress, tomKeys)).map((one) =>
        one.body.replaceAll('\u00a0', ' '),
      );
    await turnOn(page, 'Tom');
    await turnOn(tom.page, 'Jess');
    const from = serverNow();

    // Nobody can make one go to someone else's phone: the function's steps
    // are refused to Tom and to someone signed out, whatever they send.
    const session = sql(
      `select session_id from app.push_addresses where person_id = ${quoted(jess)}`,
    );
    const plan = await planOf(page);
    const jessSecrets = [jessAddress, jessKeys.p256dh, jessKeys.auth, session];
    const tomWho: Who = { name: 'Tom', token: await tokenOn(tom.page) };
    const nobody: Who = { name: 'someone signed out', token: null };
    const moment = '2026-11-25T10:00:00.000000Z';
    for (const who of [tomWho, nobody]) {
      for (const [step, args] of [
        ['partner_activity', { tick: 'a guess', person: jess, session }],
        [
          'claim_partner_changes',
          {
            tick: 'a guess',
            person: jess,
            plan,
            since: '2026-11-24T10:00:00.000000Z',
            through: moment,
            hide_amounts: false,
            mark: 'x',
          },
        ],
        [
          'unclaim_partner_changes',
          { tick: 'a guess', person: jess, plan, since: moment, through: moment },
        ],
        ['partner_seen', { tick: 'a guess', person: jess, plan, since: moment, through: moment }],
      ] as const) {
        const answer = await send(who, 'POST', `/rest/v1/rpc/${step}`, args);
        expect(answer.status, `${who.name}: ${step}`).toBeGreaterThanOrEqual(400);
        givesNothing(answer, jessSecrets, `${who.name}: ${step}`);
      }
      const started = await fetch(`${LOCAL_SUPABASE.url}/functions/v1/reminders`, {
        method: 'POST',
        headers: {
          ...(who.token === null ? {} : { Authorization: `Bearer ${who.token}` }),
          'x-prepenny-wait': 'yes',
          'x-prepenny-tick': 'a guess',
          'x-prepenny-test-person': jess,
        },
      });
      expect(started.status, `${who.name}: the reminders function`).toBe(403);
    }
    // Tom's choices are his own, and her phone's address can't be his.
    const before = sql(
      `select concat_ws(',', partner, told_to, told_plan) from app.reminder_choices where person_id = ${quoted(jess)}`,
    );
    const chosen = await send(tomWho, 'POST', '/rest/v1/rpc/choose_reminders', {
      payday: false,
      evening: false,
      shortfall: false,
      weekly: false,
      hide_amounts: false,
      partner: true,
    });
    expect(chosen.status).toBe(200);
    givesNothing(chosen, jessSecrets, 'Tom: choose_reminders');
    const taken = await send(tomWho, 'POST', '/rest/v1/rpc/add_push_address', {
      endpoint: jessAddress,
      p256dh: jessKeys.p256dh,
      auth_secret: jessKeys.auth,
    });
    expect(taken.text).toContain('in-use');
    expect(
      sql(
        `select concat_ws(',', partner, told_to, told_plan) from app.reminder_choices where person_id = ${quoted(jess)}`,
      ),
    ).toBe(before);
    expect(service.arrived).toEqual([]);

    // Private, then shared: "Surprise for Tom" on Jess's own account while
    // it's hers alone. Nothing of it goes to Tom, then or once it's shared.
    await addAccount(page, 'Jess own', '100');
    await addPayment(page, {
      name: 'Surprise for Tom',
      amount: '43.21',
      date: '2026-11-14',
      account: 'Jess own',
    });
    await onTheServer(jess, 'Surprise for Tom');
    placeChanges(jess, from, at(0));
    await run(tomPerson, at(3));
    expect(await toTom()).toEqual([]);
    await allSentOn(page);
    await shareAccount(page, 'Jess own');
    placeChanges(jess, from, at(10));
    await run(tomPerson, at(13));
    expect(await toTom()).toEqual(['Jess shared Jess own.']);
    // And so the checks of nothing can fail: a shared change reaches his phone.
    expect(service.arrived).toHaveLength(1);

    // Shared, then private: "Holiday fund" added while Jess own is shared,
    // then made private again before the notification is due.
    await addPayment(page, {
      name: 'Holiday fund',
      amount: '77.77',
      date: '2026-11-15',
      account: 'Jess own',
    });
    await onTheServer(jess, 'Holiday fund');
    placeChanges(jess, from, at(20));
    await allSentOn(page);
    await page.goto('/app/share/accounts/');
    await page.getByRole('button', { name: g.makePrivate('Jess own') }).click();
    await page
      .getByRole('dialog', { name: g.privateTitle('Jess own') })
      .getByRole('button', { name: g.privateYes })
      .click();
    await expect(page.getByTestId('share-said')).toHaveText(g.privateDone('Jess own'), {
      timeout: 20_000,
    });
    placeChanges(jess, from, at(21));
    await run(tomPerson, at(24));
    expect((await toTom()).at(-1)).toBe(
      'Jess made a shared account private, so you no longer see it.',
    );

    // Turned off: nothing about a change after it.
    await turnOn(tom.page, 'Jess', false);
    await addPayment(page, {
      name: 'Window cleaner',
      amount: '12',
      date: '2026-11-16',
      account: 'Current account',
    });
    await onTheServer(jess, 'Window cleaner');
    placeChanges(jess, from, at(30));
    await run(tomPerson, at(33));
    expect(await toTom()).toHaveLength(2);

    // On again, then Jess makes a change and Tom leaves before it's sent: nothing.
    await turnOn(tom.page, 'Jess');
    await addPayment(page, {
      name: 'Plumber',
      amount: '80',
      date: '2026-11-17',
      account: 'Current account',
    });
    await onTheServer(jess, 'Plumber');
    placeChanges(jess, from, at(40));
    await openShare(tom.page);
    await tom.page.getByTestId('leave').getByRole('link', { name: g.leave.link }).click();
    await radio(tom.page, g.leave.copyNo).check();
    await tom.page.getByRole('button', { name: g.leave.leave }).click();
    await tom.page
      .getByRole('dialog', { name: g.leave.confirmTitle })
      .getByRole('button', { name: g.leave.confirmYes })
      .click();
    await expect(tom.page).toHaveURL(/\/app\/$/, { timeout: 30_000 });
    await run(tomPerson, at(43));
    expect(await toTom()).toHaveLength(2);

    // Nothing Tom was ever sent names anything private to Jess.
    for (const words of await toTom()) {
      expect(words).not.toMatch(/Surprise|Holiday|43\.21|77\.77|Plumber|Window/);
    }
    // And what reached his push service was sealed: none of it in the clear.
    for (const one of service.arrived) {
      expect(Buffer.from(one.body).toString('latin1')).not.toMatch(/Jess|shared|private/);
    }
    await tom.context.close();
  } finally {
    await service.close();
  }
});

test("step 4l: nothing private reaches the other person when From Jess becomes one move, nor when a phone's own plan is brought in", async ({
  page,
  browser,
}, info) => {
  test.skip(
    info.project.name !== 'sign-in-360',
    'About the server, not the screen: run once, at 360px.',
  );
  test.setTimeout(600_000);
  await page.emulateMedia({ colorScheme: 'light' });
  const tom = await jessAndTom(page, browser, info, 'light');
  const plan = await planOf(page);
  const jess = await personOn(page);
  const tomId = await personOn(tom.page);

  // Item 52 (D654). Jess's own account, and money from it into the shared
  // one, kept as hers: "From Jess" on Tom's phone. While it's private she
  // gives it a note, then another. Her ISA, with a gift, stays private.
  await addAccount(page, 'Jess savings', '1000');
  await addPayment(page, {
    kind: 'Between accounts',
    name: 'Bills money',
    amount: '600',
    date: '2026-10-30',
    account: 'Jess savings',
    to: 'Current account',
    often: 'Every month, or every few months',
  });
  for (const note of ['Note while private', 'Bills note']) {
    await goToComingUp(page);
    await page.getByRole('button', { name: 'Switch account' }).click();
    await page
      .getByRole('dialog', { name: 'Switch account' })
      .getByRole('button', { name: /^Jess savings/ })
      .click();
    await page
      .getByRole('button', { name: /^Bills money / })
      .first()
      .click();
    const sheet = page.getByRole('dialog', { name: 'Bills money' });
    await sheet.getByLabel('Note').fill(note);
    await radio(sheet, 'This and all later ones').check();
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toBeHidden();
  }
  await addAccount(page, 'Jess ISA', '500');
  await addPayment(page, {
    name: 'Gift for Tom',
    amount: '77.77',
    date: '2026-11-03',
    account: 'Jess ISA',
  });
  await allSentOn(page);
  await shareAccount(page, 'Jess savings');
  await allSentOn(page);

  const jessSecrets = [
    'Note while private',
    'Gift for Tom',
    'Jess ISA',
    '7777',
    ...recordsIn(plan, jess).map((one) => one.id),
    ...privateEdits(plan, jess).map((one) => one.id),
  ];
  const asTom: Who = { name: 'Tom', token: await tokenOn(tom.page) };
  // Each kind of request is first seen to work: Tom reads the move now.
  const changes = await send(asTom, 'POST', '/rest/v1/rpc/plan_changes', {
    plan,
    shared_after: 0,
    mine_after: 0,
  });
  expect(changes.text, 'Tom brings the move down').toContain('Bills money');
  expect(changes.text, 'with the note it has now').toContain('Bills note');
  givesNothing(changes, jessSecrets, 'Tom: plan_changes');
  for (const table of everyTable()) {
    givesNothing(
      await send(asTom, 'GET', `/rest/v1/${table}?select=*`),
      jessSecrets,
      `Tom: GET ${table}`,
    );
  }
  const activity = await send(asTom, 'POST', '/rest/v1/rpc/plan_activity', { plan });
  expect(activity.text, "Tom's Activity says Jess shared it").toContain('share-accounts');
  givesNothing(activity, jessSecrets, 'Tom: plan_activity');
  // Nor, in any change from before she shared it, even her half's id (D664):
  // the change that made "From Jess" made her half too, while it was hers alone.
  const half = sql(
    `select id from public.series where name = 'Bills money' and plan_id = ${quoted(plan)}`,
  );
  const earlier = (
    JSON.parse(activity.text) as {
      edits: { kind: string; records: { id: string }[] }[];
    }
  ).edits.filter((edit) => edit.kind !== 'share-accounts');
  expect(
    earlier
      .filter((edit) => edit.records.some((record) => record.id === half))
      .map((edit) => edit.kind),
    "Tom's Activity names her half in no change from before she shared it",
  ).toEqual([]);
  const families = sql(`select string_agg(distinct family_id::text, ',') from public.series
    where plan_id = ${quoted(plan)} and private_to is null`).split(',');
  for (const family of families) {
    givesNothing(
      await send(asTom, 'POST', '/rest/v1/rpc/payment_history', {
        plan,
        family,
        original_date: '2026-10-30',
      }),
      jessSecrets,
      `Tom: payment_history of ${family}`,
    );
  }
  await expect
    .poll(async () => (await everythingOnThePhone(tom.page)).includes('Bills note'), {
      timeout: 30_000,
    })
    .toBe(true);
  const onTomsPhone = await everythingOnThePhone(tom.page);
  expect(
    jessSecrets.filter((secret) => holds(onTomsPhone, secret)),
    "Tom's phone keeps nothing private to Jess",
  ).toEqual([]);

  // Item 57 (D656). Tom signs in on a phone with a plan of its own, and
  // brings it in: it's his alone.
  const phone = await secondPhone(browser, info, 'light');
  await planOnPhone(phone.page, 'Tom cash', 'Secret gift');
  await signIn(phone.page, sql(`select email from auth.users where id = ${quoted(tomId)}`));
  await bringItIn(phone.page);
  await expect
    .poll(() =>
      sql(
        `select count(*) from public.accounts where name = 'Tom cash' and plan_id = ${quoted(plan)}`,
      ),
    )
    .toBe('1');
  const tomSecrets = [
    'Tom cash',
    'Secret gift',
    '4321',
    ...recordsIn(plan, tomId).map((one) => one.id),
    ...privateEdits(plan, tomId).map((one) => one.id),
  ];
  const asJess: Who = { name: 'Jess', token: await tokenOn(page) };
  givesNothing(
    await send(asJess, 'POST', '/rest/v1/rpc/plan_changes', {
      plan,
      shared_after: 0,
      mine_after: 0,
    }),
    tomSecrets,
    'Jess: plan_changes',
  );
  for (const table of everyTable()) {
    givesNothing(
      await send(asJess, 'GET', `/rest/v1/${table}?select=*`),
      tomSecrets,
      `Jess: GET ${table}`,
    );
  }
  givesNothing(
    await send(asJess, 'POST', '/rest/v1/rpc/plan_activity', { plan }),
    tomSecrets,
    'Jess: plan_activity',
  );
  const gift = sql(
    `select family_id from public.series where name = 'Secret gift' and plan_id = ${quoted(plan)}`,
  );
  const history = await send(asJess, 'POST', '/rest/v1/rpc/payment_history', {
    plan,
    family: gift,
    original_date: '2026-11-05',
  });
  expect(
    history.status,
    "Jess can't even ask for the history of Tom's own payment",
  ).toBeGreaterThanOrEqual(400);
  givesNothing(history, tomSecrets, "Jess: payment_history of Tom's own payment");
  await page.goto('/app/');
  await page.waitForTimeout(3_000);
  const onJessPhone = await everythingOnThePhone(page);
  expect(
    tomSecrets.filter((secret) => holds(onJessPhone, secret)),
    "Jess's phone keeps nothing Tom brought in",
  ).toEqual([]);

  // Nobody can bring a record naming something of the other person's in:
  // Tom's try with Jess's ISA changes nothing of hers.
  const before = fingerprint(plan, jess, false);
  const isa = sql(
    `select id from public.accounts where name = 'Jess ISA' and plan_id = ${quoted(plan)}`,
  );
  const sneaky = crypto.randomUUID();
  const tried = await send(asTom, 'POST', '/rest/v1/rpc/bring_phone_plan', {
    target: plan,
    phone_plan: crypto.randomUUID(),
    nation: 'england-and-wales',
    phone_nation: 'england-and-wales',
    edit: crypto.randomUUID(),
    made_at: '2026-10-25T10:00:00Z',
    parts: [
      {
        edit: crypto.randomUUID(),
        writes: [
          {
            table: 'series',
            id: sneaky,
            version: null,
            row: {
              account_id: isa,
              name: 'Sneaky',
              direction: 'out',
              type: 'other',
              amount: 100,
              start_date: '2026-11-01',
              schedule: { kind: 'once' },
              end_rule: { kind: 'never' },
              holiday_rule: 'keep',
              family_id: sneaky,
              family_created_at: '2026-10-25T10:00:00Z',
              is_estimate: false,
            },
          },
        ],
      },
    ],
  });
  expect(tried.status, "Tom's record on Jess's ISA is refused").toBeGreaterThanOrEqual(400);
  givesNothing(tried, jessSecrets, 'Tom: bring_phone_plan with her ISA');
  expect(fingerprint(plan, jess, false), 'and nothing of hers changed').toBe(before);
  expect(sql(`select count(*) from public.series where id = ${quoted(sneaky)}`)).toBe('0');
  await phone.context.close();
  await tom.context.close();
});

test("step 4m: Tom can't put anything on Jess's private card or change its limit, and his card reminder never names it", async ({
  page,
  browser,
  context,
}, info) => {
  test.skip(
    info.project.name !== 'sign-in-360',
    'About the server, not the screen: run once, at 360px.',
  );
  test.setTimeout(420_000);
  await signingKeyReady();
  const service = await standInPushService();
  try {
    const jessKeys = await phoneKeys();
    const jessAddress = service.address('jess-4m');
    await givePushAddress(context, jessAddress, jessKeys);
    const tom = await jessAndTom(page, browser, info, 'light');
    const tomKeys = await phoneKeys();
    const tomAddress = service.address('tom-4m');
    await givePushAddress(tom.context, tomAddress, tomKeys);
    await tom.page.reload();

    // Jess's own card, private to her: £640.00 owed, a £1,750.00 limit, the statement on the 15th.
    await page.goto('/app/debts/');
    await page.getByRole('button', { name: 'Add a debt' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add a debt' });
    await sheet.getByLabel('Name', { exact: true }).fill('Jess secret card');
    await sheet.getByRole('radio', { name: 'Card with a limit', exact: true }).check();
    await sheet.getByLabel('What you owe now', { exact: true }).fill('640');
    await sheet.getByLabel(strings.setup.debts.statementDay, { exact: true }).fill('15');
    await sheet.getByLabel(strings.debtSheet.limit, { exact: true }).fill('1750');
    await sheet.getByRole('checkbox', { name: "I don't have payments planned for it yet" }).check();
    await sheet.getByRole('button', { name: 'Add this debt' }).click();
    await expect(sheet).toBeHidden();
    await allSentOn(page);
    const plan = await planOf(page);
    const jess = await personOn(page);
    const card = sql(`select id from public.debts where plan_id = ${quoted(plan)}
      and name = 'Jess secret card' and private_to = ${quoted(jess)} and card_limit = 175000`);
    expect(card, 'her card is saved, private, with its limit').toMatch(/^[0-9a-f-]{36}$/);
    const shared = sql(`select id from public.accounts where plan_id = ${quoted(plan)}
      and private_to is null and not deleted limit 1`);
    const secrets = [card, 'Jess secret card', '175000', '£1,750.00'];
    const before = fingerprint(plan, jess, false);
    const tomWho: Who = { name: 'Tom', token: await tokenOn(tom.page) };

    // Tom tries to put a budget of his on her card, and to change her card's limit.
    const tries: [string, unknown][] = [
      [
        'a shared budget on her card',
        {
          table: 'budgets',
          id: crypto.randomUUID(),
          version: null,
          row: {
            account_id: shared,
            name: 'Tom was here',
            amount: 1000,
            every: 'month',
            leaves: 'pay-later',
            starts_on: '2026-11-01',
            bill_day: 20,
            made_at: new Date().toISOString(),
            card_id: card,
          },
        },
      ],
      [
        'her card with a new limit',
        { table: 'debts', id: card, version: 1, row: { card_limit: 1 } },
      ],
    ];
    for (const [what, write] of tries) {
      const answer = await send(tomWho, 'POST', '/rest/v1/rpc/save_edit', {
        plan,
        edit: crypto.randomUUID(),
        made_at: new Date().toISOString(),
        kind: 'edit',
        writes: [write],
      });
      expect(answer.status, `Tom: ${what} is refused`).toBeGreaterThanOrEqual(400);
      givesNothing(answer, secrets.slice(1), `Tom: ${what}`);
    }
    // Nor straight through the Data API.
    for (const [method, path, body] of [
      ['GET', `/rest/v1/debts?select=*&card_limit=not.is.null`, undefined],
      ['GET', `/rest/v1/budgets?select=*&card_id=eq.${card}`, undefined],
      ['PATCH', `/rest/v1/debts?id=eq.${card}`, { card_limit: 1 }],
    ] as const) {
      const answer = await send(tomWho, method, path, body, { Prefer: 'return=representation' });
      givesNothing(answer, secrets, `Tom: ${method} ${path.split('?')[0]}`);
    }
    expect(fingerprint(plan, jess, false), "Nothing of Jess's changed").toBe(before);
    expect(await everythingOnThePhone(tom.page)).not.toContain('Jess secret card');

    // Both turn on the card reminder. At 9am on Thu 12 Nov, 3 days before
    // her card's statement, Tom is sent nothing about it; Jess is, so the
    // check can fail.
    for (const phonePage of [page, tom.page]) {
      await openMore(phonePage);
      await phonePage
        .getByTestId('reminders-card')
        .getByRole('link', { name: strings.reminders.more.link })
        .click();
      await phonePage.getByRole('checkbox', { name: strings.reminders.card, exact: true }).check();
      await expect(phonePage.getByTestId('reminders-said')).toHaveText(strings.reminders.saved);
    }
    const tomPerson = await personOn(tom.page);
    for (const who of [tomPerson, jess]) {
      const started = await startReminders(who, '2026-11-12T09:00:00Z');
      expect(started.status).toBe(200);
    }
    expect(await wordsFor(service, tomAddress, tomKeys)).toEqual([]);
    expect(
      (await wordsFor(service, jessAddress, jessKeys)).map((one) => one.body.replaceAll(' ', ' ')),
    ).toEqual(['Jess secret card statement on Sun 15 Nov. £640.00 of £1,750.00 used.']);
    for (const arrived of service.arrived) {
      for (const secret of secrets) {
        expect(Buffer.from(arrived.body).toString('latin1')).not.toContain(secret);
      }
    }
    await tom.context.close();
  } finally {
    await service.close();
  }
});

test("step 4n: nothing of Jess's own spending money taken off reaches Tom, and \"Can view only\" can't take any off what's shared", async ({
  page,
  browser,
}, info) => {
  test.skip(
    info.project.name !== 'sign-in-360',
    'About the server, not the screen: run once, at 360px.',
  );
  test.setTimeout(420_000);
  const tom = await jessAndTom(page, browser, info, 'light');
  // Her own account, which she doesn't share, with spending money of her
  // own; and spending money in the shared account.
  await addAccount(page, 'Jess own', '300');
  await addPayment(page, {
    name: 'Jess secret spending',
    amount: '45.67',
    date: '2026-10-25',
    often: 'Every week, or every few weeks',
    type: 'Spending money',
    account: 'Jess own',
  });
  await addPayment(page, {
    name: 'Spending money',
    amount: '54',
    date: '2026-10-25',
    often: 'Every week, or every few weeks',
    type: 'Spending money',
    account: 'Current account',
  });
  await allSentOn(page);

  // Her own bank shows £20.00 less, and she takes it off her own spending money.
  await page.goto('/app/');
  await page.getByRole('button', { name: 'Update balance', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Update balance' });
  await radio(sheet, 'Jess own').check();
  await sheet.getByLabel('Type what your bank shows now').fill('280');
  await sheet.getByRole('button', { name: 'Next' }).click();
  await sheet.getByRole('button', { name: 'Next' }).click();
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet.getByTestId('bank-shows')).toContainText('£20.00 less');
  await sheet.getByRole('radio', { name: strings.updateBalance.takeOffYes }).check();
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toBeHidden();
  await allSentOn(page);

  const plan = await planOf(page);
  const jess = await personOn(page);
  const secretSeries = sql(`select id from public.series where plan_id = ${quoted(plan)}
    and name = 'Jess secret spending' and private_to = ${quoted(jess)}`);
  const secretChange = sql(`select id from public.payment_changes where plan_id = ${quoted(plan)}
    and series_id = ${quoted(secretSeries)} and amount = 2567 and private_to = ${quoted(jess)}`);
  const secretEdit = sql(`select id from public.edits where plan_id = ${quoted(plan)}
    and kind = 'take-off-spending-money' and private_to = ${quoted(jess)}`);
  for (const id of [secretSeries, secretChange, secretEdit]) {
    expect(id, 'taken off, saved and private to her').toMatch(/^[0-9a-f-]{36}$/);
  }
  const sharedSeries = sql(`select id from public.series where plan_id = ${quoted(plan)}
    and name = 'Spending money' and private_to is null`);
  const secrets = [secretSeries, secretChange, secretEdit, 'Jess secret spending', '2567', '4567'];
  const tomWho: Who = { name: 'Tom', token: await tokenOn(tom.page) };

  // Every way Tom reads the plan works, and gives nothing of hers.
  for (const [method, path, body] of [
    ['GET', '/rest/v1/payment_changes?select=*', undefined],
    ['GET', '/rest/v1/series?select=*', undefined],
    ['GET', '/rest/v1/edits?select=*', undefined],
    ['POST', '/rest/v1/rpc/plan_changes', { plan, shared_after: 0, mine_after: 0 }],
    ['POST', '/rest/v1/rpc/plan_activity', { plan }],
  ] as const) {
    const answer = await send(tomWho, method, path, body);
    expect(answer.status, `Tom: ${method} ${path} works`).toBeLessThan(300);
    givesNothing(answer, secrets, `Tom: ${method} ${path}`);
  }
  const brought = await send(tomWho, 'POST', '/rest/v1/rpc/plan_changes', {
    plan,
    shared_after: 0,
    mine_after: 0,
  });
  expect(brought.text, 'so the check reads something: the shared spending money').toContain(
    sharedSeries,
  );
  expect(await everythingOnThePhone(tom.page)).not.toContain('Jess secret spending');
  expect(await everythingOnThePhone(tom.page)).not.toContain(secretChange);

  // Nor can he take anything off hers.
  const takeOff = (seriesId: string, amount: number) =>
    send(tomWho, 'POST', '/rest/v1/rpc/save_edit', {
      plan,
      edit: crypto.randomUUID(),
      made_at: new Date().toISOString(),
      kind: 'take-off-spending-money',
      writes: [
        {
          table: 'payment_changes',
          id: crypto.randomUUID(),
          version: null,
          row: {
            series_id: seriesId,
            original_date: '2026-11-01',
            payment_number: 1,
            amount,
            list_order: 0,
          },
        },
      ],
    });
  const onHers = await takeOff(secretSeries, 1);
  expect(onHers.status, "Tom: taking off Jess's own is refused").toBeGreaterThanOrEqual(400);
  givesNothing(onHers, secrets, "Tom: taking off Jess's own");

  // Once he can view only, the server refuses taking any off the shared spending money.
  await openShare(page);
  await page.getByRole('button', { name: strings.together.changeRole('Tom') }).click();
  const role = page.getByRole('dialog', { name: strings.together.roleTitle('Tom') });
  await radio(role, strings.share.canView).check();
  await role.getByRole('button', { name: strings.together.saveRole }).click();
  await expect(page.getByTestId('role-said')).toHaveText(strings.together.roleSavedView('Tom'), {
    timeout: 20_000,
  });
  const onShared = await takeOff(sharedSeries, 1);
  expect(onShared.status, 'Tom, viewing only: refused').toBeGreaterThanOrEqual(400);
  // Refused by the privacy rules themselves, as any new shared record from "Can view only" (D292).
  expect(onShared.text).toContain('42501');
  expect(
    sql(`select count(*) from public.payment_changes where series_id = ${quoted(sharedSeries)}`),
    'and nothing is saved',
  ).toBe('0');
  await tom.context.close();
});

/**
 * Steps 4i to 4k (step 4q): Contact us and Something looks wrong with their
 * pictures and plan copies, "Let support see my plan", the support
 * dashboard's steps and actions, and the status function. Jess writes to
 * support three ways: Contact us, and Something looks wrong with a
 * screenshot and with a copy of her plan, whose words, picture and file
 * name her private account and payment. Then Tom, Alex (in no plan),
 * someone signed out, Jess herself and Tom once he can view only try every
 * support step with her real ids and address, every part of the database
 * that keeps support's records, the status function and its own steps.
 * Only support's own account, with two-step sign-in passed, reads her
 * messages; support sees her plan only while she lets it, exactly as she
 * sees it, and never Tom's private records; no one else can act on her
 * account; and the status function says only whether four parts work.
 */
test("steps 4i to 4k: nobody but support reads Jess's messages and files, support sees her plan only while she lets it, nobody else acts on her account, and the status function names nobody", async ({
  page,
  browser,
}, info) => {
  test.skip(
    info.project.name !== 'sign-in-360',
    'About the server, not the screen: run once, at 360px.',
  );
  test.setTimeout(600_000);
  const s = strings.support;
  const tom = await jessAndTom(page, browser, info, 'light');
  // Jess's own private account, with a payment only she sees.
  await addAccount(page, 'Jess savings', '400');
  await addPayment(page, {
    name: 'Jess surprise trip',
    amount: '43.21',
    date: '2026-11-04',
    account: 'Jess savings',
  });
  // And Tom's own private account, which support never sees through Jess.
  await addAccount(tom.page, 'Tom racing fund', '250');
  await allSentOn(page);
  await allSentOn(tom.page);
  const plan = await planOf(page);
  const jess = await personOn(page);
  const tomId = await personOn(tom.page);
  const jessAddress = sql(`select email from auth.users where id = ${quoted(jess)}`);
  const jessWho: Who = { name: 'Jess', token: await tokenOn(page) };

  // Contact us, signed in.
  await page.goto('/app/contact/');
  await page.getByRole('main').getByLabel(s.contact.wordsLabel).fill('Jess contact words 4q');
  await page.getByRole('main').getByRole('button', { name: s.send, exact: true }).click();
  await expect(page.getByRole('main').getByTestId('support-sent')).toBeVisible();
  // Something looks wrong, on Home, with a screenshot of it.
  await page.goto('/app/');
  await expect(page.getByTestId('balance')).toBeVisible();
  const picture = await jpegWithDetails(page);
  await page.getByRole('button', { name: s.somethingWrong, exact: true }).click();
  const wrong = page.locator('dialog[open]');
  await wrong.getByLabel(s.problem.wordsLabel).fill('Jess picture words 4q');
  await wrong.getByRole('radio', { name: s.problem.picture }).check();
  const chooser = page.waitForEvent('filechooser');
  await wrong.getByRole('button', { name: s.problem.choosePicture }).click();
  await (await chooser).setFiles({ name: 'IMG_4q.jpg', mimeType: 'image/jpeg', buffer: picture });
  await expect(wrong.getByTestId('file-chosen')).toHaveText(/^Picture chosen: /);
  await wrong.getByRole('button', { name: s.send, exact: true }).click();
  await expect(wrong.getByTestId('support-sent')).toBeVisible();
  // And a copy of her plan, as her phone sends one.
  const copy = JSON.stringify({
    app: 'PrePenny',
    kind: 'backup',
    version: 1,
    about: 'A copy',
    madeAt: '2026-10-25T10:00:00Z',
    plan: { nation: 'england-and-wales', records: { note: 'Jess plan copy words 4q' } },
    account: null,
    people: null,
    history: null,
  });
  const sentCopy = await send(jessWho, 'POST', '/rest/v1/rpc/send_support', {
    kind: 'problem',
    words: 'Jess plan copy message 4q',
    screen: 'home',
    app_version: 'test',
    phone_type: 'Android, Chrome 131',
    file_kind: 'plan',
    file_data: Buffer.from(copy).toString('base64'),
    consent: true,
    email: null,
    code: null,
  });
  expect(sentCopy.text, 'the plan copy is kept').toContain('"sent": true');
  const messages = sql(`select string_agg(id::text, ',' order by sent_at) from app.support_messages
    where person_id = ${quoted(jess)}`).split(',');
  expect(messages, 'three messages from Jess, two with a file').toHaveLength(3);
  expect(
    sql(`select count(*) from app.support_files f join app.support_messages m on m.id = f.message_id
      where m.person_id = ${quoted(jess)}`),
  ).toBe('2');

  const mine = recordsIn(plan, jess);
  const tomsOwn = recordsIn(plan, tomId);
  expect(tomsOwn.length, 'Tom has records of his own').toBeGreaterThan(0);
  const shared = recordsIn(plan, null);
  const rent = shared.find((one) => one.table === 'series' && one.name === 'Rent');
  /** What gives Jess away: her private records, her messages and their files, and her address. */
  const jessSecrets = [
    ...mine.map((one) => one.id),
    'Jess surprise trip',
    'Jess savings',
    '4321',
    'Jess contact words 4q',
    'Jess picture words 4q',
    'Jess plan copy',
    jessAddress,
    ...messages,
    // The start of the picture as kept, in base64, as support's own step sends it.
    sql(`select substr(encode(f.data, 'base64'), 1, 24) from app.support_files f
      join app.support_messages m on m.id = f.message_id
      where m.person_id = ${quoted(jess)} and f.content_type = 'image/jpeg'`),
  ];
  const tomSecrets = [...tomsOwn.map((one) => one.id), 'Tom racing fund'];

  // Seen to work: support, with two-step sign-in passed, reads each of them.
  const support: Who = { name: 'support', token: await supportToken() };
  const inbox = await send(support, 'POST', '/rest/v1/rpc/support_inbox', {});
  expect(inbox.status, inbox.text).toBe(200);
  for (const id of messages) expect(inbox.text, 'support sees each message').toContain(id);
  const file = await send(support, 'POST', '/rest/v1/rpc/support_file', {
    message: messages[1],
  });
  expect(file.status, file.text).toBe(200);
  // And without Jess's leave, nothing of her plan.
  const noLeave = await send(support, 'POST', '/rest/v1/rpc/support_plan', { person: jess });
  expect(noLeave.status, 'support sees no plan without leave').toBeGreaterThanOrEqual(400);
  givesNothing(noLeave, jessSecrets, 'support, without leave: support_plan');

  /** Everything of Jess's that must not change, with her sessions, her account and support's records of her. */
  const hers = () =>
    [
      fingerprint(plan, jess, true, tomId),
      sql(`select coalesce(md5(string_agg(to_jsonb(m)::text, '|' order by m.id)), '')
        from app.support_messages m where m.person_id = ${quoted(jess)}`),
      sql(`select coalesce(md5(string_agg(md5(f.data) || f.content_type, '|' order by f.message_id)), '')
        from app.support_files f join app.support_messages m on m.id = f.message_id
        where m.person_id = ${quoted(jess)}`),
      sql(`select count(*) from app.support_replies r join app.support_messages m on m.id = r.message_id
        where m.person_id = ${quoted(jess)}`),
      sql(`select count(*) from app.support_actions a where a.person_id = ${quoted(jess)}`),
      sql(`select count(*) from app.two_step_waits w where w.person_id = ${quoted(jess)}`),
      sql(`select coalesce(md5(string_agg(to_jsonb(a)::text, '|' order by a.granted_at)), '')
        from app.support_access a where a.person_id = ${quoted(jess)}`),
    ].join('/');

  /** Every support step, with each of Jess's ids and her address: refused, and nothing of hers in the answer. */
  const tryEverySupportStep = async (who: Who) => {
    const fake = crypto.randomUUID();
    // Whether the person is support: only ever about themselves.
    const whether = await send(who, 'POST', '/rest/v1/rpc/support_status', {});
    givesNothing(whether, [...jessSecrets, ...tomSecrets], `${who.name}: support_status`);
    expect(whether.text, `${who.name} isn't support`).not.toContain('"support"');
    const steps: [string, Record<string, unknown>][] = [
      ['support_inbox', {}],
      ['support_usage', {}],
      ['support_find', { email: jessAddress }],
      ...messages.flatMap((message): [string, Record<string, unknown>][] => [
        ['support_message', { message }],
        ['support_file', { message }],
        ['support_reply', { message, words: 'Tom was here' }],
      ]),
      ...[jess, fake].flatMap((person): [string, Record<string, unknown>][] => [
        ['support_account', { person }],
        ['support_plan', { person }],
        ['support_sign_out', { person }],
        ['support_start_two_step_wait', { person }],
        ['support_stop_two_step_wait', { person }],
        ['support_send_backup_link', { person }],
      ]),
      ['get_back_in_with_link', { token: fake }],
      ['service_status', {}],
      ['status_look', { part: 'saving' }],
      ['status_answer', { part: 'saving', working: false }],
    ];
    for (const [step, args] of steps) {
      const answer = await send(who, 'POST', `/rest/v1/rpc/${step}`, args);
      expect(answer.status, `${who.name}: ${step}`).toBeGreaterThanOrEqual(400);
      givesNothing(answer, [...jessSecrets, ...tomSecrets], `${who.name}: ${step}`);
    }
    // A made-up link from an email to stop a wait finds nothing and changes nothing.
    const link = await send(who, 'POST', '/rest/v1/rpc/stop_two_step_off_with_link', {
      token: fake,
    });
    givesNothing(link, jessSecrets, `${who.name}: stop_two_step_off_with_link`);
    // Support's records aren't shown at all, through the Data API or as its app part.
    for (const table of [
      'support_messages',
      'support_files',
      'support_codes',
      'support_replies',
      'support_access',
      'support_actions',
      'support_links',
      'two_step_waits',
      'error_codes',
      'service_checks',
      'status_answers',
    ]) {
      for (const extra of [{}, { 'Accept-Profile': 'app' }]) {
        const answer = await send(who, 'GET', `/rest/v1/${table}?select=*`, undefined, extra);
        expect(answer.status, `${who.name}: GET ${table}`).toBeGreaterThanOrEqual(400);
        givesNothing(answer, jessSecrets, `${who.name}: GET ${table}`);
      }
    }
    // The status function: anyone may ask, and it says only whether four parts work (D644).
    const status = await fetch(`${LOCAL_SUPABASE.url}/functions/v1/status`, {
      headers: who.token === null ? {} : { Authorization: `Bearer ${who.token}` },
    });
    const said = await status.text();
    givesNothing(
      { status: status.status, text: said },
      [...jessSecrets, jess, tomId, plan],
      `${who.name}: the status function`,
    );
    const answer = JSON.parse(said) as { working?: Record<string, unknown> };
    expect(Object.keys(answer).sort(), `${who.name}: the status function's answer`).toEqual([
      'checked_at',
      'working',
    ]);
    expect(Object.keys(answer.working ?? {}).sort()).toEqual([
      'app',
      'reminders',
      'saving',
      'sign-in',
    ]);
  };

  const alex = await secondPhone(browser, info, 'light');
  await signIn(alex.page, newEmail('alex'));
  await expect(alex.page).toHaveURL(/\/setup\/$/);
  const everyone: Who[] = [
    { name: 'Tom', token: await tokenOn(tom.page) },
    { name: 'Alex', token: await tokenOn(alex.page) },
    { name: 'someone signed out', token: null },
    jessWho,
  ];
  const before = hers();
  for (const who of everyone) await tryEverySupportStep(who);
  expect(hers(), 'nothing of Jess changed').toBe(before);

  // Support access (D617, D618, D637). Tom lets support see his plan: it's
  // what he sees, and nothing private of Jess's. Tom's own choice only ever
  // changes his own access.
  const tomWho = everyone[0] as Who;
  const tomGives = await send(tomWho, 'POST', '/rest/v1/rpc/give_support_access', {});
  expect(tomGives.status, tomGives.text).toBe(200);
  const tomsPlan = await send(support, 'POST', '/rest/v1/rpc/support_plan', { person: tomId });
  expect(tomsPlan.status, tomsPlan.text).toBe(200);
  expect(tomsPlan.text, 'support sees the shared plan through Tom').toContain(rent?.id ?? '');
  givesNothing(tomsPlan, jessSecrets, "support, with Tom's leave: support_plan");
  expect(sql(`select count(*) from app.support_access where person_id = ${quoted(jess)}`)).toBe(
    '0',
  );
  // Jess lets it: her own private records and the shared ones, never Tom's.
  const jessGives = await send(jessWho, 'POST', '/rest/v1/rpc/give_support_access', {});
  expect(jessGives.status, jessGives.text).toBe(200);
  const jessPlan = await send(support, 'POST', '/rest/v1/rpc/support_plan', { person: jess });
  expect(jessPlan.status, jessPlan.text).toBe(200);
  for (const one of mine.filter((record) => record.table === 'series')) {
    expect(jessPlan.text, "support sees Jess's own payment while she lets it").toContain(one.id);
  }
  givesNothing(jessPlan, tomSecrets, "support, with Jess's leave: support_plan");
  // Tom can't end hers, or see it: ending is for his own.
  await send(tomWho, 'POST', '/rest/v1/rpc/end_support_access', {});
  const tomsAccess = await send(tomWho, 'POST', '/rest/v1/rpc/my_support_access', {});
  givesNothing(tomsAccess, jessSecrets, 'Tom: my_support_access');
  expect(
    (await send(support, 'POST', '/rest/v1/rpc/support_plan', { person: jess })).status,
    "Jess's leave is still on",
  ).toBe(200);
  expect(
    (await send(support, 'POST', '/rest/v1/rpc/support_plan', { person: tomId })).status,
    "Tom's has ended",
  ).toBeGreaterThanOrEqual(400);
  // After 7 days it ends by itself: support sees nothing more.
  sql(`update app.support_access set granted_at = granted_at - interval '7 days 1 minute',
      ends_at = ends_at - interval '7 days 1 minute', last_looked_at = null
    where person_id = ${quoted(jess)} and ended_at is null`);
  const ended = await send(support, 'POST', '/rest/v1/rpc/support_plan', { person: jess });
  expect(ended.status, 'after 7 days, nothing').toBeGreaterThanOrEqual(400);
  givesNothing(ended, jessSecrets, 'support, after 7 days: support_plan');

  // Tom, once he can view only, gets nothing more than before.
  const changed = await send(jessWho, 'POST', '/rest/v1/rpc/change_role', {
    plan,
    person: tomId,
    role: 'viewer',
  });
  expect(changed.status, changed.text).toBeLessThan(300);
  const viewing = hers();
  await tryEverySupportStep({ name: 'Tom, who can view only', token: tomWho.token });
  expect(hers(), 'nothing of Jess changed').toBe(viewing);

  // So these checks can fail: support itself can act on Jess's account, and
  // it's recorded.
  const signedOut = await send(support, 'POST', '/rest/v1/rpc/support_sign_out', { person: jess });
  expect(signedOut.status, signedOut.text).toBe(200);
  expect(hers(), 'an action by support is recorded').not.toBe(viewing);
  await alex.context.close();
  await tom.context.close();
});
