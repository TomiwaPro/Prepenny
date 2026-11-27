-- Step 4q, Phase 4 checks: what the outside review of Phase 4 found on the
-- server, each with a test that fails without its fix
-- (supabase/tests/database/52-phase-4-checks.test.sql).

-- ---------------------------------------------------------------------------
-- 1. The paydays a shared budget follows come only from pay the person whose
-- paydays they are can read themselves (D512, D732). A person's settings are
-- theirs to write, main pay included, and this step runs with the database's
-- own rights, so it read every series of the family named there, private
-- ones too: Tom naming Jess's private pay as his own main pay, then adding a
-- shared budget, got a paydays row in his own name with the dates of her
-- private pay, and every one she moved or removed. Now only series, and
-- one-off changes, that are shared or private to that person count, so a
-- family that isn't theirs to read gives no paydays at all. Unchanged
-- otherwise, from 20261118100000_shared_budgets_and_graphql.sql.

create or replace function app.refresh_paydays(plan uuid, person uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  family uuid;
  one record;
  cur jsonb;
  runs jsonb[] := '{}'::jsonb[];
  part jsonb;
  row_id uuid;
  kept uuid[] := '{}'::uuid[];
  was public.paydays;
  changed boolean := false;
  today date := (now() at time zone 'Europe/London')::date;
begin
  -- Nothing to do for a plan being deleted, whose rows go one by one.
  if plan is null or person is null or not exists (select 1 from public.plans p where p.id = plan) then
    return;
  end if;
  -- The plan's shared change counter first, before any paydays row, as a
  -- save of a shared record takes it first: two saves at the same moment
  -- then wait for each other in turn, never for each other at once (D522).
  insert into app.plan_counters (plan_id, counts_for, last_seq)
    values (plan, app.shared_count(), 0) on conflict (plan_id, counts_for) do nothing;
  perform 1 from app.plan_counters c
    where c.plan_id = plan and c.counts_for = app.shared_count() for update;
  if exists (select 1 from public.plan_members m
      where m.plan_id = plan and m.person_id = person and m.left_at is null) then
    select s.main_pay_family_id into family from public.settings s
      where s.plan_id = plan and s.private_to = person and not s.deleted;
  end if;
  if family is not null and (
      exists (select 1 from public.series s
        where s.plan_id = plan and s.family_id = family and not s.deleted
          and (s.private_to is null or s.private_to = person)
          and s.schedule ->> 'kind' = 'irregular')
      or not exists (select 1 from public.budgets b
        where b.plan_id = plan and b.private_to is null and not b.deleted
          and b.follows_pay_of = person and b.leaves <> 'pay-later'
          and (b.ends_on is null or b.ends_on >= today - 62)
          and exists (select 1 from public.series s
            where s.plan_id = plan and s.family_id = family and not s.deleted
              and (s.private_to is null or s.private_to = person)
              and ((b.every = 'week' and s.schedule ->> 'kind' = 'weekly')
                or (b.every = 'month' and s.schedule ->> 'kind' = 'monthly'
                  and s.schedule ->> 'every' = '1'))))) then
    family := null;
  end if;
  if family is not null then
    for one in
      select s.id, s.start_date, app.payday_schedule(s.schedule) as schedule,
        app.payday_end(s.end_rule) as end_rule, s.holiday_rule, s.first_number,
        coalesce(array_agg(c.original_date order by c.original_date)
          filter (where c.new_date is not null), '{}'::date[]) as moved_from,
        coalesce(array_agg(c.new_date order by c.original_date)
          filter (where c.new_date is not null), '{}'::date[]) as moved_to,
        coalesce(array_agg(c.original_date order by c.original_date)
          filter (where c.skipped is true), '{}'::date[]) as skipped
      from public.series s
      left join public.payment_changes c
        on c.series_id = s.id and c.plan_id = s.plan_id and not c.deleted
          and (c.private_to is null or c.private_to = person)
          and (c.new_date is not null or c.skipped is true)
      where s.plan_id = plan and s.family_id = family and not s.deleted
        and (s.private_to is null or s.private_to = person)
      group by s.id
      order by coalesce(s.first_number, 0), s.start_date, s.id
    loop
      if cur is not null
        and app.payday_continues(cur, one.start_date, one.schedule, one.holiday_rule, one.first_number) then
        cur := cur || jsonb_build_object('end_rule', one.end_rule,
          'moved_from', (cur -> 'moved_from') || to_jsonb(one.moved_from),
          'moved_to', (cur -> 'moved_to') || to_jsonb(one.moved_to),
          'skipped', (cur -> 'skipped') || to_jsonb(one.skipped));
      else
        if cur is not null then
          runs := runs || cur;
        end if;
        cur := jsonb_build_object('id', one.id, 'start_date', one.start_date, 'schedule', one.schedule,
          'end_rule', one.end_rule, 'holiday_rule', one.holiday_rule, 'first_number', one.first_number,
          'moved_from', to_jsonb(one.moved_from), 'moved_to', to_jsonb(one.moved_to),
          'skipped', to_jsonb(one.skipped));
      end if;
    end loop;
    if cur is not null then
      runs := runs || cur;
    end if;
  end if;
  foreach part in array runs loop
    row_id := app.derived_id(plan, 'paydays', person::text, part ->> 'id');
    kept := kept || row_id;
    select * into was from public.paydays p where p.id = row_id for update;
    if not found then
      insert into public.paydays (id, plan_id, seq, person, start_date, schedule, end_rule,
          holiday_rule, first_number, moved_from, moved_to, skipped)
        values (row_id, plan, app.next_seq(plan, null), person, (part ->> 'start_date')::date,
          part -> 'schedule', part -> 'end_rule', part ->> 'holiday_rule',
          (part ->> 'first_number')::integer, app.dates_of(part -> 'moved_from'),
          app.dates_of(part -> 'moved_to'), app.dates_of(part -> 'skipped'));
      changed := true;
    elsif was.deleted or (was.person, was.start_date, was.schedule, was.end_rule, was.holiday_rule,
        was.first_number, was.moved_from, was.moved_to, was.skipped)
      is distinct from (person, (part ->> 'start_date')::date, part -> 'schedule', part -> 'end_rule',
        part ->> 'holiday_rule', (part ->> 'first_number')::integer, app.dates_of(part -> 'moved_from'),
        app.dates_of(part -> 'moved_to'), app.dates_of(part -> 'skipped')) then
      update public.paydays p set deleted = false, person = person,
          start_date = (part ->> 'start_date')::date, schedule = part -> 'schedule',
          end_rule = part -> 'end_rule', holiday_rule = part ->> 'holiday_rule',
          first_number = (part ->> 'first_number')::integer,
          moved_from = app.dates_of(part -> 'moved_from'), moved_to = app.dates_of(part -> 'moved_to'),
          skipped = app.dates_of(part -> 'skipped'), version = p.version + 1,
          seq = app.next_seq(plan, null), changed_at = now()
        where p.id = row_id;
      changed := true;
    end if;
  end loop;
  -- Those no longer wanted: nothing left in them.
  update public.paydays p set deleted = true, person = null, start_date = null, schedule = null,
      end_rule = null, holiday_rule = null, first_number = null, moved_from = null, moved_to = null,
      skipped = null, version = p.version + 1, seq = app.next_seq(plan, null), changed_at = now()
    where p.plan_id = plan and p.person = person and not p.deleted and p.id <> all (kept);
  if found then
    changed := true;
  end if;
  if changed then
    perform app.send_nudge('plan:' || plan);
  end if;
end;
$$;

revoke all on function app.refresh_paydays(uuid, uuid) from public, anon, authenticated;


-- ---------------------------------------------------------------------------
-- 2. Support access given at the moment someone joins ends as they join
-- (D637, D733). Ending it on joining updated the access rows it could see,
-- and giving it took a lock of the person's own only, so access given while
-- someone else's join was still being saved survived the join: the join
-- couldn't see it, and giving couldn't see the join. Now giving holds the
-- plan's row, which a new member's row names, so one waits for the other.
-- Unchanged otherwise, from 20261124100000_support_tools.sql.

create or replace function public.give_support_access() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  plan uuid;
  given app.support_access;
begin
  if not app.session_ok() then
    perform app.refuse('not-allowed', '42501');
  end if;
  select p.plan_id into plan from app.plan_now(me) p;
  if plan is null then
    perform app.refuse('no-plan');
  end if;
  -- The plan's own row, held until this is saved: joining takes a lock on
  -- it too, as each member's row names it, so access is given either before
  -- someone joins, and ended as they join, or after, and they're told in
  -- Activity (D637, D733).
  perform 1 from public.plans p where p.id = plan for update;
  perform app.one_at_a_time(me::text, 'support-access');
  if app.access_open(me) then
    return app.access_json(me);
  end if;
  insert into app.support_access (person_id, plan_id, ends_at)
  values (me, plan, now() + app.support_access_lasts())
  returning * into given;
  perform app.note_access_in_activity(me, jsonb_build_object('until',
    (given.ends_at at time zone 'Europe/London')::date));
  return app.access_json(me);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. The plan a person is in now is never one on its way into a shared plan
-- (D656, D733). While a phone's plan is brought in, its person is briefly a
-- member of it too, and joined it last, so support access given then went
-- to that plan, and went with it once it moved in: the phone said support
-- could see the plan, support saw nothing, and the partner wasn't told.
-- Reminders and a partner's notifications go by the same plan. Unchanged
-- otherwise, from 20261121100000_shared_plan_notifications.sql.

create or replace function app.plan_now(person uuid) returns table (plan_id uuid, joined_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.plan_id, m.joined_at from public.plan_members m
  where m.person_id = person and m.left_at is null
    and not exists (select 1 from app.plans_being_brought b where b.plan_id = m.plan_id)
  order by m.joined_at desc limit 1
$$;
