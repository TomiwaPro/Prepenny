-- Step 4l, item 57 (D656): a phone with a plan of its own, signed in to an
-- account that's in a plan with someone else, brings its plan in, as
-- joining with a plan does (D426).
--
-- Here Jess's phone has her full plan (tests.make_jess_alone, as her phone
-- would send it as a first copy), and her account is in Tom's plan. Proves:
-- - everything comes in, private to her, and the plan made for the step is
--   gone, so she's in one plan;
-- - nothing of it reaches Tom: no row he can read, nothing he brings down,
--   nothing in his Activity, no notice;
-- - nobody can bring a plan into a plan they're not in, nor into one with
--   nobody else in it, and a record naming something of Tom's is refused,
--   with nothing changed;
-- - the bank holidays she was shown are the ones the plan has;
-- - her settings in the shared plan stay hers, with her main pay from the
--   phone only when she had none;
-- - "Can view only" can bring their own plan in, as their own accounts are
--   theirs to change (D302).

begin;
create extension if not exists pgtap with schema extensions;

select plan(38);

select tests.make_jess_alone();
create temporary table kept (name text primary key, value text);
grant all on kept to authenticated, anon;

create function pg_temp.refusal(statement text) returns text language plpgsql as $$
declare
  code text;
begin
  execute statement;
  return 'no refusal';
exception when others then
  get stacked diagnostics code = message_text;
  return code;
end;
$$;
grant execute on function pg_temp.refusal(text) to authenticated;

-- Jess's phone's plan as her phone sends a first copy: every live record,
-- parents first, each a write of a new record.
create temporary table phone_writes as
select jsonb_agg(w order by o, n) as writes from (
  select t.o, row_number() over () as n,
    jsonb_build_object('table', t.name, 'id', r ->> 'id', 'version', null, 'row', r) as w
  from (values (1, 'accounts'), (2, 'debts'), (3, 'pay_profiles'), (4, 'pay_weeks'), (5, 'goals'), (6, 'budgets'),
      (7, 'balance_updates'), (8, 'series'), (9, 'payment_changes'), (10, 'ticks'), (11, 'spends'),
      (12, 'pay_adjustments'), (13, 'pay_adjustment_details'), (14, 'settings')) t(o, name),
    lateral (select to_jsonb(x) as r from public.accounts x where t.name = 'accounts' and x.plan_id = tests.id('plan') and not x.deleted
      union all select to_jsonb(x) from public.debts x where t.name = 'debts' and x.plan_id = tests.id('plan') and not x.deleted
      union all select to_jsonb(x) from public.pay_profiles x where t.name = 'pay_profiles' and x.plan_id = tests.id('plan') and not x.deleted
      union all select to_jsonb(x) from public.pay_weeks x where t.name = 'pay_weeks' and x.plan_id = tests.id('plan') and not x.deleted
      union all select to_jsonb(x) from public.goals x where t.name = 'goals' and x.plan_id = tests.id('plan') and not x.deleted
      union all select to_jsonb(x) from public.budgets x where t.name = 'budgets' and x.plan_id = tests.id('plan') and not x.deleted
      union all select to_jsonb(x) from public.balance_updates x where t.name = 'balance_updates' and x.plan_id = tests.id('plan') and not x.deleted
      union all select to_jsonb(x) from public.series x where t.name = 'series' and x.plan_id = tests.id('plan') and not x.deleted
      union all select to_jsonb(x) from public.payment_changes x where t.name = 'payment_changes' and x.plan_id = tests.id('plan') and not x.deleted
      union all select to_jsonb(x) from public.ticks x where t.name = 'ticks' and x.plan_id = tests.id('plan') and not x.deleted
      union all select to_jsonb(x) from public.spends x where t.name = 'spends' and x.plan_id = tests.id('plan') and not x.deleted
      union all select to_jsonb(x) from public.pay_adjustments x where t.name = 'pay_adjustments' and x.plan_id = tests.id('plan') and not x.deleted
      union all select to_jsonb(x) from public.pay_adjustment_details x where t.name = 'pay_adjustment_details' and x.plan_id = tests.id('plan') and not x.deleted
      union all select to_jsonb(x) from public.settings x where t.name = 'settings' and x.plan_id = tests.id('plan') and not x.deleted) rows
) w;
create temporary table phone_ids as
select (w ->> 'id')::uuid as id from phone_writes, jsonb_array_elements(writes) w;
grant select on phone_writes, phone_ids to authenticated;

-- The plan is only on her phone: none in her account.
delete from public.plans where id = tests.id('plan');

-- Tom's plan, with his own account, uses Scotland's bank holidays; Jess joins it.
select tests.as_person('tom');
select public.start_plan(tests.id('tom-plan'), 'scotland');
select tests.in_an_edit('tom', 'tom-plan');
insert into public.accounts (id, plan_id, name, kind, warning_level, belongs_to)
values (tests.id('tom-current'), tests.id('tom-plan'), 'Tom current', 'current', 2000, tests.id('tom'));
select tests.as_person('tom');
insert into kept select 'link', public.make_invite(tests.id('tom-plan'), 'editor', 'Tom', null) ->> 'token';
select tests.as_person('jess');
select public.ask_to_join((select value from kept where name = 'link'), 'Jess');
select tests.as_person('tom');
select public.answer_join((select (public.hello() -> 'join_requests' -> 0 ->> 'invite')::uuid), true);
-- Jess's own settings in Tom's plan, with no main pay yet.
select tests.as_test();
insert into kept values ('jess-settings', app.derived_id(tests.id('tom-plan'), 'settings', tests.id('jess')::text));
select tests.in_an_edit('jess', 'tom-plan');
insert into public.settings (id, plan_id, main_pay_family_id)
values ((select value::uuid from kept where name = 'jess-settings'), tests.id('tom-plan'), null);

-- The steps' calls, as her phone makes them: its plan sent up, then moved.
create function pg_temp.bring(phone uuid, nation text, edit uuid, writes jsonb default null) returns jsonb
language plpgsql as $$
begin
  perform public.bring_phone_part(tests.id('tom-plan'), phone, nation, 'england-and-wales', true,
    gen_random_uuid(), '2026-11-22T10:00:00Z', coalesce(writes, (select w.writes from phone_writes w)));
  return public.bring_phone_plan(tests.id('tom-plan'), phone, nation, edit, '2026-11-22T10:00:00Z');
end;
$$;
grant execute on function pg_temp.bring(uuid, text, uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Who can't.

select tests.as_person('alex');
select is(pg_temp.refusal($$ select pg_temp.bring(tests.id('alex-phone'), 'scotland', gen_random_uuid()) $$),
  'not-found', 'Alex, who isn''t in Tom''s plan, can''t bring a plan into it');
select tests.as_test();
select ok(not has_function_privilege('anon', 'public.bring_phone_plan(uuid, uuid, text, uuid, text)', 'execute')
    and not has_function_privilege('anon',
      'public.bring_phone_part(uuid, uuid, text, text, boolean, uuid, text, jsonb)', 'execute'),
  'nor can someone signed out');
select tests.as_person('alex');
select public.start_plan(tests.id('alex-plan'), 'england-and-wales');
select is(pg_temp.refusal($$ select public.bring_phone_part(tests.id('alex-plan'), tests.id('alex-phone'),
    'england-and-wales', 'england-and-wales', true, gen_random_uuid(), '2026-11-22T10:00:00Z', '[]'::jsonb) $$),
  'alone', 'Alex, alone in his own plan, keeps one plan or the other, as before ("alone")');

select tests.as_person('jess');
select is(pg_temp.refusal($$ select pg_temp.bring(tests.id('jess-phone'), 'england-and-wales', gen_random_uuid()) $$),
  'nation-changed', 'Bank holidays other than the ones she was shown: refused, to show her again');
select is(pg_temp.refusal($$ select public.bring_phone_part(tests.id('tom-plan'), tests.id('tom-plan'),
    'scotland', 'england-and-wales', true, gen_random_uuid(), '2026-11-22T10:00:00Z', '[]'::jsonb) $$),
  'bad-edit', 'The shared plan itself isn''t a phone''s own plan');
select is(pg_temp.refusal($$ select public.bring_phone_part(tests.id('tom-plan'), tests.id('alex-plan'),
    'scotland', 'england-and-wales', true, gen_random_uuid(), '2026-11-22T10:00:00Z', '[]'::jsonb) $$),
  'not-found', 'nor is anyone else''s plan');
-- A record naming Tom's own account: refused, as in any first copy.
select is(pg_temp.refusal($$ select pg_temp.bring(tests.id('jess-phone'), 'scotland', gen_random_uuid(),
    (select w.writes || jsonb_build_array(jsonb_build_object('table', 'series', 'id', gen_random_uuid(),
      'version', null, 'row', (select r from jsonb_array_elements(w.writes) e(x), lateral (select x -> 'row' as r) y
        where x ->> 'table' = 'series' limit 1) || jsonb_build_object('account_id', tests.id('tom-current'),
        'family_id', tests.id('sneaky'), 'id', tests.id('sneaky')))) from phone_writes w)) $$),
  'not-found', 'A record on Tom''s own account is refused');
select tests.as_test();
select is((select count(*) from public.plans where id in (tests.id('jess-phone'), tests.id('alex-phone'))), 0::bigint,
  'Every refusal leaves nothing behind: no plan made for the step');
select is((select count(*) from public.series where plan_id = tests.id('tom-plan')
    and id in (select id from phone_ids)), 0::bigint,
  'and none of her records');

-- ---------------------------------------------------------------------------
-- Jess brings her phone's plan in.

select tests.as_person('jess');
select is(pg_temp.bring(tests.id('jess-phone'), 'scotland', tests.id('bring-edit')) ->> 'saved', 'new',
  'Jess brings this phone''s plan into Tom''s plan');
select is(public.bring_phone_plan(tests.id('tom-plan'), tests.id('jess-phone'), 'scotland', tests.id('bring-edit'),
    '2026-11-22T10:00:00Z') ->> 'saved', 'already',
  'The move sent again, as after an answer lost on the way back, changes nothing, and says it''s done (D665)');

select tests.as_test();
select is((select count(*) from public.plans where id = tests.id('jess-phone')), 0::bigint,
  'The plan made for the step is gone');
select is((select count(*) from public.plan_members where person_id = tests.id('jess') and left_at is null),
  1::bigint, 'Jess is in one plan: Tom''s');
select is((select count(*) from public.accounts where plan_id = tests.id('tom-plan')
    and id in (select id from phone_ids)), 4::bigint,
  'Her four accounts are in it');
select is_empty($$ select a.id from public.accounts a where a.plan_id = tests.id('tom-plan')
    and a.id in (select id from phone_ids) and (a.private_to is distinct from tests.id('jess')
      or a.belongs_to is distinct from tests.id('jess')) $$,
  'each private to her');
select is((select count(*) from public.series where plan_id = tests.id('tom-plan') and id in (select id from phone_ids)
    and private_to = tests.id('jess')), (select count(*) from phone_ids p
      join phone_writes w on true, jsonb_array_elements(w.writes) e where e ->> 'table' = 'series'
      and (e ->> 'id')::uuid = p.id), 'and every payment, private to her');
select is((select main_pay_family_id from public.settings where plan_id = tests.id('tom-plan')
    and private_to = tests.id('jess')), tests.id('jess-pay'),
  'Her settings in Tom''s plan stay hers, with her pay as main pay, as she had none');
select is((select count(*) from public.settings where plan_id = tests.id('tom-plan')
    and private_to = tests.id('jess')), 1::bigint, 'one settings row for her');
select is((select count(*) from public.edits where id = tests.id('bring-edit') and private_to = tests.id('jess')
    and kind = 'join-with-plan'), 1::bigint, 'The move is one change of hers, private to her');

-- ---------------------------------------------------------------------------
-- Tom gets nothing of it.

select tests.as_person('tom');
select is_empty($$ select * from tests.rows_naming((select array_agg(id::text) from phone_ids)) $$,
  'No row Tom can read names anything she brought');
select is((select count(*) from jsonb_array_elements(public.plan_changes(tests.id('tom-plan'), 0, 0) -> 'rows') r
    where (r -> 'row' ->> 'id')::uuid in (select id from phone_ids)), 0::bigint,
  'Bringing the plan down gives him none of it');
select is_empty($$ select 1 from jsonb_array_elements(public.plan_activity(tests.id('tom-plan')) -> 'edits') e
    where (e ->> 'id')::uuid = tests.id('bring-edit') or e ->> 'kind' in ('join-with-plan', 'first-copy') $$,
  'His Activity shows nothing of it');
select is((select count(*) from public.notices where for_person = tests.id('tom')), 0::bigint, 'and nobody tells him');

-- Jess's phone brings it all down, with her own things.
select tests.as_person('jess');
select is((select count(*) from jsonb_array_elements(public.plan_changes(tests.id('tom-plan'), 0, 0) -> 'rows') r
    where (r -> 'row' ->> 'id')::uuid in (select id from phone_ids)), (select count(*)
      from phone_writes w, jsonb_array_elements(w.writes) e
      where e ->> 'table' not in ('payment_changes', 'ticks', 'settings', 'pay_adjustment_details')),
  'Jess''s phone brings everything she brought down, with the ids her phone works out for this plan');

-- ---------------------------------------------------------------------------
-- "Can view only" brings their own plan in too (D302).

select tests.as_person('tom');
select public.change_role(tests.id('tom-plan'), tests.id('jess'), 'viewer');
select tests.as_person('jess');
select is(pg_temp.bring(tests.id('jess-second-phone'), 'scotland', gen_random_uuid(),
    jsonb_build_array(jsonb_build_object('table', 'accounts', 'id', tests.id('jess-second-account'),
      'version', null, 'row', jsonb_build_object('name', 'Jess cash', 'kind', 'current', 'warning_level', 0))))
    ->> 'saved',
  'new', 'With "Can view only", Jess brings another phone''s plan in: its accounts are her own');
select tests.as_test();
select is((select private_to from public.accounts where id = tests.id('jess-second-account')), tests.id('jess'),
  'private to her');

-- ---------------------------------------------------------------------------
-- Part by part, as a big plan goes up: each part a request of its own, as a
-- signed-in request has 8 seconds (from the outside review, D665).

select tests.as_person('tom');
select public.change_role(tests.id('tom-plan'), tests.id('jess'), 'editor');
select tests.as_person('jess');
select is(pg_temp.refusal($$ select public.bring_phone_part(tests.id('tom-plan'), tests.id('jess-third-phone'),
    'scotland', 'england-and-wales', false, gen_random_uuid(), '2026-11-22T12:00:00Z', '[]'::jsonb) $$),
  'not-started', 'A part before the first is refused: nothing is on its way');
select is(pg_temp.refusal($$ select public.bring_phone_plan(tests.id('tom-plan'), tests.id('jess-third-phone'),
    'scotland', gen_random_uuid(), '2026-11-22T12:00:00Z') $$),
  'not-started', 'and so is the move');
select is(public.bring_phone_part(tests.id('tom-plan'), tests.id('jess-third-phone'), 'scotland', 'england-and-wales',
    true, gen_random_uuid(), '2026-11-22T12:00:00Z', jsonb_build_array(jsonb_build_object('table', 'accounts',
      'id', tests.id('third-account'), 'version', null,
      'row', jsonb_build_object('name', 'Jess wallet', 'kind', 'current', 'warning_level', 0)))) ->> 'saved', 'new',
  'The first part: its account');
select is((select count(*) from public.plan_members where plan_id = tests.id('jess-third-phone')), 0::bigint,
  'While it''s on its way, her other phones never see it as a plan of hers');
select is(public.bring_phone_part(tests.id('tom-plan'), tests.id('jess-third-phone'), 'scotland', 'england-and-wales',
    false, gen_random_uuid(), '2026-11-22T12:00:00Z', jsonb_build_array(jsonb_build_object('table', 'series',
      'id', tests.id('third-series'), 'version', null, 'row', jsonb_build_object('account_id', tests.id('third-account'),
        'name', 'Bus pass', 'direction', 'out', 'type', 'other', 'amount', 2500, 'start_date', '2026-12-01',
        'schedule', '{"kind":"once"}'::jsonb, 'end_rule', '{"kind":"never"}'::jsonb, 'holiday_rule', 'keep',
        'family_id', tests.id('third-series'), 'family_created_at', '2026-11-22T12:00:00Z', 'is_estimate', false))))
    ->> 'saved', 'new', 'The next part, in a request of its own: a payment on it');
select tests.as_person('tom');
select is((select count(*) from public.accounts where id = tests.id('third-account')), 0::bigint,
  'Tom reads nothing of it on its way');
select tests.as_person('jess');
select is(public.bring_phone_plan(tests.id('tom-plan'), tests.id('jess-third-phone'), 'scotland',
    tests.id('third-edit'), '2026-11-22T12:00:01Z') ->> 'saved', 'new', 'Then the move');
select tests.as_test();
select is((select private_to from public.series where id = tests.id('third-series') and plan_id = tests.id('tom-plan')),
  tests.id('jess'), 'Both parts are in Tom''s plan, private to her');

-- Starting again clears what was left on its way, and so does an hour.
select tests.as_person('jess');
select public.bring_phone_part(tests.id('tom-plan'), tests.id('left-phone'), 'scotland', 'england-and-wales', true,
  gen_random_uuid(), '2026-11-22T13:00:00Z', '[]'::jsonb);
select public.bring_phone_part(tests.id('tom-plan'), tests.id('next-phone'), 'scotland', 'england-and-wales', true,
  gen_random_uuid(), '2026-11-22T13:00:00Z', '[]'::jsonb);
select tests.as_test();
select is((select count(*) from public.plans where id = tests.id('left-phone')), 0::bigint,
  'Starting again removes the plan left on its way');
update app.plans_being_brought set started_at = now() - interval '61 minutes' where plan_id = tests.id('next-phone');
select is(app.forget_plans_left_on_the_way(), 1, 'One left over an hour goes');
select is((select count(*) from public.plans where id = tests.id('next-phone')), 0::bigint, 'and nothing of it stays');
select is((select count(*) from public.plan_members where person_id = tests.id('jess') and left_at is null),
  1::bigint, 'Jess is in one plan');

select * from finish();
rollback;
