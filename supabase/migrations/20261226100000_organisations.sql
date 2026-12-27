-- Step 5d: places for organisations (brief 4.17, brief 8.7 test 9, D875 to
-- D902). An employer or housing association pays by card for at least 10
-- places, by the year, and shares one link; each person who joins has
-- everything until the organisation's end date.
--
-- What the organisation can know is decided here, not in the app: its own
-- step (public.organisation) gives how many places are in use, counted once
-- a day and only from 5, and never who, when or anything about a plan (D876,
-- D891). Who joined is in app.organisation_places, which nobody can read: no
-- phone, no support dashboard and no organisation.
--
-- - The organisation's sign-in is an account of its own that never has a
--   plan, and a person's account never has an organisation (D877).
-- - More people than places can't join, however many try at once: each join
--   waits its turn on the organisation's row, and the check is on the table
--   itself (D878).
-- - Prices are settings (supabase/prices.json), put in Stripe and here by
--   the Database workflow (D879).

-- ---------------------------------------------------------------------------
-- 1. Settings: the price of a place, the fewest an organisation can buy, and
-- the organisations' own portal settings in Stripe.

create table app.place_settings (
  one boolean primary key default true check (one),
  month_pence bigint check (month_pence between 1 and 100000),
  -- What Stripe takes for each place, once a year: 12 months.
  year_pence bigint check (year_pence = month_pence * 12),
  stripe_price text check (stripe_price ~ '^price_[A-Za-z0-9_]{1,100}$'),
  fewest integer not null default 10 check (fewest between 1 and 1000),
  most integer not null default 1000 check (most between 1 and 10000),
  -- An organisation is told how many places are in use only from this many
  -- (D891): under it, only that it's fewer. Never more than the fewest it can
  -- buy, as a link that says every place is in use would give away a smaller
  -- number.
  shown_from integer not null default 5 check (shown_from >= 1),
  portal text check (portal ~ '^bpc_[A-Za-z0-9_]{1,100}$'),
  constraint shown_from_no_more_than_fewest check (shown_from <= fewest)
);
insert into app.place_settings (one) values (true);

-- ---------------------------------------------------------------------------
-- 2. Organisations, their places and their orders.

-- An organisation is its sign-in: one account, one organisation (D877).
create table app.organisations (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80 and name = btrim(name)
    and name !~ '[[:cntrl:]]'),
  made_at timestamptz not null default now(),
  -- The link's secret (D878). Kept as it is, so the dashboard can show the
  -- link again: all it can do is take a place.
  code text not null unique check (code ~ '^[A-Za-z0-9_-]{22}$'),
  code_at timestamptz not null default now(),
  customer text unique check (customer ~ '^cus_[A-Za-z0-9_]{1,100}$'),
  -- The places paid for now. At each renewal, what was paid for then.
  places integer not null default 0 check (places between 0 and 100000),
  -- How many are in use, counted at 6am each day (D876). The organisation is
  -- told it only from place_settings.shown_from (D891).
  counted integer not null default 0 check (counted >= 0),
  counted_at timestamptz not null default now(),
  -- The subscription in Stripe: one a year, for `quantity` places from the next renewal.
  subscription text unique check (subscription ~ '^sub_[A-Za-z0-9_]{1,100}$'),
  item text check (item ~ '^si_[A-Za-z0-9_]{1,100}$'),
  status text check (status in ('incomplete', 'incomplete_expired', 'trialing', 'active',
    'past_due', 'canceled', 'unpaid', 'paused')),
  quantity integer check (quantity between 0 and 100000),
  -- What each of its places costs a year: kept when the price changes (D879).
  pence bigint check (pence between 0 and 100000),
  period_start timestamptz,
  period_end timestamptz,
  -- When it stops, if it won't renew.
  ends_at timestamptz,
  ended_at timestamptz,
  stripe_at bigint
);

-- Someone with a place. One each, and nobody but the database can see it.
create table app.organisation_places (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid references app.organisations (id) on delete set null,
  person_id uuid not null references public.people (id) on delete cascade,
  joined_at timestamptz not null default now(),
  -- Ended places go after 30 days, so nothing lasting says who was where.
  ended_at timestamptz,
  why text check (why in ('given-back', 'moved', 'fewer', 'ended')),
  -- The organisation's name as it was, for "Your place from Riverside Homes ended".
  was_from text,
  check ((ended_at is null) = (why is null))
);
create unique index organisation_places_one_each on app.organisation_places (person_id) where ended_at is null;
create index organisation_places_in_use on app.organisation_places (organisation_id, joined_at, id)
  where ended_at is null;
create index organisation_places_by_person on app.organisation_places (person_id, ended_at desc);

-- Each time an organisation goes to Stripe's page to pay: for its first
-- year ("first") or for more places part-way through one ("more"). One page
-- open at a time, so nothing is ever paid twice.
create table app.organisation_orders (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references app.organisations (id) on delete cascade,
  kind text not null check (kind in ('first', 'more')),
  places integer not null check (places between 1 and 100000),
  pence bigint not null check (pence between 0 and 1000000000),
  session text unique check (session ~ '^cs_[A-Za-z0-9_]{1,200}$'),
  -- open: Stripe's page is open. paid: the places are there, and Stripe
  -- still has to be told the new number for the next renewal. done, closed.
  state text not null default 'open' check (state in ('open', 'paid', 'done', 'closed')),
  made_at timestamptz not null default now(),
  paid_at timestamptz
);
create unique index organisation_orders_one_open on app.organisation_orders (organisation_id) where state = 'open';
create index organisation_orders_by_organisation on app.organisation_orders (organisation_id, made_at desc);

alter table app.place_settings enable row level security;
alter table app.organisations enable row level security;
alter table app.organisation_places enable row level security;
alter table app.organisation_orders enable row level security;
revoke all on app.place_settings, app.organisations, app.organisation_places, app.organisation_orders
  from public, anon, authenticated, service_role;

-- The billing function's work: an order whose page has closed, or whose
-- new number of places Stripe still has to be told.
alter table app.billing_jobs drop constraint billing_jobs_job_check;
alter table app.billing_jobs add constraint billing_jobs_job_check
  check (job in ('forget-customer', 'free-month', 'founders-place', 'organisation-order'));
alter table app.billing_jobs add column organisation_order uuid
  references app.organisation_orders (id) on delete cascade;
alter table app.billing_jobs drop constraint billing_jobs_what;
alter table app.billing_jobs add constraint billing_jobs_what check (
  (job = 'forget-customer' and customer is not null)
  or (job = 'free-month' and free_month is not null)
  or (job = 'founders-place' and place is not null)
  or (job = 'organisation-order' and organisation_order is not null));

-- The billing emails go to organisations too, within the same 20 a day (D888).
alter table app.billing_emails drop constraint billing_emails_person_id_fkey;
alter table app.billing_emails add constraint billing_emails_person_id_fkey
  foreign key (person_id) references auth.users (id) on delete cascade;
alter table app.billing_emails drop constraint billing_emails_kind_check;
alter table app.billing_emails add constraint billing_emails_kind_check
  check (kind in ('trial-ends', 'first-payment', 'renewal', 'places-renew', 'places-payment', 'place-ends'));

-- ---------------------------------------------------------------------------
-- 3. An organisation's sign-in never has a plan, and a plan's never has an
-- organisation (D877).

create function app.is_organisation(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.organisations o where o.id = person)
$$;

-- One at a time for an account, so it can't become both at the same moment.
create function app.one_kind_of_account(person uuid) returns void
language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('prepenny-account:' || person::text, 0))
$$;

create function app.no_plan_for_an_organisation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.one_kind_of_account(new.id);
  if app.is_organisation(new.id) then
    perform app.refuse('organisation-account');
  end if;
  return new;
end;
$$;

create trigger prepenny_no_plan_for_an_organisation before insert on public.people
  for each row execute function app.no_plan_for_an_organisation();

-- The link's secret: 128 random bits, so it can't be guessed.
create function app.new_place_code() returns text
language sql volatile set search_path = '' as $$
  select translate(rtrim(encode(extensions.gen_random_bytes(16), 'base64'), '='), '+/', '-_')
$$;

create function app.organisation_name(name text) returns text
language sql immutable set search_path = '' as $$
  select nullif(btrim(regexp_replace(coalesce(name, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), '')
$$;

-- ---------------------------------------------------------------------------
-- 4. Places.

create function app.places_in_use(organisation uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from app.organisation_places p
  where p.organisation_id = organisation and p.ended_at is null
$$;

-- Never more people than places (D878), whatever adds one: each waits its
-- turn on the organisation's row, then counts what's there by then.
create function app.place_is_free() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o app.organisations;
begin
  select * into o from app.organisations x where x.id = new.organisation_id for update;
  if o.id is null or not coalesce(app.going(o.status), false)
      or app.places_in_use(o.id) >= o.places then
    perform app.refuse('full');
  end if;
  return new;
end;
$$;

create trigger prepenny_place_is_free before insert on app.organisation_places
  for each row execute function app.place_is_free();

-- The place someone has now.
create function app.place_of(person uuid) returns app.organisation_places
language sql stable security definer set search_path = '' as $$
  select p.* from app.organisation_places p
  join app.organisations o on o.id = p.organisation_id and app.going(o.status)
  where p.person_id = person and p.ended_at is null
$$;

-- How many places are paid for from the next renewal: what Stripe has been
-- told, or, for a few minutes after more are paid for, is about to be (D881).
create function app.next_places(o app.organisations) returns integer
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from app.organisation_orders r
    where r.organisation_id = o.id and r.state = 'paid') then o.places else o.quantity end
$$;

-- When a place ends, if that's known: the organisation has stopped it
-- renewing, or pays for fewer places next year than there are people, when
-- those who joined first keep theirs (D882). Null while it carries on.
create function app.place_ends(place app.organisation_places) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select case when o.ends_at is not null then o.ends_at
    when app.next_places(o) < (select count(*) from app.organisation_places p
      where p.organisation_id = place.organisation_id and p.ended_at is null
        and (p.joined_at, p.id) <= (place.joined_at, place.id))
      then o.period_end end
  from app.organisations o where o.id = place.organisation_id
$$;

create function app.end_places(organisation uuid, keep integer, ended timestamptz, why text) returns void
language sql volatile security definer set search_path = '' as $$
  update app.organisation_places p
  set ended_at = greatest(ended, p.joined_at), why = end_places.why,
    was_from = (select o.name from app.organisations o where o.id = organisation)
  where p.id in (select r.id from (select x.id, row_number() over (order by x.joined_at, x.id) as n
      from app.organisation_places x where x.organisation_id = organisation and x.ended_at is null) r
    where r.n > keep)
$$;

-- ---------------------------------------------------------------------------
-- 5. What someone can do now, as step 5b made it, with a place (D880): after
-- their own subscription and a partner's Couple, before free days.

-- When everything stops for someone whose cover ends at `ends`, with their
-- place: never, while the place carries on.
create function app.with_place(person uuid, ends timestamptz) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  place app.organisation_places;
  place_ends timestamptz;
begin
  if ends is null then
    return null;
  end if;
  place := app.place_of(person);
  if place.id is null then
    return ends;
  end if;
  place_ends := app.place_ends(place);
  return case when place_ends is null then null else greatest(ends, place_ends) end;
end;
$$;

create or replace function app.access(person uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  own app.subscriptions := app.own_subscription(person);
  partner app.subscriptions;
  place app.organisation_places;
  place_ends timestamptz;
  grace timestamptz;
  trial timestamptz;
begin
  if own.id is not null then
    return jsonb_build_object('access', 'own', 'ends_at', app.with_place(person, own.ends_at), 'payer', null);
  end if;
  partner := app.partner_couple(person);
  if partner.id is not null then
    return jsonb_build_object('access', 'partner', 'ends_at', app.with_place(person, partner.ends_at),
      'payer', partner.person_id);
  end if;
  grace := app.grace_until(person);
  select t.ends_at into trial from app.trials t where t.person_id = person;
  place := app.place_of(person);
  if place.id is not null then
    place_ends := app.place_ends(place);
    -- Free days that last longer than the place still count after it.
    return jsonb_build_object('access', 'place', 'payer', null,
      'ends_at', case when place_ends is null then null else greatest(place_ends, trial, grace) end);
  end if;
  if grace is not null then
    return jsonb_build_object('access', 'grace', 'ends_at', grace, 'payer', null);
  end if;
  if trial is null or trial > now() then
    return jsonb_build_object('access', 'trial', 'ends_at', trial, 'payer', null);
  end if;
  return jsonb_build_object('access', 'ended', 'ends_at', null, 'payer', null);
end;
$$;

-- When the person last could plan, as step 5b made it, with a place that ended.
create or replace function app.could_plan_until(person uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select greatest(
    (select t.ends_at from app.trials t where t.person_id = person),
    (select max(coalesce(s.ended_at, s.ends_at)) from app.subscriptions s
      where s.person_id = person and s.status = 'canceled'),
    (select max(coalesce(s.ended_at, s.ends_at)) from app.plan_now(person) p
      join public.plan_members m on m.plan_id = p.plan_id and m.left_at is null and m.person_id <> person
      join app.subscriptions s on s.person_id = m.person_id and s.kind = 'couple' and s.status = 'canceled'),
    (select max(g.until) from app.billing_grace g where g.person_id = person),
    (select max(p.ended_at) from app.organisation_places p where p.person_id = person))
$$;

-- A person's place as their own phone shows it: the organisation's name and
-- until when, or, for 30 days after, that it ended. While a yearly payment
-- hasn't gone through, no date: that's between the organisation and Stripe.
create function app.place_json(person uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  place app.organisation_places := app.place_of(person);
  o app.organisations;
  ends timestamptz;
begin
  if place.id is not null then
    select * into o from app.organisations x where x.id = place.organisation_id;
    ends := app.place_ends(place);
    return jsonb_build_object('organisation', o.name, 'ended', false, 'ends', ends is not null,
      'until', app.utc_exact(coalesce(ends, case when o.status <> 'past_due' then o.period_end end)));
  end if;
  select * into place from app.organisation_places p
    where p.person_id = person and p.ended_at is not null
    order by p.ended_at desc limit 1;
  if place.id is null or place.why not in ('fewer', 'ended') then
    return null;
  end if;
  return jsonb_build_object('organisation', place.was_from, 'ended', true, 'ends', true,
    'until', app.utc_exact(place.ended_at));
end;
$$;

-- The person's subscription as their phone shows it, as step 5c made it,
-- with a place through an organisation (D880).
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
      where p.subscription = own.id),
    'organisation_place', app.place_json(person));
end;
$$;

-- An account's subscription as support sees it, as step 5c made it, with
-- whether a place through an organisation covers it and until when, never
-- which organisation (D876), and an organisation's sign-in said to be one.
create or replace function app.billing_for_support(person uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'access', case when app.is_organisation(person) then 'organisation' else app.access(person) ->> 'access' end,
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
      '[]'::jsonb),
    'place', (select jsonb_build_object('until', p ->> 'until', 'ended', p -> 'ended')
      from (select app.place_json(person) as p) x where p is not null))
$$;

-- What a person's phone hears when it looks at its account, as step 5b made
-- it, with whether it's an organisation's own sign-in, which has no plan (D877).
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
    'organisation_account', auth.uid() is not null and app.is_organisation(auth.uid()),
    'billing', billing);
end;
$$;

revoke execute on function public.hello(boolean) from public, anon;
grant execute on function public.hello(boolean) to authenticated;

-- support_status as step 4j made it, with whether the sign-in is an
-- organisation's: asked as someone signs in to the app, before the plan on
-- the phone is made theirs.
create or replace function public.support_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  organisation boolean := auth.uid() is not null and app.is_organisation(auth.uid());
begin
  if app.is_support() then
    return jsonb_build_object('status', 'support', 'organisation', organisation);
  end if;
  if auth.uid() is not null and app.is_support_address(auth.uid()) and exists (
      select 1 from auth.sessions s
      where s.id = app.session_id() and s.user_id = auth.uid()
        and (s.not_after is null or s.not_after > now())) then
    return jsonb_build_object('status', 'two-step', 'organisation', organisation);
  end if;
  return jsonb_build_object('status', 'no', 'organisation', organisation);
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. The organisation's own steps, only ever about itself.

-- What a place costs, for anyone: the For organisations page.
create function public.place_price() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when s.stripe_price is null then null else jsonb_build_object('month_pence', s.month_pence,
    'year_pence', s.year_pence, 'fewest', s.fewest, 'most', s.most, 'shown_from', s.shown_from) end
  from app.place_settings s where s.one
$$;

-- An organisation as its dashboard shows it: its own name, link, places and
-- dates, and how many places are in use, as counted at 6am (D876). Nothing
-- in here says who, or when anyone joined. While fewer than `shown_from` are
-- in use, `in_use` is null, for none as for one or four: the answer is then
-- the same whatever the number is (D891).
create function app.organisation_json(organisation uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('status', 'organisation', 'name', o.name, 'code', o.code,
    'state', case when o.subscription is null then 'none' when not app.going(o.status) then 'ended'
      when o.status = 'past_due' then 'payment-failed' else 'going' end,
    'places', o.places, 'in_use', case when least(o.counted, o.places) >= s.shown_from then least(o.counted, o.places) end,
    'shown_from', s.shown_from, 'counted_at', app.utc_exact(o.counted_at),
    'next_places', app.next_places(o),
    'pence', o.pence, 'period_start', app.utc_exact(o.period_start), 'period_end', app.utc_exact(o.period_end),
    'ends_at', app.utc_exact(o.ends_at), 'ended_at', app.utc_exact(o.ended_at),
    'has_customer', o.customer is not null,
    'price', public.place_price(), 'now', app.utc_exact(now()))
  from app.organisations o, app.place_settings s where o.id = organisation and s.one
$$;

-- Who's asking, for every step of an organisation's: signed in, on this
-- version, and never support's own account.
create function app.organisation_session() returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  problem text := app.version_problem();
begin
  if problem is not null then
    perform app.refuse(problem);
  end if;
  if auth.uid() is null or not app.session_ok() or app.is_support_address(auth.uid()) then
    perform app.refuse('not-allowed', '42501');
  end if;
  return auth.uid();
end;
$$;

create function app.my_organisation() returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := app.organisation_session();
begin
  if not app.is_organisation(me) then
    perform app.refuse('not-allowed', '42501');
  end if;
  return me;
end;
$$;

-- The organisation signed in: its dashboard, "none" before it has a name,
-- or "uses-prepenny" for an account with a plan of its own (D877).
create function public.organisation() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := app.organisation_session();
begin
  if app.is_organisation(me) then
    return app.organisation_json(me);
  end if;
  return jsonb_build_object('status', case when exists (select 1 from public.people p where p.id = me)
    then 'uses-prepenny' else 'none' end, 'price', public.place_price());
end;
$$;

-- Starts the organisation, or changes its name: what people see on the link's page.
create function public.name_organisation(name text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := app.organisation_session();
  wanted text := app.organisation_name(name);
begin
  if wanted is null or char_length(wanted) > 80 then
    perform app.refuse('bad-name');
  end if;
  perform app.one_kind_of_account(me);
  if exists (select 1 from public.people p where p.id = me) then
    perform app.refuse('uses-prepenny');
  end if;
  insert into app.organisations as o (id, name, code) values (me, wanted, app.new_place_code())
  on conflict (id) do update set name = excluded.name;
  return app.organisation_json(me);
end;
$$;

-- "Replace the link": the old one stops at once, and everyone who has joined stays.
create function public.replace_place_link() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := app.my_organisation();
begin
  update app.organisations o set code = app.new_place_code(), code_at = now() where o.id = me;
  return app.organisation_json(me);
end;
$$;

-- Deletes the organisation's sign-in and everything of it, once no places
-- are going: PrePenny keeps nothing, and Stripe forgets the customer (D769).
-- Not while a page of Stripe's may be open or paid: it's closed first, so
-- nothing paid for is ever deleted with it (D885).
create function public.delete_organisation() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := app.my_organisation();
  o app.organisations;
begin
  select * into o from app.organisations x where x.id = me for update;
  if coalesce(app.going(o.status), false) then
    perform app.refuse('places-going');
  end if;
  if exists (select 1 from app.organisation_orders r where r.organisation_id = me and r.state = 'open') then
    perform app.refuse('page-open');
  end if;
  perform app.delete_person(me);
  return jsonb_build_object('deleted', true);
end;
$$;

-- An organisation that goes: anyone with a place is told it ended, and
-- Stripe forgets the customer.
create function app.organisation_goes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.end_places(old.id, 0, now(), 'ended');
  if old.customer is not null then
    insert into app.billing_jobs (job, customer) values ('forget-customer', old.customer);
    perform app.billing_tick();
  end if;
  return old;
end;
$$;

create trigger prepenny_organisation_goes before delete on app.organisations
  for each row execute function app.organisation_goes();

-- ---------------------------------------------------------------------------
-- 7. The link's page, and taking a place.

-- What the link says, to anyone who has it: whose places they are, until
-- when, and whether one is free. For someone signed in, whether they have
-- one already, and what covers them now, said to them alone. `ends`: it
-- won't last past that date. For someone with a place here, theirs; for
-- anyone else, only what the organisation itself has chosen, never how many
-- places are in use, as the organisation has the link too (D876).
create function public.look_at_place(code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := case when app.session_ok() then auth.uid() end;
  o app.organisations;
  mine app.organisation_places;
  own app.subscriptions;
begin
  if app.version_problem() is not null then
    perform app.refuse(app.version_problem());
  end if;
  select * into o from app.organisations x where x.code = look_at_place.code;
  if o.id is null or not coalesce(app.going(o.status), false) then
    return jsonb_build_object('state', 'not-found');
  end if;
  mine := app.place_of(me);
  own := app.own_subscription(me);
  return jsonb_build_object(
    'state', case when me is not null and app.is_organisation(me) then 'organisation-account'
      when mine.organisation_id = o.id then 'mine'
      when app.places_in_use(o.id) >= o.places then 'full'
      when mine.id is not null then 'another'
      else 'open' end,
    'organisation', o.name,
    -- What the organisation is told about places in use (D891), for the page's words.
    'shown_from', (select s.shown_from from app.place_settings s where s.one),
    'until', app.utc_exact(case when o.status <> 'past_due' then coalesce(o.ends_at, o.period_end) end),
    'ends', case when mine.organisation_id = o.id then app.place_ends(mine) is not null
      else o.ends_at is not null or app.next_places(o) < o.places end,
    'another', (select x.name from app.organisations x where x.id = mine.organisation_id and x.id <> o.id),
    'pays', own.kind,
    'covered', me is not null and (app.partner_couple(me)).id is not null);
end;
$$;

-- "Use my place" (D878, D880). `swap` gives up a place from another
-- organisation for this one. Refused: "not-found" for a link that has been
-- replaced or whose places have ended, "full", "another".
create function public.take_place(code text, swap boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := app.organisation_session();
  wanted uuid;
  mine app.organisation_places;
begin
  select o.id into wanted from app.organisations o
    where o.code = take_place.code and app.going(o.status);
  if wanted is null then
    perform app.refuse('not-found');
  end if;
  -- Someone new: their account, and their own free trial, start here.
  insert into public.people (id) values (me) on conflict (id) do nothing;
  perform 1 from public.people p where p.id = me for update;
  mine := app.place_of(me);
  if mine.organisation_id = wanted then
    return app.place_json(me);
  end if;
  if mine.id is not null and not coalesce(swap, false) then
    perform app.refuse('another');
  end if;
  -- Always in the same order, so two people swapping can't wait on each other.
  perform 1 from app.organisations o where o.id in (wanted, mine.organisation_id) order by o.id for update;
  -- The link was replaced while waiting: it's stopped.
  if not exists (select 1 from app.organisations o where o.id = wanted and o.code = take_place.code) then
    perform app.refuse('not-found');
  end if;
  -- Whatever is left from before, such as a place whose organisation has gone.
  update app.organisation_places p set ended_at = greatest(now(), p.joined_at), why = 'moved'
    where p.person_id = me and p.ended_at is null;
  insert into app.organisation_places (organisation_id, person_id, joined_at)
  values (wanted, me, clock_timestamp());
  return app.place_json(me);
end;
$$;

-- "Give my place back": it's free for someone else at once.
create function public.give_place_back() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := app.organisation_session();
begin
  update app.organisation_places p set ended_at = greatest(now(), p.joined_at), why = 'given-back'
    where p.person_id = me and p.ended_at is null;
  return jsonb_build_object('done', found);
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. What Stripe says.

-- An organisation's subscription as Stripe describes it (D881 to D884),
-- when it's newer than what's saved. In a new year, the places are what was
-- paid for: with fewer than there are people, those who joined first keep
-- theirs. Once it has ended, every place has.
create function app.save_organisation(organisation uuid, sub jsonb, stamp bigint, first boolean) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  saved app.organisations;
  line jsonb := sub -> 'items' -> 'data' -> 0;
  is_going boolean := app.going(sub ->> 'status');
  starts timestamptz := coalesce(app.from_seconds(line -> 'current_period_start'),
    app.from_seconds(sub -> 'current_period_start'));
  finish timestamptz := coalesce(app.from_seconds(line -> 'current_period_end'),
    app.from_seconds(sub -> 'current_period_end'));
  many integer := (line ->> 'quantity')::integer;
  is_new boolean;
  new_year boolean;
begin
  if sub ->> 'id' is null or sub ->> 'id' !~ '^sub_[A-Za-z0-9_]{1,100}$' or stamp is null
      or is_going is null or many is null then
    perform app.refuse('bad-subscription');
  end if;
  select * into saved from app.organisations o where o.id = organisation for update;
  is_new := saved.subscription is distinct from sub ->> 'id';
  if is_new then
    -- One at a time: another only takes over once the one before has ended.
    if not is_going or coalesce(app.going(saved.status), false) then
      return 'not-needed';
    end if;
  elsif stamp < saved.stripe_at or (stamp = saved.stripe_at and first) then
    return 'older';
  end if;
  new_year := is_new or starts > saved.period_start;
  update app.organisations o set subscription = sub ->> 'id', item = line ->> 'id',
    status = sub ->> 'status', quantity = many, pence = (line -> 'price' ->> 'unit_amount')::bigint,
    places = case when new_year and is_going then many else o.places end,
    period_start = starts, period_end = finish,
    ends_at = case when (sub ->> 'cancel_at_period_end')::boolean then finish
      else app.from_seconds(sub -> 'cancel_at') end,
    ended_at = case when not is_going then coalesce(app.from_seconds(sub -> 'ended_at'), now()) end,
    -- Nobody has joined a new one yet.
    counted = case when is_new then 0 else o.counted end,
    counted_at = case when is_new then now() else o.counted_at end,
    stripe_at = stamp
    where o.id = organisation
    returning * into saved;
  if is_new then
    update app.organisation_orders r set state = 'done', paid_at = coalesce(r.paid_at, now())
      where r.organisation_id = organisation and r.kind = 'first' and r.state = 'open';
  elsif new_year then
    -- Places added last year were paid for until it ended.
    update app.organisation_orders r set state = 'done'
      where r.organisation_id = organisation and r.state = 'paid' and r.paid_at < starts;
  end if;
  if not is_going then
    perform app.end_places(organisation, 0, saved.ended_at, 'ended');
  elsif new_year then
    perform app.end_places(organisation, saved.places, now(), 'fewer');
  end if;
  return 'saved';
exception
  when invalid_text_representation or numeric_value_out_of_range or check_violation then
    perform app.refuse('bad-subscription');
    return null;
end;
$$;

-- More places were paid for, or cost under 30p, which Stripe can't take
-- (D881): they're there at once, and only once, whichever way the news came:
-- Stripe's message, the dashboard coming back, or the 10-minute check.
create function app.order_is_paid(order_id uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  found_one app.organisation_orders;
begin
  perform 1 from app.organisations o where o.id = (select r.organisation_id from app.organisation_orders r
    where r.id = order_id) for update;
  select * into found_one from app.organisation_orders r where r.id = order_id for update;
  if found_one.id is null then
    return 'not-ours';
  -- The first year's places come with its subscription.
  elsif found_one.kind = 'first' then
    return 'not-needed';
  elsif found_one.state in ('paid', 'done') then
    return 'already';
  end if;
  update app.organisation_orders r set state = 'paid', paid_at = now() where r.id = order_id;
  update app.organisations o set places = o.places + found_one.places where o.id = found_one.organisation_id;
  return 'places-added';
end;
$$;

-- What Stripe's message about a page says of it.
create function app.order_paid(session text, payment_status text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  its_order uuid := (select r.id from app.organisation_orders r where r.session = order_paid.session);
begin
  if its_order is not null and payment_status is distinct from 'paid'
      and payment_status is distinct from 'no_payment_required' then
    return 'not-paid';
  end if;
  return app.order_is_paid(its_order);
end;
$$;

-- A message from Stripe, as step 5c made it, with an organisation's
-- subscription, and its page for more places paid (D881).
create or replace function public.stripe_event(event jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  kind text := event ->> 'type';
  object jsonb := event -> 'data' -> 'object';
  organisation uuid;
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
  select o.id into organisation from app.organisations o
    where o.customer = coalesce(object -> 'customer' ->> 'id', object ->> 'customer');
  if kind in ('customer.subscription.created', 'customer.subscription.updated',
      'customer.subscription.deleted') then
    if organisation is not null then
      outcome := app.save_organisation(organisation, object, (event ->> 'created')::bigint,
        kind = 'customer.subscription.created');
    else
      outcome := app.save_subscription(object, (event ->> 'created')::bigint,
        kind = 'customer.subscription.created');
    end if;
  elsif kind = 'invoice.paid' then
    -- An organisation's payments give nobody a free month (D822).
    outcome := case when organisation is not null then 'not-needed' else app.invoice_paid(object) end;
  elsif kind = 'checkout.session.completed' and organisation is not null then
    outcome := app.order_paid(object ->> 'id', object ->> 'payment_status');
  else
    outcome := 'not-needed';
  end if;
  update app.stripe_events e set result = outcome where e.id = event ->> 'id';
  return jsonb_build_object('result', outcome);
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. For the billing function.

create function app.seconds_of(moment timestamptz) returns bigint
language sql immutable set search_path = '' as $$
  select extract(epoch from moment)::bigint
$$;

-- What the billing function needs about the organisation asking, as that
-- organisation: checked as for every step of its own.
create function public.organisation_facts() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := app.my_organisation();
begin
  return (select jsonb_build_object('organisation', o.id, 'name', o.name,
    'email', app.sign_in_address(o.id), 'customer', o.customer,
    'own', case when coalesce(app.going(o.status), false) then jsonb_build_object('id', o.subscription,
      'item', o.item, 'status', o.status, 'places', o.places, 'quantity', o.quantity, 'pence', o.pence,
      'period_start', app.seconds_of(o.period_start), 'period_end', app.seconds_of(o.period_end),
      'ends_at', app.seconds_of(o.ends_at)) end,
    'price', (select case when s.stripe_price is null then null else jsonb_build_object('price', s.stripe_price,
        'pence', s.year_pence, 'fewest', s.fewest, 'most', s.most) end from app.place_settings s where s.one),
    'portal', (select s.portal from app.place_settings s where s.one),
    'order', (select app.order_json(r) from app.organisation_orders r
      where r.organisation_id = o.id and r.state in ('open', 'paid') order by r.made_at desc limit 1),
    'site', (select e.site from app.email_sender e limit 1),
    'now', app.seconds_of(now()))
    from app.organisations o where o.id = me);
end;
$$;

-- An order as the billing function works on it: its page, and the number of
-- places Stripe is to have for the next renewal.
create function app.order_json(r app.organisation_orders) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'organisation', r.organisation_id, 'kind', r.kind, 'state', r.state,
    'places', r.places, 'session', r.session, 'subscription', o.subscription, 'item', o.item, 'quantity', o.places)
  from app.organisations o where o.id = r.organisation_id
$$;

create function app.billing_function_only() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not app.from_supabase_admin() then
    perform app.refuse('not-allowed', '42501');
  end if;
end;
$$;

create function public.organisation_customer(organisation uuid, customer text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.billing_function_only();
  if customer is null or customer !~ '^cus_[A-Za-z0-9_]{1,100}$' or not app.is_organisation(organisation) then
    perform app.refuse('bad-customer');
  end if;
  update app.organisations o set customer = organisation_customer.customer
    where o.id = organisation and o.customer is null;
  return jsonb_build_object('customer', (select o.customer from app.organisations o where o.id = organisation));
end;
$$;

-- Notes an order before Stripe makes its page. The billing function has
-- closed any page open before: two at the same moment can't both be open.
create function public.organisation_order_start(organisation uuid, kind text, places integer, pence bigint)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  made uuid;
begin
  perform app.billing_function_only();
  insert into app.organisation_orders (organisation_id, kind, places, pence)
  values (organisation, kind, places, pence) returning id into made;
  return jsonb_build_object('order', made);
exception
  when unique_violation then
    perform app.refuse('page-open');
    return null;
  when check_violation or foreign_key_violation then
    perform app.refuse('bad-order');
    return null;
end;
$$;

create function public.organisation_order_page(order_id uuid, session text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.billing_function_only();
  update app.organisation_orders r set session = organisation_order_page.session
    where r.id = order_id and r.state = 'open' and r.session is null;
  return jsonb_build_object('saved', found);
end;
$$;

-- How an order's page ended: "closed" unpaid, "paid", or "settled" once
-- Stripe has the new number of places for the next renewal.
create function public.organisation_order_ended(order_id uuid, how text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  outcome text := how;
begin
  perform app.billing_function_only();
  if how = 'closed' then
    update app.organisation_orders r set state = 'closed' where r.id = order_id and r.state = 'open';
  elsif how = 'paid' then
    outcome := app.order_is_paid(order_id);
  elsif how = 'settled' then
    update app.organisation_orders r set state = 'done' where r.id = order_id and r.state = 'paid';
  else
    perform app.refuse('bad-order');
  end if;
  return jsonb_build_object('result', outcome, 'order', (select app.order_json(r) from app.organisation_orders r
    where r.id = order_id));
end;
$$;

create function public.organisation_order(session text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.billing_function_only();
  return (select app.order_json(r) from app.organisation_orders r where r.session = organisation_order.session);
end;
$$;

-- Stripe's answer to the billing function's own change, saved at once, as
-- billing_subscription is for a person's. `settled`: Stripe has the
-- number of places the organisation chose, so nothing waits to be told.
create function public.organisation_subscription(sub jsonb, stamp bigint, settled boolean default false)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  its_organisation uuid;
  outcome text;
begin
  perform app.billing_function_only();
  select o.id into its_organisation from app.organisations o
    where o.customer = coalesce(sub -> 'customer' ->> 'id', sub ->> 'customer');
  if its_organisation is null then
    return jsonb_build_object('result', 'not-ours');
  end if;
  outcome := app.save_organisation(its_organisation, sub, stamp, false);
  if settled then
    update app.organisation_orders r set state = 'done'
      where r.organisation_id = its_organisation and r.state = 'paid';
  end if;
  return jsonb_build_object('result', outcome);
end;
$$;

-- The billing function's work, as step 5c made it, with organisations' orders.
create or replace function public.billing_jobs(tick text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not app.from_supabase_admin() or tick is null
      or tick is distinct from (select b.tick from app.billing_settings b where b.one) then
    perform app.refuse('not-allowed', '42501');
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'job', j.job, 'customer', j.customer,
      'place', j.place, 'session', (select f.session from app.founders_places f where f.place = j.place),
      'free_month', case when j.job = 'free-month' then app.free_month_job(j.free_month) end,
      'order', (select app.order_json(r) from app.organisation_orders r
        where r.id = j.organisation_order and r.state in ('open', 'paid')))
      order by j.id)
    from (select * from app.billing_jobs x where x.done_at is null order by x.id limit 20) j), '[]'::jsonb);
end;
$$;

-- What the billing function needs about a person, as step 5c made it, with
-- when their own first payment can be: after their free trial, and after a
-- place that's known to end (D880), so nothing is paid for days they have.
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
    'free_until', app.utc_exact(greatest((select t.ends_at from app.trials t where t.person_id = me),
      app.place_ends(app.place_of(me)))),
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

-- ---------------------------------------------------------------------------
-- 10. Every 10 minutes.

-- The last 6am in the UK: when places are counted (D876).
create function app.count_time(at timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select (date_trunc('day', (at at time zone 'Europe/London') - interval '6 hours') + interval '6 hours')
    at time zone 'Europe/London'
$$;

create function app.organisations_upkeep() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  unpaid uuid;
begin
  -- How many places are in use, once a day at 6am, so nobody watching the
  -- number can tell who joined when.
  update app.organisations o set counted = app.places_in_use(o.id), counted_at = now()
    where app.going(o.status) and o.counted_at < app.count_time(now());
  -- Who had a place that ended goes after 30 days.
  delete from app.organisation_places p where p.ended_at < now() - interval '30 days';
  -- Orders whose page has closed by now, and ones Stripe still has to be told about.
  update app.organisation_orders r set state = 'closed'
    where r.state = 'open' and r.session is null and r.made_at < now() - interval '1 hour';
  insert into app.billing_jobs (job, organisation_order)
  select 'organisation-order', r.id from app.organisation_orders r
  where ((r.state = 'open' and r.session is not null and r.made_at < now() - interval '35 minutes')
      or (r.state = 'paid' and r.paid_at < now() - interval '2 minutes'))
    and not exists (select 1 from app.billing_jobs j where j.organisation_order = r.id);
  -- A sign-in that never paid for a place goes after 30 days.
  for unpaid in select o.id from app.organisations o
      where o.subscription is null and o.made_at < now() - interval '30 days'
        and not exists (select 1 from app.organisation_orders r where r.organisation_id = o.id
          and (r.state in ('open', 'paid') or r.made_at > now() - interval '7 days'))
      limit 20
  loop
    perform app.delete_person(unpaid);
  end loop;
end;
$$;

-- As step 5c made it, with the organisations' upkeep first.
create or replace function app.billing_tick() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  address text := (select s.address from app.billing_settings s where s.one);
  tick text := (select s.tick from app.billing_settings s where s.one);
begin
  -- Only from the schedule: a deletion's own call to this comes from inside it.
  if pg_trigger_depth() = 0 then
    perform app.organisations_upkeep();
  end if;
  delete from app.stripe_events e where e.received_at < now() - interval '30 days';
  delete from app.billing_grace g where g.until < now() - interval '30 days';
  -- A held place whose page Stripe never made (the billing function
  -- stopped first) goes back after 4 days, longer than Stripe goes on
  -- sending a message that wasn't answered (D819).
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
-- 11. The billing emails, as step 5c made them (D825), with three more
-- (D888), within the same 20 a day:
-- - "places-renew", to the organisation: 30 days before its places renew,
--   from 37 days before.
-- - "places-payment", to the organisation: a yearly payment that didn't go
--   through, at once.
-- - "place-ends", to someone whose place is known to be ending, and who'd be
--   asked to subscribe then: 3 days before, from 7 days before.
-- Nobody with a place hears that their free trial is ending.
create or replace function app.billing_emails_due() returns table (person_id uuid, kind text, about timestamptz,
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
      and app.grace_until(t.person_id) is null
      -- A place that ends before the trial does leaves the trial to end by itself.
      and not exists (select 1 from (select app.place_of(t.person_id) as p) y
        where (y.p).id is not null and coalesce(app.place_ends(y.p), 'infinity') >= t.ends_at)
    union all
    select o.id, 'places-renew', o.period_end, o.period_end - interval '30 days',
      o.period_end - interval '37 days', true
    from app.organisations o
    where o.status = 'active' and o.ends_at is null and o.period_end > now()
    union all
    select o.id, 'places-payment', o.period_start, o.period_start, o.period_start, true
    from app.organisations o where o.status = 'past_due'
    union all
    select p.person_id, 'place-ends', e.ends, e.ends - interval '3 days', e.ends - interval '7 days', false
    from app.organisation_places p
    join app.organisations o on o.id = p.organisation_id and app.going(o.status)
    cross join lateral (select app.place_ends(p) as ends) e
    where p.ended_at is null and e.ends > now() and e.ends <= now() + interval '7 days'
      and (app.own_subscription(p.person_id)).id is null
      and (app.partner_couple(p.person_id)).id is null
      and coalesce(app.grace_until(p.person_id), '-infinity') < e.ends
      and coalesce((select t.ends_at from app.trials t where t.person_id = p.person_id), '-infinity') < e.ends) x
  where x.opens <= now()
    and app.sign_in_address(x.person_id) is not null
    and not exists (select 1 from app.billing_emails e
      where e.person_id = x.person_id and e.kind = x.kind and e.about = x.about)
$$;

create function app.places_words(places integer) returns text
language sql immutable set search_path = '' as $$
  select case when places = 1 then '1 place' else to_char(places, 'FM999,999') || ' places' end
$$;

-- The three new emails (D888). Their words are in docs/TRY-PHASE-5.md, 5d.
create function app.send_place_email(person uuid, kind text, about timestamptz) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  address text := app.sign_in_address(person);
  site text := (select e.site from app.email_sender e limit 1);
  day text := app.moment_day_words(about);
  o app.organisations;
  cheapest app.prices;
begin
  select * into o from app.organisations x where x.id = person;
  if kind = 'places-renew' then
    perform app.send_email(address, 'Your PrePenny places renew on ' || day,
      'Your places renew on ' || day, null,
      array['Stripe will take ' || app.pounds(o.quantity * o.pence) || ' on ' || day || ' for '
          || app.places_words(o.quantity) || ' for another year, at ' || app.pounds(o.pence) || ' a place.',
        'To have more or fewer places, or to stop, open your places before then. If you stop, nothing is taken.'],
      'We email about a month before a yearly payment, so it''s never a surprise.',
      'Open your places', site || '/organisations/places/');
  elsif kind = 'places-payment' then
    perform app.send_email(address, 'The payment for your PrePenny places didn''t go through',
      'Your payment didn''t go through', null,
      array['Stripe couldn''t take ' || app.pounds(o.places * o.pence) || ' for ' || app.places_words(o.places)
          || ' for this year. It will try again over the next few days.',
        'To keep your places, open them and update your card. Everyone who has joined keeps their place while Stripe is still trying. If the payment never goes through, all the places end.'],
      'We email when a payment for your places doesn''t go through.',
      'Open your places', site || '/organisations/places/');
  else
    select * into cheapest from app.prices p
    where p.every = 'month' and (p.kind <> 'founders' or (app.founders_json(null) ->> 'left')::integer > 0)
    order by p.pence limit 1;
    select x.* into o from app.organisations x where x.id = (app.place_of(person)).organisation_id;
    perform app.send_email(address, 'Your PrePenny place ends on ' || day,
      'Your place ends on ' || day, null,
      array[o.name || ' has paid for your place until then. When it ends, nothing is deleted. You can still see your plan, update your balance, tick payments and get warnings.',
        'To keep changing your plan, subscribe from ' || app.pounds(cheapest.pence) || ' a month, about '
          || app.weekly_words(cheapest.pence, 'month') || ' a week. Nothing is taken unless you subscribe.'],
      'We send this once, before your place ends.',
      'See how to subscribe', site || '/app/subscription/');
  end if;
end;
$$;

-- One billing email, as step 5c made it (D825), with the three above.
create or replace function app.send_billing_email(person uuid, kind text, about timestamptz) returns void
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
  if kind in ('places-renew', 'places-payment', 'place-ends') then
    perform app.send_place_email(person, kind, about);
  elsif kind = 'first-payment' then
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

-- support_usage as step 5c made it, with organisations in counts only, and
-- without their sign-ins among the sign-ups.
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
          and not app.is_organisation(u.id)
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
    'organisations', (select jsonb_build_object('count', count(*), 'places', coalesce(sum(o.places), 0),
        'in_use', coalesce(sum(least(o.counted, o.places)), 0))
      from app.organisations o where app.going(o.status)),
    'now', app.server_time());
end;
$$;

-- ---------------------------------------------------------------------------
-- 12. For the Database workflow: a place's price, once it's in Stripe (D879).

create function app.set_place_price(month_pence bigint, price text, fewest integer, portal text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if month_pence is null or price is null or fewest is null or portal is null then
    perform app.refuse('bad-prices');
  end if;
  update app.place_settings s set month_pence = set_place_price.month_pence,
    year_pence = set_place_price.month_pence * 12, stripe_price = price, fewest = set_place_price.fewest,
    portal = set_place_price.portal
    where s.one;
  return 'set';
exception
  when check_violation then
    perform app.refuse('bad-prices');
    return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 13. Who can use what: nobody reads the tables straight (above); every new
-- function in `app` is the database's own; the price and the link's page
-- for anyone; an organisation's own steps and a person's place for whoever
-- is signed in, checked inside; the billing function's steps with
-- Supabase's own secret key only.

do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.proname in ('is_organisation', 'one_kind_of_account',
      'no_plan_for_an_organisation', 'new_place_code', 'organisation_name', 'places_in_use', 'place_is_free',
      'place_of', 'next_places', 'place_ends', 'end_places', 'with_place', 'access', 'could_plan_until', 'place_json',
      'billing_json', 'billing_for_support', 'organisation_json', 'organisation_session', 'my_organisation',
      'organisation_goes', 'save_organisation', 'order_is_paid', 'order_paid', 'seconds_of', 'order_json',
      'billing_function_only', 'count_time', 'organisations_upkeep', 'billing_tick', 'billing_emails_due',
      'places_words', 'send_place_email', 'send_billing_email', 'set_place_price')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;

revoke all on function public.place_price(), public.organisation(), public.name_organisation(text),
  public.replace_place_link(), public.delete_organisation(), public.look_at_place(text),
  public.take_place(text, boolean), public.give_place_back(), public.organisation_facts(),
  public.organisation_customer(uuid, text), public.organisation_order_start(uuid, text, integer, bigint),
  public.organisation_order_page(uuid, text), public.organisation_order_ended(uuid, text),
  public.organisation_order(text), public.organisation_subscription(jsonb, bigint, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.place_price(), public.look_at_place(text) to anon, authenticated;
grant execute on function public.organisation(), public.name_organisation(text), public.replace_place_link(),
  public.delete_organisation(), public.take_place(text, boolean), public.give_place_back(),
  public.organisation_facts() to authenticated;
grant execute on function public.organisation_customer(uuid, text),
  public.organisation_order_start(uuid, text, integer, bigint), public.organisation_order_page(uuid, text),
  public.organisation_order_ended(uuid, text), public.organisation_order(text),
  public.organisation_subscription(jsonb, bigint, boolean) to service_role;
