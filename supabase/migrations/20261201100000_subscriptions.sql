-- Step 5b: subscriptions with Stripe, in test mode (brief 4.17, 7.1, brief
-- 8.7 tests 7 and 8, D25, D753, D760 to D772).
--
-- - Prices are settings, not code (D763): app.prices, set by the Database
--   workflow from supabase/prices.json once the same prices are in Stripe.
--   The app and the billing function read them from here.
-- - The free trial (D761): 30 days from when the account was made; accounts
--   made before this step start theirs on the day it goes live.
-- - Each person's Stripe customer, and each subscription as Stripe last said
--   it was (D767): only what a subscription needs, never anything about a
--   plan, and never a card's details, which PrePenny never receives.
-- - Each message from Stripe, by its id, so the same message twice changes
--   nothing the second time (brief 8.7 test 8).
-- - Who can plan (D762): someone with a subscription of their own, someone
--   in the same plan as a Couple subscriber, someone a Couple subscription
--   still covers for a while after leaving (D766), or someone in their trial.
--   Anyone else can still see the plan, update the balance, tick payments,
--   record what they spent and get warnings; every other change is refused
--   with "subscribe", as are sharing and importing a backup.
-- - Deleting an account forgets its Stripe customer, which ends its
--   subscription in Stripe straight away (D769).
--
-- The billing function (supabase/functions/billing) talks to Stripe; it
-- reads the keys from Supabase's Vault through billing_keys, with
-- Supabase's own secret key, and the person's facts through billing_facts,
-- as the person.

-- ---------------------------------------------------------------------------
-- 1. Settings: the prices, the customer portal's settings in Stripe, the
-- billing function's address, and, on the local Supabase only, the stand-in
-- for Stripe the end-to-end tests use.

create table app.prices (
  kind text not null check (kind in ('solo', 'couple')),
  every text not null check (every in ('month', 'year')),
  pence bigint not null check (pence between 1 and 100000),
  stripe_price text not null check (stripe_price ~ '^price_[A-Za-z0-9_]{1,100}$'),
  set_at timestamptz not null default now(),
  primary key (kind, every)
);

-- Every Stripe price PrePenny has ever used, and which plan it is, kept for
-- good: when a price changes, everyone already subscribed stays on the old
-- one, whose lookup key has moved to the new (D763), so a subscription's
-- plan type is found here, never lost.
create table app.price_kinds (
  stripe_price text primary key check (stripe_price ~ '^price_[A-Za-z0-9_]{1,100}$'),
  kind text not null check (kind in ('solo', 'couple')),
  every text not null check (every in ('month', 'year'))
);

create table app.billing_settings (
  one boolean primary key default true check (one),
  -- The customer portal's settings in Stripe (bpc_...), made by the Database workflow.
  portal text check (portal ~ '^bpc_[A-Za-z0-9_]{1,100}$'),
  -- The billing function's own address, for jobs the database asks it to do.
  address text,
  -- The local Supabase only: the stand-in for Stripe's API (e2e/fake-stripe.ts).
  test_api text,
  -- What the database's own request to the billing function carries, so
  -- nobody else can start its work (D769).
  tick text not null default encode(extensions.gen_random_bytes(32), 'hex')
);
insert into app.billing_settings (one) values (true);

-- ---------------------------------------------------------------------------
-- 2. The free trial (D761).

create function app.trial_length() returns interval
language sql immutable set search_path = '' as $$ select interval '30 days' $$;

create table app.trials (
  person_id uuid primary key references public.people (id) on delete cascade,
  ends_at timestamptz not null
);

create function app.start_trial() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into app.trials (person_id, ends_at) values (new.id, now() + app.trial_length())
  on conflict (person_id) do nothing;
  return new;
end;
$$;

create trigger prepenny_start_trial after insert on public.people
  for each row execute function app.start_trial();

-- Everyone with an account already starts their 30 days today.
insert into app.trials (person_id, ends_at)
select p.id, now() + app.trial_length() from public.people p
on conflict (person_id) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Stripe customers and subscriptions (D767).

create table app.billing_customers (
  person_id uuid primary key references public.people (id) on delete cascade,
  customer text not null unique check (customer ~ '^cus_[A-Za-z0-9_]{1,100}$'),
  made_at timestamptz not null default now()
);

create table app.subscriptions (
  id text primary key check (id ~ '^sub_[A-Za-z0-9_]{1,100}$'),
  person_id uuid not null references public.people (id) on delete cascade,
  kind text check (kind in ('solo', 'couple')),
  every text check (every in ('month', 'year')),
  status text not null check (status in ('incomplete', 'incomplete_expired', 'trialing', 'active',
    'past_due', 'canceled', 'unpaid', 'paused')),
  pence bigint check (pence between 0 and 100000),
  stripe_price text check (stripe_price ~ '^price_[A-Za-z0-9_]{1,100}$'),
  period_start timestamptz,
  period_end timestamptz,
  -- When it stops, if it's been cancelled: the end of what's paid for.
  ends_at timestamptz,
  ended_at timestamptz,
  trial_end timestamptz,
  -- The day of the month it's paid on, from Stripe's billing date (D764).
  charge_day smallint check (charge_day between 1 and 31),
  -- What changing the day adds to the next payment, and the payment it's on (D764).
  extra_pence bigint not null default 0 check (extra_pence between 0 and 100000),
  extra_on timestamptz,
  -- Stripe's own time of what's saved here, in seconds, so an older message
  -- arriving late never replaces a newer one.
  stripe_at bigint not null,
  updated_at timestamptz not null default now()
);
create index subscriptions_by_person on app.subscriptions (person_id, updated_at desc);

-- Each message from Stripe, by its id (brief 8.7 test 8). Kept 30 days,
-- longer than Stripe goes on sending one that wasn't answered.
create table app.stripe_events (
  id text primary key check (id ~ '^evt_[A-Za-z0-9_]{1,100}$'),
  type text not null,
  result text not null,
  received_at timestamptz not null default now()
);

-- Someone a Couple subscription stops covering when one of them leaves the
-- plan: everything goes on working until the end of what's paid for (D766).
create table app.billing_grace (
  person_id uuid not null references public.people (id) on delete cascade,
  until timestamptz not null,
  made_at timestamptz not null default now(),
  primary key (person_id, until)
);

-- Work for the billing function, such as forgetting a deleted account's
-- Stripe customer (D769). Holds a Stripe customer id and nothing else.
create table app.billing_jobs (
  id bigint generated always as identity primary key,
  job text not null check (job in ('forget-customer')),
  customer text not null check (customer ~ '^cus_[A-Za-z0-9_]{1,100}$'),
  made_at timestamptz not null default now(),
  tries integer not null default 0,
  done_at timestamptz
);

alter table app.prices enable row level security;
alter table app.price_kinds enable row level security;
alter table app.billing_settings enable row level security;
alter table app.trials enable row level security;
alter table app.billing_customers enable row level security;
alter table app.subscriptions enable row level security;
alter table app.stripe_events enable row level security;
alter table app.billing_grace enable row level security;
alter table app.billing_jobs enable row level security;
revoke all on app.prices, app.price_kinds, app.billing_settings, app.trials, app.billing_customers,
  app.subscriptions, app.stripe_events, app.billing_grace, app.billing_jobs
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Who can plan (D762, D766).

-- Stripe's states that keep a subscription going: in its free days, paid,
-- or a payment that Stripe is still trying again (past_due).
create function app.going(status text) returns boolean
language sql immutable set search_path = '' as $$
  select status in ('trialing', 'active', 'past_due')
$$;

-- The person's own subscription that's going, the newest.
create function app.own_subscription(person uuid) returns app.subscriptions
language sql stable security definer set search_path = '' as $$
  select s.* from app.subscriptions s
  where s.person_id = person and app.going(s.status)
  order by s.updated_at desc, s.id limit 1
$$;

-- A Couple subscription of someone else in the plan the person is in now.
create function app.partner_couple(person uuid) returns app.subscriptions
language sql stable security definer set search_path = '' as $$
  select s.* from app.plan_now(person) p
  join public.plan_members m on m.plan_id = p.plan_id and m.left_at is null and m.person_id <> person
  join app.subscriptions s on s.person_id = m.person_id and s.kind = 'couple' and app.going(s.status)
  order by s.updated_at desc, s.id limit 1
$$;

create function app.grace_until(person uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select max(g.until) from app.billing_grace g where g.person_id = person and g.until > now()
$$;

-- Everything the person can do now, and why. Someone with no trial at all,
-- as an account from before this step for a moment while it goes live, can.
create function app.access(person uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  own app.subscriptions := app.own_subscription(person);
  partner app.subscriptions;
  grace timestamptz;
  trial timestamptz;
begin
  if own.id is not null then
    return jsonb_build_object('access', 'own', 'ends_at', own.ends_at, 'payer', null);
  end if;
  partner := app.partner_couple(person);
  if partner.id is not null then
    return jsonb_build_object('access', 'partner', 'ends_at', partner.ends_at, 'payer', partner.person_id);
  end if;
  grace := app.grace_until(person);
  if grace is not null then
    return jsonb_build_object('access', 'grace', 'ends_at', grace, 'payer', null);
  end if;
  select t.ends_at into trial from app.trials t where t.person_id = person;
  if trial is null or trial > now() then
    return jsonb_build_object('access', 'trial', 'ends_at', trial, 'payer', null);
  end if;
  return jsonb_build_object('access', 'ended', 'ends_at', null, 'payer', null);
end;
$$;

create function app.can_plan(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select person is not null and app.access(person) ->> 'access' <> 'ended'
$$;

-- When the person last could plan: the end of the trial, of a subscription
-- of their own, or of a Couple subscription's cover after leaving.
-- Only a subscription that ended counts here: one Stripe gave up on
-- (unpaid) or that never started gave nothing to plan with, and a partner's
-- Couple subscription that ended counts as theirs did.
create function app.could_plan_until(person uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select greatest(
    (select t.ends_at from app.trials t where t.person_id = person),
    (select max(coalesce(s.ended_at, s.ends_at)) from app.subscriptions s
      where s.person_id = person and s.status = 'canceled'),
    (select max(coalesce(s.ended_at, s.ends_at)) from app.plan_now(person) p
      join public.plan_members m on m.plan_id = p.plan_id and m.left_at is null and m.person_id <> person
      join app.subscriptions s on s.person_id = m.person_id and s.kind = 'couple' and s.status = 'canceled'),
    (select max(g.until) from app.billing_grace g where g.person_id = person))
$$;

-- How late a change made with no signal can still arrive and count from
-- when it was made, and how long a plan's first copy can take to go up
-- (D778). A phone says when its change was made, so with no limit an old
-- time would keep anyone planning for good.
create function app.late_change_days() returns interval
language sql immutable set search_path = '' as $$
  select interval '7 days'
$$;

-- A change made at `made_at` may change the plan: the person can plan now,
-- or could when it was made, as for a change made with no signal before
-- the trial ended and sent after (D762). Only a change made in the last
-- 7 days, and never before the account existed (D778).
create function app.may_plan(person uuid, made_at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.can_plan(person) or (
    made_at <= coalesce(app.could_plan_until(person), '-infinity')
    and made_at >= now() - app.late_change_days()
    and made_at >= coalesce((select p.created_at from public.people p where p.id = person), 'infinity')),
    false)
$$;

-- The server's own steps that change no plan for anyone: never refused
-- (D762). Leaving, making something private again and changing what a
-- partner can do must always work (brief 4.14). A plan's first copy is
-- below (app.first_copy_free).
create function app.never_needs_subscription(kind text) returns boolean
language sql immutable set search_path = '' as $$
  select kind in ('join-with-plan', 'make-private', 'leave', 'change-role', 'support-access')
$$;

-- A plan's first copy from a phone only moves what's already there into the
-- account, so it isn't refused (D762), but only while it really is one: into
-- a plan started on the server in the last 7 days, as a first copy cut off
-- part-way goes on at the next look, and not a phone's plan on its way into
-- a shared plan, which adds to that plan (D778). A phone can name any change
-- a first copy, so with no limit it would keep anyone planning for good.
create function app.first_copy_free(plan uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.plans p
      where p.id = plan and p.created_at >= now() - app.late_change_days())
    and not exists (select 1 from app.plans_being_brought b where b.plan_id = plan)
$$;

-- Before a plan record is added or changed by someone's change: refused
-- with "subscribe" when that person can't plan now and couldn't when the
-- change was made. Ticks, balance updates and spends have no such check,
-- so they always save (brief 8.7 test 7). Once per change.
create function app.must_subscribe() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  edit uuid := app.current_edit();
  found_edit record;
begin
  if edit is null or coalesce(current_setting('prepenny.may_plan', true), '') = edit::text then
    return new;
  end if;
  select e.kind, e.person_id, e.made_at, e.plan_id into found_edit from public.edits e where e.id = edit;
  if not found or app.never_needs_subscription(found_edit.kind)
    or (found_edit.kind = 'first-copy' and app.first_copy_free(found_edit.plan_id)) then
    return new;
  end if;
  if not app.may_plan(found_edit.person_id, found_edit.made_at::timestamptz) then
    perform app.refuse('subscribe');
  end if;
  perform set_config('prepenny.may_plan', edit::text, true);
  return new;
end;
$$;

do $$
declare
  t text;
begin
  for t in select unnest(app.record_tables()) except select unnest(array['ticks', 'balance_updates', 'spends']) loop
    execute format('create trigger a0_subscribe before insert or update on public.%I
      for each row execute function app.must_subscribe()', t);
  end loop;
end;
$$;

create trigger a0_subscribe before update of nation on public.plans
  for each row execute function app.must_subscribe();

-- Sharing asks to subscribe too (brief 4.17): an invite is refused for
-- someone who can't plan.
create function app.invite_needs_subscription() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not app.can_plan(coalesce(new.created_by, auth.uid())) then
    perform app.refuse('subscribe');
  end if;
  return new;
end;
$$;

create trigger a0_subscribe before insert on public.invites
  for each row execute function app.invite_needs_subscription();

-- Whether the person asking can plan: for steps that run as the person.
-- It answers only about them.
create function app.i_can_plan() returns boolean
language sql stable security definer set search_path = '' as $$
  select app.can_plan(auth.uid())
$$;

-- Import a backup, as step 3h made it, refused with "subscribe" for someone
-- who can't plan: it puts a whole plan of payments in place of their own.
create or replace function public.replace_plan(old_plan uuid, new_plan uuid, nation text) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
begin
  if new_plan is null or not app.session_ok() then
    perform app.refuse('not-found', '42501');
  end if;
  if not app.i_can_plan() then
    perform app.refuse('subscribe');
  end if;
  if old_plan = new_plan then
    perform app.refuse('not-found', '42501');
  end if;
  if old_plan is not null then
    perform public.remove_plan(old_plan);
  end if;
  if exists (select 1 from app.my_owned_plans() p where p = new_plan) then
    perform app.refuse('not-found', '42501');
  end if;
  perform public.start_plan(new_plan, nation);
  return jsonb_build_object('plan', new_plan, 'now', app.server_time());
end;
$$;

-- When someone leaves a plan a Couple subscription covers (D766): whoever
-- stops being covered keeps everything until the end of what's paid for.
-- The one paying keeps their subscription, which covers the plan they're in.
create function app.grace_on_leaving() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  leaver_pays app.subscriptions;
  other_pays app.subscriptions;
begin
  if old.left_at is not null or new.left_at is null then
    return new;
  end if;
  -- The one leaving pays: everyone staying keeps it until the end of what's paid for.
  select s.* into leaver_pays from app.subscriptions s
    where s.person_id = new.person_id and s.kind = 'couple' and app.going(s.status)
    order by s.updated_at desc limit 1;
  if leaver_pays.id is not null and coalesce(leaver_pays.ends_at, leaver_pays.period_end) > now() then
    insert into app.billing_grace (person_id, until)
    select m.person_id, coalesce(leaver_pays.ends_at, leaver_pays.period_end)
    from public.plan_members m
    where m.plan_id = new.plan_id and m.left_at is null and m.person_id <> new.person_id
    on conflict do nothing;
  end if;
  -- Someone staying pays: the one leaving keeps it until the end of what's paid for.
  select s.* into other_pays from public.plan_members m
    join app.subscriptions s on s.person_id = m.person_id and s.kind = 'couple' and app.going(s.status)
    where m.plan_id = new.plan_id and m.left_at is null and m.person_id <> new.person_id
    order by s.updated_at desc limit 1;
  if other_pays.id is not null and coalesce(other_pays.ends_at, other_pays.period_end) > now() then
    insert into app.billing_grace (person_id, until)
    values (new.person_id, coalesce(other_pays.ends_at, other_pays.period_end))
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create trigger prepenny_grace_on_leaving after update of left_at on public.plan_members
  for each row execute function app.grace_on_leaving();

-- ---------------------------------------------------------------------------
-- 5. What the phone and the support dashboard are told.

create function app.prices_json() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', p.kind, 'every', p.every, 'pence', p.pence)
    order by p.kind desc, p.every), '[]'::jsonb)
  from app.prices p
$$;

-- The prices, for anyone, signed in or not: the subscribe sheet and, from
-- step 5e, the website's prices (D763).
create function public.prices() returns jsonb
language sql stable security definer set search_path = '' as $$
  select app.prices_json()
$$;

create function app.subscription_json(s app.subscriptions) returns jsonb
language sql stable set search_path = '' as $$
  select case when s.id is null then null else jsonb_build_object(
    'kind', s.kind, 'every', s.every, 'status', s.status, 'pence', s.pence,
    'period_end', app.utc_exact(s.period_end), 'ends_at', app.utc_exact(s.ends_at),
    'trial_end', app.utc_exact(s.trial_end), 'charge_day', s.charge_day,
    'extra_pence', case when s.extra_on is not null and s.extra_on >= coalesce(s.period_end, '-infinity')
      then s.extra_pence else 0 end) end
$$;

-- The person's subscription as their phone shows it (D760): what they can
-- do and why, until when, who pays if it's their partner, their own
-- subscription, whether they're paying twice, and the prices.
create function app.billing_json(person uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  found_access jsonb := app.access(person);
  own app.subscriptions := app.own_subscription(person);
  partner app.subscriptions := app.partner_couple(person);
begin
  return jsonb_build_object(
    'access', found_access ->> 'access',
    'ends_at', app.utc_exact((found_access ->> 'ends_at')::timestamptz),
    'payer', found_access -> 'payer',
    'trial_ends_at', app.utc_exact((select t.ends_at from app.trials t where t.person_id = person)),
    'own', app.subscription_json(own),
    'paying_twice', own.id is not null and partner.id is not null,
    'had_one', exists (select 1 from app.subscriptions s where s.person_id = person),
    'partner_pays', case when partner.id is null then null else partner.person_id end,
    'prices', app.prices_json());
end;
$$;

-- What a person's phone hears when it looks at its account, as step 4k made
-- it, with their subscription (D760).
create or replace function public.hello(on_screen boolean default true) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  standing text;
  problem text := app.version_problem();
  open_one app.get_back_in;
  asked jsonb;
  requests jsonb;
  joining jsonb;
  wait app.two_step_waits;
  two_step_off jsonb;
  billing jsonb;
begin
  if auth.uid() is not null and not exists (select 1 from auth.users u where u.id = auth.uid()) then
    standing := 'deleted';
  elsif not exists (
    select 1 from auth.sessions s
    where s.id = app.session_id() and s.user_id = auth.uid()
      and (s.not_after is null or s.not_after > now())
  ) then
    standing := 'ended';
  elsif app.two_step_on(auth.uid()) and not app.second_step_passed() then
    standing := 'second-step';
  else
    standing := 'ok';
    if coalesce(on_screen, true) then
      insert into app.devices as d (session_id, person_id, last_used_at)
      values (app.session_id(), auth.uid(), now())
      on conflict (session_id) do update set last_used_at = now()
        where d.last_used_at < now() - interval '1 minute';
    end if;
    if problem is null then
      requests := app.join_requests();
      joining := app.my_joining();
    end if;
    open_one := app.open_get_back_in(auth.uid());
    if open_one.id is not null and open_one.finishing_at is null then
      asked := jsonb_build_object('started_at', app.utc_words(open_one.started_at),
        'ready_at', app.utc_words(app.ready_at(open_one)));
    end if;
    wait := app.open_two_step_wait(auth.uid());
    if wait.id is not null then
      two_step_off := jsonb_build_object('started_at', app.utc_words(wait.started_at),
        'ends_at', app.utc_words(wait.started_at + app.two_step_wait()));
    end if;
    if exists (select 1 from public.people p where p.id = auth.uid()) then
      billing := app.billing_json(auth.uid());
    end if;
  end if;
  return jsonb_build_object('sign_in', standing, 'version', coalesce(problem, 'ok'),
    'now', app.server_time(), 'get_back_in', asked, 'join_requests', coalesce(requests, '[]'::jsonb),
    'joining', coalesce(joining, '[]'::jsonb), 'two_step_off', two_step_off,
    'support_account', auth.uid() is not null and app.is_support_address(auth.uid()),
    'billing', billing);
end;
$$;

revoke execute on function public.hello(boolean) from public, anon;
grant execute on function public.hello(boolean) to authenticated;

-- An account's subscription as support sees it (brief 4.16, 4.17, D768):
-- the plan type and the subscription's state, and never anything about a
-- card, which PrePenny never has.
create function app.billing_for_support(person uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'access', app.access(person) ->> 'access',
    'trial_ends_at', app.utc_words((select t.ends_at from app.trials t where t.person_id = person)),
    'subscription', (select jsonb_build_object('kind', s.kind, 'every', s.every, 'status', s.status,
        'period_end', app.utc_words(s.period_end), 'ends_at', app.utc_words(s.ends_at),
        'ended_at', app.utc_words(s.ended_at), 'charge_day', s.charge_day)
      from app.subscriptions s where s.person_id = person
      order by app.going(s.status) desc, s.updated_at desc, s.id limit 1))
$$;

-- support_account as step 4j made it, with the subscription (D768).
create or replace function public.support_account(person uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  u auth.users;
  plan uuid;
  members integer;
  wait app.two_step_waits;
  request app.get_back_in;
begin
  perform app.support_only();
  select * into u from auth.users x where x.id = person;
  if not found then
    perform app.refuse('not-found', '42501');
  end if;
  perform app.finish_two_step_waits(person);
  select p.plan_id into plan from app.plan_now(person) p;
  if plan is not null then
    select count(*) into members from public.plan_members m where m.plan_id = plan and m.left_at is null;
  end if;
  wait := app.open_two_step_wait(person);
  request := app.open_get_back_in(person);
  return jsonb_build_object(
    'person', u.id,
    'email', nullif(lower(u.email), ''),
    'backup_email', (select b.email from app.backup_emails b where b.person_id = person),
    'signed_up_at', app.utc_words(u.created_at),
    'last_signed_in_at', app.utc_words(u.last_sign_in_at),
    'two_step', app.two_step_on(person),
    'plan', case when plan is null then 'none' when members > 1 then 'shared' else 'own' end,
    'billing', app.billing_for_support(person),
    'devices', (select count(*) from auth.sessions s
      where s.user_id = person and (s.not_after is null or s.not_after > now())),
    'is_you', person = auth.uid(),
    'access', app.access_json(person),
    'error_codes', coalesce((select jsonb_agg(jsonb_build_object('code', e.code, 'screen', e.screen,
        'app_version', e.app_version, 'at', app.utc_exact(e.at)) order by e.at desc)
      from (select * from app.error_codes x where x.person_id = person order by x.at desc limit 20) e),
      '[]'::jsonb),
    'two_step_wait', case when wait.id is null then null else jsonb_build_object(
      'started_at', app.utc_words(wait.started_at),
      'ends_at', app.utc_words(wait.started_at + app.two_step_wait())) end,
    'get_back_in', case when request.id is null then null else jsonb_build_object(
      'started_at', app.utc_words(request.started_at),
      'ready_at', app.utc_words(app.ready_at(request)),
      'from_support', request.from_support,
      'finish_link_at', app.utc_words(request.finish_link_at)) end,
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind,
        'sent_at', app.utc_words(m.sent_at), 'replied', m.replied_at is not null) order by m.sent_at desc)
      from (select * from app.support_messages x
        where x.person_id = person or x.email in (lower(u.email),
          (select b.email from app.backup_emails b where b.person_id = person))
        order by x.sent_at desc limit 20) m), '[]'::jsonb),
    'actions', coalesce((select jsonb_agg(jsonb_build_object('action', a.action,
        'at', app.utc_exact(a.at), 'emailed', a.emailed) order by a.at desc)
      from (select * from app.support_actions x where x.person_id = person order by x.at desc limit 30) a),
      '[]'::jsonb),
    'now', app.server_time());
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. For the billing function.

-- What the billing function needs about the person asking, as that person
-- (their sign-in, on the app's version, checked as for every step): their
-- sign-in email, their Stripe customer if they have one, their trial, their
-- own subscription, the prices with Stripe's ids, the portal's settings and
-- PrePenny's address for coming back from Stripe.
create function public.billing_facts() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  own app.subscriptions;
  problem text := app.version_problem();
begin
  if not app.session_ok() or not exists (select 1 from public.people p where p.id = me) then
    perform app.refuse('not-allowed', '42501');
  end if;
  if problem is not null then
    perform app.refuse(problem);
  end if;
  own := app.own_subscription(me);
  return jsonb_build_object(
    'person', me,
    'email', (select nullif(lower(u.email), '') from auth.users u where u.id = me),
    'customer', (select c.customer from app.billing_customers c where c.person_id = me),
    'trial_ends_at', app.utc_exact((select t.ends_at from app.trials t where t.person_id = me)),
    'in_a_plan_with', (select count(*) from app.plan_now(me) p
      join public.plan_members m on m.plan_id = p.plan_id and m.left_at is null and m.person_id <> me),
    'own', case when own.id is null then null else jsonb_build_object('id', own.id, 'kind', own.kind,
      'every', own.every, 'status', own.status, 'pence', own.pence,
      'period_start', extract(epoch from own.period_start)::bigint,
      'period_end', extract(epoch from own.period_end)::bigint,
      'ends_at', extract(epoch from own.ends_at)::bigint,
      'trial_end', extract(epoch from own.trial_end)::bigint,
      'charge_day', own.charge_day,
      'extra_pence', case when own.extra_on is not null and own.extra_on >= coalesce(own.period_end, '-infinity')
        then own.extra_pence else 0 end) end,
    'prices', coalesce((select jsonb_agg(jsonb_build_object('kind', p.kind, 'every', p.every,
      'pence', p.pence, 'price', p.stripe_price)) from app.prices p), '[]'::jsonb),
    'portal', (select s.portal from app.billing_settings s where s.one),
    'site', (select e.site from app.email_sender e limit 1),
    'now', extract(epoch from now())::bigint);
end;
$$;

-- Stripe's test keys, from Supabase's Vault, for the billing function
-- alone, with Supabase's own secret key; on the local Supabase, the
-- stand-in for Stripe's API too.
create function public.billing_keys() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not app.from_supabase_admin() then
    perform app.refuse('not-allowed', '42501');
  end if;
  return jsonb_build_object(
    'secret_key', (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'stripe_secret_key'),
    'webhook_secret', (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'stripe_webhook_secret'),
    'api', (select b.test_api from app.billing_settings b where b.one));
end;
$$;

-- The Stripe customer the billing function made for a person. A person
-- has one: if another phone made one at the same moment, the first stays,
-- and the function is told which.
create function public.billing_customer(person uuid, customer text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not app.from_supabase_admin() then
    perform app.refuse('not-allowed', '42501');
  end if;
  if person is null or customer is null or customer !~ '^cus_[A-Za-z0-9_]{1,100}$'
      or not exists (select 1 from public.people p where p.id = person) then
    perform app.refuse('bad-customer');
  end if;
  insert into app.billing_customers (person_id, customer) values (person, customer)
  on conflict (person_id) do nothing;
  return jsonb_build_object('customer',
    (select c.customer from app.billing_customers c where c.person_id = person));
end;
$$;

-- Which kind of subscription a Stripe price is: from every price PrePenny
-- has used, then by its lookup key (D763). An older price someone still pays
-- has lost its lookup key to the new one, but is in app.price_kinds for good.
create function app.kind_of_price(price jsonb) returns table (kind text, every text)
language sql stable security definer set search_path = '' as $$
  select k.kind, k.every from (
    select p.kind, p.every, 1 as rank from app.price_kinds p where p.stripe_price = price ->> 'id'
    union all
    select m[1], m[2], 2 from regexp_match(coalesce(price ->> 'lookup_key', ''),
      '^prepenny_(solo|couple)_(month|year)$') m where m is not null) k
  order by k.rank limit 1
$$;

create function app.from_seconds(value jsonb) returns timestamptz
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(value) = 'number' then to_timestamp((value #>> '{}')::bigint) end
$$;

-- Saves a subscription as Stripe describes it, from a message or from
-- Stripe's answer to the billing function, when it's newer than what's
-- saved (D767). Only what a subscription needs is kept: never a card, an
-- address or a name. Answers "saved", "older", or "not-ours" for a customer
-- PrePenny doesn't know.
create function app.save_subscription(sub jsonb, stamp bigint, first boolean) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  its_customer text := coalesce(sub ->> 'customer', sub -> 'customer' ->> 'id');
  its_person uuid;
  item jsonb := sub -> 'items' -> 'data' -> 0;
  found_kind record;
  saved app.subscriptions;
  period_end timestamptz;
  ends timestamptz;
begin
  if sub ->> 'id' is null or sub ->> 'id' !~ '^sub_[A-Za-z0-9_]{1,100}$' or stamp is null then
    perform app.refuse('bad-subscription');
  end if;
  select c.person_id into its_person from app.billing_customers c where c.customer = its_customer;
  if its_person is null then
    return 'not-ours';
  end if;
  select * into saved from app.subscriptions s where s.id = sub ->> 'id' for update;
  -- The same second: the first message of a subscription, sent as Stripe
  -- made it, never replaces anything Stripe said about it since.
  if saved.id is not null and (stamp < saved.stripe_at or (stamp = saved.stripe_at and first)) then
    return 'older';
  end if;
  select * into found_kind from app.kind_of_price(item -> 'price');
  period_end := coalesce(app.from_seconds(item -> 'current_period_end'), app.from_seconds(sub -> 'current_period_end'));
  -- Cancelled: it stops at the end of what's paid for, or when Stripe says.
  ends := case when (sub ->> 'cancel_at_period_end')::boolean then period_end
    else app.from_seconds(sub -> 'cancel_at') end;
  insert into app.subscriptions as s (id, person_id, kind, every, status, pence, stripe_price,
    period_start, period_end, ends_at, ended_at, trial_end, charge_day, stripe_at, updated_at)
  values (sub ->> 'id', its_person, found_kind.kind, found_kind.every, sub ->> 'status',
    (item -> 'price' ->> 'unit_amount')::bigint,
    case when item -> 'price' ->> 'id' ~ '^price_[A-Za-z0-9_]{1,100}$' then item -> 'price' ->> 'id' end,
    coalesce(app.from_seconds(item -> 'current_period_start'), app.from_seconds(sub -> 'current_period_start')),
    period_end, ends, app.from_seconds(sub -> 'ended_at'), app.from_seconds(sub -> 'trial_end'),
    extract(day from app.from_seconds(sub -> 'billing_cycle_anchor') at time zone 'utc')::smallint,
    stamp, now())
  -- A price it can't name keeps the kind saved before, rather than losing it.
  on conflict (id) do update set person_id = excluded.person_id, kind = coalesce(excluded.kind, s.kind),
    every = coalesce(excluded.every, s.every), status = excluded.status, pence = excluded.pence,
    stripe_price = excluded.stripe_price, period_start = excluded.period_start,
    period_end = excluded.period_end, ends_at = excluded.ends_at, ended_at = excluded.ended_at,
    trial_end = excluded.trial_end, charge_day = excluded.charge_day,
    stripe_at = excluded.stripe_at, updated_at = now();
  return 'saved';
exception
  when invalid_text_representation or numeric_value_out_of_range or check_violation then
    perform app.refuse('bad-subscription');
    return null;
end;
$$;

-- A message from Stripe, its signature already checked by the billing
-- function (brief 8.7 test 8, D767). Test mode only: a message from live
-- mode is refused, so nothing here can come from real money. Each message is
-- noted by its id first: the same message again answers "already" and
-- changes nothing.
create function public.stripe_event(event jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  kind text := event ->> 'type';
  outcome text;
begin
  if not app.from_supabase_admin() then
    perform app.refuse('not-allowed', '42501');
  end if;
  if event ->> 'id' is null or event ->> 'id' !~ '^evt_[A-Za-z0-9_]{1,100}$' or kind is null
      or kind !~ '^[a-z_.]{1,100}$' or jsonb_typeof(event -> 'created') <> 'number' then
    perform app.refuse('bad-event');
  end if;
  if coalesce((event ->> 'livemode')::boolean, true) then
    perform app.refuse('live-mode');
  end if;
  insert into app.stripe_events (id, type, result) values (event ->> 'id', kind, 'working')
  on conflict (id) do nothing;
  if not found then
    return jsonb_build_object('result', 'already');
  end if;
  if kind in ('customer.subscription.created', 'customer.subscription.updated',
      'customer.subscription.deleted') then
    outcome := app.save_subscription(event -> 'data' -> 'object', (event ->> 'created')::bigint,
      kind = 'customer.subscription.created');
  else
    outcome := 'not-needed';
  end if;
  update app.stripe_events e set result = outcome where e.id = event ->> 'id';
  return jsonb_build_object('result', outcome);
end;
$$;

-- Stripe's answer to the billing function's own change (cancelling, keeping
-- or a new day), saved at once so the person sees it straight away, at
-- Stripe's own time of the answer (D767). With a new day, what that adds to
-- the next payment (D764).
create function public.billing_subscription(sub jsonb, stamp bigint, extra_pence bigint default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  outcome text;
begin
  if not app.from_supabase_admin() then
    perform app.refuse('not-allowed', '42501');
  end if;
  outcome := app.save_subscription(sub, stamp, false);
  -- What a new day adds is noted whichever came first, this answer or
  -- Stripe's message about the same change.
  if outcome in ('saved', 'older') and billing_subscription.extra_pence is not null then
    update app.subscriptions s set extra_pence = greatest(billing_subscription.extra_pence, 0),
      extra_on = s.period_end
      where s.id = sub ->> 'id';
  end if;
  return jsonb_build_object('result', outcome);
end;
$$;

-- The billing function's work: Stripe customers of deleted accounts to
-- forget. Only with the database's own tick, so nobody else can start it.
create function public.billing_jobs(tick text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not app.from_supabase_admin() or tick is null
      or tick is distinct from (select b.tick from app.billing_settings b where b.one) then
    perform app.refuse('not-allowed', '42501');
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'job', j.job, 'customer', j.customer)
      order by j.id)
    from (select * from app.billing_jobs x where x.done_at is null order by x.id limit 20) j), '[]'::jsonb);
end;
$$;

create function public.billing_job_done(job_id bigint, done boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not app.from_supabase_admin() then
    perform app.refuse('not-allowed', '42501');
  end if;
  if done then
    delete from app.billing_jobs j where j.id = job_id;
  else
    update app.billing_jobs j set tries = j.tries + 1 where j.id = job_id;
  end if;
  return jsonb_build_object('done', done);
end;
$$;

-- Asks the billing function to do its work now, when it has any and its
-- address is set; the scheduled job asks again every 10 minutes.
create function app.billing_tick() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  address text := (select s.address from app.billing_settings s where s.one);
  tick text := (select s.tick from app.billing_settings s where s.one);
begin
  delete from app.stripe_events e where e.received_at < now() - interval '30 days';
  delete from app.billing_grace g where g.until < now() - interval '30 days';
  if address is not null and exists (select 1 from app.billing_jobs j where j.done_at is null) then
    perform net.http_post(url := address, body := '{"jobs": true}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-prepenny-tick', tick),
      timeout_milliseconds := 60000);
  end if;
end;
$$;

-- A deleted account's Stripe customer is forgotten in Stripe, which ends its
-- subscription there at once, so nobody is ever charged for an account that
-- has gone (D769). Only the customer's id is kept for it, until it's done.
create function app.forget_customer_later() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into app.billing_jobs (job, customer) values ('forget-customer', old.customer);
  perform app.billing_tick();
  return old;
end;
$$;

create trigger prepenny_forget_customer after delete on app.billing_customers
  for each row execute function app.forget_customer_later();

select cron.schedule('prepenny-billing', '11,21,31,41,51,1 * * * *', $$select app.billing_tick()$$);

-- ---------------------------------------------------------------------------
-- 7. For the Database workflow, with the database's administrator only.

-- Stripe's test keys into Supabase's Vault (D760). A live key is refused:
-- nothing here can take real money until the owner decides to, at launch.
create function app.use_stripe(secret_key text, webhook_secret text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  kept uuid;
begin
  if secret_key is null or secret_key !~ '^(sk|rk)_test_[A-Za-z0-9]{10,250}$' then
    perform app.refuse('not-a-test-key');
  end if;
  if webhook_secret is null or webhook_secret !~ '^whsec_[A-Za-z0-9+/=]{10,250}$' then
    perform app.refuse('bad-webhook-secret');
  end if;
  select s.id into kept from vault.secrets s where s.name = 'stripe_secret_key';
  if kept is null then
    perform vault.create_secret(secret_key, 'stripe_secret_key', 'Stripe, test mode (step 5b)');
  else
    perform vault.update_secret(kept, secret_key);
  end if;
  select s.id into kept from vault.secrets s where s.name = 'stripe_webhook_secret';
  if kept is null then
    perform vault.create_secret(webhook_secret, 'stripe_webhook_secret', 'Stripe''s messages, test mode (step 5b)');
  else
    perform vault.update_secret(kept, webhook_secret);
  end if;
  return 'set';
end;
$$;

-- The prices, once the same prices are in Stripe (D763):
-- [{kind, every, pence, price}], all four, and the customer portal's settings.
create function app.set_prices(prices jsonb, portal text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_typeof(prices) <> 'array' or jsonb_array_length(prices) <> 4
      or (select count(distinct (p ->> 'kind', p ->> 'every')) from jsonb_array_elements(prices) p) <> 4 then
    perform app.refuse('bad-prices');
  end if;
  delete from app.prices;
  insert into app.prices (kind, every, pence, stripe_price)
  select p ->> 'kind', p ->> 'every', (p ->> 'pence')::bigint, p ->> 'price'
  from jsonb_array_elements(prices) p;
  insert into app.price_kinds (stripe_price, kind, every)
  select p.stripe_price, p.kind, p.every from app.prices p
  on conflict (stripe_price) do nothing;
  update app.billing_settings s set portal = set_prices.portal where s.one;
  return 'set';
end;
$$;

-- The billing function's own address, for its work (deleted accounts' customers).
create function app.billing_address(address text) returns text
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
begin
  if address is null or address !~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/billing$' then
    perform app.refuse('bad-address');
  end if;
  update app.billing_settings s set address = address where s.one;
  return 'set';
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Who can use what: nobody reads the tables straight (above); every new
-- function in `app` is the database's own (its default, from step 3a); the
-- prices for anyone; the phone's own step for signed-in people; the billing
-- function's steps with Supabase's own secret key only.

do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.proname in ('trial_length', 'start_trial', 'going', 'own_subscription',
      'partner_couple', 'grace_until', 'access', 'can_plan', 'could_plan_until', 'may_plan',
      'late_change_days', 'first_copy_free', 'never_needs_subscription', 'must_subscribe',
      'invite_needs_subscription', 'grace_on_leaving',
      'prices_json', 'subscription_json', 'billing_json', 'billing_for_support', 'kind_of_price',
      'from_seconds', 'save_subscription', 'billing_tick', 'forget_customer_later', 'use_stripe',
      'set_prices', 'billing_address', 'i_can_plan')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;

revoke all on function public.prices(), public.billing_facts(), public.billing_keys(),
  public.billing_customer(uuid, text), public.stripe_event(jsonb),
  public.billing_subscription(jsonb, bigint, bigint), public.billing_jobs(text),
  public.billing_job_done(bigint, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.prices() to anon, authenticated;
grant execute on function public.billing_facts(), app.i_can_plan() to authenticated;
grant execute on function public.billing_keys(), public.billing_customer(uuid, text),
  public.stripe_event(jsonb), public.billing_subscription(jsonb, bigint, bigint),
  public.billing_jobs(text), public.billing_job_done(bigint, boolean)
  to service_role;
