-- Step 4l: shared plans, tidying up (PLAN.md items 52, 57, 62 and 64, D654
-- to D664), and the status function made cheap to ask (D663).
--
-- 1. "From Jess" becomes one move between two shared accounts when Jess
--    shares her own account (item 52): sharing no longer refuses it.
-- 2. A phone's own plan comes into the shared plan its person's account is
--    in, on signing in, as joining with a plan does (item 57).
-- 3. An undo from the undo bar marks the change it undid as undone in
--    Activity, as Activity's own undo does (item 62).
-- 4. A private link's id names its person, so Jess and Tom can each link the
--    same shared payment to a debt or goal of their own (item 64).
-- 5. The status function's answers are kept 60 seconds, and the reminders
--    function is asked at most once a minute (D663).

-- ---------------------------------------------------------------------------
-- 4 first, as 1 makes links with it. A private link's id, worked out exactly
-- as the phone works it out (apps/web/lib/sync-ids.ts, `linkId`): its plan,
-- its kind, what it's for and whose it is. Before step 4l the person wasn't
-- part of it, so two people's links on the same payment had one id (D467).

create function app.link_id(plan uuid, kind text, part uuid, person uuid) returns uuid
language sql immutable set search_path = '' as $$
  select app.derived_id(plan, kind, part::text, person::text)
$$;

-- The links already saved take their new ids: each is saved again with its
-- person's id, and the old one is marked removed, so every phone hears of
-- both as it brings changes down, and no phone has to send anything. Run
-- once, below; the database's administrator can run it again, and it moves
-- only links that still have an old id. Gives how many it moved.
-- A saved link's id as it is now worked out, with its person.
create function app.new_link_id(l public.private_links) returns uuid
language sql immutable set search_path = '' as $$
  select app.link_id(l.plan_id,
    case
      when l.family_id is not null and l.debt_id is not null then 'family-debt'
      when l.family_id is not null and l.goal_id is not null then 'family-goal'
      when l.series_id is not null then 'series-job'
      else 'tick-debt'
    end,
    coalesce(l.family_id, l.series_id, l.tick_id), l.private_to)
$$;

create function app.give_links_their_person() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  moving jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(l) || jsonb_build_object('new_id', app.new_link_id(l))), '[]'::jsonb)
    into moving
    from public.private_links l
    where not l.deleted and l.private_to is not null and l.id <> app.new_link_id(l);
  -- The old one goes first: a series has one pay link at a time.
  update public.private_links l set deleted = true
    where l.id in (select (x ->> 'id')::uuid from jsonb_array_elements(moving) x);
  insert into public.private_links (id, plan_id, private_to, list_order, family_id, debt_id, goal_id,
      tick_id, in_debt_update, series_id, pay_profile_id, cycle_pay_weeks)
  select m.new_id, m.plan_id, m.private_to, m.list_order, m.family_id, m.debt_id, m.goal_id,
      m.tick_id, m.in_debt_update, m.series_id, m.pay_profile_id, m.cycle_pay_weeks
    from jsonb_to_recordset(moving) as m(new_id uuid, plan_id uuid, private_to uuid, list_order bigint,
      family_id uuid, debt_id uuid, goal_id uuid, tick_id uuid, in_debt_update uuid, series_id uuid,
      pay_profile_id uuid, cycle_pay_weeks uuid[])
  on conflict (id) do update set deleted = false, debt_id = excluded.debt_id, goal_id = excluded.goal_id,
      in_debt_update = excluded.in_debt_update, pay_profile_id = excluded.pay_profile_id,
      cycle_pay_weeks = excluded.cycle_pay_weeks
    where public.private_links.private_to is not distinct from excluded.private_to;
  return jsonb_array_length(moving);
end;
$$;
revoke execute on function app.give_links_their_person(), app.new_link_id(public.private_links)
  from public, anon, authenticated, service_role;
select app.give_links_their_person();

-- The opposite of putting links back (step 3g), as before, with the person's
-- own ids: links on shared payments to a debt or goal that's private to the
-- person now go into their private links, and come off the payments.
create or replace function app.keep_links_apart(plan uuid, debt uuid, goal uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  insert into public.private_links (id, plan_id, family_id, debt_id)
  select distinct app.link_id(plan, 'family-debt', s.family_id, me), plan, s.family_id, s.debt_id
    from public.series s
    where s.plan_id = plan and s.debt_id = debt and s.private_to is null and not s.deleted
  on conflict (id) do update set debt_id = excluded.debt_id, deleted = false
    where public.private_links.private_to is not distinct from excluded.private_to;
  update public.series s set debt_id = null
    where s.plan_id = plan and s.debt_id = debt and s.private_to is null and not s.deleted;
  insert into public.private_links (id, plan_id, tick_id, in_debt_update)
  select app.link_id(plan, 'tick-debt', t.id, me), plan, t.id, t.in_debt_update
    from public.ticks t
    where t.plan_id = plan and t.in_debt_update = debt and t.private_to is null and not t.deleted
  on conflict (id) do update set in_debt_update = excluded.in_debt_update, deleted = false
    where public.private_links.private_to is not distinct from excluded.private_to;
  update public.ticks t set in_debt_update = null
    where t.plan_id = plan and t.in_debt_update = debt and t.private_to is null and not t.deleted;
  insert into public.private_links (id, plan_id, family_id, goal_id)
  select distinct app.link_id(plan, 'family-goal', s.family_id, me), plan, s.family_id, s.goal_id
    from public.series s
    where s.plan_id = plan and s.goal_id = goal and s.private_to is null and not s.deleted
  on conflict (id) do update set goal_id = excluded.goal_id, deleted = false
    where public.private_links.private_to is not distinct from excluded.private_to;
  update public.series s set goal_id = null
    where s.plan_id = plan and s.goal_id = goal and s.private_to is null and not s.deleted;
end;
$$;

-- "Make it private", as step 3g made it (D462, D467), with one check fewer:
-- the link it would keep apart now has an id of the person's own, so the
-- other person's link can't hold it (item 64), and their own links on the
-- same payment are no reason to refuse.
create or replace function public.make_private(plan uuid, what text, record uuid, edit uuid, made_at text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me uuid := auth.uid();
  found_one record;
  ids uuid[];
begin
  if plan is null or record is null or edit is null or not app.session_ok()
    or not exists (select 1 from app.my_plans() p where p = plan) or what not in ('account', 'debt', 'goal') then
    perform app.refuse('not-found', '42501');
  end if;
  perform app.check_made_at(made_at);
  if exists (select 1 from public.edits e where e.id = edit and e.plan_id = plan and e.person_id = me) then
    return jsonb_build_object('saved', 'already', 'now', app.server_time());
  end if;
  if what = 'account' then
    select a.private_to, a.created_by, a.deleted into found_one from public.accounts a
      where a.id = record and a.plan_id = plan for update;
  elsif what = 'debt' then
    select d.private_to, d.created_by, d.deleted into found_one from public.debts d
      where d.id = record and d.plan_id = plan for update;
  else
    select g.private_to, g.created_by, g.deleted into found_one from public.goals g
      where g.id = record and g.plan_id = plan for update;
  end if;
  if found_one.deleted is distinct from false or found_one.private_to is not null then
    perform app.refuse('not-found', '42501');
  end if;
  if found_one.created_by is distinct from me then
    perform app.refuse('not-yours');
  end if;

  if what = 'account' then
    select array_agg(distinct s.id) into ids from public.series s
      where s.plan_id = plan and not s.deleted and s.private_to is null
        and (s.account_id = record or s.to_account_id = record or s.set_aside_account_id = record)
        and ((s.locked_to is not null and s.locked_to <> me) or (s.paid_to is not null and s.paid_to <> me)
          or exists (select 1 from public.series first where first.id = s.family_id and first.created_by <> me));
    ids := coalesce(ids, '{}') || coalesce((select array_agg(b.id) from public.budgets b
      where b.plan_id = plan and not b.deleted and b.account_id = record and b.created_by <> me), '{}');
    if cardinality(ids) > 0 or exists (select 1 from public.goals g where g.plan_id = plan and not g.deleted
        and g.account_id = record and g.private_to is not null and g.private_to <> me)
      or exists (select 1 from public.private_links l
        where l.plan_id = plan and not l.deleted and l.private_to is distinct from me
          and (l.family_id in (select s.family_id from public.series s where s.plan_id = plan and s.account_id = record)
            or l.series_id in (select s.id from public.series s where s.plan_id = plan and s.account_id = record)
            or l.tick_id in (select t.id from public.ticks t join public.series s on s.id = t.series_id
              where t.plan_id = plan and s.account_id = record))) then
      raise exception using errcode = 'P0001', message = 'partner-things', detail = to_jsonb(ids)::text;
    end if;
    select array_agg(g.id) into ids from public.goals g
      where g.plan_id = plan and not g.deleted and g.account_id = record and g.private_to is null;
    if ids is not null then
      raise exception using errcode = 'P0001', message = 'goal-here', detail = to_jsonb(ids)::text;
    end if;
    select array_agg(distinct other.id) into ids
      from public.series s
      join public.accounts other on other.plan_id = plan
        and other.id in (s.account_id, s.to_account_id, s.set_aside_account_id)
      where s.plan_id = plan and not s.deleted
        and (s.account_id = record or s.to_account_id = record or s.set_aside_account_id = record)
        and other.private_to is null and other.id <> record;
    if ids is not null then
      raise exception using errcode = 'P0001', message = 'move-together', detail = to_jsonb(ids)::text;
    end if;
    select array_agg(s.id) into ids from public.series s
      where s.plan_id = plan and not s.deleted and s.account_id = record and s.locked_to = me;
    if ids is not null then
      raise exception using errcode = 'P0001', message = 'share-has-halves', detail = to_jsonb(ids)::text;
    end if;
  else
    select array_agg(distinct s.id) into ids from public.series s
      where s.plan_id = plan and not s.deleted
        and ((what = 'debt' and s.debt_id = record) or (what = 'goal' and s.goal_id = record))
        and (s.private_to is not null and s.private_to <> me
          or (s.locked_to is not null and s.locked_to <> me) or (s.paid_to is not null and s.paid_to <> me)
          or exists (select 1 from public.series first where first.id = s.family_id and first.created_by <> me));
    if ids is not null then
      raise exception using errcode = 'P0001', message = 'partner-things', detail = (select to_jsonb(coalesce(array_agg(s.id), '{}'))::text
        from public.series s where s.id = any (ids) and s.private_to is null);
    end if;
  end if;

  if app.begin_edit(plan, edit, made_at, 'make-private') = 'already' then
    return jsonb_build_object('saved', 'already', 'now', app.server_time());
  end if;
  perform set_config('prepenny.sharing', record::text, true);
  perform set_config('prepenny.edit', edit::text, true);
  begin
    if what = 'account' then
      update public.accounts set private_to = me, belongs_to = me where id = record and plan_id = plan;
      update public.balance_updates set deleted = deleted
        where plan_id = plan and account_id = record and (not deleted or created_by = me);
      update public.budgets set deleted = deleted
        where plan_id = plan and account_id = record and (not deleted or created_by = me);
      update public.series s set deleted = s.deleted
        where s.plan_id = plan and s.account_id = record
          and (not s.deleted or (s.created_by = me and s.locked_to is null
            and coalesce(s.to_account_id, record) = record and coalesce(s.set_aside_account_id, record) = record));
      update public.payment_changes c set deleted = c.deleted
        where c.plan_id = plan
          and (c.series_id in (select s.id from public.series s where s.plan_id = plan and s.account_id = record)
            or c.budget_id in (select b.id from public.budgets b where b.plan_id = plan and b.account_id = record));
      update public.ticks t set deleted = t.deleted
        where t.plan_id = plan
          and (t.series_id in (select s.id from public.series s where s.plan_id = plan and s.account_id = record)
            or t.budget_id in (select b.id from public.budgets b where b.plan_id = plan and b.account_id = record));
      update public.spends p set deleted = p.deleted
        where p.plan_id = plan
          and p.budget_id in (select b.id from public.budgets b where b.plan_id = plan and b.account_id = record);
      update public.pay_adjustments a set deleted = a.deleted
        where a.plan_id = plan
          and a.family_id in (select s.family_id from public.series s where s.plan_id = plan and s.account_id = record);
      perform app.put_links_back(plan, me);
    elsif what = 'debt' then
      update public.debts set private_to = me, belongs_to = me where id = record and plan_id = plan;
      perform app.keep_links_apart(plan, record, null);
    else
      update public.goals set private_to = me, belongs_to = me where id = record and plan_id = plan;
      perform app.keep_links_apart(plan, null, record);
    end if;
  exception
    when sqlstate 'P0001' or insufficient_privilege then
      raise;
    when others then
      perform app.refuse('bad-record');
  end;
  perform set_config('prepenny.sharing', '', true);
  update public.edits set private_to = null, summary = jsonb_build_object('made_private', what) where id = edit;
  perform set_config('prepenny.edit', '', true);
  if what = 'account' and app.family_rules_problem(plan, (select array_agg(distinct s.family_id) from public.series s
      where s.plan_id = plan and s.account_id = record)) is not null then
    perform app.refuse('family-broken');
  end if;
  perform app.send_nudge('plan:' || plan);
  perform app.send_nudge('plan:' || plan || ':' || me);
  return jsonb_build_object('saved', 'new', 'now', app.server_time());
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. "From Jess" becomes one move (item 52, D654).
--
-- Money between Jess's own account and a shared one is two halves (D16):
-- money going out of (or into) her account, private to her, with the name
-- and note she typed, and "From Jess" arriving in (or "To Jess" leaving) the
-- shared account, locked to her, carrying only the money and its timing.
-- Once she shares her account, both accounts are shared, so the two halves
-- become one move between them, from the account the money leaves: for
-- money out of her account, her half becomes the move, with every one-off
-- change and tick it has, and the shared half, kept in step with it (D94),
-- is removed with its own; for money into her account, the shared half,
-- which leaves the shared account, becomes the move, taking her half's name,
-- note, one-off names and notes and what its ticks were inside, and her half
-- is removed with its own, while it's still private. Either way, a series
-- family never spans two accounts, removed stretches included. Every amount
-- and date stays the same, and every account's balance on every day.

-- The private halves becoming moves in this sharing, in this transaction only.
create function app.merging_now() returns uuid[]
language sql stable set search_path = '' as $$
  select case when coalesce(current_setting('prepenny.merging', true), '') = '' then '{}'::uuid[]
    else string_to_array(current_setting('prepenny.merging', true), ',')::uuid[] end
$$;

-- The series check as step 3g made it, with one more way through: a half
-- becoming a move between two shared accounts, in public.share_accounts
-- only. Its accounts may change then, from one account to a move between
-- its own and the other half's, and its lock to the person sharing comes off.
create or replace function app.check_series() returns trigger
language plpgsql set search_path = '' as $$
declare
  account record;
  other record;
  week uuid;
  problem text;
  sharing boolean := tg_op = 'UPDATE' and new.account_id = any (app.sharing_now());
  claiming boolean := tg_op = 'UPDATE' and app.claiming_now() = new.family_id
    and new.paid_to = auth.uid() and old.paid_to is distinct from auth.uid();
  -- Leaving (D468): money kept as the leaver's ("From Tom") and their pay in
  -- a shared account become the other person's to change.
  leaving boolean := tg_op = 'UPDATE' and app.leaving_now() is not null and app.leaving_now() = auth.uid()
    and new.private_to is null
    and (old.locked_to = auth.uid() or old.paid_to = auth.uid())
    and new.locked_to is null and new.paid_to is distinct from auth.uid();
  -- Step 4l (item 52, D654): a private half becoming one move between its
  -- own account and its shared half's, in public.share_accounts only.
  merging boolean := tg_op = 'UPDATE' and new.id = any (app.merging_now())
    and new.mirrored_by is null and new.locked_to is null
    and old.direction in ('in', 'out') and new.direction = 'transfer'
    and (old.locked_to is null or old.locked_to = auth.uid())
    and old.account_id in (new.account_id, new.to_account_id);
begin
  if tg_op = 'UPDATE' and ((new.account_id <> old.account_id and not merging)
    or (new.to_account_id is distinct from old.to_account_id and not merging)
    or new.family_id <> old.family_id
    or new.split_from is distinct from old.split_from
    or (new.locked_to is distinct from old.locked_to and not leaving and not merging)
    or (new.paid_to is distinct from old.paid_to and not claiming and not leaving)) then
    perform app.refuse('fixed-field');
  end if;
  account := app.account_privacy(new.account_id, new.plan_id);
  if account.seen is not true then
    perform app.refuse('not-found', '42501');
  end if;
  new.private_to := account.private;
  if new.to_account_id is not null then
    other := app.account_privacy(new.to_account_id, new.plan_id);
    if other.seen is not true then
      perform app.refuse('not-found', '42501');
    end if;
    if other.private is distinct from new.private_to then
      perform app.refuse('private-transfer-needs-halves');
    end if;
  end if;
  if new.set_aside_account_id is not null then
    other := app.account_privacy(new.set_aside_account_id, new.plan_id);
    if other.seen is not true then
      perform app.refuse('not-found', '42501');
    end if;
    if other.private is distinct from new.private_to then
      perform app.refuse('private-transfer-needs-halves');
    end if;
  end if;
  if new.debt_id is not null then
    select true as seen, d.private_to as private into other from public.debts d where d.id = new.debt_id and d.plan_id = new.plan_id;
    perform app.check_link(new.private_to, coalesce(other.seen, false), other.private);
  end if;
  if new.goal_id is not null then
    other := null;
    select true as seen, g.private_to as private into other from public.goals g where g.id = new.goal_id and g.plan_id = new.plan_id;
    perform app.check_link(new.private_to, coalesce(other.seen, false), other.private);
  end if;
  if new.pay_profile_id is not null then
    other := null;
    select true as seen, p.private_to as private into other
      from public.pay_profiles p where p.id = new.pay_profile_id and p.plan_id = new.plan_id;
    perform app.check_link(new.private_to, coalesce(other.seen, false), other.private);
  end if;
  foreach week in array coalesce(new.cycle_pay_weeks, '{}') loop
    other := null;
    select true as seen, w.private_to as private into other from public.pay_weeks w where w.id = week and w.plan_id = new.plan_id;
    perform app.check_link(new.private_to, coalesce(other.seen, false), other.private);
  end loop;
  if new.paid_to is not null then
    if new.private_to is not null and new.paid_to <> new.private_to then
      perform app.refuse('not-found', '42501');
    end if;
    if tg_op = 'INSERT' and app.from_a_person() and new.paid_to <> auth.uid() and new.split_from is null then
      perform app.refuse('not-found', '42501');
    end if;
  end if;
  if not sharing and not claiming and not leaving and not merging then
    problem := app.family_problem(new.plan_id, new.family_id, new.id, new.account_id,
      new.private_to, new.locked_to, new.paid_to, new.split_from);
    if problem is not null then
      perform app.refuse(problem);
    end if;
  end if;
  if new.locked_to is not null then
    if new.private_to is not null then
      perform app.refuse('shared-half');
    end if;
    if tg_op = 'INSERT' and app.from_a_person() and new.locked_to <> auth.uid() then
      perform app.refuse('not-found', '42501');
    end if;
    -- A shared goal is the one link it may hold (D464); check_link above has
    -- made sure it's shared, as the half is.
    if new.note is not null or new.debt_id is not null
      or new.pay_profile_id is not null or new.cycle_pay_weeks is not null
      or new.set_aside_account_id is not null or new.mirrored_by is not null
      or new.paid_to is not null then
      perform app.refuse('shared-half');
    end if;
  end if;
  if new.mirrored_by is not null then
    other := null;
    select true as seen, s.private_to as private, s.locked_to as locked into other
      from public.series s where s.id = new.mirrored_by and s.plan_id = new.plan_id;
    if not coalesce(other.seen, false) then
      perform app.refuse('not-found', '42501');
    end if;
    if new.private_to is null or other.private is not null or other.locked is distinct from new.private_to then
      perform app.refuse('shared-half');
    end if;
  end if;
  return new;
end;
$$;


-- "Share these accounts", as step 3f made it, with two changes:
-- - money kept as "From Jess" (D16) in a shared account, when its private
--   half is on an account being shared, becomes one move between the two
--   (item 52, D654), where sharing was refused before (D413, D425): the half
--   the money leaves from becomes the move, and the other goes. Refused
--   only when the move can't keep both goals: her half kept towards a goal
--   in her own account, and the shared half towards a shared goal
--   ("share-has-halves", naming her halves, as before);
-- - links to her private debts and goals have ids of her own (item 64),
--   and one she had before, removed when it came back on its payment (as
--   making the account private again does), comes back to life.
create or replace function public.share_accounts(plan uuid, accounts uuid[], edit uuid, made_at text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me uuid := auth.uid();
  others uuid[];
  halves uuid[];
  merged uuid[];
  gone uuid[];
  coming uuid[];
  shared_halves uuid[];
  theirs jsonb;
  jobs jsonb;
begin
  if plan is null or edit is null or not app.session_ok()
    or not exists (select 1 from app.my_plans() p where p = plan) then
    perform app.refuse('not-found', '42501');
  end if;
  if not exists (select 1 from app.my_edit_plans() p where p = plan) then
    perform app.refuse('view-only', '42501');
  end if;
  if exists (select 1 from public.edits e where e.id = edit and e.plan_id = plan and e.person_id = me) then
    return jsonb_build_object('saved', 'already', 'now', app.server_time());
  end if;
  if coalesce(cardinality(accounts), 0) = 0 or cardinality(accounts) > 20
    or exists (select 1 from unnest(accounts) a(id) where not exists (select 1 from public.accounts x
      where x.id = a.id and x.plan_id = plan and not x.deleted and x.private_to = me)) then
    perform app.refuse('not-found', '42501');
  end if;

  select array_agg(distinct other.id) into others
  from public.series s
  join public.accounts other on other.plan_id = plan
    and other.id in (s.account_id, s.to_account_id, s.set_aside_account_id)
  where s.plan_id = plan and not s.deleted
    and (s.account_id = any (accounts) or s.to_account_id = any (accounts) or s.set_aside_account_id = any (accounts))
    and other.private_to is not null and not (other.id = any (accounts));
  if others is not null then
    raise exception using errcode = 'P0001', message = 'share-together', detail = to_jsonb(others)::text;
  end if;
  -- Her halves, each held with its shared half until this step ends, so
  -- nothing can change either meanwhile.
  perform 1 from public.series s
    where s.plan_id = plan and not s.deleted and s.account_id = any (accounts) and s.mirrored_by is not null
    for update;
  perform 1 from public.series h
    where h.plan_id = plan and h.id in (select s.mirrored_by from public.series s
      where s.plan_id = plan and not s.deleted and s.account_id = any (accounts) and s.mirrored_by is not null)
    for update;
  -- One move holds one goal: both halves kept towards goals can't be one.
  select array_agg(s.id) into halves from public.series s
    join public.series h on h.id = s.mirrored_by and h.plan_id = plan
    where s.plan_id = plan and not s.deleted and s.account_id = any (accounts)
      and (h.deleted or h.locked_to is distinct from me or h.account_id = any (accounts)
        or (s.goal_id is not null and h.goal_id is not null));
  if halves is not null then
    raise exception using errcode = 'P0001', message = 'share-has-halves', detail = to_jsonb(halves)::text;
  end if;
  -- Money out of her account: her half becomes the move, and the shared
  -- half goes. Money into it: the shared half becomes the move, and hers goes.
  select array_agg(s.id), array_agg(s.mirrored_by) into merged, gone from public.series s
    where s.plan_id = plan and not s.deleted and s.account_id = any (accounts) and s.mirrored_by is not null
      and s.direction = 'out';
  select array_agg(s.id), array_agg(s.mirrored_by) into coming, shared_halves from public.series s
    where s.plan_id = plan and not s.deleted and s.account_id = any (accounts) and s.mirrored_by is not null
      and s.direction = 'in';
  merged := coalesce(merged, '{}');
  gone := coalesce(gone, '{}');
  coming := coalesce(coming, '{}');
  shared_halves := coalesce(shared_halves, '{}');
  -- What the shared half of money into her account takes from hers: its
  -- name, note, type and goal, and each payment's one-off name and note and
  -- the balance update its tick was inside.
  select coalesce(jsonb_agg(jsonb_build_object('half', s.mirrored_by, 'account', s.account_id,
      'name', s.name, 'note', s.note,
      'type', s.type, 'goal', s.goal_id,
      'changes', (select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) from public.payment_changes c
        where c.series_id = s.id and not c.deleted),
      'ticks', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ticks t
        where t.series_id = s.id and not t.deleted))), '[]'::jsonb)
    into theirs
    from public.series s where s.id = any (coming);

  if app.begin_edit(plan, edit, made_at, 'share-accounts') = 'already' then
    return jsonb_build_object('saved', 'already', 'now', app.server_time());
  end if;
  perform set_config('prepenny.sharing', array_to_string(accounts, ','), true);
  perform set_config('prepenny.merging', array_to_string(merged || shared_halves, ','), true);
  perform set_config('prepenny.edit', edit::text, true);
  begin
    -- Links to her private debts and goals, for each family (D291), with
    -- ids of her own (item 64).
    insert into public.private_links (id, plan_id, family_id, debt_id)
    select distinct app.link_id(plan, 'family-debt', s.family_id, me), plan, s.family_id, s.debt_id
      from public.series s join public.debts d on d.id = s.debt_id and d.private_to is not null
      where s.plan_id = plan and s.account_id = any (accounts) and not s.deleted
    on conflict (id) do update set debt_id = excluded.debt_id, deleted = false
      where public.private_links.private_to is not distinct from excluded.private_to;
    insert into public.private_links (id, plan_id, family_id, goal_id)
    select distinct app.link_id(plan, 'family-goal', s.family_id, me), plan, s.family_id, s.goal_id
      from public.series s join public.goals g on g.id = s.goal_id and g.private_to is not null
      where s.plan_id = plan and s.account_id = any (accounts) and not s.deleted and not (s.id = any (coming))
    on conflict (id) do update set goal_id = excluded.goal_id, deleted = false
      where public.private_links.private_to is not distinct from excluded.private_to;
    -- Money into her account kept towards her own goal: the move, which is
    -- the shared half's family now, keeps the link apart (D291).
    insert into public.private_links (id, plan_id, family_id, goal_id)
    select distinct app.link_id(plan, 'family-goal', h.family_id, me), plan, h.family_id, (x ->> 'goal')::uuid
      from jsonb_array_elements(theirs) x
      join public.series h on h.id = (x ->> 'half')::uuid
      join public.goals g on g.id = (x ->> 'goal')::uuid and g.private_to is not null
    on conflict (id) do update set goal_id = excluded.goal_id, deleted = false
      where public.private_links.private_to is not distinct from excluded.private_to;
    -- Ticks made inside a private debt's Update from statement (D62).
    insert into public.private_links (id, plan_id, tick_id, in_debt_update)
    select app.link_id(plan, 'tick-debt', t.id, me), plan, t.id, t.in_debt_update
      from public.ticks t
      join public.series s on s.id = t.series_id and s.account_id = any (accounts)
      join public.debts d on d.id = t.in_debt_update and d.private_to is not null
      where t.plan_id = plan and not t.deleted
    on conflict (id) do update set in_debt_update = excluded.in_debt_update, deleted = false
      where public.private_links.private_to is not distinct from excluded.private_to;
    -- Pay's job and usual weeks, kept for after the series is shared (D303).
    select jsonb_agg(jsonb_build_object('series_id', s.id, 'pay_profile_id', s.pay_profile_id,
        'weeks', s.cycle_pay_weeks)) into jobs
      from public.series s
      where s.plan_id = plan and s.account_id = any (accounts) and not s.deleted and s.pay_profile_id is not null;

    -- The shared halves of money kept as hers go, with their one-off changes
    -- and ticks, which are copies of her half's (D94): her half becomes the
    -- move between the two accounts, below.
    update public.payment_changes c set deleted = true
      where c.plan_id = plan and not c.deleted and c.series_id = any (gone);
    update public.ticks t set deleted = true
      where t.plan_id = plan and not t.deleted and t.series_id = any (gone);
    update public.series h set deleted = true
      where h.plan_id = plan and h.id = any (gone) and not h.deleted;
    -- Her halves of money into her account go, while they're still hers
    -- alone, so their copies stay private, as anything removed before
    -- sharing does (D414).
    update public.payment_changes c set deleted = true
      where c.plan_id = plan and not c.deleted and c.series_id = any (coming);
    update public.ticks t set deleted = true
      where t.plan_id = plan and not t.deleted and t.series_id = any (coming);
    update public.series s set deleted = true, mirrored_by = null
      where s.plan_id = plan and s.id = any (coming) and not s.deleted;

    update public.accounts set private_to = null, belongs_to = null where plan_id = plan and id = any (accounts);
    update public.balance_updates set deleted = false
      where plan_id = plan and account_id = any (accounts) and not deleted;
    update public.budgets set deleted = false
      where plan_id = plan and account_id = any (accounts) and not deleted;
    -- Her halves: one move each, from the account the money leaves to the
    -- one it arrives in, with the shared goal the shared half was kept
    -- towards (D464), or her own as before.
    update public.series s set
        goal_id = coalesce(h.goal_id,
          case when exists (select 1 from public.goals g where g.id = s.goal_id and g.private_to is not null)
            then null else s.goal_id end),
        mirrored_by = null,
        direction = 'transfer',
        account_id = case when s.direction = 'in' then h.account_id else s.account_id end,
        to_account_id = case when s.direction = 'in' then s.account_id else h.account_id end
      from public.series h
      where s.plan_id = plan and s.id = any (merged) and h.id = s.mirrored_by and h.plan_id = plan;
    -- The shared halves of money into her account: each a move from the
    -- shared account to hers, with her half's name, note and type, and its
    -- shared goal, or none (her own goal is kept apart, above).
    update public.series h set
        name = x ->> 'name',
        note = x ->> 'note',
        type = x ->> 'type',
        goal_id = case when exists (select 1 from public.goals g where g.id = (x ->> 'goal')::uuid
          and g.private_to is null) then (x ->> 'goal')::uuid else h.goal_id end,
        locked_to = null,
        direction = 'transfer',
        to_account_id = (x ->> 'account')::uuid
      from jsonb_array_elements(theirs) x
      where h.plan_id = plan and h.id = (x ->> 'half')::uuid;
    -- Each payment's one-off name and note from her half, on the move's own
    -- one-off change, made where there's none: its id is the one every phone
    -- works out (lib/sync-rows.ts, paymentRowId).
    insert into public.payment_changes (id, plan_id, series_id, original_date, payment_number, name, note)
    select app.derived_id(plan, 'payment_changes', (x ->> 'half'), c ->> 'original_date', ''), plan,
        (x ->> 'half')::uuid, (c ->> 'original_date')::date, (c ->> 'payment_number')::integer,
        c ->> 'name', c ->> 'note'
      from jsonb_array_elements(theirs) x, jsonb_array_elements(x -> 'changes') c
      where (c ->> 'name') is not null or (c ->> 'note') is not null
    on conflict (id) do update set name = coalesce(excluded.name, public.payment_changes.name),
      note = coalesce(excluded.note, public.payment_changes.note), deleted = false;
    -- Its ticks stay inside the balance updates her half's were (D83), now
    -- that they're shared too.
    update public.ticks t set in_balance_update = (k ->> 'in_balance_update')::uuid
      from jsonb_array_elements(theirs) x, jsonb_array_elements(x -> 'ticks') k
      where t.plan_id = plan and t.series_id = (x ->> 'half')::uuid and not t.deleted
        and t.original_date = (k ->> 'original_date')::date
        and coalesce((t.set_aside)::boolean, false) = coalesce((k ->> 'set_aside')::boolean, false)
        and t.in_balance_update is null and (k ->> 'in_balance_update') is not null;
    -- Its one-off changes and ticks were locked to her with it (D293): no longer.
    update public.payment_changes c set deleted = c.deleted
      where c.plan_id = plan and c.series_id = any (shared_halves);
    update public.ticks t set deleted = t.deleted
      where t.plan_id = plan and t.series_id = any (shared_halves);
    update public.series s set
        debt_id = case when exists (select 1 from public.debts d where d.id = s.debt_id and d.private_to is not null)
          then null else s.debt_id end,
        goal_id = case when exists (select 1 from public.goals g where g.id = s.goal_id and g.private_to is not null)
          then null else s.goal_id end,
        pay_profile_id = null,
        cycle_pay_weeks = null
      where s.plan_id = plan and s.account_id = any (accounts) and not s.deleted and not (s.id = any (merged));
    insert into public.private_links (id, plan_id, series_id, pay_profile_id, cycle_pay_weeks)
    select app.link_id(plan, 'series-job', j.series_id, me), plan, j.series_id, j.pay_profile_id, j.weeks
      from jsonb_to_recordset(coalesce(jobs, '[]'::jsonb)) as j(series_id uuid, pay_profile_id uuid, weeks uuid[])
    on conflict (id) do update set pay_profile_id = excluded.pay_profile_id, cycle_pay_weeks = excluded.cycle_pay_weeks,
      deleted = false
      where public.private_links.private_to is not distinct from excluded.private_to;
    update public.payment_changes c set deleted = false
      where c.plan_id = plan and not c.deleted
        and (c.series_id in (select s.id from public.series s where s.plan_id = plan and s.account_id = any (accounts))
          or c.series_id = any (merged)
          or c.budget_id in (select b.id from public.budgets b where b.plan_id = plan and b.account_id = any (accounts)));
    update public.ticks t set
        in_debt_update = case when exists (select 1 from public.debts d
          where d.id = t.in_debt_update and d.private_to is not null) then null else t.in_debt_update end,
        in_balance_update = case when exists (select 1 from public.balance_updates u
          where u.id = t.in_balance_update and u.private_to is not null) then null else t.in_balance_update end
      where t.plan_id = plan and not t.deleted
        and (t.series_id in (select s.id from public.series s where s.plan_id = plan and s.account_id = any (accounts))
          or t.series_id = any (merged)
          or t.budget_id in (select b.id from public.budgets b where b.plan_id = plan and b.account_id = any (accounts)));
    update public.spends p set deleted = false
      where p.plan_id = plan and not p.deleted
        and p.budget_id in (select b.id from public.budgets b where b.plan_id = plan and b.account_id = any (accounts));
    update public.pay_adjustments a set deleted = false
      where a.plan_id = plan and not a.deleted
        and a.family_id in (select s.family_id from public.series s where s.plan_id = plan and s.account_id = any (accounts));
  exception
    when sqlstate 'P0001' or insufficient_privilege then
      raise;
    when others then
      perform app.refuse('bad-record');
  end;
  perform set_config('prepenny.sharing', '', true);
  perform set_config('prepenny.merging', '', true);
  perform set_config('prepenny.edit', '', true);

  -- The families moved whole, so their rules hold as before (D332), the
  -- moves' and the removed halves' too.
  if app.family_rules_problem(plan, (select array_agg(distinct s.family_id) from public.series s
      where s.plan_id = plan and (s.account_id = any (accounts) or s.id = any (merged) or s.id = any (gone)
        or s.id = any (coming) or s.id = any (shared_halves)))) is not null then
    perform app.refuse('family-broken');
  end if;
  perform app.send_nudge('plan:' || plan);
  perform app.send_nudge('plan:' || plan || ':' || me);
  return jsonb_build_object('saved', 'new', 'now', app.server_time());
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. A phone's own plan comes into the shared plan (item 57, D656).
--
-- A phone with a plan of its own, signed in to an account that's in a plan
-- with someone else, couldn't keep its plan, as nobody is in two plans
-- (D427). Now it can bring it in, as joining with a plan does (D426): its
-- accounts and everything on them move into the shared plan, private to the
-- person, in one step or not at all, with nothing to type again.
--
-- How, in one transaction, as the person: the phone's plan is made, for this
-- step only, as a plan of the person's own (the mark below lets them have it
-- beside the shared one), and sent up as its first copy through save_edit,
-- so every privacy rule and check applies to every record as for any first
-- copy. Then app.bring_into moves it into the shared plan exactly as joining
-- with a plan moves one (app.move_plan): every record saved again there,
-- private to the person, and the plan made for the step removed. Nobody else
-- sees any of it, and nothing of anyone else's is in it.

-- The phone's plan being brought in now, in this transaction only.
create function app.bringing_now() returns uuid
language sql stable set search_path = '' as $$
  select nullif(current_setting('prepenny.bringing', true), '')::uuid
$$;

-- Never in two plans (D427), but for the plan being brought in, for the
-- moment it takes to move it.
create or replace function app.one_plan_each() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.people p where p.id = new.owner for update;
  if app.bringing_now() is not distinct from new.id then
    return new;
  end if;
  if exists (select 1 from public.plans p where p.owner = new.owner and p.id <> new.id)
    or exists (select 1 from public.plan_members m
      where m.person_id = new.owner and m.left_at is null and m.plan_id <> new.id) then
    perform app.refuse('has-a-plan');
  end if;
  return new;
end;
$$;

-- Moves the plan made for this step into the shared plan, as joining with a
-- plan does (D426, D489). Only inside public.bring_phone_plan, for the plan
-- it's bringing, the person's own with nobody else in it, into a plan the
-- person is in with someone else. The person's settings in the shared plan
-- stay theirs; their main pay comes from this phone's plan only when they
-- have none there yet.
create function app.bring_into(old uuid, target uuid, edit uuid, made_at text) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me uuid := auth.uid();
  families uuid[];
  their_main uuid;
begin
  if me is null or old is null or target is null or not app.session_ok()
    or app.bringing_now() is distinct from old
    or not exists (select 1 from public.plans p where p.id = old and p.owner = me)
    or exists (select 1 from public.plan_members m where m.plan_id = old and m.person_id <> me)
    or not exists (select 1 from public.plan_members m
      where m.plan_id = target and m.person_id = me and m.left_at is null)
    or not exists (select 1 from public.plan_members m
      where m.plan_id = target and m.person_id <> me and m.left_at is null) then
    perform app.refuse('not-found', '42501');
  end if;
  -- Every save to the shared plan waits until this is done.
  perform 1 from public.plans p where p.id = target for no key update;
  perform 1 from public.plans p where p.id = old for update;
  if exists (select 1 from public.settings s where s.plan_id = target and s.private_to = me and not s.deleted) then
    select s.main_pay_family_id into their_main from public.settings s
      where s.plan_id = old and s.private_to = me and not s.deleted;
    delete from public.settings s where s.plan_id = old;
  end if;
  if app.begin_edit(target, edit, made_at, 'join-with-plan') = 'already' then
    perform app.refuse('not-found', '42501');
  end if;
  perform set_config('prepenny.edit', edit::text, true);
  begin
    families := app.move_plan(old, target, me);
    if their_main is not null then
      update public.settings s set main_pay_family_id = their_main
        where s.plan_id = target and s.private_to = me and not s.deleted and s.main_pay_family_id is null;
    end if;
  exception
    when others then
      -- The whole move is taken back, and the phone is told only that the
      -- plan couldn't move, never Postgres's own message (D331).
      perform app.refuse('bad-record');
  end;
  perform set_config('prepenny.edit', '', true);
  if app.family_rules_problem(target, families) is not null then
    perform app.refuse('family-broken');
  end if;
  perform app.send_nudge('plan:' || target);
  perform app.send_nudge('plan:' || target || ':' || me);
end;
$$;

-- The phone's plan on its way into a shared plan, sent up in parts, each a
-- request of its own (a signed-in request has 8 seconds), before the move
-- (D656, D665). While it's on its way it's nobody's plan to show: the
-- person's other phones never see it (the rule on plan_members below), and
-- it goes if it's left an hour, or when its person starts again.
create table app.plans_being_brought (
  plan_id uuid primary key references public.plans (id) on delete cascade,
  person_id uuid not null references public.people (id) on delete cascade,
  target uuid not null references public.plans (id) on delete cascade,
  started_at timestamptz not null default now()
);
alter table app.plans_being_brought enable row level security;
revoke all on app.plans_being_brought from public, anon, authenticated, service_role;

-- Whether a plan is on its way into another, for the rule on plan_members.
create function app.being_brought(plan uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.plans_being_brought b where b.plan_id = plan)
$$;

-- Whether this plan is the person's own, on its way into that one.
create function app.bringing_mine(plan uuid, target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.plans_being_brought b join public.plans p on p.id = b.plan_id
    where b.plan_id = plan and b.target = target and b.person_id = auth.uid() and p.owner = auth.uid())
$$;

-- Starts again: the person's plans on their way anywhere go, then this one
-- is noted, once made.
create function app.start_bringing() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    perform app.refuse('not-found', '42501');
  end if;
  delete from public.plans p where p.id in (select b.plan_id from app.plans_being_brought b
    where b.person_id = auth.uid());
end;
$$;

create function app.note_bringing(plan uuid, target uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null or app.bringing_now() is distinct from plan
    or not exists (select 1 from public.plans p where p.id = plan and p.owner = auth.uid()) then
    perform app.refuse('not-found', '42501');
  end if;
  insert into app.plans_being_brought (plan_id, person_id, target) values (plan, auth.uid(), target);
end;
$$;

-- Plans left on their way for over an hour go (a scheduled job).
create function app.forget_plans_left_on_the_way() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  gone integer;
begin
  delete from public.plans p where p.id in (select b.plan_id from app.plans_being_brought b
    where b.started_at < now() - interval '1 hour');
  get diagnostics gone = row_count;
  return gone;
end;
$$;
select cron.schedule('prepenny-plans-on-the-way', '29 * * * *', $$select app.forget_plans_left_on_the_way()$$);

-- Members see who's in their plans, as before, but not a plan of their own
-- on its way into another (D665).
drop policy read on public.plan_members;
create policy read on public.plan_members for select to authenticated
  using (plan_id in (select app.my_plans()) and not app.being_brought(plan_id));

-- Checks shared by both steps: signed in, in the shared plan with someone
-- else, and told its bank holidays as they are.
create function app.check_bringing(target uuid, nation text) returns void
language plpgsql volatile set search_path = '' as $$
declare
  found_nation text;
begin
  if not app.session_ok() or not exists (select 1 from app.my_plans() p where p = target) then
    perform app.refuse('not-found', '42501');
  end if;
  if not app.others_in(target) then
    perform app.refuse('alone');
  end if;
  select p.nation into found_nation from public.plans p where p.id = target;
  if nation is distinct from found_nation then
    perform app.refuse('nation-changed');
  end if;
end;
$$;

-- "Bring this phone's plan in" (item 57), part by part: the phone's plan
-- sent up as its first copy, through save_edit, into a plan made for the
-- move, so every privacy rule and check applies to every record as to any
-- first copy. `first` starts it afresh. `target` is the shared plan the
-- person is in; `nation` its bank holidays as the person was told them, and
-- `phone_nation` the phone plan's own; `writes` at most 1,000 records, as a
-- phone sends a first copy. Refusals: "not-found", "alone" (nobody else is in
-- the plan: the phone keeps one plan or the other, as before),
-- "nation-changed", "not-started", "bad-edit", and whatever save_edit refuses.
create function public.bring_phone_part(target uuid, phone_plan uuid, nation text, phone_nation text,
  first boolean, edit uuid, made_at text, writes jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  if target is null or phone_plan is null or edit is null or target = phone_plan or first is null then
    perform app.refuse('bad-edit');
  end if;
  perform app.check_made_at(made_at);
  perform app.check_bringing(target, nation);
  if first then
    -- A plan the account has already is never "the phone's own": only a new one.
    perform app.start_bringing();
    if exists (select 1 from app.my_plans() p where p = phone_plan) then
      perform app.refuse('not-found', '42501');
    end if;
    perform set_config('prepenny.bringing', phone_plan::text, true);
    perform public.start_plan(phone_plan, phone_nation);
    perform app.note_bringing(phone_plan, target);
    perform set_config('prepenny.bringing', '', true);
  elsif not app.bringing_mine(phone_plan, target) then
    perform app.refuse('not-started');
  end if;
  if writes is not null and jsonb_typeof(writes) = 'array' and jsonb_array_length(writes) > 0 then
    perform public.save_edit(phone_plan, edit, made_at, 'first-copy', writes);
  end if;
  return jsonb_build_object('saved', 'new', 'now', app.server_time());
end;
$$;

-- Then the move, in one go: as joining with a plan moves one (app.bring_into).
-- Sent twice, it changes nothing the second time, and says so, so a phone
-- whose answer was lost knows its plan is in. "not-started" when nothing is
-- on its way, as when it was left over an hour.
create function public.bring_phone_plan(target uuid, phone_plan uuid, nation text, edit uuid, made_at text)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  if target is null or phone_plan is null or edit is null or target = phone_plan then
    perform app.refuse('bad-edit');
  end if;
  if exists (select 1 from public.edits e where e.id = edit and e.plan_id = target and e.person_id = auth.uid()) then
    return jsonb_build_object('saved', 'already', 'now', app.server_time());
  end if;
  perform app.check_made_at(made_at);
  perform app.check_bringing(target, nation);
  if not app.bringing_mine(phone_plan, target) then
    perform app.refuse('not-started');
  end if;
  perform set_config('prepenny.bringing', phone_plan::text, true);
  perform app.bring_into(phone_plan, target, edit, made_at);
  perform set_config('prepenny.bringing', '', true);
  return jsonb_build_object('saved', 'new', 'now', app.server_time());
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. An undo from the undo bar marks the change it undid (item 62, D657).
--
-- Activity's own "Undo this change" marks the change "Undone" (D457). The
-- undo bar's undo is made on the phone, with or without a signal, and sent
-- like any change (D186), so Activity didn't know which change it was for.
-- Now the phone says, and the server marks it, only when it's sure: the
-- person's own change, not undone already, and the undo put every record
-- that change saved back exactly as it was before it, with nothing changed
-- in between. Otherwise the undo is saved as before, unmarked.

create function app.mark_bar_undo(plan uuid, undone uuid, edit uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  found_edit public.edits;
begin
  if me is null or undone is null or edit is null or undone = edit then
    return false;
  end if;
  select * into found_edit from public.edits e where e.id = undone and e.plan_id = plan;
  if not found or found_edit.person_id is distinct from me or not app.undoable(found_edit.kind)
    or app.is_undone(found_edit) then
    return false;
  end if;
  if not exists (select 1 from public.edits e where e.id = edit and e.plan_id = plan
      and e.person_id = me and e.kind = 'undo' and e.undone_by is null) then
    return false;
  end if;
  if not exists (select 1 from app.edit_records r where r.edit_id = undone)
    or exists (
      select 1 from app.edit_records r
      where r.edit_id = undone and not exists (
        select 1 from app.edit_records u
        where u.edit_id = edit and u.record_table = r.record_table and u.record_id = r.record_id
          and u.before_version is not distinct from r.after_version
          and ((r.before is null and coalesce((u.after ->> 'deleted')::boolean, false))
            or (r.before is not null and u.after is not null
              and (r.before - 'version' - 'list_order') = (u.after - 'version' - 'list_order'))))) then
    return false;
  end if;
  update public.edits set undone_by = edit where id = undone;
  update public.edits set summary = jsonb_build_object('undoes', undone) where id = edit;
  return true;
end;
$$;

-- The undo bar's undo, sent with the change it undoes: saved as any change,
-- through save_edit, then marked when it can be. Sent twice, it changes
-- nothing the second time.
create function public.save_undo(plan uuid, edit uuid, made_at text, writes jsonb, undoes uuid,
  overrides uuid[] default null) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  answer jsonb;
begin
  answer := public.save_edit(plan, edit, made_at, 'undo', writes, overrides);
  if answer ->> 'saved' = 'new' and undoes is not null then
    perform app.mark_bar_undo(plan, undoes, edit);
  end if;
  return answer;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. The status function, cheap to ask (D663).
--
-- Anyone can ask the status function (D644). Each answer is now kept here
-- for 60 seconds, and only one request a minute for each part checks it
-- afresh: so however often it's asked, the reminders function is started
-- for it at most once a minute, and the database saves a check at most once
-- a minute. A part is never answered from a check more than 60 seconds old,
-- but for the second or two a fresh check takes, when the one before it is
-- given. Nothing here is anyone's account or data.

create table app.status_answers (
  part text primary key check (part in ('app', 'sign-in', 'saving', 'reminders')),
  working boolean,
  -- When the answer was checked.
  checked_at timestamptz,
  -- When the latest check of it started: one a minute.
  started_at timestamptz
);
insert into app.status_answers (part) values ('app'), ('sign-in'), ('saving'), ('reminders');
alter table app.status_answers enable row level security;
revoke all on app.status_answers from public, anon, authenticated, service_role;

-- What the status function asks first, for one part: the answer kept, when
-- it's under 60 seconds old; or else, for the one request a minute that gets
-- to check it, "check" with what only the database knows. Saving changes is
-- checked here, as the check is the save itself. Supabase's own key only.
create function public.status_look(part text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  kept app.status_answers;
  claimed boolean;
  moment timestamptz := clock_timestamp();
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    perform app.refuse('not-allowed', '42501');
  end if;
  if part is null or part not in ('app', 'sign-in', 'saving', 'reminders') then
    perform app.refuse('bad-edit');
  end if;
  select * into kept from app.status_answers a where a.part = part;
  if kept.checked_at > moment - interval '60 seconds' then
    return jsonb_build_object('part', part, 'working', kept.working, 'checked_at', kept.checked_at,
      'check', false);
  end if;
  -- One check a minute: the first request to get here starts it. One that
  -- never answers holds the next back for 15 seconds, as a check takes 8 at
  -- most (D665).
  update app.status_answers a set started_at = moment
    where a.part = part
      and (a.started_at is null or a.started_at <= moment - interval '15 seconds')
    returning true into claimed;
  if claimed is null then
    -- A check is under way: the status function waits for its answer.
    return jsonb_build_object('part', part, 'working', coalesce(kept.working, false),
      'checked_at', kept.checked_at, 'check', false, 'under_way', true);
  end if;
  if part = 'saving' then
    -- The save just made is the check: it worked.
    update app.service_checks set checked_at = moment where only_one;
    update app.status_answers a set working = true, checked_at = moment where a.part = 'saving';
    return jsonb_build_object('part', part, 'working', true, 'checked_at', moment, 'check', false);
  end if;
  return jsonb_build_object('part', part, 'check', true,
    'reminders_job', app.reminders_job_ok(),
    'site', (select c.site from app.service_checks c where c.only_one));
end;
$$;

-- The answer of the check just made, kept for the next 60 seconds.
create function public.status_answer(part text, working boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    perform app.refuse('not-allowed', '42501');
  end if;
  if part is null or part not in ('app', 'sign-in', 'reminders') or working is null then
    perform app.refuse('bad-edit');
  end if;
  update app.status_answers a set working = working, checked_at = clock_timestamp() where a.part = part;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who can use which function, as at the end of every migration that adds to
-- `app` (00-every-table.test.sql): everything taken back, then only what the
-- rules and these steps call given to signed-in people.

revoke execute on function app.link_id(uuid, text, uuid, uuid), app.merging_now(), app.bringing_now(),
  app.bring_into(uuid, uuid, uuid, text), app.mark_bar_undo(uuid, uuid, uuid),
  app.being_brought(uuid), app.bringing_mine(uuid, uuid), app.start_bringing(),
  app.note_bringing(uuid, uuid), app.forget_plans_left_on_the_way(), app.check_bringing(uuid, text),
  public.bring_phone_part(uuid, uuid, text, text, boolean, uuid, text, jsonb),
  public.bring_phone_plan(uuid, uuid, text, uuid, text),
  public.save_undo(uuid, uuid, text, jsonb, uuid, uuid[]),
  public.status_look(text), public.status_answer(text, boolean)
  from public, anon, authenticated, service_role;
-- The series check, which runs as the person, reads the merge mark; the
-- rule on plan_members reads whether a plan is on its way; bringing a plan
-- in runs as the person, and calls its checks and the move; the undo bar's
-- undo calls its mark.
grant execute on function app.merging_now(), app.bring_into(uuid, uuid, uuid, text),
  app.mark_bar_undo(uuid, uuid, uuid), app.being_brought(uuid), app.bringing_mine(uuid, uuid),
  app.start_bringing(), app.note_bringing(uuid, uuid), app.check_bringing(uuid, text),
  public.bring_phone_part(uuid, uuid, text, text, boolean, uuid, text, jsonb),
  public.bring_phone_plan(uuid, uuid, text, uuid, text),
  public.save_undo(uuid, uuid, text, jsonb, uuid, uuid[])
  to authenticated;
grant execute on function public.status_look(text), public.status_answer(text, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- 6. Nothing of a record made private reaches the other person later (D664).
--
-- Activity and a payment's History give a person only the copies of records
-- they could read when each change was made and can still read now (D458).
-- A record a change made had no copy before it, and that empty copy counted
-- as readable by anyone, so a change that made a private record and a shared
-- one at once, as adding "From Jess" does, named the private one, with
-- nothing in it, once the other person could read it later. Item 52 makes
-- that happen: her half becomes a shared move. Now an empty copy counts for
-- nobody. As before otherwise.

create or replace function public.plan_activity(plan uuid, older_than text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  one public.edits;
  copies jsonb;
  found_edits jsonb := '[]'::jsonb;
  shown integer := 0;
  more boolean := false;
  undoer public.edits;
begin
  if plan is null or not app.session_ok() or not exists (select 1 from app.my_plans() p where p = plan) then
    perform app.refuse('not-found', '42501');
  end if;
  if older_than is not null then
    perform app.check_made_at(older_than);
  end if;
  for one in
    select * from public.edits e
    where e.plan_id = plan
      and (e.private_to is null or e.private_to = me)
      and e.kind not in ('first-copy', 'join-with-plan')
      and (older_than is null or e.saved_at < older_than::timestamptz)
    order by e.saved_at desc, e.id desc
  loop
    select coalesce(jsonb_agg(jsonb_build_object('table', r.record_table, 'id', r.record_id,
        'before', case when r.before_private is null or r.before_private = me then r.before end,
        'after', case when r.after_private is null or r.after_private = me then r.after end,
        'context', case when r.after_private is null or r.after_private = me then r.context end) order by r.n), '[]'::jsonb)
      into copies
      from app.edit_records r
      where r.edit_id = one.id
        -- A copy the person could read when the change was made: one that
        -- was there, not the empty one before a record was made (D664).
        and ((r.before is not null and (r.before_private is null or r.before_private = me))
          or (r.after is not null and (r.after_private is null or r.after_private = me)))
        and app.readable_now(plan, r.record_table, r.record_id);
    if jsonb_array_length(copies) = 0
        and one.kind not in ('change-role', 'make-private', 'share-record', 'leave', 'support-access') then
      continue;
    end if;
    if shown = 50 then
      more := true;
      exit;
    end if;
    shown := shown + 1;
    undoer := null;
    if one.undone_by is not null then
      select * into undoer from public.edits u where u.id = one.undone_by;
    end if;
    found_edits := found_edits || jsonb_build_object(
      'id', one.id,
      'by', one.person_id,
      'made_at', one.made_at,
      'saved_at', app.utc_exact(one.saved_at),
      'kind', one.kind,
      'mine', one.person_id = me,
      'undone', undoer.id is not null and undoer.undone_by is null,
      'undoes', case when one.kind = 'undo' then one.summary ->> 'undoes' end,
      'can_undo', one.person_id = me and app.undo_problem(plan, one.id) is null,
      'summary', case when one.kind in ('change-role', 'make-private', 'share-record', 'leave',
        'support-access') then one.summary end,
      'records', copies);
  end loop;
  return jsonb_build_object('edits', found_edits, 'more', more, 'people', app.names_in(plan),
    'now', app.server_time());
end;
$$;

create or replace function public.payment_history(plan uuid, family uuid, original_date date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  found_edits jsonb := '[]'::jsonb;
  one public.edits;
  copies jsonb;
  in_family text[];
begin
  if plan is null or family is null or original_date is null or not app.session_ok()
    or not exists (select 1 from app.my_plans() p where p = plan) then
    perform app.refuse('not-found', '42501');
  end if;
  -- Only a payment the person can read now.
  if not exists (select 1 from public.series s where s.plan_id = plan and s.family_id = family
      and (s.private_to is null or s.private_to = me)) then
    perform app.refuse('not-found', '42501');
  end if;
  select array_agg(s.id::text) into in_family from public.series s where s.plan_id = plan and s.family_id = family;
  for one in
    select e.* from public.edits e
    where e.plan_id = plan and (e.private_to is null or e.private_to = me)
      and e.kind not in ('first-copy', 'join-with-plan')
      and exists (select 1 from app.edit_records r where r.edit_id = e.id
        and ((r.record_table = 'series' and coalesce(r.after ->> 'family_id', r.before ->> 'family_id') = family::text)
          or (r.record_table in ('payment_changes', 'ticks')
            and coalesce(r.after ->> 'original_date', r.before ->> 'original_date') = original_date::text
            and coalesce(r.after ->> 'series_id', r.before ->> 'series_id') = any (in_family))))
    order by e.saved_at desc, e.id desc
  loop
    select coalesce(jsonb_agg(jsonb_build_object('table', r.record_table, 'id', r.record_id,
        'before', case when r.before_private is null or r.before_private = me then r.before end,
        'after', case when r.after_private is null or r.after_private = me then r.after end,
        'context', case when r.after_private is null or r.after_private = me then r.context end) order by r.n), '[]'::jsonb)
      into copies
      from app.edit_records r
      where r.edit_id = one.id
        -- A copy the person could read when the change was made: one that
        -- was there, not the empty one before a record was made (D664).
        and ((r.before is not null and (r.before_private is null or r.before_private = me))
          or (r.after is not null and (r.after_private is null or r.after_private = me)))
        and app.readable_now(plan, r.record_table, r.record_id)
        and ((r.record_table = 'series' and coalesce(r.after ->> 'family_id', r.before ->> 'family_id') = family::text)
          or (r.record_table in ('payment_changes', 'ticks')
            and coalesce(r.after ->> 'original_date', r.before ->> 'original_date') = original_date::text
            and coalesce(r.after ->> 'series_id', r.before ->> 'series_id') = any (in_family)));
    continue when jsonb_array_length(copies) = 0;
    found_edits := found_edits || jsonb_build_object('id', one.id, 'by', one.person_id, 'made_at', one.made_at,
      'saved_at', app.utc_exact(one.saved_at),
      'kind', one.kind, 'mine', one.person_id = me, 'undone', app.is_undone(one), 'records', copies);
  end loop;
  return jsonb_build_object('edits', found_edits, 'people', app.names_in(plan), 'now', app.server_time());
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. From the outside review of step 4l (D665).
--
-- Making an account private again, with the person's own pay on it and its
-- job kept apart (D303), was refused ("link-not-needed"): putting the job
-- back on the pay marks its link removed, which the private link check
-- refused, as the pay is private again. Now marking a link removed, and
-- nothing else, isn't checked again.
create or replace function app.check_private_link() returns trigger
language plpgsql set search_path = '' as $$
declare
  pay record;
  week uuid;
begin
  -- A link marked removed only: nothing it names is checked again. Putting a
  -- job's link back on pay that's private again removes the link, which the
  -- check below would refuse as no longer needed (D665).
  if tg_op = 'UPDATE' and new.deleted and not old.deleted
    and (to_jsonb(new) - 'deleted' - 'version' - 'seq' - 'changed_at' - 'changed_by' - 'edit_id')
      = (to_jsonb(old) - 'deleted' - 'version' - 'seq' - 'changed_at' - 'changed_by' - 'edit_id') then
    return new;
  end if;
  if tg_op = 'UPDATE' and (new.family_id is distinct from old.family_id
    or new.tick_id is distinct from old.tick_id or new.series_id is distinct from old.series_id) then
    perform app.refuse('fixed-field');
  end if;
  if (new.family_id is not null
      and not exists (select 1 from public.series s where s.family_id = new.family_id and s.plan_id = new.plan_id))
    or (new.tick_id is not null and not exists (select 1 from public.ticks t where t.id = new.tick_id and t.plan_id = new.plan_id))
    or (new.debt_id is not null and not exists (select 1 from public.debts d where d.id = new.debt_id and d.plan_id = new.plan_id))
    or (new.goal_id is not null and not exists (select 1 from public.goals g where g.id = new.goal_id and g.plan_id = new.plan_id))
    or (new.in_debt_update is not null
      and not exists (select 1 from public.debts d where d.id = new.in_debt_update and d.plan_id = new.plan_id))
    or (new.pay_profile_id is not null and not exists (select 1 from public.pay_profiles p
      where p.id = new.pay_profile_id and p.plan_id = new.plan_id)) then
    perform app.refuse('not-found', '42501');
  end if;
  if new.series_id is not null then
    -- Shared pay that's the person's own. Pay on their private account names
    -- its job itself.
    select true as seen, s.private_to as private, s.paid_to as paid into pay
      from public.series s where s.id = new.series_id and s.plan_id = new.plan_id;
    if not coalesce(pay.seen, false) then
      perform app.refuse('not-found', '42501');
    end if;
    if pay.private is not null then
      perform app.refuse('link-not-needed');
    end if;
    if pay.paid is distinct from new.private_to then
      perform app.refuse('not-your-pay');
    end if;
    foreach week in array coalesce(new.cycle_pay_weeks, '{}') loop
      if not exists (select 1 from public.pay_weeks w
          where w.id = week and w.plan_id = new.plan_id and w.pay_profile_id = new.pay_profile_id) then
        perform app.refuse('not-found', '42501');
      end if;
    end loop;
  end if;
  return new;
end;
$$;

