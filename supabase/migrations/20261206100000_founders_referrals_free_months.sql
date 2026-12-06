-- Step 5c: founders' prices, refer a friend, "Can't afford it this month",
-- and the emails before a trial ends and before a yearly renewal (brief
-- 4.17, D786 to D799).
--
-- - Founders (D789, D790): Solo at the founders' price, for one person, for
--   the first 500 subscribers. Each founder has one of 500 numbered places,
--   so a 501st can't be kept, whatever happens at the same moment. A place
--   is held while Stripe's Checkout page is open, taken once the
--   subscription starts, and never comes back; the price lasts only while
--   that subscription goes on.
-- - A free month (D791): the next payment moves a month later, the same day
--   of the month; after a payment that didn't go through, that payment is
--   let go instead. Given by "Can't afford it this month" (3 a year, D792),
--   by a friend's first real payment (12 a year, D793, D794), or by support
--   (D795).
-- - The billing emails (D796): before a first payment, before a yearly
--   renewal, and before a free trial ends with nothing to pay, 20 a day at
--   most, so sign-in codes and support's emails keep their room in Resend's
--   free 100 a day.
--
-- Nothing about a card is ever kept: the billing function compares two
-- customers' cards in Stripe and tells the database only "the same" or not.

-- ---------------------------------------------------------------------------
-- 1. Founders' prices (D789).

alter table app.prices drop constraint prices_kind_check;
alter table app.prices add constraint prices_kind_check check (kind in ('solo', 'couple', 'founders'));
alter table app.price_kinds drop constraint price_kinds_kind_check;
alter table app.price_kinds add constraint price_kinds_kind_check
  check (kind in ('solo', 'couple', 'founders'));
alter table app.subscriptions drop constraint subscriptions_kind_check;
alter table app.subscriptions add constraint subscriptions_kind_check
  check (kind in ('solo', 'couple', 'founders'));

-- The customer portal's settings for founders: their own price, monthly or
-- yearly, or Couple, which gives up the founders' price (D789). The Database
-- workflow makes it beside the other.
alter table app.billing_settings add column founders_portal text
  check (founders_portal ~ '^bpc_[A-Za-z0-9_]{1,100}$');

-- How many founders' places there are: the first 500 subscribers (brief 4.17).
create function app.founders_places_in_all() returns integer
language sql immutable set search_path = '' as $$ select 500 $$;

-- How long a place is held for a Checkout page: the page's 31 minutes and
-- a little more (D790).
create function app.founders_hold() returns interval
language sql immutable set search_path = '' as $$ select interval '40 minutes' $$;

-- The 500 places, numbered 1 to 500: the table can't hold a 501st (D790).
create table app.founders_places (
  place smallint primary key check (place between 1 and 500),
  -- Whose it is. A deleted account's taken place stays taken: places never
  -- come back (D790).
  person_id uuid unique references public.people (id) on delete set null,
  -- "held" while their Checkout page is open; "taken" once the subscription starts.
  state text not null check (state in ('held', 'taken')),
  session text check (session ~ '^cs_[A-Za-z0-9_]{1,200}$'),
  held_until timestamptz,
  subscription text check (subscription ~ '^sub_[A-Za-z0-9_]{1,100}$'),
  taken_at timestamptz,
  -- When the founders' price stopped for good: the subscription ended or
  -- moved to another plan.
  lost_at timestamptz,
  check ((state = 'held') = (held_until is not null))
);

-- ---------------------------------------------------------------------------
-- 2. Payments, free months and referrals.

-- What's been paid on a subscription, from Stripe's invoice.paid message:
-- when it was first paid, and the largest payment, to tell a whole payment
-- from a part one (D793). No card, no invoice, nothing else.
create table app.subscription_payments (
  subscription text primary key check (subscription ~ '^sub_[A-Za-z0-9_]{1,100}$'),
  person_id uuid not null references public.people (id) on delete cascade,
  first_paid_at timestamptz not null default now(),
  most_pence bigint not null check (most_pence between 1 and 1000000)
);

-- Each person's code for refer a friend: 8 letters and numbers, leaving out
-- 0, O, 1 and I, which look alike (D793).
create table app.referral_codes (
  person_id uuid primary key references public.people (id) on delete cascade,
  code text not null unique check (code ~ '^[2-9A-HJ-NP-Z]{8}$'),
  made_at timestamptz not null default now()
);

-- A friend who came with someone's code. Each person can come with a code
-- once, ever, and only before their first subscription.
create table app.referrals (
  id uuid primary key default gen_random_uuid(),
  friend_id uuid not null unique references public.people (id) on delete cascade,
  referrer_id uuid references public.people (id) on delete set null,
  -- "waiting" for the friend's first whole payment; then "given", or
  -- "refused" when it's the same person (D794).
  state text not null check (state in ('waiting', 'given', 'refused')),
  refused_why text check (refused_why in ('same-address', 'same-card')),
  made_at timestamptz not null default now(),
  done_at timestamptz
);
create index referrals_by_referrer on app.referrals (referrer_id, made_at desc);

-- Each free month (D791): who it's for, why, and what it did.
create table app.free_months (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people (id) on delete cascade,
  why text not null check (why in ('afford', 'support', 'friend', 'referrer')),
  referral_id uuid references app.referrals (id) on delete set null,
  -- "waiting" for a subscription to go on; "giving" while Stripe is asked;
  -- "given"; or "refused", with why.
  state text not null check (state in ('waiting', 'giving', 'given', 'refused')),
  refused_why text check (refused_why in ('same-card', 'limit')),
  -- The subscription it went on, how, and the payment before and after:
  -- "move" moves the next payment; "let-go" lets go of a payment that didn't
  -- go through, so the next one is the one after.
  subscription text check (subscription ~ '^sub_[A-Za-z0-9_]{1,100}$'),
  how text check (how in ('move', 'let-go')),
  moved_from timestamptz,
  moved_to timestamptz,
  -- Support's month for someone with no subscription: 30 more days of
  -- everything, until then (D795).
  access_until timestamptz,
  made_at timestamptz not null default now(),
  given_at timestamptz
);
create index free_months_by_person on app.free_months (person_id, made_at desc);

-- The billing emails sent (D796): who, which, and the moment it was about.
create table app.billing_emails (
  person_id uuid not null references public.people (id) on delete cascade,
  kind text not null check (kind in ('trial-ends', 'first-payment', 'renewal')),
  about timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (person_id, kind, about)
);
create index billing_emails_by_time on app.billing_emails (sent_at);

-- The billing function's work: a free month to give, and a founders' place
-- whose Checkout page has closed, as well as a customer to forget.
alter table app.billing_jobs drop constraint billing_jobs_job_check;
alter table app.billing_jobs add constraint billing_jobs_job_check
  check (job in ('forget-customer', 'free-month', 'founders-place'));
alter table app.billing_jobs alter column customer drop not null;
alter table app.billing_jobs add column free_month uuid references app.free_months (id) on delete cascade;
alter table app.billing_jobs add column place smallint;
alter table app.billing_jobs add constraint billing_jobs_what check (
  (job = 'forget-customer' and customer is not null)
  or (job = 'free-month' and free_month is not null)
  or (job = 'founders-place' and place is not null));

-- Support gives a free month (D795).
alter table app.support_actions drop constraint support_actions_action_check;
alter table app.support_actions add constraint support_actions_action_check
  check (action in ('reply', 'looked', 'signed-out', 'two-step-wait', 'two-step-stopped', 'two-step-kept',
    'two-step-off', 'backup-link', 'backup-finish-link', 'free-month'));

alter table app.founders_places enable row level security;
alter table app.subscription_payments enable row level security;
alter table app.referral_codes enable row level security;
alter table app.referrals enable row level security;
alter table app.free_months enable row level security;
alter table app.billing_emails enable row level security;
revoke all on app.founders_places, app.subscription_payments, app.referral_codes, app.referrals,
  app.free_months, app.billing_emails
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. The rules.

-- Up to 3 a year (brief 4.17): in any 12 months, so never 6 around New Year (D792).
create function app.afford_a_year() returns integer
language sql immutable set search_path = '' as $$ select 3 $$;

-- Up to 12 a year from friends (brief 4.17), in any 12 months (D793).
create function app.friend_months_a_year() returns integer
language sql immutable set search_path = '' as $$ select 12 $$;

-- "Can't afford it this month" is there when the next payment is this close (D792).
create function app.afford_within() returns interval
language sql immutable set search_path = '' as $$ select interval '31 days' $$;

-- The billing emails a day, of Resend's free 100 (D796).
create function app.billing_emails_a_day() returns integer
language sql immutable set search_path = '' as $$ select 20 $$;

-- The months a person has used "Can't afford it this month" in the last 12.
create function app.afford_used(person uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from app.free_months f
  where f.person_id = person and f.why = 'afford' and f.state in ('giving', 'given')
    and f.made_at > now() - interval '1 year'
$$;

-- When the next one is free once all 3 are used: a year after the oldest.
create function app.afford_next_at(person uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select case when app.afford_used(person) >= app.afford_a_year() then (
    select min(f.made_at) + interval '1 year' from (
      select x.made_at from app.free_months x
      where x.person_id = person and x.why = 'afford' and x.state in ('giving', 'given')
        and x.made_at > now() - interval '1 year'
      order by x.made_at desc limit app.afford_a_year()) f) end
$$;

-- The months a person has had from friends in the last 12, given or on their way.
create function app.friend_months_used(person uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from app.free_months f
  where f.person_id = person and f.why in ('friend', 'referrer') and f.state in ('waiting', 'giving', 'given')
    and f.made_at > now() - interval '1 year'
$$;

-- An address as one person's, for telling whether two addresses are the
-- same person's (D794): in lower case, without anything after a "+", and,
-- at Gmail, without dots, with googlemail.com as gmail.com.
create function app.owner_address(address text) returns text
language sql immutable set search_path = '' as $$
  select case when address is null or position('@' in address) = 0 then null else (
    select case when d in ('gmail.com', 'googlemail.com')
      then replace(split_part(l, '+', 1), '.', '') || '@gmail.com'
      else split_part(l, '+', 1) || '@' || d end
    from (select split_part(lower(trim(address)), '@', 1) as l,
      split_part(lower(trim(address)), '@', 2) as d) parts) end
$$;

-- Every address a person has: the one they sign in with and their backup.
create function app.owner_addresses(person uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct app.owner_address(a)) filter (where a is not null), '{}') from (
    select nullif(u.email, '') as a from auth.users u where u.id = person
    union all
    select b.email from app.backup_emails b where b.person_id = person) x
$$;

-- Two accounts are the same person's when they are, or share an address.
create function app.same_person(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select a = b or app.owner_addresses(a) && app.owner_addresses(b)
$$;

-- The subscription a free month goes on (D791, D797): the person's own,
-- or, for someone a partner's Couple covers, that Couple, as both have it.
-- Never one that's been cancelled: it stops anyway.
create function app.free_month_target(person uuid) returns app.subscriptions
language plpgsql stable security definer set search_path = '' as $$
declare
  found_one app.subscriptions := app.own_subscription(person);
begin
  if found_one.id is null then
    found_one := app.partner_couple(person);
  end if;
  if found_one.id is null or found_one.ends_at is not null then
    return null;
  end if;
  return found_one;
end;
$$;

-- A free month on its way, from a friend or support: the billing function
-- gives it at once when there's a subscription to give it on, or when one
-- starts (D791).
create function app.queue_free_month(free_month uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select 1 from app.billing_jobs j where j.free_month = queue_free_month.free_month
      and j.done_at is null) then
    insert into app.billing_jobs (job, free_month) values ('free-month', free_month);
  end if;
  perform app.billing_tick();
end;
$$;

-- A month from a friend, up to 12 in any 12 months (D793). Past that it's
-- noted as refused, so the person can be told.
create function app.add_friend_month(person uuid, why text, referral uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  made uuid;
begin
  -- One at a time for each person, so two friends paying at once can't make 13.
  perform pg_advisory_xact_lock(hashtext('prepenny-free-months'), hashtext(person::text));
  if app.friend_months_used(person) >= app.friend_months_a_year() then
    insert into app.free_months (person_id, why, referral_id, state, refused_why)
    values (person, why, referral, 'refused', 'limit');
    return;
  end if;
  insert into app.free_months (person_id, why, referral_id, state)
  values (person, why, referral, 'waiting') returning id into made;
  perform app.queue_free_month(made);
end;
$$;

-- A friend's first whole payment has gone through: both get a month (D793),
-- unless it's the same person (D794). Never at sign-up, and never in the
-- free trial, as nothing is paid then.
create function app.referral_check(person uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  found_one app.referrals;
begin
  select * into found_one from app.referrals r where r.friend_id = person and r.state = 'waiting' for update;
  if found_one.id is null then
    return;
  end if;
  -- A whole payment of their plan's price: not the trial's £0, and not
  -- the part paid for the days to a chosen day.
  if not exists (select 1 from app.subscription_payments p
      join app.subscriptions s on s.id = p.subscription
      where p.person_id = person and s.pence > 0 and p.most_pence >= s.pence) then
    return;
  end if;
  if found_one.referrer_id is not null and app.same_person(found_one.friend_id, found_one.referrer_id) then
    update app.referrals r set state = 'refused', refused_why = 'same-address', done_at = now()
      where r.id = found_one.id;
    return;
  end if;
  update app.referrals r set state = 'given', done_at = now() where r.id = found_one.id;
  perform app.add_friend_month(found_one.friend_id, 'friend', found_one.id);
  if found_one.referrer_id is not null then
    perform app.add_friend_month(found_one.referrer_id, 'referrer', found_one.id);
  end if;
end;
$$;

-- A founders' subscription takes its place, and a founder who stops
-- paying it, or moves to another plan, loses it for good (D790). Any free
-- months waiting for a subscription go on when one starts (D791). A friend
-- whose payment came before Stripe's message about their subscription is
-- looked at again (D793).
create function app.after_subscription() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  free smallint;
  waiting record;
begin
  if new.kind = 'founders' and app.going(new.status) then
    update app.founders_places f set state = 'taken', subscription = new.id, held_until = null,
        taken_at = coalesce(f.taken_at, now())
      where f.person_id = new.person_id and (f.subscription is null or f.subscription = new.id)
        and f.lost_at is null;
    if not found and not exists (select 1 from app.founders_places f where f.subscription = new.id) then
      -- No place was held for it: only if the billing function stopped
      -- between Stripe making the page and the database noting it, and
      -- Stripe's message came days late (D790). One is taken now if any is left.
      perform pg_advisory_xact_lock(hashtext('prepenny-founders-places'));
      select n into free from generate_series(1, app.founders_places_in_all()) n
        where not exists (select 1 from app.founders_places f where f.place = n) order by n limit 1;
      if free is not null then
        insert into app.founders_places (place, person_id, state, subscription, taken_at)
        values (free, new.person_id, 'taken', new.id, now())
        on conflict do nothing;
      end if;
    end if;
  elsif tg_op = 'UPDATE' and old.kind = 'founders' and (new.kind is distinct from 'founders'
      or not app.going(new.status)) then
    update app.founders_places f set lost_at = coalesce(f.lost_at, now()) where f.subscription = new.id;
  end if;
  if app.going(new.status) and new.ends_at is null then
    for waiting in select f.id from app.free_months f
        where f.state = 'waiting' and (f.person_id = new.person_id or (new.kind = 'couple'
          and f.person_id in (select m.person_id from app.plan_now(new.person_id) p
            join public.plan_members m on m.plan_id = p.plan_id and m.left_at is null)))
    loop
      perform app.queue_free_month(waiting.id);
    end loop;
  end if;
  perform app.referral_check(new.person_id);
  return new;
end;
$$;

create trigger prepenny_after_subscription after insert or update on app.subscriptions
  for each row execute function app.after_subscription();

-- A paid invoice from Stripe (D793): what was paid, for which subscription.
-- Answers "saved", "nothing-paid" for a £0 one, or "not-ours".
create function app.invoice_paid(invoice jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  its_customer text := coalesce(invoice ->> 'customer', invoice -> 'customer' ->> 'id');
  its_person uuid;
  sub text := coalesce(invoice #>> '{parent,subscription_details,subscription,id}',
    invoice #>> '{parent,subscription_details,subscription}', invoice ->> 'subscription');
  paid bigint;
begin
  select c.person_id into its_person from app.billing_customers c where c.customer = its_customer;
  if its_person is null then
    return 'not-ours';
  end if;
  if sub is null or sub !~ '^sub_[A-Za-z0-9_]{1,100}$' then
    return 'not-needed';
  end if;
  if jsonb_typeof(invoice -> 'amount_paid') is distinct from 'number' then
    perform app.refuse('bad-invoice');
  end if;
  paid := (invoice ->> 'amount_paid')::bigint;
  if paid <= 0 or coalesce(invoice ->> 'status', 'paid') <> 'paid' then
    return 'nothing-paid';
  end if;
  insert into app.subscription_payments as p (subscription, person_id, most_pence)
  values (sub, its_person, least(paid, 1000000))
  on conflict (subscription) do update set most_pence = greatest(p.most_pence, excluded.most_pence);
  perform app.referral_check(its_person);
  return 'saved';
exception
  when invalid_text_representation or numeric_value_out_of_range then
    perform app.refuse('bad-invoice');
    return null;
end;
$$;

-- Which kind of subscription a Stripe price is, as step 5b made it, with
-- the founders' prices (D789).
create or replace function app.kind_of_price(price jsonb) returns table (kind text, every text)
language sql stable security definer set search_path = '' as $$
  select k.kind, k.every from (
    select p.kind, p.every, 1 as rank from app.price_kinds p where p.stripe_price = price ->> 'id'
    union all
    select m[1], m[2], 2 from regexp_match(coalesce(price ->> 'lookup_key', ''),
      '^prepenny_(solo|couple|founders)_(month|year)$') m where m is not null) k
  order by k.rank limit 1
$$;

-- A message from Stripe, as step 5b made it, with a paid invoice (D793).
create or replace function public.stripe_event(event jsonb) returns jsonb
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
  elsif kind = 'invoice.paid' then
    outcome := app.invoice_paid(event -> 'data' -> 'object');
  else
    outcome := 'not-needed';
  end if;
  update app.stripe_events e set result = outcome where e.id = event ->> 'id';
  return jsonb_build_object('result', outcome);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. What the phone and the support dashboard are told.

create function app.founders_json(person uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'in_all', app.founders_places_in_all(),
    -- Only once the founders' prices are set: until then there's no offer.
    'left', case when exists (select 1 from app.prices p where p.kind = 'founders')
      then app.founders_places_in_all() - (select count(*) from app.founders_places)::integer else 0 end,
    'mine', (select case when f.lost_at is not null then 'lost' else f.state end
      from app.founders_places f where f.person_id = person))
$$;

-- How many founders' places are left, for anyone: the subscribe sheet and,
-- from step 5e, the website's prices (brief 4.17).
create function public.founders_places() returns jsonb
language sql stable security definer set search_path = '' as $$
  select app.founders_json(null) - 'mine'
$$;

create function app.free_months_json(person uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'afford_used', app.afford_used(person),
    'afford_in_all', app.afford_a_year(),
    'afford_next_at', app.utc_exact(app.afford_next_at(person)),
    'friend_used', app.friend_months_used(person),
    'friend_in_all', app.friend_months_a_year(),
    -- Months from friends or support waiting for a subscription to go on.
    'waiting', (select count(*) from app.free_months f where f.person_id = person and f.state = 'waiting'),
    -- Friends who came with this person's code and haven't paid yet.
    'friends_waiting', (select count(*) from app.referrals r where r.referrer_id = person and r.state = 'waiting'),
    -- Whether this person came with a friend's code, and where that's got to.
    'from_a_friend', (select r.state from app.referrals r where r.friend_id = person),
    -- The newest month given in the last 31 days, to say what it did.
    'last', (select jsonb_build_object('why', f.why, 'how', f.how,
        'moved_from', app.utc_exact(f.moved_from), 'moved_to', app.utc_exact(f.moved_to),
        'access_until', app.utc_exact(f.access_until), 'given_at', app.utc_exact(f.given_at))
      from app.free_months f where f.person_id = person and f.state = 'given'
        and f.given_at > now() - interval '31 days'
      order by f.given_at desc limit 1),
    -- The newest month from a friend that the 12 a year stopped, in the last 31 days.
    'limit_at', (select app.utc_exact(max(f.made_at)) from app.free_months f
      where f.person_id = person and f.state = 'refused' and f.refused_why = 'limit'
        and f.made_at > now() - interval '31 days'))
$$;

-- A subscription as the phone shows it, as step 5b made it, with when what's
-- paid for began: after a payment that didn't go through, that's the
-- payment "Can't afford it this month" lets go of (D792).
create or replace function app.subscription_json(s app.subscriptions) returns jsonb
language sql stable set search_path = '' as $$
  select case when s.id is null then null else jsonb_build_object(
    'kind', s.kind, 'every', s.every, 'status', s.status, 'pence', s.pence,
    'period_start', app.utc_exact(s.period_start),
    'period_end', app.utc_exact(s.period_end), 'ends_at', app.utc_exact(s.ends_at),
    'trial_end', app.utc_exact(s.trial_end), 'charge_day', s.charge_day,
    'extra_pence', case when s.extra_on is not null and s.extra_on >= coalesce(s.period_end, '-infinity')
      then s.extra_pence else 0 end) end
$$;

-- The person's subscription as their phone shows it, as step 5b made it,
-- with founders' places and free months (D789 to D793).
create or replace function app.billing_json(person uuid) returns jsonb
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
    'prices', app.prices_json(),
    'founders', app.founders_json(person),
    'free_months', app.free_months_json(person),
    'paid_before', own.id is not null and exists (select 1 from app.subscription_payments p
      where p.subscription = own.id));
end;
$$;

-- An account's subscription as support sees it, as step 5b made it, with
-- the founders' place, free months and refer a friend (D795).
create or replace function app.billing_for_support(person uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'access', app.access(person) ->> 'access',
    'trial_ends_at', app.utc_words((select t.ends_at from app.trials t where t.person_id = person)),
    'subscription', (select jsonb_build_object('kind', s.kind, 'every', s.every, 'status', s.status,
        'period_end', app.utc_words(s.period_end), 'ends_at', app.utc_words(s.ends_at),
        'ended_at', app.utc_words(s.ended_at), 'charge_day', s.charge_day,
        'trial_end', app.utc_words(s.trial_end))
      from app.subscriptions s where s.person_id = person
      order by app.going(s.status) desc, s.updated_at desc, s.id limit 1),
    'founders', (select case when f.lost_at is not null then 'lost' else f.state end
      from app.founders_places f where f.person_id = person),
    'afford_used', app.afford_used(person),
    'friend_used', app.friend_months_used(person),
    'from_a_friend', (select r.state from app.referrals r where r.friend_id = person),
    'friends', (select count(*) from app.referrals r where r.referrer_id = person),
    'free_months', coalesce((select jsonb_agg(jsonb_build_object('why', f.why, 'state', f.state,
        'refused_why', f.refused_why, 'made_at', app.utc_words(f.made_at),
        'moved_to', app.utc_words(f.moved_to), 'access_until', app.utc_words(f.access_until))
        order by f.made_at desc)
      from (select * from app.free_months x where x.person_id = person order by x.made_at desc limit 20) f),
      '[]'::jsonb))
$$;

-- The person's code for refer a friend, made the first time they ask (D793).
create function public.referral_code() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  problem text := app.version_problem();
  made text;
  letters constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  bytes bytea;
begin
  if not app.session_ok() or not exists (select 1 from public.people p where p.id = me) then
    perform app.refuse('not-allowed', '42501');
  end if;
  if problem is not null then
    perform app.refuse(problem);
  end if;
  select c.code into made from app.referral_codes c where c.person_id = me;
  while made is null loop
    bytes := extensions.gen_random_bytes(8);
    made := '';
    for i in 0..7 loop
      made := made || substr(letters, (get_byte(bytes, i) % 32) + 1, 1);
    end loop;
    begin
      insert into app.referral_codes (person_id, code) values (me, made);
    exception when unique_violation then
      -- Another code the same, or another phone of theirs at the same moment.
      select c.code into made from app.referral_codes c where c.person_id = me;
    end;
  end loop;
  return jsonb_build_object('code', made, 'free_months', app.free_months_json(me));
end;
$$;

-- A friend's code, from the link they were sent (D793, D794): kept once,
-- before the person's first subscription, and never their own. Answers
-- "saved", or refuses: "friend-code-unknown", "friend-code-own",
-- "friend-code-already" (another friend's code is kept) or
-- "friend-code-too-late" (they've subscribed before).
create function public.use_friend_code(code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  problem text := app.version_problem();
  cleaned text := upper(regexp_replace(coalesce(code, ''), '[^A-Za-z0-9]', '', 'g'));
  referrer uuid;
  kept app.referrals;
begin
  if not app.session_ok() or not exists (select 1 from public.people p where p.id = me) then
    perform app.refuse('not-allowed', '42501');
  end if;
  if problem is not null then
    perform app.refuse(problem);
  end if;
  select c.person_id into referrer from app.referral_codes c where c.code = cleaned;
  if referrer is null then
    perform app.refuse('friend-code-unknown');
  end if;
  select * into kept from app.referrals r where r.friend_id = me;
  if kept.id is not null then
    if kept.referrer_id = referrer then
      return jsonb_build_object('result', 'saved');
    end if;
    perform app.refuse('friend-code-already');
  end if;
  if app.same_person(me, referrer) then
    perform app.refuse('friend-code-own');
  end if;
  if exists (select 1 from app.subscriptions s where s.person_id = me) then
    perform app.refuse('friend-code-too-late');
  end if;
  insert into app.referrals (friend_id, referrer_id, state) values (me, referrer, 'waiting')
  on conflict (friend_id) do nothing;
  return jsonb_build_object('result', 'saved');
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. For the billing function.

-- What the billing function needs about the person asking, as step 5b made
-- it, with their founders' place, the founders' portal, the start of what's
-- paid for (for a payment to let go) and "Can't afford it this month".
create or replace function public.billing_facts() returns jsonb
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
    'founders_portal', (select s.founders_portal from app.billing_settings s where s.one),
    'place', (select jsonb_build_object('place', f.place, 'state', f.state, 'session', f.session,
        'lost', f.lost_at is not null)
      from app.founders_places f where f.person_id = me),
    'site', (select e.site from app.email_sender e limit 1),
    'now', extract(epoch from now())::bigint);
end;
$$;

-- Holds a founders' place for the person while their Checkout page is open
-- (D790). One at a time, so two people at the same moment never get the
-- same place, and never a 501st. The place they hold already, if any, is
-- held again, and its old page's id is given back, to close it in Stripe.
-- Refused: "founders-full" with every place gone, "founders-gone" for a
-- founder who has had their place.
create function public.billing_hold_place(person uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  mine app.founders_places;
  free smallint;
begin
  if not app.from_supabase_admin() then
    perform app.refuse('not-allowed', '42501');
  end if;
  if person is null or not exists (select 1 from public.people p where p.id = person) then
    perform app.refuse('not-allowed', '42501');
  end if;
  if not exists (select 1 from app.prices p where p.kind = 'founders') then
    perform app.refuse('founders-full');
  end if;
  perform pg_advisory_xact_lock(hashtext('prepenny-founders-places'));
  select * into mine from app.founders_places f where f.person_id = person;
  if mine.place is not null then
    if mine.state = 'taken' then
      perform app.refuse('founders-gone');
    end if;
    update app.founders_places f set held_until = now() + app.founders_hold() where f.place = mine.place;
    return jsonb_build_object('place', mine.place, 'old_session', mine.session);
  end if;
  select n into free from generate_series(1, app.founders_places_in_all()) n
    where not exists (select 1 from app.founders_places f where f.place = n) order by n limit 1;
  if free is null then
    perform app.refuse('founders-full');
  end if;
  insert into app.founders_places (place, person_id, state, held_until)
  values (free, person, 'held', now() + app.founders_hold());
  return jsonb_build_object('place', free, 'old_session', null);
end;
$$;

-- The Checkout page a held place is for, once Stripe has made it.
create function public.billing_place_session(person uuid, session text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not app.from_supabase_admin() then
    perform app.refuse('not-allowed', '42501');
  end if;
  if session is null or session !~ '^cs_[A-Za-z0-9_]{1,200}$' then
    perform app.refuse('bad-session');
  end if;
  update app.founders_places f set session = billing_place_session.session,
      held_until = now() + app.founders_hold()
    where f.person_id = person and f.state = 'held';
  return jsonb_build_object('saved', found);
end;
$$;

-- A held place given back: the person chose another plan, or Stripe
-- couldn't make the page. Only a place that's still held, for that page.
create function public.billing_release_place(person uuid, session text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not app.from_supabase_admin() then
    perform app.refuse('not-allowed', '42501');
  end if;
  delete from app.founders_places f
    where f.person_id = person and f.state = 'held'
      and (billing_release_place.session is null or f.session = billing_release_place.session);
  return jsonb_build_object('released', found);
end;
$$;

-- What Stripe said about a held place's Checkout page once it had closed
-- (D790): "expired" gives the place back; "complete" takes it, for the
-- subscription Stripe made, whether or not its message has come yet.
create function public.billing_place_checked(place smallint, session text, status text,
  subscription text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
begin
  if not app.from_supabase_admin() then
    perform app.refuse('not-allowed', '42501');
  end if;
  if status = 'expired' then
    delete from app.founders_places f where f.place = place and f.state = 'held' and f.session = session;
  elsif status = 'complete' and subscription ~ '^sub_[A-Za-z0-9_]{1,100}$' then
    update app.founders_places f set state = 'taken', subscription = subscription, held_until = null,
        taken_at = coalesce(f.taken_at, now())
      where f.place = place and f.state = 'held' and f.session = session;
  else
    -- Still open, or not known yet: looked at again later.
    update app.founders_places f set held_until = now() + interval '10 minutes'
      where f.place = place and f.state = 'held' and f.session = session;
  end if;
  delete from app.billing_jobs j where j.job = 'founders-place' and j.place = place;
  return jsonb_build_object('done', true);
end;
$$;

-- A free month as the billing function needs it: what it's for, the
-- subscription it goes on, and, for a month from a friend, both Stripe
-- customers, so it can check they didn't pay with the same card (D794).
-- Null when there's nothing to do.
create function app.free_month_job(free_month uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  month app.free_months;
  target app.subscriptions;
  found_referral app.referrals;
begin
  select * into month from app.free_months f where f.id = free_month;
  if month.id is null or month.state not in ('waiting', 'giving') then
    return null;
  end if;
  if month.state = 'giving' then
    select * into target from app.subscriptions s where s.id = month.subscription;
  else
    target := app.free_month_target(month.person_id);
  end if;
  if month.referral_id is not null then
    select * into found_referral from app.referrals r where r.id = month.referral_id;
  end if;
  return jsonb_build_object(
    'id', month.id, 'why', month.why, 'state', month.state, 'how', month.how,
    'moved_from', extract(epoch from month.moved_from)::bigint,
    'moved_to', extract(epoch from month.moved_to)::bigint,
    'target', case when target.id is null then null else jsonb_build_object('id', target.id,
      'every', target.every, 'status', target.status, 'pence', target.pence,
      'period_start', extract(epoch from target.period_start)::bigint,
      'period_end', extract(epoch from target.period_end)::bigint,
      'ends_at', extract(epoch from target.ends_at)::bigint,
      'trial_end', extract(epoch from target.trial_end)::bigint) end,
    'compare', case when found_referral.id is null then null else jsonb_build_array(
      (select c.customer from app.billing_customers c where c.person_id = found_referral.friend_id),
      (select c.customer from app.billing_customers c where c.person_id = found_referral.referrer_id)) end);
end;
$$;

-- The billing function's work, as step 5b made it, with free months to give
-- and founders' places whose page has closed (D790, D791). Only with the
-- database's own tick.
create or replace function public.billing_jobs(tick text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not app.from_supabase_admin() or tick is null
      or tick is distinct from (select b.tick from app.billing_settings b where b.one) then
    perform app.refuse('not-allowed', '42501');
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'job', j.job, 'customer', j.customer,
      'place', j.place, 'session', (select f.session from app.founders_places f where f.place = j.place),
      'free_month', case when j.job = 'free-month' then app.free_month_job(j.free_month) end)
      order by j.id)
    from (select * from app.billing_jobs x where x.done_at is null order by x.id limit 20) j), '[]'::jsonb);
end;
$$;

-- "Can't afford it this month" (D792): one tap, up to 3 in any 12 months,
-- for the person who pays, with no question asked. Notes the month as
-- being given, with exactly what the billing function will ask Stripe, so
-- a second try asks the same and never gives two. Refused:
-- "afford-used-up", "afford-not-now" (no subscription of their own going,
-- one that's been cancelled, or a next payment more than 31 days away).
create function public.billing_afford(person uuid, subscription text, how text, moved_from bigint,
  moved_to bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  own app.subscriptions;
  made uuid;
begin
  if not app.from_supabase_admin() then
    perform app.refuse('not-allowed', '42501');
  end if;
  if person is null or not exists (select 1 from public.people p where p.id = person) then
    perform app.refuse('not-allowed', '42501');
  end if;
  -- One at a time for each person, so two taps at once can't make a fourth.
  perform pg_advisory_xact_lock(hashtext('prepenny-free-months'), hashtext(person::text));
  if app.afford_used(person) >= app.afford_a_year() then
    perform app.refuse('afford-used-up');
  end if;
  own := app.own_subscription(person);
  if own.id is null or own.id <> subscription or own.ends_at is not null
      or how not in ('move', 'let-go') or (how = 'let-go') <> (own.status = 'past_due')
      or moved_from is null or moved_to is null or moved_to <= moved_from
      or to_timestamp(case when how = 'move' then moved_from else extract(epoch from now())::bigint end)
        > now() + app.afford_within() then
    perform app.refuse('afford-not-now');
  end if;
  insert into app.free_months (person_id, why, state, subscription, how, moved_from, moved_to)
  values (person, 'afford', 'giving', subscription, how, to_timestamp(moved_from), to_timestamp(moved_to))
  returning id into made;
  return jsonb_build_object('free_month', made);
end;
$$;

-- A free month from a friend or support, about to be given on a
-- subscription (D791): what the billing function will ask Stripe, noted
-- first, so a second try asks exactly the same.
create function public.billing_free_month_start(free_month uuid, subscription text, how text,
  moved_from bigint, moved_to bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
begin
  if not app.from_supabase_admin() then
    perform app.refuse('not-allowed', '42501');
  end if;
  if how not in ('move', 'let-go') or moved_to <= moved_from then
    perform app.refuse('bad-free-month');
  end if;
  update app.free_months f set state = 'giving', subscription = subscription, how = how,
      moved_from = to_timestamp(moved_from), moved_to = to_timestamp(moved_to)
    where f.id = free_month and f.state = 'waiting';
  return jsonb_build_object('started', found);
end;
$$;

-- How a free month went (D791): "given", with Stripe's answer saved at
-- once; "waiting" when there was no subscription to give it on, so it goes
-- on when one starts; "refused" for a referral paid with the same card as
-- the friend's (D794), which refuses every month of that referral; or
-- "failed", when Stripe couldn't be asked: a month being given by "Can't
-- afford it this month" is let go of, so it isn't counted, and any other is
-- tried again at the next tick.
create function public.billing_free_month_done(free_month uuid, result text, sub jsonb default null,
  stamp bigint default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  month app.free_months;
begin
  if not app.from_supabase_admin() then
    perform app.refuse('not-allowed', '42501');
  end if;
  select * into month from app.free_months f where f.id = free_month for update;
  if month.id is null then
    return jsonb_build_object('done', false);
  end if;
  if result = 'given' then
    if sub is not null then
      perform app.save_subscription(sub, coalesce(stamp, extract(epoch from now())::bigint), false);
      -- What a new day added to the payment that moved goes on with it (D764).
      update app.subscriptions s set extra_on = month.moved_to
        where s.id = month.subscription and s.extra_pence > 0 and s.extra_on is not null
          and s.extra_on >= month.moved_from - interval '1 day' and month.how = 'move';
    end if;
    update app.free_months f set state = 'given', given_at = now() where f.id = month.id;
    delete from app.billing_jobs j where j.free_month = month.id;
  elsif result = 'waiting' then
    update app.free_months f set state = 'waiting', subscription = null, how = null, moved_from = null,
        moved_to = null
      where f.id = month.id and f.state in ('waiting', 'giving') and f.why <> 'afford';
    delete from app.billing_jobs j where j.free_month = month.id;
  elsif result = 'refused' and month.referral_id is not null then
    update app.free_months f set state = 'refused', refused_why = 'same-card'
      where f.referral_id = month.referral_id and f.state in ('waiting', 'giving');
    update app.referrals r set state = 'refused', refused_why = 'same-card', done_at = now()
      where r.id = month.referral_id;
    delete from app.billing_jobs j where j.free_month in (select f.id from app.free_months f
      where f.referral_id = month.referral_id);
  elsif result = 'failed' then
    if month.why = 'afford' then
      delete from app.free_months f where f.id = month.id and f.state = 'giving';
    else
      update app.billing_jobs j set tries = j.tries + 1 where j.free_month = month.id;
    end if;
  else
    perform app.refuse('bad-result');
  end if;
  return jsonb_build_object('done', true);
end;
$$;

-- Asks the billing function to do its work now, as step 5b made it, with
-- free months to give and founders' places whose Checkout page has closed
-- (D790, D791). A free month for "Can't afford it this month" left part-way
-- is looked at again here: it was noted with exactly what Stripe was asked.
create or replace function app.billing_tick() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  address text := (select s.address from app.billing_settings s where s.one);
  tick text := (select s.tick from app.billing_settings s where s.one);
begin
  delete from app.stripe_events e where e.received_at < now() - interval '30 days';
  delete from app.billing_grace g where g.until < now() - interval '30 days';
  -- A held place whose page Stripe never made (the billing function
  -- stopped first) goes back after 4 days, longer than Stripe goes on
  -- sending a message that wasn't answered (D790).
  delete from app.founders_places f where f.state = 'held'
    and (f.person_id is null or (f.session is null and f.held_until < now() - interval '4 days'));
  insert into app.billing_jobs (job, place)
  select 'founders-place', f.place from app.founders_places f
  where f.state = 'held' and f.session is not null and f.held_until < now()
    and not exists (select 1 from app.billing_jobs j where j.job = 'founders-place' and j.place = f.place);
  insert into app.billing_jobs (job, free_month)
  select 'free-month', f.id from app.free_months f
  where f.state = 'giving' and f.made_at < now() - interval '10 minutes'
    and not exists (select 1 from app.billing_jobs j where j.free_month = f.id);
  if address is not null and exists (select 1 from app.billing_jobs j where j.done_at is null and j.tries < 50) then
    perform net.http_post(url := address, body := '{"jobs": true}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-prepenny-tick', tick),
      timeout_milliseconds := 60000);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Support gives a free month (D795).

-- One more free month, from the support dashboard, on top of the 3 a year
-- (brief 4.17), recorded with the time. On a subscription, its next
-- payment moves a month later; for someone with no subscription, 30 more
-- days of everything. Never refused for being more than 3.
create function public.support_give_free_month(person uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  target app.subscriptions;
  made uuid;
  until timestamptz;
begin
  perform app.support_only();
  if person is null or not exists (select 1 from public.people p where p.id = person) then
    perform app.refuse('not-found', '42501');
  end if;
  if person = auth.uid() then
    perform app.refuse('is-you');
  end if;
  perform pg_advisory_xact_lock(hashtext('prepenny-free-months'), hashtext(person::text));
  target := app.free_month_target(person);
  if target.id is not null then
    insert into app.free_months (person_id, why, state) values (person, 'support', 'waiting')
    returning id into made;
    perform app.queue_free_month(made);
  else
    until := greatest(now(), coalesce(app.grace_until(person), now()),
      coalesce((select t.ends_at from app.trials t where t.person_id = person), now())) + interval '30 days';
    insert into app.billing_grace (person_id, until) values (person, until) on conflict do nothing;
    insert into app.free_months (person_id, why, state, access_until, given_at)
    values (person, 'support', 'given', until, now());
  end if;
  perform app.note_support_action(person, null, 'free-month', false, 0);
  return jsonb_build_object('how', case when target.id is null then 'access' else 'payment' end,
    'access_until', app.utc_words(until), 'now', app.server_time());
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. The billing emails (D796).

-- "£2.99" for a number of pence.
create function app.pounds(pence bigint) returns text
language sql immutable set search_path = '' as $$
  select '£' || (pence / 100)::text || '.' || lpad((pence % 100)::text, 2, '0')
$$;

-- A price in weeks, as the app says it (brief 4.17): "69p", or "£1.04".
create function app.weekly_words(pence bigint, every text) returns text
language sql immutable set search_path = '' as $$
  select case when w < 100 then w::text || 'p' else app.pounds(w) end
  from (select case when every = 'month' then (2 * pence * 12 + 52) / 104 else (2 * pence + 52) / 104 end
    as w) x
$$;

create function app.kind_words(kind text) returns text
language sql immutable set search_path = '' as $$
  select case kind when 'couple' then 'Couple' when 'founders' then 'Founders' else 'Solo' end
$$;

-- The billing emails that could be sent now, each with the moment it's
-- about, the day it should go by ("aim"), and whether money is taken.
-- - "first-payment": a subscription in its free days that has never been
--   paid: 3 days before its first payment, from 7 days before.
-- - "renewal": a yearly subscription that has been paid before: 7 days
--   before it renews, from 14 days before.
-- - "trial-ends": a free trial ending with no subscription and no partner's
--   Couple: 3 days before, from 7 days before. Nothing is taken then, so it
--   goes after the others.
create function app.billing_emails_due() returns table (person_id uuid, kind text, about timestamptz,
  aim timestamptz, money boolean)
language sql stable security definer set search_path = '' as $$
  select x.person_id, x.kind, x.about, x.aim, x.money from (
    select s.person_id, 'first-payment' as kind, s.trial_end as about, s.trial_end - interval '3 days' as aim,
      s.trial_end - interval '7 days' as opens, true as money
    from app.subscriptions s
    where s.status = 'trialing' and s.ends_at is null and s.trial_end > now()
      and not exists (select 1 from app.subscription_payments p where p.subscription = s.id)
    union all
    select s.person_id, 'renewal', n.next, n.next - interval '7 days', n.next - interval '14 days', true
    from app.subscriptions s
    cross join lateral (select case when s.status = 'trialing' then s.trial_end else s.period_end end as next) n
    where s.every = 'year' and s.status in ('trialing', 'active') and s.ends_at is null and n.next > now()
      and exists (select 1 from app.subscription_payments p where p.subscription = s.id)
    union all
    select t.person_id, 'trial-ends', t.ends_at, t.ends_at - interval '3 days', t.ends_at - interval '7 days',
      false
    from app.trials t
    where t.ends_at > now() and t.ends_at <= now() + interval '7 days'
      and not exists (select 1 from app.subscriptions s where s.person_id = t.person_id and app.going(s.status))
      and (app.partner_couple(t.person_id)).id is null
      and app.grace_until(t.person_id) is null) x
  where x.opens <= now()
    and app.sign_in_address(x.person_id) is not null
    and not exists (select 1 from app.billing_emails e
      where e.person_id = x.person_id and e.kind = x.kind and e.about = x.about)
$$;

-- One billing email (D796). The words are in docs: TRY-PHASE-5.md, 5c.
create function app.send_billing_email(person uuid, kind text, about timestamptz) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  address text := app.sign_in_address(person);
  site text := (select e.site from app.email_sender e limit 1);
  s app.subscriptions := app.own_subscription(person);
  day text := app.moment_day_words(about);
  amount bigint;
  cheapest app.prices;
begin
  if address is null then
    return;
  end if;
  insert into app.billing_emails (person_id, kind, about) values (person, kind, about)
  on conflict do nothing;
  if not found then
    return;
  end if;
  if kind = 'first-payment' then
    amount := s.pence + case when s.extra_on is not null and s.extra_on >= coalesce(s.period_end, '-infinity')
      then s.extra_pence else 0 end;
    perform app.send_email(address, 'Your first PrePenny payment is on ' || day,
      'Your first payment is on ' || day, null,
      array['Stripe will take ' || app.pounds(amount) || ' for PrePenny ' || app.kind_words(s.kind)
          || ' on ' || day || ', then ' || case when s.every = 'year' then 'once a year.'
          else 'on the same day each month.' end,
        'To change the day or your plan, or to cancel, open Subscription in PrePenny. Cancelling takes two taps, and then nothing is taken.'],
      'We email before a first payment, so it''s never a surprise.',
      'Open Subscription', site || '/app/subscription/');
  elsif kind = 'renewal' then
    perform app.send_email(address, 'Your PrePenny year renews on ' || day,
      'Your yearly subscription renews on ' || day, null,
      array['Stripe will take ' || app.pounds(s.pence) || ' for another year of PrePenny '
          || app.kind_words(s.kind) || ' on ' || day || '. That''s about '
          || app.weekly_words(s.pence, 'year') || ' a week.',
        'To pay monthly instead, change the day, or cancel, open Subscription in PrePenny. Cancelling takes two taps, and then nothing is taken.'],
      'We email at least a week before a yearly payment, so it''s never a surprise.',
      'Open Subscription', site || '/app/subscription/');
  else
    -- The cheapest monthly price anyone can choose now: the founders' while places are left.
    select * into cheapest from app.prices p
    where p.every = 'month' and (p.kind <> 'founders' or (app.founders_json(null) ->> 'left')::integer > 0)
    order by p.pence limit 1;
    perform app.send_email(address, 'Your PrePenny free trial ends on ' || day,
      'Your free trial ends on ' || day, null,
      array['When it ends, nothing is deleted. You can still see your plan, update your balance, tick payments and get warnings.',
        'To keep changing your plan, subscribe from ' || app.pounds(cheapest.pence) || ' a month, about '
          || app.weekly_words(cheapest.pence, 'month') || ' a week. Nothing is taken unless you subscribe.'],
      'We send this once, before your free trial ends.',
      'See how to subscribe', site || '/app/subscription/');
  end if;
end;
$$;

-- Sends the billing emails due, within 20 a day (D796): the soonest first,
-- money before the free trial, and early only when later days would have
-- more than their 20. Every hour, from the scheduled job.
create function app.send_billing_emails() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  a_day integer := app.billing_emails_a_day() * app.support_scale();
  left_today integer;
  needed integer := 0;
  sent integer := 0;
  due record;
begin
  if not app.email_ready() then
    return 0;
  end if;
  -- One run at a time, so two can't both use the day's allowance.
  perform pg_advisory_xact_lock(hashtext('prepenny-billing-emails'));
  left_today := a_day - (select count(*) from app.billing_emails e where e.sent_at > now() - interval '24 hours');
  if left_today <= 0 then
    return 0;
  end if;
  -- How many must go now so that, at 20 a day, none goes after its day:
  -- for each day ahead, those aimed by then, less what the days between can send.
  select greatest(0, max((select count(*) from app.billing_emails_due() d where d.aim <= now() + make_interval(days => n))
      - a_day * n))
    into needed from generate_series(0, 14) n;
  for due in select * from app.billing_emails_due() d
      order by (d.aim <= now()) desc, d.money desc, d.aim
      limit least(left_today, needed)
  loop
    perform app.send_billing_email(due.person_id, due.kind, due.about);
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;

select cron.schedule('prepenny-billing-emails', '37 * * * *', $$select app.send_billing_emails()$$);

-- support_usage as step 4j made it, with the billing emails: sent in the
-- last 24 hours, and waiting to go (D796).
create or replace function public.support_usage() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  this_week date := date_trunc('week', (now() at time zone 'Europe/London'))::date;
begin
  perform app.support_only();
  return jsonb_build_object(
    'sign_ups', (select jsonb_agg(jsonb_build_object('week', w.week, 'count', (
        select count(*) from auth.users u
        where u.email_confirmed_at is not null and not app.is_support_address(u.id)
          and (u.created_at at time zone 'Europe/London')::date >= w.week
          and (u.created_at at time zone 'Europe/London')::date < w.week + 7)) order by w.week desc)
      from (select this_week - 7 * n as week from generate_series(0, 7) n) w),
    'opened_7', app.people_opened(interval '7 days'),
    'opened_30', app.people_opened(interval '30 days'),
    'shared_plans', (select count(*) from (select m.plan_id from public.plan_members m
      where m.left_at is null group by m.plan_id having count(*) > 1) s),
    'reminders_on', (select count(*) from app.reminder_choices c
      where c.payday or c.evening or c.shortfall or c.weekly or c.partner),
    'waiting', (select count(*) from app.support_messages m where m.kind <> 'idea' and m.replied_at is null),
    'billing_emails', jsonb_build_object(
      'sent', (select count(*) from app.billing_emails e where e.sent_at > now() - interval '24 hours'),
      'a_day', app.billing_emails_a_day(),
      'waiting', (select count(*) from app.billing_emails_due())),
    'founders_left', (app.founders_json(null) ->> 'left')::integer,
    'now', app.server_time());
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. For the Database workflow: the six prices, both portals' settings (D789).

drop function app.set_prices(jsonb, text);
create function app.set_prices(prices jsonb, portal text, founders_portal text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_typeof(prices) <> 'array' or jsonb_array_length(prices) <> 6
      or (select count(distinct (p ->> 'kind', p ->> 'every')) from jsonb_array_elements(prices) p) <> 6 then
    perform app.refuse('bad-prices');
  end if;
  delete from app.prices;
  insert into app.prices (kind, every, pence, stripe_price)
  select p ->> 'kind', p ->> 'every', (p ->> 'pence')::bigint, p ->> 'price'
  from jsonb_array_elements(prices) p;
  insert into app.price_kinds (stripe_price, kind, every)
  select p.stripe_price, p.kind, p.every from app.prices p
  on conflict (stripe_price) do nothing;
  update app.billing_settings s set portal = set_prices.portal, founders_portal = set_prices.founders_portal
    where s.one;
  return 'set';
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Who can use what: nobody reads the tables straight (above); every new
-- function in `app` is the database's own; how many founders' places are
-- left, for anyone; the phone's steps for signed-in people; support's step
-- for support, checked inside; the billing function's steps with
-- Supabase's own secret key only.

do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.proname in ('founders_places_in_all', 'founders_hold', 'afford_a_year',
      'friend_months_a_year', 'afford_within', 'billing_emails_a_day', 'afford_used', 'afford_next_at',
      'friend_months_used', 'owner_address', 'owner_addresses', 'same_person', 'free_month_target',
      'queue_free_month', 'add_friend_month', 'referral_check', 'after_subscription', 'invoice_paid',
      'kind_of_price', 'founders_json', 'free_months_json', 'billing_json', 'billing_for_support',
      'free_month_job', 'billing_tick', 'pounds', 'weekly_words', 'kind_words', 'billing_emails_due',
      'send_billing_email', 'send_billing_emails', 'set_prices')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;

revoke all on function public.founders_places(), public.referral_code(), public.use_friend_code(text),
  public.billing_hold_place(uuid), public.billing_place_session(uuid, text),
  public.billing_release_place(uuid, text), public.billing_place_checked(smallint, text, text, text),
  public.billing_afford(uuid, text, text, bigint, bigint),
  public.billing_free_month_start(uuid, text, text, bigint, bigint),
  public.billing_free_month_done(uuid, text, jsonb, bigint), public.support_give_free_month(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.founders_places() to anon, authenticated;
grant execute on function public.referral_code(), public.use_friend_code(text),
  public.support_give_free_month(uuid) to authenticated;
grant execute on function public.billing_hold_place(uuid), public.billing_place_session(uuid, text),
  public.billing_release_place(uuid, text), public.billing_place_checked(smallint, text, text, text),
  public.billing_afford(uuid, text, text, bigint, bigint),
  public.billing_free_month_start(uuid, text, text, bigint, bigint),
  public.billing_free_month_done(uuid, text, jsonb, bigint)
  to service_role;
