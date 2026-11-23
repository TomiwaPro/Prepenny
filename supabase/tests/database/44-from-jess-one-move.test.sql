-- Step 4l, item 52 (D654): "From Jess" becomes one move between two shared
-- accounts when Jess shares her own account, where sharing was refused.
--
-- Proves: each pair of halves becomes one move, from the account the money
-- leaves to the one it arrives in, keeping her half's name, note, one-off
-- changes and ticks, and the shared goal the shared half was kept towards;
-- the shared half goes with its own copies; it's all one step, or nothing;
-- a pair kept towards two goals is still refused; and Tom gets nothing that
-- was private: not her half as it was, nor its history from before.

begin;
create extension if not exists pgtap with schema extensions;

select plan(36);

select tests.make_jess_alone();

create function pg_temp.refusal(statement text) returns text language plpgsql as $$
declare
  code text;
  ids text;
begin
  execute statement;
  return 'no refusal';
exception when others then
  get stacked diagnostics code = message_text, ids = pg_exception_detail;
  return code || coalesce(' ' || nullif(ids, ''), '');
end;
$$;
grant execute on function pg_temp.refusal(text) to authenticated;

-- Tom joins with "Can edit", and Jess shares the joint account.
select tests.as_person('jess');
create temporary table kept (name text primary key, value text);
grant all on kept to authenticated;
insert into kept select 'link', public.make_invite(tests.id('plan'), 'editor', 'Jess', null) ->> 'token';
select tests.as_person('tom');
select public.ask_to_join((select value from kept where name = 'link'), 'Tom');
select tests.as_person('jess');
select public.answer_join((select (public.hello() -> 'join_requests' -> 0 ->> 'invite')::uuid), true);
select public.share_accounts(tests.id('plan'), array[tests.id('joint')], gen_random_uuid(), '2026-11-07T09:00:00Z');

-- Jess's money kept as hers in the joint account (D16), as her phone saves
-- it: two halves, each with the same one-off change and tick (D94).
--  1. "Bills money", £600 a month from her current account into Joint: "From Jess".
--  2. "Pocket money", £50 a month from Joint into her current account: "To Jess".
--  3. "Holiday fund", £20 a month from her current account into a shared goal in Joint.
select tests.in_an_edit('jess');
insert into public.goals (id, plan_id, name, target, account_id)
values (tests.id('joint-holiday'), tests.id('plan'), 'Joint holiday', 100000, tests.id('joint'));
insert into public.series (id, plan_id, account_id, name, direction, type, amount, start_date,
  schedule, end_rule, holiday_rule, family_id, family_created_at, locked_to, goal_id)
values
  (tests.id('from-jess'), tests.id('plan'), tests.id('joint'), 'From Jess', 'in', 'savings', 60000, '2026-11-28',
    '{"kind":"monthly","every":1,"on":{"kind":"day","day":28}}', '{"kind":"never"}', 'working-day-before',
    tests.id('from-jess'), '2026-11-07T08:00:00Z', tests.id('jess'), null),
  (tests.id('to-jess'), tests.id('plan'), tests.id('joint'), 'To Jess', 'out', 'savings', 5000, '2026-11-15',
    '{"kind":"monthly","every":1,"on":{"kind":"day","day":15}}', '{"kind":"never"}', 'keep',
    tests.id('to-jess'), '2026-11-07T08:00:00Z', tests.id('jess'), null),
  (tests.id('goal-half'), tests.id('plan'), tests.id('joint'), 'From Jess', 'in', 'savings', 2000, '2026-11-20',
    '{"kind":"monthly","every":1,"on":{"kind":"day","day":20}}', '{"kind":"never"}', 'keep',
    tests.id('goal-half'), '2026-11-07T08:00:00Z', tests.id('jess'), tests.id('joint-holiday'));
insert into public.series (id, plan_id, account_id, name, note, direction, type, amount, start_date,
  schedule, end_rule, holiday_rule, family_id, family_created_at, mirrored_by)
values
  (tests.id('bills-money'), tests.id('plan'), tests.id('jess-current'), 'Bills money', 'For the joint bills',
    'out', 'savings', 60000, '2026-11-28', '{"kind":"monthly","every":1,"on":{"kind":"day","day":28}}',
    '{"kind":"never"}', 'working-day-before', tests.id('bills-money'), '2026-11-07T08:00:00Z', tests.id('from-jess')),
  (tests.id('pocket-money'), tests.id('plan'), tests.id('jess-current'), 'Pocket money', 'Secret note',
    'in', 'savings', 5000, '2026-11-15', '{"kind":"monthly","every":1,"on":{"kind":"day","day":15}}',
    '{"kind":"never"}', 'keep', tests.id('pocket-money'), '2026-11-07T08:00:00Z', tests.id('to-jess')),
  (tests.id('holiday-fund'), tests.id('plan'), tests.id('jess-current'), 'Holiday fund', null,
    'out', 'savings', 2000, '2026-11-20', '{"kind":"monthly","every":1,"on":{"kind":"day","day":20}}',
    '{"kind":"never"}', 'keep', tests.id('holiday-fund'), '2026-11-07T08:00:00Z', tests.id('goal-half'));
insert into public.payment_changes (id, plan_id, series_id, original_date, payment_number, amount, name, note)
values
  (tests.id('bills-change'), tests.id('plan'), tests.id('bills-money'), '2026-12-28', 1, 65000, 'Bills money, Christmas', null),
  (tests.id('from-jess-change'), tests.id('plan'), tests.id('from-jess'), '2026-12-28', 1, 65000, null, null),
  (tests.id('pocket-change'), tests.id('plan'), tests.id('pocket-money'), '2026-12-15', 1, null, null,
    'December pocket money');
insert into public.ticks (id, plan_id, series_id, original_date, payment_number, paid_on, ticked_at, in_balance_update)
values
  (tests.id('bills-tick'), tests.id('plan'), tests.id('bills-money'), '2026-11-28', 0, '2026-11-27',
    '2026-11-27T09:00:00Z', tests.id('jess-balance')),
  (tests.id('from-jess-tick'), tests.id('plan'), tests.id('from-jess'), '2026-11-28', 0, '2026-11-27',
    '2026-11-27T09:00:00Z', null),
  (tests.id('pocket-tick'), tests.id('plan'), tests.id('pocket-money'), '2026-11-15', 0, '2026-11-15',
    '2026-11-15T09:00:00Z', tests.id('jess-balance')),
  (tests.id('to-jess-tick'), tests.id('plan'), tests.id('to-jess'), '2026-11-15', 0, '2026-11-15',
    '2026-11-15T09:00:00Z', null);
-- A later stretch of "Pocket money", removed, as an undone "this and all
-- later ones" leaves it: both halves, removed (from the outside review, D665).
insert into public.series (id, plan_id, account_id, name, direction, type, amount, start_date,
  schedule, end_rule, holiday_rule, family_id, family_created_at, locked_to, split_from, first_number)
values (tests.id('to-jess-2'), tests.id('plan'), tests.id('joint'), 'To Jess', 'out', 'savings', 7000, '2027-01-15',
  '{"kind":"monthly","every":1,"on":{"kind":"day","day":15}}', '{"kind":"never"}', 'keep',
  tests.id('to-jess'), '2026-11-07T08:00:00Z', tests.id('jess'), tests.id('to-jess'), 2);
insert into public.series (id, plan_id, account_id, name, direction, type, amount, start_date,
  schedule, end_rule, holiday_rule, family_id, family_created_at, mirrored_by, split_from, first_number)
values (tests.id('pocket-money-2'), tests.id('plan'), tests.id('jess-current'), 'Pocket money', 'in', 'savings',
  7000, '2027-01-15', '{"kind":"monthly","every":1,"on":{"kind":"day","day":15}}', '{"kind":"never"}', 'keep',
  tests.id('pocket-money'), '2026-11-07T08:00:00Z', tests.id('to-jess-2'), tests.id('pocket-money'), 2);
update public.series set deleted = true where id in (tests.id('pocket-money-2'), tests.id('to-jess-2'));
select tests.as_test();

-- What Tom reads before: the shared halves only, never her own.
select tests.as_person('tom');
select is((select count(*) from public.series where id in (tests.id('bills-money'), tests.id('pocket-money'),
    tests.id('holiday-fund'))), 0::bigint,
  'Before Jess shares her current account, Tom reads none of her own halves');
select is((select count(*) from public.series where id in (tests.id('from-jess'), tests.id('to-jess'),
    tests.id('goal-half')) and not deleted), 3::bigint,
  'only "From Jess" and "To Jess", in the joint account');

-- A pair kept towards two goals can't be one move: still refused, naming it.
select tests.in_an_edit('jess');
update public.series set goal_id = tests.id('jess-goal') where id = tests.id('holiday-fund');
select tests.as_person('jess');
select is(pg_temp.refusal($$ select public.share_accounts(tests.id('plan'), array[tests.id('jess-current')],
    gen_random_uuid(), '2026-11-07T10:00:00Z') $$),
  'share-has-halves ["' || tests.id('holiday-fund') || '"]',
  'A move kept towards her own goal, whose shared half goes towards a shared one, is refused, naming it');
select tests.as_test();
select is((select private_to from public.accounts where id = tests.id('jess-current')), tests.id('jess'),
  'and nothing was shared');
select tests.in_an_edit('jess');
update public.series set goal_id = null where id = tests.id('holiday-fund');

-- ---------------------------------------------------------------------------
-- Jess shares her current account: each pair becomes one move.

select tests.as_person('jess');
select is(public.share_accounts(tests.id('plan'), array[tests.id('jess-current')], tests.id('share-edit'),
    '2026-11-07T10:00:00Z') ->> 'saved', 'new',
  'Jess shares her current account, with money kept as hers in Joint');

select tests.as_test();
select is((select row(direction, account_id, to_account_id, name, note, amount, mirrored_by, locked_to, private_to,
      deleted)::text from public.series where id = tests.id('bills-money')),
  row('transfer', tests.id('jess-current'), tests.id('joint'), 'Bills money', 'For the joint bills', 60000,
    null::uuid, null::uuid, null::uuid, false)::text,
  '"Bills money" is one move from her current account to Joint, shared, with its own name and note');
select is((select row(direction, account_id, to_account_id, name, note, mirrored_by, locked_to, private_to)::text
    from public.series where id = tests.id('to-jess')),
  row('transfer', tests.id('joint'), tests.id('jess-current'), 'Pocket money', 'Secret note', null::uuid,
    null::uuid, null::uuid)::text,
  'Money into her account is one move from Joint: the shared half, which the money leaves from, with her name and note');
select is((select row(deleted, private_to)::text from public.series where id = tests.id('pocket-money')),
  row(true, tests.id('jess'))::text, 'and her half is removed, still hers alone, as anything removed before sharing (D414)');
select is((select note from public.payment_changes where series_id = tests.id('to-jess')
    and original_date = '2026-12-15' and not deleted), 'December pocket money',
  'Its one-off note comes with it, on the move''s own change');
select is((select row(in_balance_update, locked_to, private_to)::text from public.ticks where id = tests.id('to-jess-tick')),
  row(tests.id('jess-balance'), null::uuid, null::uuid)::text,
  'and its tick stays inside her current account''s update, with no lock now');

select is((select row(direction, account_id, to_account_id, goal_id, private_to)::text
    from public.series where id = tests.id('holiday-fund')),
  row('transfer', tests.id('jess-current'), tests.id('joint'), tests.id('joint-holiday'), null::uuid)::text,
  'Money towards the shared goal is a move towards it (D464)');
select is((select array_agg(deleted order by id) from public.series where id in (tests.id('from-jess'),
    tests.id('goal-half'))), array[true, true],
  'The shared halves of money out of her account are gone');
select is((select deleted from public.payment_changes where id = tests.id('from-jess-change')), true,
  'with their one-off change');
select is((select deleted from public.ticks where id = tests.id('from-jess-tick')), true,
  'and their tick');
select is((select row(amount, name, deleted, private_to)::text from public.payment_changes
    where id = tests.id('bills-change')),
  row(65000, 'Bills money, Christmas', false, null::uuid)::text,
  'Her half''s one-off change stays on the move, shared');
select is((select row(paid_on, ticked_at, in_balance_update, deleted, private_to)::text from public.ticks
    where id = tests.id('bills-tick')),
  row('2026-11-27'::date, '2026-11-27T09:00:00Z'::text, tests.id('jess-balance'), false, null::uuid)::text,
  'and its tick, still inside her current account''s update, which is shared now');
select is((select amount_cycle::text || start_date || schedule::text || end_rule::text || holiday_rule
    from public.series where id = tests.id('bills-money')),
  (select amount_cycle::text || start_date || schedule::text || end_rule::text || holiday_rule
    from public.series where id = tests.id('from-jess')),
  'Every amount and date is as it was: the move keeps the money and timing both halves had');
select is(app.family_rules_problem(tests.id('plan'), array[tests.id('bills-money'), tests.id('pocket-money'),
    tests.id('holiday-fund'), tests.id('from-jess'), tests.id('to-jess'), tests.id('goal-half'),
    tests.id('pocket-money')]), null,
  'Every family''s rules hold (D332)');
select is((select count(*) from public.series where plan_id = tests.id('plan') and not deleted
    and (mirrored_by is not null or locked_to is not null)), 0::bigint,
  'No halves are left');
select is((select count(*) from public.edits where kind = 'share-accounts' and id = tests.id('share-edit')
    and private_to is null), 1::bigint,
  'It''s one change, shared, as sharing always is');

-- Each move's records are in the history, as for any change of Jess's.
select is((select count(*) from app.edit_records where edit_id = tests.id('share-edit')
    and record_id in (tests.id('bills-money'), tests.id('from-jess'))), 2::bigint,
  'Both halves are in the change''s history');

-- ---------------------------------------------------------------------------
-- Tom: the move now, and nothing of her half from before.

select tests.as_person('tom');
select is((select name || '|' || coalesce(note, '') from public.series where id = tests.id('bills-money')),
  'Bills money|For the joint bills',
  'Tom reads the move now, as he reads every payment in a shared account');
select is((select count(*) from public.payment_changes where id = tests.id('bills-change') and not deleted), 1::bigint,
  'and its one-off change');
select is_empty($$ select 1 from jsonb_array_elements(public.plan_activity(tests.id('plan')) -> 'edits') e
    where e ->> 'id' <> (select id::text from public.edits where id = tests.id('share-edit'))
      and e::text like '%Bills money%' $$,
  'Tom''s Activity has nothing of "Bills money" from before she shared it');
select is_empty($$ select 1 from jsonb_array_elements(public.plan_activity(tests.id('plan')) -> 'edits') e,
      jsonb_array_elements(e -> 'records') r
    where r -> 'before' is not null and r ->> 'table' = 'series'
      and (r -> 'before' ->> 'id') in (tests.id('bills-money')::text, tests.id('pocket-money')::text,
        tests.id('holiday-fund')::text) $$,
  'nor any copy of her half as it was while private');
select is_empty($$ select 1 from jsonb_array_elements(public.plan_activity(tests.id('plan')) -> 'edits') e
    where e::text like '%Secret note%' and e ->> 'id' <> (select id::text from public.edits where id = tests.id('share-edit')) $$,
  'nor its note from before, in any change');
select is_empty($$ select 1 from jsonb_array_elements(public.plan_activity(tests.id('plan')) -> 'edits') e,
      jsonb_array_elements(e -> 'records') r
    where (e ->> 'id')::uuid <> tests.id('share-edit')
      and (r ->> 'id') in (tests.id('bills-money')::text, tests.id('pocket-money')::text,
        tests.id('holiday-fund')::text, tests.id('bills-tick')::text, tests.id('bills-change')::text) $$,
  'nor even its id, in the change that made the two halves (D664)');
select is((select count(*) from jsonb_array_elements(public.payment_history(tests.id('plan'),
    tests.id('bills-money'), '2026-11-28') -> 'edits') e
    where (e ->> 'id')::uuid <> tests.id('share-edit')), 0::bigint,
  'The move''s History shows Tom nothing from while it was hers alone');
select is_empty($$ select * from tests.readable_rows()
    where readable_rows like 'private_links:%' or readable_rows like 'goals:' || tests.id('jess-goal') || '%' $$,
  'Her private links and her own goal stay hers alone');
select is((select count(*) from public.series where id = tests.id('jess-to-goal')), 1::bigint,
  'Money into her own goal is shared with the account');
select is((select goal_id from public.series where id = tests.id('jess-to-goal')), null,
  'it shows no goal on Tom''s side');

-- Jess's phone, bringing the plan down: the move, with nothing of the halves left.
select tests.as_person('jess');
select is((select count(*) from jsonb_array_elements(public.plan_changes(tests.id('plan'), 0, 0) -> 'rows') r
    where r ->> 'table' = 'series' and (r -> 'row' ->> 'mirrored_by') is not null
      and not (r -> 'row' ->> 'deleted')::boolean), 0::bigint,
  'Jess''s phone brings down no half');
select is((select r -> 'row' ->> 'direction' from jsonb_array_elements(public.plan_changes(tests.id('plan'), 0, 0)
    -> 'rows') r where r -> 'row' ->> 'id' = tests.id('to-jess')::text), 'transfer',
  'and each move as one');

-- Making her current account private again is refused while a move is
-- between it and Joint, as for any money between two shared accounts (D462).
select is(pg_temp.refusal($$ select public.make_private(tests.id('plan'), 'account', tests.id('jess-current'),
    gen_random_uuid(), '2026-11-07T11:00:00Z') $$),
  'move-together ["' || tests.id('joint') || '"]',
  'Making it private again names the money moving to Joint, as for any move between shared accounts');

-- A family never spans two accounts, removed stretches included: "this and
-- all later ones" on the move makes a new stretch, as for any payment (D665).
select tests.in_an_edit('tom');
update public.series set end_rule = '{"kind":"after","count":4}' where id = tests.id('to-jess');
select lives_ok($$ insert into public.series (id, plan_id, account_id, to_account_id, name, direction, type, amount,
    start_date, schedule, end_rule, holiday_rule, family_id, family_created_at, split_from, first_number)
  values (tests.id('to-jess-3'), tests.id('plan'), tests.id('joint'), tests.id('jess-current'), 'Pocket money',
    'transfer', 'savings', 6000, '2027-03-15', '{"kind":"monthly","every":1,"on":{"kind":"day","day":15}}',
    '{"kind":"never"}', 'keep', tests.id('to-jess'), '2026-11-07T08:00:00Z', tests.id('to-jess'), 4) $$,
  'Tom changes the move for this and all later ones: a new stretch of its family is saved');
select tests.as_test();
select is(app.family_rules_problem(tests.id('plan'), array[tests.id('to-jess')]), null, 'and its family''s rules hold');

select * from finish();
rollback;
