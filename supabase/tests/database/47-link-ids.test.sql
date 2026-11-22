-- Step 4l, item 64 (D658): a private link's id names its person, so Jess
-- and Tom can each link the same shared payment to a debt or goal of their
-- own, and the links already saved move to their new ids.
--
-- Proves: both links are saved, each read only by its person; the server
-- works the ids out exactly as the phone does; and the move of the links
-- already saved keeps everything in them, marks the old ones removed so
-- every phone hears, touches nothing else, and moves nothing twice.

begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

select tests.make_jess_and_tom('editor');

-- The same sum as the phone's (apps/web/test/unit/sync-ids.test.ts).
select is(app.link_id('0190a3d0-0000-7000-8000-000000000001', 'family-debt', '0190a3d0-0000-7000-8000-0000000000aa',
    '0190a3d0-0000-7000-8000-0000000000bb'),
  app.derived_id('0190a3d0-0000-7000-8000-000000000001', 'family-debt', '0190a3d0-0000-7000-8000-0000000000aa',
    '0190a3d0-0000-7000-8000-0000000000bb'),
  'A link''s id is its plan, its kind, what it''s for and whose it is');
select is(app.link_id('0190a3d0-0000-7000-8000-000000000001', 'family-debt', '0190a3d0-0000-7000-8000-0000000000aa',
    '0190a3d0-0000-7000-8000-0000000000bb'), '6edba2d9-2684-82d8-afaa-89931306246a'::uuid,
  'which the phone works out the same (apps/web/test/unit/sync-ids.test.ts)');

-- Tom's own loan. Jess's card is private to her (the fixture).
select tests.in_an_edit('tom');
insert into public.debts (id, plan_id, private_to, belongs_to, name, kind, balance, balance_on, balance_at, starting_balance)
values (tests.id('tom-loan'), tests.id('plan'), tests.id('tom'), tests.id('tom'), 'Tom loan', 'loan',
  50000, '2026-11-01', '2026-11-01T09:00:00Z', 50000);
select tests.as_test();
create temporary table kept (name text primary key, value uuid);
grant all on kept to authenticated;
insert into kept values
  ('jess-link', app.link_id(tests.id('plan'), 'family-debt', tests.id('rent'), tests.id('jess'))),
  ('tom-link', app.link_id(tests.id('plan'), 'family-debt', tests.id('rent'), tests.id('tom')));

-- Each links shared Rent to a debt of their own, as each phone saves it.
select tests.in_an_edit('jess');
insert into public.private_links (id, plan_id, family_id, debt_id)
values ((select value from kept where name = 'jess-link'), tests.id('plan'), tests.id('rent'), tests.id('jess-card'));
select tests.in_an_edit('tom');
select lives_ok($$ insert into public.private_links (id, plan_id, family_id, debt_id)
    values ((select value from kept where name = 'tom-link'), tests.id('plan'), tests.id('rent'), tests.id('tom-loan')) $$,
  'Tom links the same shared payment to his own loan, after Jess linked it to her card');

select tests.as_person('jess');
select is((select array_agg(debt_id) from public.private_links where family_id = tests.id('rent') and not deleted),
  array[tests.id('jess-card')], 'Jess reads only her own link');
select tests.as_person('tom');
select is((select array_agg(debt_id) from public.private_links where family_id = tests.id('rent') and not deleted),
  array[tests.id('tom-loan')], 'Tom reads only his');
select is_empty($$ select 1 from jsonb_array_elements(public.plan_changes(tests.id('plan'), 0, 0) -> 'rows') r
    where r::text like '%' || tests.id('jess-card') || '%' $$,
  'and bringing the plan down gives him nothing of hers');

-- ---------------------------------------------------------------------------
-- Links saved before step 4l, with the id that didn't name the person.

select tests.as_test();
delete from public.private_links where plan_id = tests.id('plan');
insert into public.private_links (id, plan_id, private_to, family_id, debt_id, tick_id, in_debt_update)
values
  (app.derived_id(tests.id('plan'), 'family-debt', tests.id('rent')::text), tests.id('plan'), tests.id('jess'),
    tests.id('rent'), tests.id('jess-card'), null, null),
  (app.derived_id(tests.id('plan'), 'tick-debt', tests.id('rent-tick')::text), tests.id('plan'), tests.id('jess'),
    null, null, tests.id('rent-tick'), tests.id('jess-card'));
create temporary table before_move as select * from public.private_links where plan_id = tests.id('plan');
create temporary table edits_before as select count(*) as n from public.edits;
create temporary table others_before as
  select id, version from public.private_links where plan_id <> tests.id('plan');

select is(app.give_links_their_person() >= 2, true, 'The links saved before step 4l move to ids that name their person');
select is((select count(*) from public.private_links l join before_move b on b.id = l.id
    where l.deleted and l.version = b.version + 1), 2::bigint,
  'the old ones are marked removed, so every phone hears');
select set_eq($$ select l.id, l.family_id, l.debt_id, l.tick_id, l.in_debt_update, l.private_to
    from public.private_links l where l.plan_id = tests.id('plan') and not l.deleted $$,
  $$ values
    (app.link_id(tests.id('plan'), 'family-debt', tests.id('rent'), tests.id('jess')), tests.id('rent'),
      tests.id('jess-card'), null::uuid, null::uuid, tests.id('jess')),
    (app.link_id(tests.id('plan'), 'tick-debt', tests.id('rent-tick'), tests.id('jess')), null, null,
      tests.id('rent-tick'), tests.id('jess-card'), tests.id('jess')) $$,
  'and each new one holds exactly what the old one did, with the id her phone works out');
select is(app.give_links_their_person(), 0, 'Run again, it moves nothing');
select is_empty($$ select o.id from others_before o join public.private_links l on l.id = o.id
    where l.version <> o.version $$,
  'and other plans'' links that already had their new ids weren''t touched');
select is((select count(*) from public.edits), (select n from edits_before),
  'The move is no one''s change: nothing new in Activity');

select tests.as_person('jess');
select is((select count(*) from jsonb_array_elements(public.plan_changes(tests.id('plan'), 0, 0) -> 'rows') r
    where r ->> 'table' = 'private_links' and (r -> 'row' ->> 'deleted')::boolean = false), 2::bigint,
  'Jess''s phone brings down her two links with their new ids');
select tests.as_person('tom');
select is((select count(*) from jsonb_array_elements(public.plan_changes(tests.id('plan'), 0, 0) -> 'rows') r
    where r ->> 'table' = 'private_links'), 0::bigint, 'and Tom''s phone none of them, old or new');

select * from finish();
rollback;
