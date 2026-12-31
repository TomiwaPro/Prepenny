// The GitHub workflows never write a secret into the text of a database
// query (step 3i, D494). A query that fails can be written to Supabase's
// database logs, and the key with it. A key goes as one of the query's
// parameters instead, as `select app.use_resend($1)` with `parameters`.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const folder = join(import.meta.dirname, '..', '.github', 'workflows');
const workflows = readdirSync(folder).filter((name) => name.endsWith('.yml'));

/** Every secret a workflow hands to a step, by the name the step reads it as. */
function secretsIn(text: string): string[] {
  return [...text.matchAll(/^\s*([A-Z0-9_]+):\s*\$\{\{\s*secrets\.[A-Z0-9_]+\s*\}\}/gm)].map(
    (found) => found[1] as string,
  );
}

test('the workflows hand secrets to their steps, so there is something to check', () => {
  const all = workflows.flatMap((name) => secretsIn(readFileSync(join(folder, name), 'utf8')));
  assert.ok(all.includes('RESEND_API_KEY'), 'RESEND_API_KEY is one of them');
});

for (const name of workflows) {
  test(`${name} writes no secret into a query's text`, () => {
    const text = readFileSync(join(folder, name), 'utf8');
    for (const secret of secretsIn(text)) {
      const inQuery = text.split('\n').filter((line) => {
        // The text of a query: `--arg query "..."`, `query="..."` or `{query: ...}`.
        const start = line.search(/--arg query |\bquery=|\bquery: /);
        return start >= 0 && line.slice(start).includes(`$${secret}`);
      });
      assert.deepEqual(inQuery, [], `${secret} is written into a query in ${name}`);
    }
  });
}

// The local Supabase's ports are ones no other connection on the machine can
// be holding as it starts (step 4p, D729, in place of D503). Linux hands any
// outgoing connection, and any server that asks for a free port, a port from
// its "ip_local_port_range", 32768 to 60999 unless changed (the kernel's
// Documentation/networking/ip-sysctl.rst). Narrowing that range part-way
// through a job, as D503 did, leaves connections made before it as they are:
// on step 4p's pull request one still held 54322, and the database couldn't
// start. Below 32768, nothing is ever handed one.
const LINUX_FIRST_PORT_HANDED_OUT = 32768;
const settings = readFileSync(join(import.meta.dirname, '..', 'supabase', 'config.toml'), 'utf8');
const supabasePorts = [...settings.matchAll(/^\s*[a-z_]*port\s*=\s*(\d+)/gm)].map((found) =>
  Number(found[1]),
);

test('the local Supabase has ports to check', () => {
  // The API, the database, its shadow, the pooler, Studio, the inbox,
  // analytics and the function runner's inspector.
  assert.ok(supabasePorts.length >= 8, `found ${supabasePorts.length}`);
  assert.ok(supabasePorts.includes(24321), 'the API is on 24321');
  assert.ok(supabasePorts.includes(24322), 'the database is on 24322');
});

test("the local Supabase's ports are below the ones Linux hands out", () => {
  const handedOut = supabasePorts.filter((port) => port >= LINUX_FIRST_PORT_HANDED_OUT);
  assert.deepEqual(handedOut, [], 'every port is below 32768');
});

for (const name of workflows) {
  test(`${name} hands out none of the local Supabase's ports to other connections`, () => {
    const text = readFileSync(join(folder, name), 'utf8');
    for (const range of text.matchAll(/ip_local_port_range="(\d+) (\d+)"/g)) {
      const [low, high] = [Number(range[1]), Number(range[2])];
      const inside = supabasePorts.filter((port) => port >= low && port <= high);
      assert.deepEqual(inside, [], `${name}'s range ${low} to ${high} leaves them out`);
    }
  });
}

// The small sites the end-to-end tests start are never stopped by a port they
// don't use (D908). Wrangler also opens one for its debugger. Left to itself on
// GitHub's machines, it takes any free port, lets go of it, then opens it a
// moment later, and anything else on the machine can take it in between. Asked
// for port 0, the system hands one out as it's opened, with no gap.
test("the end-to-end tests' sites let the system hand out the debugger's port", () => {
  const config = readFileSync(
    join(import.meta.dirname, '..', 'apps', 'web', 'playwright.config.ts'),
    'utf8',
  );
  const starts = config.split('\n').filter((line) => /command:.*wrangler dev /.test(line));
  assert.equal(starts.length, 4, 'the app, the old address, the dashboard and the live order');
  for (const start of starts) assert.match(start, / --inspector-port 0 /);
});

// Every workflow that starts the local Supabase with its function runner
// builds the reminders function's file first (step 4p, D731):
// supabase/functions/reminders imports _built/run.js, and the function runner
// won't start without it. Building the app builds it too, but only after the
// local Supabase has started in the background, and on step 4p's pull request
// a slow set-up let Supabase reach the function runner first.
for (const name of workflows) {
  test(`${name} builds the reminders function's file before starting the local Supabase`, () => {
    const text = readFileSync(join(folder, name), 'utf8');
    for (const start of text.matchAll(/supabase start --exclude ([a-z,-]+)/g)) {
      if ((start[1] ?? '').split(',').includes('edge-runtime')) continue;
      const built = text.search(/run: node (apps\/web\/)?scripts\/build-reminders\.ts/);
      assert.ok(built >= 0, `${name} builds it`);
      assert.ok(built < (start.index ?? 0), `${name} builds it before \`supabase start\``);
    }
  });
}

// Every workflow that starts the local Supabase in the background waits for
// it before its first end-to-end test, so no test shares the machine with
// Supabase being downloaded and started (step 3i, D506).
for (const name of workflows) {
  test(`${name} waits for the local Supabase before any end-to-end test`, () => {
    const text = readFileSync(join(folder, name), 'utf8');
    const started = text.indexOf("nohup bash -c 'supabase start");
    const firstTest = text.indexOf('playwright test');
    if (started < 0 || firstTest < 0) return;
    const waited = text.indexOf('until [ -f "$RUNNER_TEMP/supabase-start.exit" ]');
    assert.ok(waited > started, `${name} waits for the local Supabase it started`);
    assert.ok(waited < firstTest, `${name} waits for it before \`playwright test\``);
  });
}

// GraphQL stays off (step 4a, D509): the Database workflow, and the preview
// database's job, look on every run, after the database changes, with the
// database's own step, which switches it off again if it's on.
for (const [name, job] of [
  ['database.yml', 'Change the real database'],
  ['deploy.yml', "Give the preview database this pull request's database changes"],
] as const) {
  test(`${name} checks GraphQL is still off on every run, after the database changes`, () => {
    const text = readFileSync(join(folder, name), 'utf8');
    const changes = text.indexOf(`- name: ${job}`);
    const check = text.indexOf('- name: Check GraphQL is still off');
    assert.ok(changes >= 0, `${name} changes the database`);
    assert.ok(check > changes, `${name} checks GraphQL after the database changes`);
    const step = text.slice(check, text.indexOf('\n      - name:', check + 1));
    assert.match(step, /select app\.keep_graphql_off\(\)/);
    assert.match(step, /if: steps\.supabase\.outputs\.ready == 'true'\n/);
    assert.match(step, /switched-off\)/);
    assert.match(step, /exit 1/);
  });
}

// Step 4b (D527): every building block is checked for known security
// problems on every pull request and on main, and the live app and the
// database are updated only once that check has passed.
test('check.yml checks every building block on pull requests and on main, even when another check failed', () => {
  const text = readFileSync(join(folder, 'check.yml'), 'utf8');
  assert.match(text, /^on:\n {2}push:\n {4}branches: \[main\]\n {2}pull_request:\n/m);
  const step = text.slice(
    text.indexOf('- name: Check every building block for known security problems'),
  );
  assert.ok(step.length < text.length, 'the step is in check.yml');
  const until = step.indexOf('\n      - name:', 1);
  const body = until === -1 ? step : step.slice(0, until);
  // "Already there" is what's live, from the live site's own version.json, so
  // a serious problem the check stopped on one push can't pass on the next
  // (step 4q, D737): never the pull request's base or the commit before.
  assert.match(
    body,
    /curl --fail --silent --max-time 30 https:\/\/prepenny\.co\.uk\/version\.json/,
  );
  assert.match(body, /jq -r '\.build \/\/ empty'/);
  assert.match(body, /git rev-parse --verify --quiet "\$live\^\{commit\}"/);
  assert.doesNotMatch(body, /base\.sha|event\.before/);
  assert.match(
    body,
    /node scripts\/check-building-blocks\.ts --before "\$RUNNER_TEMP\/pnpm-lock-before\.yaml"\n/,
  );
  assert.match(
    body,
    /else\n {12}echo "::warning title=Live version not found::[^\n]*\n {12}node scripts\/check-building-blocks\.ts\n {10}fi\n/,
  );
  assert.match(body, /if: \$\{\{ !cancelled\(\) && steps\.install\.outcome == 'success' \}\}/);
  assert.doesNotMatch(body, /continue-on-error/);
  assert.match(text, /- name: Install\n {8}id: install\n/);
});

for (const name of ['deploy.yml', 'database.yml']) {
  test(`${name} updates the live site only after the Check workflow passed on main`, () => {
    const text = readFileSync(join(folder, name), 'utf8');
    assert.match(
      text,
      /workflow_run:\n {4}workflows: \[Check\]\n {4}types: \[completed\]\n {4}branches: \[main\]/,
    );
    assert.match(text, /github\.event\.workflow_run\.conclusion == 'success'/);
    // Never after a run started by hand on another branch (D779).
    assert.match(
      text,
      /github\.event\.workflow_run\.conclusion == 'success' && github\.event\.workflow_run\.event == 'push'/,
    );
  });
}

// Step 5b (D779): the Bank holidays workflow once pushed GOV.UK's new list
// onto each pull request marked ready. GitHub held that commit's checks as
// "action required", so the pull request's newest commit had none. A
// workflow's commit, made with its own key, never starts the checks by
// itself, so no workflow pushes onto a pull request as it opens or becomes
// ready, and each one that pushes starts the Check workflow on the branch
// it pushed to.

/** The workflow's `on:` block. */
function triggersOf(text: string): string {
  const start = text.indexOf('\non:\n');
  assert.ok(start >= 0, 'it has an on: block');
  const end = text.slice(start + 5).search(/\n[a-z]/);
  return text.slice(start, start + 5 + end);
}

test('check.yml runs the unit, script and database tests again on other dates, once the database is up (D907)', () => {
  const text = readFileSync(join(folder, 'check.yml'), 'utf8');
  const start = text.indexOf('supabase start');
  const others = text.indexOf('run: scripts/tests-on-other-dates.sh');
  assert.ok(others > 0, 'the tests run on other dates');
  assert.ok(start > 0 && start < others, 'after the local Supabase starts');
  const step = text.slice(text.lastIndexOf('- name:', others), text.indexOf('- name:', others));
  assert.doesNotMatch(step, /\bif:|continue-on-error/, 'on every run, and a failure counts');
  const script = readFileSync(join(import.meta.dirname, 'tests-on-other-dates.sh'), 'utf8');
  for (const tests of ['npx vitest run', 'node --test', 'supabase test db']) {
    assert.ok(script.includes(tests), tests);
  }
});

test('check.yml can be started by hand, as the workflows that push start it', () => {
  const text = readFileSync(join(folder, 'check.yml'), 'utf8');
  assert.match(triggersOf(text), /\n {2}workflow_dispatch:\n/);
});

const pushing = workflows.filter((name) =>
  /git push /.test(readFileSync(join(folder, name), 'utf8')),
);

test('some workflows push commits, so there is something to check', () => {
  assert.deepEqual(pushing.sort(), ['bank-holidays.yml', 'fetch-sources.yml']);
});

for (const name of pushing) {
  test(`${name} pushes on no pull request event, and starts the checks on every branch it pushes to`, () => {
    const text = readFileSync(join(folder, name), 'utf8');
    assert.doesNotMatch(triggersOf(text), /pull_request/);
    assert.doesNotMatch(text, /github\.head_ref/);
    const pushes = [...text.matchAll(/git push [^\n]*"[^"\n]*\$BRANCH"/g)];
    assert.equal(
      pushes.length,
      [...text.matchAll(/git push /g)].length,
      'every push is to $BRANCH',
    );
    for (const push of pushes) {
      const after = text.slice(push.index);
      const started = after.indexOf('gh workflow run check.yml --repo "$REPO" --ref "$BRANCH"');
      assert.ok(started > 0, 'the Check workflow is started after the push');
      assert.ok(
        started < after.indexOf('\n      - name: ') || after.indexOf('\n      - name: ') < 0,
        'in the same step as the push',
      );
    }
    assert.match(text, /\n {2,6}actions: write\n/);
  });
}

test('bank-holidays.yml keeps the built-in list on a branch and pull request of its own, made from main', () => {
  const text = readFileSync(join(folder, 'bank-holidays.yml'), 'utf8');
  const job = text.slice(
    text.indexOf('\n  update-the-built-in-list:\n'),
    text.indexOf('\n  keep-the-site-up-to-date:\n'),
  );
  assert.ok(job.length > 0, 'bank-holidays.yml has the job');
  assert.match(
    job,
    /github\.event_name == 'schedule' \|\|\n {6}\(github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/main'\)/,
  );
  assert.match(job, /\n {6}BRANCH: bank-holidays\/gov-uk\n/);
  assert.match(job, /\n {10}ref: main\n/);
  assert.match(job, /git push --force origin "HEAD:refs\/heads\/\$BRANCH"/);
  assert.match(job, /gh api "repos\/\$REPO\/pulls\?state=open&base=main&head=\$OWNER:\$BRANCH"/);
  assert.match(
    job,
    /gh api --method POST "repos\/\$REPO\/pulls" \\\n\s+-f base=main -f head="\$BRANCH"/,
  );
  assert.match(job, /\n {6}pull-requests: write\n/);
});

// Step 4b (D528): Dependabot's list is sent from main only, and only its
// one job may write, never the whole workflow.
test("building-blocks.yml sends main's list only, with write permission for its one job", () => {
  const text = readFileSync(join(folder, 'building-blocks.yml'), 'utf8');
  assert.match(text, /^on:\n {2}push:\n {4}branches: \[main\]\n {2}workflow_dispatch:\n/m);
  assert.match(text, /^permissions:\n {2}contents: read\n/m);
  assert.match(text, /if: github\.ref == 'refs\/heads\/main'/);
  assert.equal([...text.matchAll(/contents: write/g)].length, 1);
  assert.match(text, /\n {4}permissions:\n(?: {6}#.*\n)* {6}contents: write\n/);
  assert.match(
    text,
    /run: node scripts\/building-blocks-list\.ts > "\$RUNNER_TEMP\/building-blocks\.json"/,
  );
  assert.match(text, /dependency-graph\/snapshots/);
});

// Step 4b (D530): straight after the live app goes online, its pages are
// checked against the build just put online, and never on a preview.
test('deploy.yml checks the live pages straight after the live app goes online', () => {
  const text = readFileSync(join(folder, 'deploy.yml'), 'utf8');
  const online = text.indexOf('- name: Put the live app online');
  const check = text.indexOf("- name: Check the live pages are PrePenny's own");
  const preview = text.indexOf('- name: Upload a preview of this pull request');
  assert.ok(online > 0 && check > online && preview > check, 'in order: online, check, preview');
  const step = text.slice(check, preview);
  assert.match(
    step,
    /if: steps\.cloudflare\.outputs\.ready == 'true' && github\.event_name != 'pull_request'/,
  );
  assert.match(
    step,
    /working-directory: apps\/web\n {8}run: node scripts\/check-live-site\.ts https:\/\/prepenny\.co\.uk\n/,
  );
  assert.doesNotMatch(step, /continue-on-error/);
});

// Step 4n-2 (D692): a draft gets a preview only with the "preview" label,
// so a step that stops for the owner's approval can be tried on a phone,
// and the end-to-end tests still wait for "Ready for review".
test('deploy.yml previews a draft only when it has the "preview" label', () => {
  const text = readFileSync(join(folder, 'deploy.yml'), 'utf8');
  assert.match(text, /\n {4}types: \[opened, synchronize, reopened, ready_for_review, labeled\]\n/);
  assert.match(
    text,
    /\(github\.event\.action != 'labeled' \|\| github\.event\.label\.name == 'preview'\)/,
  );
  assert.match(
    text,
    /\(github\.event\.pull_request\.draft == false \|\| contains\(github\.event\.pull_request\.labels\.\*\.name, 'preview'\)\)/,
  );
  // Another label's run does nothing, in a group of its own, so it never stops a preview (D702).
  assert.match(
    text,
    /group: deploy-\$\{\{ github\.event_name != 'pull_request' && 'live' \|\| \(github\.event\.action == 'labeled' && github\.event\.label\.name != 'preview'\) && format\('label-\{0\}', github\.run_id\) \|\| format\('pr-\{0\}', github\.event\.pull_request\.number\) \}\}/,
  );
  const check = readFileSync(join(folder, 'check.yml'), 'utf8');
  assert.doesNotMatch(check, /preview/, 'the end-to-end tests never run on a label');
});

// Found in step 4b (D535): an edit to the building-block step once cut off
// the rest of check.yml, and with it the end-to-end tests on every push.
test('check.yml runs the end-to-end tests on main, on a ready pull request and when started by hand, after its first job', () => {
  const text = readFileSync(join(folder, 'check.yml'), 'utf8');
  const job = text.slice(text.indexOf('\n  end-to-end:\n'));
  assert.ok(job.length < text.length, 'check.yml has its end-to-end job');
  assert.match(
    job,
    /\n {4}if: github\.event_name == 'push' \|\| github\.event_name == 'workflow_dispatch' \|\| github\.event\.pull_request\.draft == false\n/,
  );
  assert.match(job, /\n {4}uses: \.\/\.github\/workflows\/end-to-end\.yml\n/);
  assert.ok(
    text.indexOf('- name: Check every building block for known security problems') <
      text.indexOf('\n  end-to-end:\n'),
    'the building-block check is a step of the first job',
  );
});

// Step 4c (D537): the site's bank holiday list, which phones fetch each
// week, is kept up to date from GOV.UK. Every Monday the Bank holidays
// workflow compares GOV.UK's with the live one and, when it has changed,
// puts the commit that's live online again; every time the live app goes
// online, the Deploy workflow swaps in GOV.UK's newest before it does.
test('bank-holidays.yml checks GOV.UK every Monday and puts the live commit online again when its list changed', () => {
  const text = readFileSync(join(folder, 'bank-holidays.yml'), 'utf8');
  assert.match(
    text,
    /\n {2}schedule:\n {4}# Mondays at 6:23am UTC\.\n {4}- cron: "23 6 \* \* 1"\n/,
  );
  const job = text.slice(text.indexOf('\n  keep-the-site-up-to-date:\n'));
  assert.ok(job.length < text.length, 'bank-holidays.yml has the weekly job');
  assert.match(job, /github\.event_name == 'schedule'/);
  assert.match(job, /https:\/\/prepenny\.co\.uk\/bank-holidays\.json/);
  // The commit that's live, from the live site itself, so a commit put
  // online by hand to go back to it stays (step 4q, D738).
  assert.match(job, /https:\/\/prepenny\.co\.uk\/version\.json/);
  assert.match(job, /gh api "repos\/\$REPO\/commits\/\$build" --jq '\.sha'/);
  assert.doesNotMatch(job, /gh run list/);
  assert.match(job, /gh workflow run deploy\.yml --repo "\$REPO" --ref main -f commit="\$commit"/);
  assert.match(job, /\n {6}actions: write\n/);
});

test("deploy.yml puts GOV.UK's newest list on the site before the app goes online, and only a commit on main", () => {
  const text = readFileSync(join(folder, 'deploy.yml'), 'utf8');
  const newest = text.indexOf("- name: Get GOV.UK's newest bank holiday list");
  const built = text.indexOf('- name: Build the app');
  const online = text.indexOf('- name: Put the live app online');
  assert.ok(built > 0 && newest > built && online > newest, 'in order: build, the list, online');
  assert.match(
    text.slice(newest, online),
    /node scripts\/newest-bank-holidays\.ts "\$RUNNER_TEMP\/gov-uk\.json" out\/bank-holidays\.json/,
  );
  assert.match(
    text,
    /ref: \$\{\{ github\.event\.workflow_run\.head_sha \|\| inputs\.commit \|\| github\.sha \}\}/,
  );
  assert.match(text, /git merge-base --is-ancestor "\$COMMIT" origin\/main/);
});

// Step 4e (D564): the Database workflow builds the reminders function's work
// from the app's own code, puts the function online with no sign-in token
// needed (the database's tick guards it), then tells the database its
// address, sent as a parameter, never written into the query's text.
test('database.yml builds the reminders function, puts it online and tells the database its address', () => {
  const text = readFileSync(join(folder, 'database.yml'), 'utf8');
  const changes = text.indexOf('- name: Change the real database');
  const build = text.indexOf("- name: Build the reminders function's work");
  const online = text.indexOf('- name: Put the reminders function online');
  const address = text.indexOf('- name: Tell the database where the reminders function is');
  assert.ok(changes >= 0 && build > changes, 'built after the database changes');
  assert.ok(online > build, 'put online once built');
  assert.ok(address > online, 'its address told once it is online');
  const step = (at: number) => text.slice(at, text.indexOf('\n      - name:', at + 1));
  assert.match(
    step(build),
    /pnpm install --frozen-lockfile\n\s+node apps\/web\/scripts\/build-reminders\.ts/,
  );
  assert.match(
    step(online),
    /supabase functions deploy reminders --project-ref "\$SUPABASE_PROJECT_REF" --no-verify-jwt --use-api/,
  );
  assert.match(step(address), /select app\.reminders_address\(\$1\)/);
  assert.match(step(address), /parameters: \[\$address\]/);
  assert.match(step(address), /exit 1/);
  for (const at of [build, online, address]) {
    assert.match(step(at), /if: steps\.supabase\.outputs\.ready == 'true'\n/);
  }
});

// Step 5b (D760, D763): the billing function goes online after the database
// changes, the database is told its address, and Stripe's keys go into the
// Vault as parameters, test keys only, before the prices are put into Stripe
// and then given to the database. Missing keys are a warning, never a stop.
test("database.yml puts the billing function online, then Stripe's test keys and the prices", () => {
  const text = readFileSync(join(folder, 'database.yml'), 'utf8');
  const changes = text.indexOf('- name: Change the real database');
  const online = text.indexOf('- name: Put the billing function online');
  const address = text.indexOf('- name: Tell the database where the billing function is');
  const stripe = text.indexOf('- name: Stripe, in test mode');
  assert.ok(changes >= 0 && online > changes && address > online && stripe > address);
  const step = (at: number) => text.slice(at, text.indexOf('\n      - name:', at + 1));
  assert.match(
    step(online),
    /supabase functions deploy billing --project-ref "\$SUPABASE_PROJECT_REF" --no-verify-jwt --use-api/,
  );
  assert.match(step(address), /select app\.billing_address\(\$1\)/);
  assert.match(step(address), /parameters: \[\$address\]/);
  const keys = step(stripe);
  assert.match(keys, /STRIPE_SECRET_KEY: \$\{\{ secrets\.STRIPE_SECRET_KEY \}\}/);
  assert.match(keys, /STRIPE_WEBHOOK_SECRET: \$\{\{ secrets\.STRIPE_WEBHOOK_SECRET \}\}/);
  assert.match(keys, /\^\(sk\|rk\)_test_/, 'a live key stops the run');
  assert.match(
    keys,
    /select app\.use_stripe\(\$1, \$2\) as stripe", parameters: \[\$key, \$secret\]/,
  );
  assert.match(keys, /node scripts\/stripe-prices\.ts/);
  // Step 5c (D818): the founders' portal settings too.
  assert.match(
    keys,
    /select app\.set_prices\(\$1::jsonb, \$2, \$3\) as prices", parameters: \[\(\.prices \| tojson\), \.portal, \.founders_portal\]/,
  );
  // Step 5d (D879): what an organisation's place costs.
  assert.match(
    keys,
    /select app\.set_place_price\(\$1::bigint, \$2, \$3::integer, \$4\) as places", parameters: \[\.places\.month_pence, \.places\.price, \.places\.fewest, \.places\.portal\]/,
  );
  // Without invoice.paid, refer a friend can't give its months: said plainly (D822).
  assert.match(keys, /::warning title=Stripe's messages::[^\n]*README\.md, part AD\./);
  assert.ok(keys.indexOf('select app.use_stripe') < keys.indexOf('node scripts/stripe-prices.ts'));
  assert.ok(keys.indexOf('node scripts/stripe-prices.ts') < keys.indexOf('select app.set_prices'));
  assert.match(keys, /::warning title=Stripe::[^\n]*\n\s+exit 0/);
  assert.doesNotMatch(keys, /echo[^\n]*\$STRIPE_SECRET_KEY/, 'the key is never printed');
  // D781: it says what was made and what found again, in counts, never an id.
  assert.match(keys, /jq -r '\.said' "\$RUNNER_TEMP\/prices\.json"/);
  assert.match(keys, /Running it again makes nothing twice\./);
  assert.doesNotMatch(
    keys,
    /jq -r '\.(portal|prices|founders_portal|places)/,
    "Stripe's ids are never printed",
  );
  for (const at of [online, address, stripe]) {
    assert.match(step(at), /if: steps\.supabase\.outputs\.ready == 'true'\n/);
  }
});

// Step 4j (D641): the support dashboard is its own Worker, at
// admin.prepenny.co.uk only, with no workers.dev address and no preview
// links, put online from main only, and checked straight after.
function jsonc(path: string): Record<string, unknown> {
  const text = readFileSync(join(import.meta.dirname, '..', path), 'utf8');
  return JSON.parse(text.replace(/^\s*\/\/.*$/gm, '')) as Record<string, unknown>;
}

test('the support dashboard is its own Worker, at admin.prepenny.co.uk only, with no workers.dev address and no preview links', () => {
  const dashboard = jsonc('apps/web/admin/wrangler.jsonc');
  assert.equal(dashboard.name, 'prepenny-admin');
  assert.equal(dashboard.workers_dev, false);
  assert.equal(dashboard.preview_urls, false);
  assert.deepEqual(dashboard.routes, [{ pattern: 'admin.prepenny.co.uk', custom_domain: true }]);
  assert.deepEqual(dashboard.vars, { ADMIN_HOST: 'admin.prepenny.co.uk' });
  const assets = dashboard.assets as Record<string, unknown>;
  assert.equal(assets.directory, './out');
  // Every file goes through the check for the address and Cloudflare Access first.
  assert.equal(assets.run_worker_first, true);

  const app = jsonc('apps/web/wrangler.jsonc');
  assert.notEqual(app.name, dashboard.name);
  assert.equal((app.assets as Record<string, unknown>).directory, './out');
  assert.doesNotMatch(JSON.stringify(app.routes), /admin/);
});

test('deploy.yml puts the support dashboard online from main only, never as a preview, and checks it', () => {
  const text = readFileSync(join(folder, 'deploy.yml'), 'utf8');
  const live = text.indexOf("- name: Check the live pages are PrePenny's own");
  const online = text.indexOf('- name: Put the support dashboard online');
  const check = text.indexOf(
    '- name: Check the support dashboard is only at its own address, behind Cloudflare Access',
  );
  const preview = text.indexOf('- name: Upload a preview of this pull request');
  assert.ok(live > 0 && online > live && check > online && preview > check, 'in order');
  const step = text.slice(online, check);
  assert.match(
    step,
    /if: steps\.cloudflare\.outputs\.ready == 'true' && github\.event_name != 'pull_request'/,
  );
  assert.match(step, /wrangler deploy --config admin\/wrangler\.jsonc/);
  assert.match(step, /ACCESS_TEAM_DOMAIN: \$\{\{ vars\.CLOUDFLARE_ACCESS_TEAM_DOMAIN \}\}/);
  assert.match(step, /ACCESS_AUD: \$\{\{ vars\.CLOUDFLARE_ACCESS_AUD \}\}/);
  assert.match(text.slice(check, preview), /node scripts\/check-support-dashboard\.ts/);
  // The dashboard is never uploaded any other way: only that step uses its settings.
  assert.equal(text.split('--config admin/wrangler.jsonc').length - 1, 1);
  // The preview upload uses the app's own settings, never the dashboard's.
  const upload = text.slice(preview, text.indexOf('- name:', preview + 1));
  assert.match(upload, /pnpm exec wrangler versions upload --preview-alias/);
  assert.doesNotMatch(upload, /--config|admin\//);
});

// The end-to-end tests in four parts (D653): each runs a quarter of the phone
// tests and four sixteenths of the sign-in tests, chosen by GitHub's times so
// no part nears 70 minutes (D831, D832). Every quarter and every sixteenth
// runs once, so no test is left out or run twice.
test('end-to-end.yml runs every quarter of the phone tests and every sixteenth of the sign-in tests once', () => {
  const text = readFileSync(join(folder, 'end-to-end.yml'), 'utf8');
  const parts = [
    ...text.matchAll(/- \{ part: (\d), phone: (\d), sixteenths: "(\d+) (\d+) (\d+) (\d+)" \}/g),
  ].map((found) => ({
    part: Number(found[1]),
    phone: Number(found[2]),
    sixteenths: found.slice(3, 7).map(Number),
  }));
  assert.deepEqual(
    parts.map((one) => one.part),
    [1, 2, 3, 4],
  );
  assert.deepEqual(parts.map((one) => one.phone).sort(), [1, 2, 3, 4]);
  assert.deepEqual(
    parts.flatMap((one) => one.sixteenths).sort((a, b) => a - b),
    Array.from({ length: 16 }, (_, index) => index + 1),
  );
  assert.match(
    text,
    /--project=phone-320 --project=phone-360 --shard=\$\{\{ matrix\.phone \}\}\/4 /,
  );
  assert.match(text, /for sixteenth in \$\{\{ matrix\.sixteenths \}\}; do/);
  assert.match(text, /--project=sign-in-320 --project=sign-in-360 --shard="\$sixteenth\/16" /);
  // A failed sixteenth still lets the rest run, and the step fails.
  assert.match(
    text,
    /--shard="\$sixteenth\/16" --workers=1 \|\| failed=1\n {10}done\n {10}exit "\$failed"/,
  );
  assert.match(text, /name: Build and end-to-end tests \(part \$\{\{ matrix\.part \}\} of 4\)/);
});
