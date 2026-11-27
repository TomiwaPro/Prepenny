-- Step 4q, Phase 4 checks: what the outside review of Phase 4 found on the
-- server (supabase/migrations/20261128100000_phase_4_checks.sql). Each part
-- fails without its fix.

begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

select tests.make_jess_and_tom();
-- Paydays are worked out when a change is saved (deferred, D522). A test is
-- never saved, so here they're worked out as each statement ends.
set constraints all immediate;

-- Nudges, caught here instead of sent, for this test only (it's put back
-- when the test ends), as 33-shared-budget-paydays.test.sql does.
create table tests.nudges (topic text);
grant insert, select, delete on tests.nudges to authenticated;
create or replace function app.send_nudge(topic text) returns void
language sql security definer set search_path = '' as $$
  insert into tests.nudges (topic) values (topic)
$$;

-- One change through save_edit, as the person's phone sends it: whether it was saved.
create function pg_temp.saved(person text, writes jsonb) returns text language plpgsql as $$
declare
  answer jsonb;
begin
  perform tests.as_person(person);
  answer := public.save_edit(tests.id('plan'), gen_random_uuid(), '2026-11-07T10:00:00Z', 'edit', writes);
  perform tests.as_test();
  return answer ->> 'saved';
exception when others then
  perform tests.as_test();
  raise;
end;
$$;
grant execute on function pg_temp.saved(text, jsonb) to authenticated;

-- Every paydays row in Tom's own name he can read, through the table and
-- plan_changes, as text. Jess's own paydays reach him by design, the dates
-- only, for the joint account's food month that follows her pay (D512).
create function pg_temp.paydays_tom_reads() returns text language plpgsql as $$
declare
  found text;
begin
  perform tests.as_person('tom');
  select coalesce(string_agg(to_jsonb(p)::text, '|'), '') || '/' || coalesce((
      select string_agg(r::text, '|') from jsonb_array_elements(
        public.plan_changes(tests.id('plan'), 0, 0) -> 'rows') r
      where r ->> 'table' = 'paydays' and r -> 'row' ->> 'person' = tests.id('tom')::text), '')
    into found from public.paydays p where not p.deleted and p.person = tests.id('tom');
  perform tests.as_test();
  return found;
end;
$$;
grant execute on function pg_temp.paydays_tom_reads() to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Tom can't get the dates of Jess's private pay by naming it as his own
-- main pay (D512, D732). Jess's pay is on her own private account.

select is((select private_to from public.series where id = tests.id('jess-pay')), tests.id('jess'),
  'Jess''s pay is private to her');

-- Tom names her pay's family as his main pay, in his own settings, which are his to write,
select is(pg_temp.saved('tom', jsonb_build_array(jsonb_build_object('table', 'settings',
    'id', tests.id('tom-settings'),
    'version', (select version from public.settings where id = tests.id('tom-settings')),
    'row', jsonb_build_object('main_pay_family_id', tests.id('jess-pay'))))) is not null, true,
  'Tom can save his own settings, naming any family as his main pay');
-- and adds a shared monthly budget on the joint account, which follows his paydays.
select is(pg_temp.saved('tom', jsonb_build_array(jsonb_build_object('table', 'budgets',
    'id', tests.id('tom-bits'),
    'row', jsonb_build_object('account_id', tests.id('joint'), 'name', 'Tom bits', 'amount', 1000,
      'every', 'month', 'leaves', 'at-start', 'starts_on', '2026-10-25',
      'made_at', '2026-10-25T09:00:00Z')))) is not null, true,
  'and a shared budget that follows his paydays');
select is((select follows_pay_of from public.budgets where id = tests.id('tom-bits')), tests.id('tom'),
  'which follows Tom''s paydays');

-- Jess, on her own phone, changes her private pay: it ends after 6 payments,
-- and December's moves to Fri 27 Nov.
select set_config('x.change_id', app.derived_id(tests.id('plan'), 'payment_changes',
  tests.id('jess-pay')::text, '2026-12-01', '')::text, true);
select pg_temp.saved('jess', jsonb_build_array(jsonb_build_object('table', 'series',
  'id', tests.id('jess-pay'),
  'version', (select version from public.series where id = tests.id('jess-pay')),
  'row', jsonb_build_object('end_rule', '{"kind":"after","payments":6}'::jsonb))));
select pg_temp.saved('jess', jsonb_build_array(jsonb_build_object('table', 'payment_changes',
  'id', current_setting('x.change_id'),
  'row', jsonb_build_object('series_id', tests.id('jess-pay'), 'original_date', '2026-12-01',
    'payment_number', 1, 'new_date', '2026-11-27'))));

select is((select count(*)::integer from public.paydays p
    where p.person = tests.id('tom') and not p.deleted), 0,
  'No paydays are worked out for Tom from pay he can''t read');
select ok(pg_temp.paydays_tom_reads() not like '%2026-11-27%'
    and pg_temp.paydays_tom_reads() not like '%"payments": 6%',
  'and no paydays row in his name, through the table or plan_changes, holds the payday Jess moved or how her pay ends');

-- Seen to work: Tom naming pay he can read, the joint account's, gets its paydays.
select pg_temp.saved('tom', jsonb_build_array(jsonb_build_object('table', 'series',
  'id', tests.id('tom-joint-pay'),
  'row', jsonb_build_object('account_id', tests.id('joint'), 'name', 'Tom pay', 'direction', 'in',
    'type', 'pay', 'amount', 200000, 'start_date', '2026-11-15',
    'schedule', '{"kind":"monthly","every":1,"on":{"kind":"day","day":15}}'::jsonb,
    'end_rule', '{"kind":"never"}'::jsonb, 'holiday_rule', 'keep', 'is_estimate', false,
    'family_id', tests.id('tom-joint-pay'), 'family_created_at', '2026-10-25T09:00:00Z'))));
select pg_temp.saved('tom', jsonb_build_array(jsonb_build_object('table', 'settings',
  'id', tests.id('tom-settings'),
  'version', (select version from public.settings where id = tests.id('tom-settings')),
  'row', jsonb_build_object('main_pay_family_id', tests.id('tom-joint-pay')))));
select is((select start_date from public.paydays p
    where p.person = tests.id('tom') and not p.deleted), '2026-11-15'::date,
  'Pay Tom can read gives his paydays, as before');

-- ---------------------------------------------------------------------------
-- 2. Support access given while someone joins ends as they join (D637,
-- D733): giving it holds the plan's own row, which a new member's row
-- names, so a join being saved at that moment waits for it, then ends it.
-- Two requests at the very same moment can't be made inside one test, so
-- this checks the lock that makes them take turns, and then the order it
-- leaves them in.

create extension if not exists pgrowlocks with schema extensions;
select tests.as_person('tom');
select is(public.give_support_access() ->> 'on', 'true', 'Tom lets support see his plan');
select tests.as_test();
select ok(exists (select 1 from extensions.pgrowlocks('public.plans') r
    where r.locked_row = (select ctid from public.plans where id = tests.id('plan'))
      and 'For Update' = any (r.modes)),
  'Giving it holds the plan''s row until it''s saved, so a join can''t be saved at the same moment');
select ok(exists (select 1 from app.support_access a where a.person_id = tests.id('tom')
    and a.plan_id = tests.id('plan') and a.ended_at is null),
  'and it''s on, for the plan Tom is in');
-- Someone joins once it's saved: it ends, as before.
insert into public.plan_members (plan_id, person_id, role, joined_at)
values (tests.id('plan'), tests.id('alex'), 'editor', now());
select ok(not exists (select 1 from app.support_access a where a.person_id = tests.id('tom')
    and a.ended_at is null),
  'and ends as soon as someone joins');
delete from public.plan_members where plan_id = tests.id('plan') and person_id = tests.id('alex');

-- ---------------------------------------------------------------------------
-- 3. The plan a person is in now is never one on its way into the shared
-- plan (D656, D733). Jess's phone is part way through bringing its own plan
-- in: for a moment she's a member of it too, joined last.

-- The state bring_phone_part leaves, made here directly: the one-plan rule
-- lets that step alone make it (D427, D656), so it's set aside for this.
set local session_replication_role = replica;
insert into public.plans (id, name, owner) values (tests.id('jess-phone-plan'), '', tests.id('jess'));
insert into public.plan_members (plan_id, person_id, role, joined_at)
values (tests.id('jess-phone-plan'), tests.id('jess'), 'owner', now() + interval '1 second');
insert into app.plans_being_brought (plan_id, person_id, target)
values (tests.id('jess-phone-plan'), tests.id('jess'), tests.id('plan'));
set local session_replication_role = origin;
select is((select plan_id from app.plan_now(tests.id('jess'))), tests.id('plan'),
  'While it''s on its way, the plan Jess is in now is the shared plan');
select tests.as_person('jess');
select is(public.give_support_access() ->> 'on', 'true', 'Jess lets support see her plan then');
select tests.as_test();
select is((select a.plan_id from app.support_access a where a.person_id = tests.id('jess')
    and a.ended_at is null), tests.id('plan'),
  'and it''s the shared plan support may see, which Tom is told about in Activity');

select * from finish();
rollback;
