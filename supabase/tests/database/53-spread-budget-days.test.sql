-- Step 4q-2, question 41 (D749): a day of a budget spread across the days
-- taken lower on its own, kept as the budget's one-off change for that day,
-- with how much less it leaves (`taken_off`).
--
-- Proves: it's saved like any change, as the phone sends it; only a budget's
-- change can hold it, never a payment's, and never nothing or less than
-- nothing; in a shared account the partner reads it and Activity gives him
-- how much was taken off, so his phone can say "Jess took £4.80 off Joint
-- food"; on a private account nothing of it reaches him; "Can view only"
-- can't take anything off a shared day; and a phone that doesn't send the
-- column, as the version before this step, keeps what's there.

begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

select tests.make_jess_and_tom('editor');

-- One day of a budget taken lower, as the phone sends it (D749).
create function pg_temp.day(name text, budget text, day text, taken bigint) returns jsonb
language sql as $$
  select jsonb_build_object('table', 'payment_changes', 'id', tests.id(name), 'version', null,
    'row', jsonb_build_object('budget_id', tests.id(budget), 'original_date', day,
      'payment_number', null, 'amount', null, 'taken_off', taken, 'list_order', 0))
$$;
grant execute on function pg_temp.day(text, text, text, bigint) to authenticated;

create function pg_temp.take_off(edit text, writes jsonb) returns jsonb language sql as $$
  select public.save_edit(tests.id('plan'), tests.id(edit), '2026-11-06T09:20:00Z',
    'take-off-spending-money', writes)
$$;
grant execute on function pg_temp.take_off(text, jsonb) to authenticated;

create function pg_temp.activity(edit text) returns jsonb language sql as $$
  select e from jsonb_array_elements(public.plan_activity(tests.id('plan')) -> 'edits') e
  where (e ->> 'id')::uuid = tests.id(edit)
$$;
grant execute on function pg_temp.activity(text) to authenticated;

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
-- 1. The column, and what it can hold.

select has_column('public', 'payment_changes', 'taken_off',
  'A change can say how much less a day of a budget leaves (D749)');

select tests.as_test();
select is(pg_temp.refusal($$ insert into public.payment_changes (id, plan_id, series_id, original_date,
    payment_number, taken_off) values (tests.id('on-a-payment'), tests.id('plan'), tests.id('rent'),
    '2026-12-01', 1, 480) $$), '23514',
  'Only a budget''s change can hold it, never a payment''s');
select is(pg_temp.refusal($$ insert into public.payment_changes (id, plan_id, budget_id, original_date,
    taken_off) values (tests.id('nothing-off'), tests.id('plan'), tests.id('joint-food'), '2026-11-07', 0) $$),
  '23514', 'and never nothing');
select is(pg_temp.refusal($$ insert into public.payment_changes (id, plan_id, budget_id, original_date,
    taken_off) values (tests.id('less-than-nothing'), tests.id('plan'), tests.id('joint-food'), '2026-11-07', -480) $$),
  '23514', 'or less than nothing');

-- ---------------------------------------------------------------------------
-- 2. Jess takes £4.80 off Fri 6 Nov of Joint food: shared, so Tom sees it.

select tests.as_person('jess');
select is(pg_temp.take_off('jess-joint-day', jsonb_build_array(pg_temp.day('joint-day', 'joint-food',
    '2026-11-06', 480))) ->> 'saved', 'new', 'Jess takes £4.80 off Fri 6 Nov of the joint food budget');
select tests.as_test();
select is((select taken_off::bigint from public.payment_changes where id = tests.id('joint-day')), 480::bigint,
  'It''s kept as £4.80 less that day');

select tests.as_person('tom');
select is((select taken_off::bigint from public.payment_changes where budget_id = tests.id('joint-food')
    and original_date = '2026-11-06'), 480::bigint, 'Tom reads it');
select is((pg_temp.activity('jess-joint-day') -> 'records' -> 0 -> 'after' ->> 'taken_off')::bigint, 480::bigint,
  'and his Activity has how much was taken off, for "Jess took £4.80 off Joint food"');

-- A phone that doesn't send the column, as the version before this step,
-- changes the record without wiping what's taken off (app.sent_columns).
select tests.as_person('jess');
select is(public.save_edit(tests.id('plan'), tests.id('jess-note'), '2026-11-06T09:30:00Z', 'just-this-one',
    jsonb_build_array(jsonb_build_object('table', 'payment_changes', 'id', tests.id('joint-day'),
      'version', (select version from public.payment_changes where id = tests.id('joint-day')),
      'row', jsonb_build_object('budget_id', tests.id('joint-food'), 'original_date', '2026-11-06',
        'payment_number', null, 'amount', null, 'list_order', 0)))) ->> 'saved', 'new',
  'A change saved without the column is saved');
select tests.as_test();
select is((select taken_off::bigint from public.payment_changes where id = tests.id('joint-day')), 480::bigint,
  'and what was taken off that day stays');

-- ---------------------------------------------------------------------------
-- 3. Jess's own Food: private, so nothing of it reaches Tom.

select tests.as_person('jess');
select is(pg_temp.take_off('jess-own-day', jsonb_build_array(pg_temp.day('jess-day', 'jess-food',
    '2026-11-06', 500))) ->> 'saved', 'new', 'Jess takes £5.00 off a day of her own Food budget');
select tests.as_person('tom');
select is_empty($$ select 1 from public.payment_changes where id = tests.id('jess-day')
    or budget_id = tests.id('jess-food') $$, 'Tom can''t read it, nor anything of her budget''s days');

-- ---------------------------------------------------------------------------
-- 4. "Can view only": nothing taken off a shared day (D292).

select tests.as_test();
update public.plan_members set role = 'viewer' where person_id = tests.id('tom');
select tests.as_person('tom');
select is(pg_temp.refusal($$ select pg_temp.take_off('tom-joint-day', jsonb_build_array(
    pg_temp.day('tom-joint-day', 'joint-food', '2026-11-07', 480))) $$), '42501',
  'Tom, who can view only, can''t take a day off the joint food budget: the server refuses');
select tests.as_test();
select is((select count(*) from public.payment_changes where id = tests.id('tom-joint-day')), 0::bigint,
  'and nothing is saved');

select * from finish();
rollback;
