-- Step 4l (D663): the status function, cheap to ask. Each part's answer is
-- kept for 60 seconds, and only one request a minute for each part checks it
-- afresh, so the reminders function is started for it at most once a
-- minute, and the database saves a check at most once a minute, however
-- often anyone asks.
-- - Only Supabase's own key can ask: nobody signed in or out.
-- - Saving changes: the first look saves, and is the check; looks for the
--   next 60 seconds give that answer and save nothing.
-- - Every other part: one look a minute is told to check, with what only the
--   database knows; the answer it gives is kept for 60 seconds.
-- - A thousand looks at once start one check.
-- - Nothing anyone has is read or changed.

begin;
create extension if not exists pgtap with schema extensions;

select plan(24);

create function pg_temp.refusal(statement text) returns text language plpgsql as $$
begin
  execute statement;
  return 'no refusal';
exception when others then
  return sqlerrm;
end;
$$;
grant execute on function pg_temp.refusal(text) to authenticated, anon, service_role;

select tests.make_jess_and_tom();

-- ---------------------------------------------------------------------------
-- 1. Who can ask.

select tests.as_person('jess');
select tests.through_the_data_api();
select ok(pg_temp.refusal($$ select public.status_look('saving') $$) like 'permission denied for %',
  'Someone signed in can''t ask');
select ok(pg_temp.refusal($$ select public.status_answer('sign-in', true) $$) like 'permission denied for %',
  'or give an answer');
select tests.as_nobody();
select ok(pg_temp.refusal($$ select public.status_look('saving') $$) like 'permission denied for %',
  'nor can someone signed out');
select ok(pg_temp.refusal($$ select public.status_answer('sign-in', false) $$) like 'permission denied for %',
  'or give one');
select tests.as_test();
select is_empty($$ select 1 from information_schema.role_table_grants
     where table_schema = 'app' and table_name = 'status_answers'
       and grantee in ('anon', 'authenticated', 'service_role', 'public') $$,
  'Nobody but the database itself reads or changes the answers kept');

-- ---------------------------------------------------------------------------
-- 2. Saving changes: the look is the check, once a minute.

update app.status_answers set working = null, checked_at = null, started_at = null;
update app.service_checks set checked_at = null where only_one;
select set_config('test.rows_before', (select count(*) from tests.readable_rows())::text, true);
select tests.as_supabase_admin();
select set_config('test.first', public.status_look('saving')::text, true);
select tests.as_test();
select is(current_setting('test.first')::jsonb ->> 'working', 'true', 'The first look saves, and saving works');
select ok((select checked_at from app.service_checks where only_one) is not null, 'It saved when it looked');
select set_config('test.saved_at', (select checked_at from app.service_checks where only_one)::text, true);
select tests.as_supabase_admin();
select set_config('test.second', public.status_look('saving')::text, true);
select tests.as_test();
select is(current_setting('test.second')::jsonb ->> 'working', 'true', 'A look 60 seconds later or sooner');
select is((select checked_at from app.service_checks where only_one)::text, current_setting('test.saved_at'),
  'saves nothing');
select is(current_setting('test.second')::jsonb ->> 'checked_at', current_setting('test.first')::jsonb ->> 'checked_at',
  'and gives the first look''s answer, with when it was checked');
-- Over 60 seconds on, the next look saves again.
update app.status_answers set checked_at = checked_at - interval '61 seconds', started_at = started_at - interval '61 seconds'
  where part = 'saving';
update app.service_checks set checked_at = checked_at - interval '61 seconds' where only_one;
select tests.as_supabase_admin();
select public.status_look('saving');
select tests.as_test();
select ok((select checked_at from app.service_checks where only_one) > current_setting('test.saved_at')::timestamptz,
  'Over 60 seconds on, a look saves again');
select is((select count(*) from tests.readable_rows())::text, current_setting('test.rows_before'),
  'and nothing in anyone''s plan changed');

-- ---------------------------------------------------------------------------
-- 3. Every other part: one check a minute, its answer kept 60 seconds.

select tests.as_supabase_admin();
select set_config('test.claim', public.status_look('reminders')::text, true);
select is(current_setting('test.claim')::jsonb ->> 'check', 'true', 'The first look at reminders is told to check');
select ok(current_setting('test.claim')::jsonb ? 'reminders_job' and current_setting('test.claim')::jsonb ? 'site',
  'with whether the reminders job is running, and the app''s address');
-- A thousand more looks while that check is under way: none of them checks.
select is((select count(*) from generate_series(1, 1000) n
    where (public.status_look('reminders') ->> 'check')::boolean), 0::bigint,
  'A thousand more looks start no other check, so the reminders function is asked once');
select is(public.status_look('reminders') ->> 'working', 'false',
  'Until an answer is kept, reminders aren''t shown as working');
select is(public.status_look('reminders') ->> 'under_way', 'true',
  'and the look says a check is under way, so the status function waits for it (D665)');
select tests.as_test();
update app.status_answers set started_at = started_at - interval '16 seconds' where part = 'reminders';
select tests.as_supabase_admin();
select is(public.status_look('reminders') ->> 'check', 'true',
  'A check that never answered holds the next back 15 seconds, not a minute (D665)');
select public.status_answer('reminders', true);
select is(public.status_look('reminders') ->> 'working', 'true', 'The check''s answer is kept');
select is(public.status_look('reminders') ->> 'check', 'false', 'and given for the next 60 seconds');
select tests.as_test();
update app.status_answers set checked_at = checked_at - interval '61 seconds', started_at = started_at - interval '61 seconds'
  where part = 'reminders';
select tests.as_supabase_admin();
select is(public.status_look('reminders') ->> 'check', 'true', 'Over 60 seconds on, one look checks again');
select is(pg_temp.refusal($$ select public.status_answer('saving', true) $$), 'bad-edit',
  'Saving changes is only ever answered by saving');
select is(pg_temp.refusal($$ select public.status_look('everything') $$), 'bad-edit', 'and only the four parts exist');
select tests.as_test();
select is((select count(*) from app.status_answers), 4::bigint, 'One row for each part, never more');

select * from finish();
rollback;
