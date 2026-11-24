-- Step 4n (Ideas 2, question 19, D681 to D686): "Take £40.00 off your
-- spending money?" in a shared plan.
--
-- Proves: taking it off spending money is saved like any change, as one
-- edit, a week of a budget as a one-off change on the budget; in a shared
-- account it shows in the partner's Activity, with the copy of the budget
-- his phone needs to say how much came off; on a private account nothing of
-- it reaches him, by any request, not even in an edit that also changed
-- something shared; "Can view only" can't take anything off shared
-- spending money, the server refusing the whole edit, but can still take it
-- off their own (D302); and an undo from the undo bar marks it undone for
-- both people.

begin;
create extension if not exists pgtap with schema extensions;

select plan(22);

select tests.make_jess_and_tom('editor');

-- A week (here a month) of a budget taken lower, as the phone sends it: a
-- one-off change on the budget, found by the day it starts (D682).
create function pg_temp.week(name text, budget text, starts text, amount bigint) returns jsonb
language sql as $$
  select jsonb_build_object('table', 'payment_changes', 'id', tests.id(name), 'version', null,
    'row', jsonb_build_object('budget_id', tests.id(budget), 'original_date', starts,
      'payment_number', null, 'amount', amount, 'list_order', 0))
$$;
grant execute on function pg_temp.week(text, text, text, bigint) to authenticated;

create function pg_temp.take_off(edit text, writes jsonb) returns jsonb language sql as $$
  select public.save_edit(tests.id('plan'), tests.id(edit), '2026-11-06T09:20:00Z',
    'take-off-spending-money', writes)
$$;
grant execute on function pg_temp.take_off(text, jsonb) to authenticated;

-- The edit as Activity gives it to whoever is asking, or null.
create function pg_temp.activity(edit text) returns jsonb language sql as $$
  select e from jsonb_array_elements(public.plan_activity(tests.id('plan')) -> 'edits') e
  where (e ->> 'id')::uuid = tests.id(edit)
$$;
grant execute on function pg_temp.activity(text) to authenticated;

-- A refusal's code, as the phone gets it.
create function pg_temp.refusal(statement text) returns text language plpgsql as $$
begin
  execute statement;
  return 'no refusal';
exception when others then
  return sqlstate;
end;
$$;
grant execute on function pg_temp.refusal(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Jess takes £100.00 off this month's Joint food: shared, so Tom sees it.

select tests.as_person('jess');
select is(pg_temp.take_off('jess-joint', jsonb_build_array(pg_temp.week('joint-week', 'joint-food',
    '2026-11-01', 20000))) ->> 'saved', 'new', 'Jess takes £100.00 off the joint food budget this month');
select tests.as_test();
select is((select private_to from public.payment_changes where id = tests.id('joint-week')), null,
  'It''s shared, as the joint account is (D290)');
select is((select amount::bigint from public.payment_changes where id = tests.id('joint-week')), 20000::bigint,
  'and the month is £200.00 now');

select tests.as_person('tom');
select is((select amount::bigint from public.payment_changes where budget_id = tests.id('joint-food')),
  20000::bigint, 'Tom reads the joint food budget''s lower month');
select is(pg_temp.activity('jess-joint') ->> 'kind', 'take-off-spending-money',
  'It''s in his Activity, as any change is');
select is(pg_temp.activity('jess-joint') ->> 'by', tests.id('jess')::text, 'made by Jess');
select is((pg_temp.activity('jess-joint') -> 'records' -> 0 -> 'after' ->> 'amount')::bigint, 20000::bigint,
  'with the month''s new amount');
select is((pg_temp.activity('jess-joint') -> 'records' -> 0 -> 'context' ->> 'amount')::bigint, 30000::bigint,
  'and the budget as it was, so his phone can say "Jess took £100.00 off Joint food"');
select isnt_empty($$ select 1 from jsonb_array_elements(public.plan_changes(tests.id('plan'), 0, 0) -> 'rows') r
    where r::text like '%' || tests.id('joint-week') || '%' $$,
  'and his phone brings it down');

-- ---------------------------------------------------------------------------
-- 2. Jess takes £50.00 off her own Food: private, so nothing reaches Tom.

select tests.as_person('jess');
select is(pg_temp.take_off('jess-own', jsonb_build_array(pg_temp.week('jess-week', 'jess-food',
    '2026-11-01', 15000))) ->> 'saved', 'new', 'Jess takes £50.00 off her own Food budget');
select tests.as_test();
select is((select private_to from public.payment_changes where id = tests.id('jess-week')), tests.id('jess'),
  'It''s private to her, as her account is (D290)');

select tests.as_person('tom');
select is_empty($$ select 1 from public.payment_changes where id = tests.id('jess-week')
    or budget_id = tests.id('jess-food') $$, 'Tom can''t read it');
select is(pg_temp.activity('jess-own'), null, 'His Activity has nothing of it');
select is_empty($$ select r from jsonb_array_elements(public.plan_changes(tests.id('plan'), 0, 0) -> 'rows') r
    where r::text like '%' || tests.id('jess-week') || '%' or r::text like '%15000%' $$,
  'and bringing the plan down gives him nothing of it');

-- One edit with both: Tom sees the shared part only.
select tests.as_person('jess');
select is(pg_temp.take_off('jess-both', jsonb_build_array(
    pg_temp.week('joint-week-2', 'joint-food', '2026-12-01', 25000),
    pg_temp.week('jess-week-2', 'jess-food', '2026-12-01', 17000))) ->> 'saved', 'new',
  'Jess takes it off both budgets in one change');
select tests.as_person('tom');
select is(jsonb_array_length(pg_temp.activity('jess-both') -> 'records'), 1,
  'Tom''s Activity shows the change with the joint budget''s month only');
select is_empty($$ select 1 where pg_temp.activity('jess-both')::text like '%' || tests.id('jess-week-2') || '%'
    or pg_temp.activity('jess-both')::text like '%' || tests.id('jess-food') || '%' $$,
  'and nothing of Jess''s own budget, not even its id');

-- ---------------------------------------------------------------------------
-- 3. "Can view only": nothing shared, but still his own (D292, D302).

select tests.as_test();
update public.plan_members set role = 'viewer' where person_id = tests.id('tom');
select tests.as_person('tom');
select is(pg_temp.refusal($$ select pg_temp.take_off('tom-joint', jsonb_build_array(
    pg_temp.week('tom-joint-week', 'joint-food', '2027-01-01', 10000))) $$), '42501',
  'Tom, who can view only, can''t take anything off the joint food budget: the server refuses');
select tests.as_test();
select is((select count(*) from public.payment_changes where id = tests.id('tom-joint-week')), 0::bigint,
  'and nothing is saved');

select tests.as_person('tom');
select public.save_edit(tests.id('plan'), tests.id('tom-budget'), '2026-11-06T09:00:00Z', 'add-budget',
  jsonb_build_array(jsonb_build_object('table', 'budgets', 'id', tests.id('tom-food'), 'version', null,
    'row', jsonb_build_object('account_id', tests.id('tom-current'), 'name', 'Tom food', 'amount', 6000,
      'every', 'week', 'leaves', 'at-start', 'roll_over', false, 'starts_on', '2026-11-06',
      'made_at', '2026-11-06T09:00:00Z', 'list_order', 0))));
select is(pg_temp.take_off('tom-own', jsonb_build_array(pg_temp.week('tom-week', 'tom-food',
    '2026-11-06', 2000))) ->> 'saved', 'new', 'but he can take it off his own private budget');
select tests.as_person('jess');
select is_empty($$ select 1 from public.payment_changes where id = tests.id('tom-week') $$,
  'and Jess sees nothing of his');

-- ---------------------------------------------------------------------------
-- 4. Undo from the undo bar marks Jess's change undone, for both of them.

select tests.as_test();
update public.plan_members set role = 'editor' where person_id = tests.id('tom');
select tests.as_person('jess');
select public.save_undo(tests.id('plan'), tests.id('jess-joint-undo'), '2026-11-06T09:21:00Z',
  jsonb_build_array(jsonb_build_object('table', 'payment_changes', 'id', tests.id('joint-week'),
    'version', (select version from public.payment_changes where id = tests.id('joint-week')),
    'row', null)), tests.id('jess-joint'));
select tests.as_person('tom');
select is((pg_temp.activity('jess-joint') ->> 'undone')::boolean, true,
  'Jess''s Undo puts the month back, and Tom''s Activity says it''s undone');

select * from finish();
rollback;
