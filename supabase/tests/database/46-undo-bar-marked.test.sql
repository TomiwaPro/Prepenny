-- Step 4l, item 62 (D657): an undo from the undo bar marks the change it
-- undid as undone in Activity, as Activity's own undo does (D457).
--
-- Proves: marked only for the person's own change, not undone already, when
-- the undo put every record back exactly as it was, with nothing in between;
-- otherwise the undo is still saved, unmarked; nobody can mark anyone
-- else's change; sent twice, nothing more changes; and the partner sees the
-- same "Undone" on a shared change, and nothing of a private one.

begin;
create extension if not exists pgtap with schema extensions;

select plan(19);

select tests.make_jess_and_tom('editor');

-- Rent's amount as a write, as a phone sends one, at the version it saw.
create function pg_temp.rent(amount bigint) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('table', 'series', 'id', tests.id('rent'),
    'version', (select version from public.series where id = tests.id('rent')),
    'row', jsonb_build_object('amount', amount)))
$$;
grant execute on function pg_temp.rent(bigint) to authenticated;

-- Whether Activity says a change is undone, for whoever is asking.
create function pg_temp.undone(edit uuid) returns boolean language sql as $$
  select (e ->> 'undone')::boolean from jsonb_array_elements(public.plan_activity(tests.id('plan')) -> 'edits') e
  where (e ->> 'id')::uuid = edit
$$;
grant execute on function pg_temp.undone(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Jess changes Rent, then taps Undo on the bar.

select tests.as_person('jess');
select public.save_edit(tests.id('plan'), tests.id('change-1'), '2026-11-07T10:00:00Z', 'just-this-one',
  pg_temp.rent(115000));
select is(public.save_undo(tests.id('plan'), tests.id('undo-1'), '2026-11-07T10:00:05Z', pg_temp.rent(110000),
    tests.id('change-1')) ->> 'saved', 'new', 'The undo bar''s undo is saved, saying which change it undoes');
select is(pg_temp.undone(tests.id('change-1')), true, 'Activity says the change is undone');
select is((select e ->> 'undoes' from jsonb_array_elements(public.plan_activity(tests.id('plan')) -> 'edits') e
    where (e ->> 'id')::uuid = tests.id('undo-1')), tests.id('change-1')::text,
  'and the undo says which change it undid');
select is((select (e ->> 'can_undo')::boolean from jsonb_array_elements(public.plan_activity(tests.id('plan'))
    -> 'edits') e where (e ->> 'id')::uuid = tests.id('change-1')), false,
  'The undone change has no "Undo this change"');
select is((select (e ->> 'can_undo')::boolean from jsonb_array_elements(public.plan_activity(tests.id('plan'))
    -> 'edits') e where (e ->> 'id')::uuid = tests.id('undo-1')), true,
  'and the undo can be undone in turn, as in Activity (D87)');
select tests.as_person('tom');
select is(pg_temp.undone(tests.id('change-1')), true, 'Tom sees the same "Undone" on the shared change');
select tests.as_person('jess');
select is(public.save_undo(tests.id('plan'), tests.id('undo-1'), '2026-11-07T10:00:05Z', pg_temp.rent(110000),
    tests.id('change-1')) ->> 'saved', 'already', 'Sent twice, it changes nothing the second time');
select tests.as_test();
select is((select count(*) from public.edits where undone_by = tests.id('undo-1')), 1::bigint,
  'and marks one change');

-- ---------------------------------------------------------------------------
-- Not marked: an undo that doesn't put it back exactly, or with a change
-- by someone else in between, or of someone else's change.

select tests.as_person('jess');
select public.save_edit(tests.id('plan'), tests.id('change-2'), '2026-11-07T11:00:00Z', 'just-this-one',
  pg_temp.rent(120000));
select is(public.save_undo(tests.id('plan'), tests.id('undo-2'), '2026-11-07T11:00:05Z', pg_temp.rent(111000),
    tests.id('change-2')) ->> 'saved', 'new', 'An undo that doesn''t put Rent back as it was is still saved');
select is(pg_temp.undone(tests.id('change-2')), false, 'but the change isn''t marked undone');

select public.save_edit(tests.id('plan'), tests.id('change-3'), '2026-11-07T12:00:00Z', 'just-this-one',
  pg_temp.rent(125000));
select tests.as_person('tom');
select public.save_edit(tests.id('plan'), tests.id('tom-change'), '2026-11-07T12:00:01Z', 'just-this-one',
  pg_temp.rent(130000));
select tests.as_person('jess');
select is(public.save_undo(tests.id('plan'), tests.id('undo-3'), '2026-11-07T12:00:05Z', pg_temp.rent(120000),
    tests.id('change-3')) ->> 'saved', 'new',
  'Tom changed Rent in between: Jess''s undo, made again on his change, is saved');
select is(pg_temp.undone(tests.id('change-3')), false, 'and her change isn''t marked, as his came between');

select is(public.save_undo(tests.id('plan'), tests.id('undo-4'), '2026-11-07T12:01:00Z', pg_temp.rent(125000),
    tests.id('tom-change')) ->> 'saved', 'new',
  'An undo naming Tom''s change is saved as Jess''s own change');
select is(pg_temp.undone(tests.id('tom-change')), false, 'but never marks Tom''s change');
select tests.as_person('tom');
select is(pg_temp.undone(tests.id('tom-change')), false, 'Tom''s Activity says the same');

select tests.as_person('jess');
select is(public.save_undo(tests.id('plan'), tests.id('undo-5'), '2026-11-07T12:02:00Z', pg_temp.rent(110000),
    tests.id('nowhere')) ->> 'saved', 'new', 'An undo naming a change that isn''t there is saved, marking nothing');
select tests.as_test();
select is((select count(*) from public.edits where undone_by in (tests.id('undo-2'), tests.id('undo-3'),
    tests.id('undo-4'), tests.id('undo-5'))), 0::bigint, 'None of those marked anything');

-- ---------------------------------------------------------------------------
-- A private change: marked for Jess, and nothing of it reaches Tom.

select tests.as_person('jess');
select public.save_edit(tests.id('plan'), tests.id('change-private'), '2026-11-07T13:00:00Z', 'just-this-one',
  jsonb_build_array(jsonb_build_object('table', 'series', 'id', tests.id('jess-card-payment'),
    'version', (select version from public.series where id = tests.id('jess-card-payment')),
    'row', jsonb_build_object('amount', 3000))));
select public.save_undo(tests.id('plan'), tests.id('undo-private'), '2026-11-07T13:00:05Z',
  jsonb_build_array(jsonb_build_object('table', 'series', 'id', tests.id('jess-card-payment'),
    'version', (select version from public.series where id = tests.id('jess-card-payment')),
    'row', jsonb_build_object('amount', 2500))), tests.id('change-private'));
select is(pg_temp.undone(tests.id('change-private')), true, 'Jess''s private change is marked undone for her');
select tests.as_person('tom');
select is_empty($$ select 1 from jsonb_array_elements(public.plan_activity(tests.id('plan')) -> 'edits') e
    where (e ->> 'id')::uuid in (tests.id('change-private'), tests.id('undo-private'))
      or e::text like '%' || tests.id('change-private') || '%' $$,
  'and Tom''s Activity has nothing of it, not even which change the undo was for');

select * from finish();
rollback;
