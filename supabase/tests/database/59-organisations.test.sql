-- Step 5d: places for organisations (brief 4.17, brief 8.7 test 9, D875 to D891).
--
-- Proves:
-- 1. An organisation's sign-in is its own: never with a plan, and a plan's
--    never with an organisation. It reads nothing of anyone's plan, and
--    nobody else sees or changes it.
-- 2. The organisation learns how many places are in use, counted at 6am, and
--    nothing else: never who, an address, or when. While fewer than 5 are in
--    use it learns only that, and its answer is the same for 0 as for 4 (D891).
-- 3. Never more people than places, and one place each; a replaced link
--    stops at once, and everyone who joined stays. (Many at the same moment:
--    apps/web/e2e/organisations.spec.ts.)
-- 4. Everyone who joins has everything until the end date, then is asked to
--    subscribe (brief 8.7 test 9).
-- 5. Someone who pays for themselves, or a partner's Couple covers, or with
--    free days left, keeps what they have.
-- 6. More places once they're paid for, and once only; fewer from the next
--    year, when those who joined first keep theirs; a payment that didn't go
--    through, stopping, and ending.
-- 7. The three emails: who, when, and their words.

begin;
create extension if not exists pgtap with schema extensions;

select plan(175);

update app.support_test set scale = 1 where only_one;
delete from net.http_request_queue;
delete from app.billing_jobs;
delete from app.support_person;

select tests.make_jess_and_tom('editor');
select tests.make_person('sam');
select tests.make_person('priya');
select tests.make_person('dev');

-- An organisation's sign-in: an account with no plan and no person of its own.
create function pg_temp.sign_in_only(name text) returns void language plpgsql as $$
begin
  insert into auth.users (id, email, email_confirmed_at) values (tests.id(name), name || '@example.test', now());
  insert into auth.sessions (id, user_id) values (tests.id(name || '-session'), tests.id(name));
end;
$$;
select pg_temp.sign_in_only('riverside');
select pg_temp.sign_in_only('millbrook');
select pg_temp.sign_in_only('newcomer');
select pg_temp.sign_in_only('sue');
insert into app.support_person (only_one, email_key) values (true, app.address_key('support:sue@example.test'));

create function pg_temp.refusal(statement text) returns text language plpgsql as $$
declare
  said text;
begin
  execute statement;
  return 'no refusal';
exception when others then
  get stacked diagnostics said = message_text;
  return said;
end;
$$;
grant execute on function pg_temp.refusal(text) to anon, authenticated, service_role;

create function pg_temp.billing(name text) returns jsonb language sql security definer as $$
  select app.billing_json(tests.id(name))
$$;
create function pg_temp.dashboard(name text) returns jsonb language sql security definer as $$
  select app.organisation_json(tests.id(name))
$$;
create function pg_temp.code(name text) returns text language sql security definer as $$
  select o.code from app.organisations o where o.id = tests.id($1)
$$;
create function pg_temp.with_places(name text) returns text[] language sql security definer as $$
  select coalesce(array_agg(split_part(u.email, '@', 1) order by p.joined_at, p.id), '{}')
  from app.organisation_places p join auth.users u on u.id = p.person_id
  where p.organisation_id = tests.id(name) and p.ended_at is null
$$;
grant execute on function pg_temp.billing(text), pg_temp.dashboard(text), pg_temp.code(text),
  pg_temp.with_places(text) to anon, authenticated, service_role;

create function pg_temp.event(id text, kind text, object jsonb, at timestamptz default clock_timestamp())
returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'object', 'event', 'type', kind,
    'created', extract(epoch from at)::bigint, 'livemode', false, 'data', jsonb_build_object('object', object))
$$;
-- An organisation's subscription as Stripe describes it: `places` for a year from `starts`.
create function pg_temp.sub(id text, customer text, places integer, status text, starts timestamptz,
  cancel boolean default false, ended timestamptz default null) returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'object', 'subscription', 'customer', customer, 'status', status,
    'cancel_at_period_end', cancel, 'cancel_at', null, 'ended_at', extract(epoch from ended)::bigint,
    'trial_end', null, 'livemode', false, 'billing_cycle_anchor', extract(epoch from starts)::bigint,
    'items', jsonb_build_object('data', jsonb_build_array(jsonb_build_object('id', 'si_' || id,
      'quantity', places, 'current_period_start', extract(epoch from starts)::bigint,
      'current_period_end', extract(epoch from starts + interval '1 year')::bigint,
      'price', jsonb_build_object('id', 'price_local_place_year', 'unit_amount', 1800, 'currency', 'gbp',
        'recurring', jsonb_build_object('interval', 'year'))))))
$$;
create function pg_temp.said(event jsonb) returns text language plpgsql as $$
declare
  result text;
begin
  perform tests.as_supabase_admin();
  result := public.stripe_event(event) ->> 'result';
  perform tests.as_test();
  return result;
end;
$$;
create function pg_temp.emails_to(address text) returns jsonb language sql security definer as $$
  select coalesce(jsonb_agg(convert_from(q.body, 'utf8')::jsonb order by q.id), '[]'::jsonb)
  from net.http_request_queue q
  where convert_from(q.body, 'utf8')::jsonb -> 'To' -> 0 ->> 'Email' = address
$$;

-- ---------------------------------------------------------------------------
-- 1. The organisation's own sign-in (D877).

select tests.as_nobody();
select is(public.place_price(), '{"most": 1000, "fewest": 10, "shown_from": 5, "month_pence": 150, "year_pence": 1800}'::jsonb,
  'Anyone can see a place''s price: £1.50 a month, £18.00 a year, at least 10, and that the number in use shows from 5');
select throws_ok('select public.organisation()', '42501', null, 'Someone not signed in has no dashboard');
select throws_ok('select public.take_place(''x'')', '42501', null, 'and can''t take a place');
select is(public.look_at_place('AAAAAAAAAAAAAAAAAAAAAA'), '{"state": "not-found"}'::jsonb,
  'A link that''s nobody''s says so, and nothing else');

select tests.as_person('riverside');
select is(public.organisation() ->> 'status', 'none', 'A new sign-in has no organisation yet');
select is(pg_temp.refusal('select public.replace_place_link()'), 'not-allowed', 'so has no link to replace');
select is(pg_temp.refusal('select public.organisation_facts()'), 'not-allowed', 'and nothing to buy with');
select is(pg_temp.refusal('select public.name_organisation(''  '')'), 'bad-name', 'It needs a name');
select is(pg_temp.refusal(format('select public.name_organisation(%L)', repeat('a', 81))), 'bad-name', 'of 80 letters at most');
select is(public.name_organisation(E'  Riverside \n Homes ') ->> 'name', 'Riverside Homes', 'Riverside Homes starts');
select is(public.organisation() - 'code' - 'counted_at' - 'now', jsonb_build_object('status', 'organisation',
    'name', 'Riverside Homes', 'state', 'none', 'places', 0, 'in_use', null, 'shown_from', 5, 'next_places', null, 'pence', null,
    'period_start', null, 'period_end', null, 'ends_at', null, 'ended_at', null, 'has_customer', false,
    'price', public.place_price()), 'with no places until it pays');
select matches(public.organisation() ->> 'code', '^[A-Za-z0-9_-]{22}$', 'and a link of 128 random bits');

select is(pg_temp.refusal($$ select public.start_plan(gen_random_uuid(), 'england-and-wales') $$), 'organisation-account',
  'It asks to start a plan, and is refused');
select tests.as_test();
select is((select count(*) from public.people where id = tests.id('riverside')), 0::bigint, 'so it never has one');
select is(pg_temp.refusal($$ insert into public.people (id) values (tests.id('riverside')) $$), 'organisation-account',
  'The database refuses it a person of its own, whatever asks');

select tests.as_person('sam');
select is(public.organisation() ->> 'status', 'uses-prepenny', 'Someone with an account is told so');
select is(pg_temp.refusal('select public.name_organisation(''Sam and co'')'), 'uses-prepenny',
  'and can''t start an organisation with it');
select is(pg_temp.refusal('select public.organisation_facts()'), 'not-allowed', 'nor reach the billing function as one');
select is(pg_temp.refusal('select public.replace_place_link()'), 'not-allowed', 'or replace anyone''s link');
select is(pg_temp.refusal('select public.delete_organisation()'), 'not-allowed', 'or delete one');
select tests.as_person('sue');
select is(pg_temp.refusal('select public.name_organisation(''Support'')'), 'not-allowed', 'Support''s account can''t be one');

-- Nobody but the database reads any of it, and a plan stays out of reach.
select tests.as_person('riverside');
select is_empty('select * from tests.readable_rows()', 'The organisation''s sign-in reads nothing of anyone''s plan');
select throws_ok('select * from app.organisation_places', '42501', null, 'It can''t read who has a place');
select throws_ok('select * from app.organisations', '42501', null, 'or any organisation');
select throws_ok('select * from app.organisation_orders', '42501', null, 'or any order');
select throws_ok('select public.organisation_order_start(auth.uid(), ''more'', 5, 0)', '42501', null,
  'It can''t give itself places');
select throws_ok('select public.organisation_order_ended(gen_random_uuid(), ''paid'')', '42501', null,
  'or say an order was paid');
select throws_ok('select public.organisation_subscription(''{}''::jsonb, 1)', '42501', null, 'or what Stripe said');
select is(public.support_status() -> 'organisation', 'true'::jsonb, 'The app is told it''s an organisation''s sign-in');
select is(public.hello(false) -> 'organisation_account', 'true'::jsonb, 'and at every look');
select is(public.hello(false) -> 'billing', 'null'::jsonb, 'with no subscription of a person''s');

-- ---------------------------------------------------------------------------
-- 2. Buying 10 places, and the link (brief 8.7 test 9).

select tests.as_supabase_admin();
select is(public.organisation_customer(tests.id('riverside'), 'cus_riverside') ->> 'customer', 'cus_riverside',
  'Its Stripe customer is kept');
select is(public.organisation_customer(tests.id('riverside'), 'cus_other') ->> 'customer', 'cus_riverside', 'once');
select is(pg_temp.refusal($$ select public.organisation_customer(tests.id('sam'), 'cus_sam') $$), 'bad-customer',
  'and only for an organisation');
create temp table orders (name text primary key, id uuid);
grant all on orders to authenticated, service_role;
insert into orders select 'first', (public.organisation_order_start(tests.id('riverside'), 'first', 10, 18000) ->> 'order')::uuid;
select is(pg_temp.refusal($$ select public.organisation_order_start(tests.id('riverside'), 'first', 20, 36000) $$),
  'page-open', 'One page to pay on at a time, so nothing is paid twice');
select is(public.organisation_order_page((select id from orders where name = 'first'), 'cs_first') -> 'saved',
  'true'::jsonb, 'Its page''s id is kept');

select tests.as_person('sam');
select is(public.look_at_place(pg_temp.code('riverside')) ->> 'state', 'not-found', 'Before it''s paid, the link gives nothing');
select is(pg_temp.refusal(format('select public.take_place(%L)', pg_temp.code('riverside'))), 'not-found', 'and nobody can join');

select is(pg_temp.said(pg_temp.event('evt_o1', 'checkout.session.completed',
  '{"id": "cs_first", "customer": "cus_riverside", "payment_status": "paid"}'::jsonb)), 'not-needed',
  'The first page''s own message adds nothing: its subscription does');
select is(pg_temp.said(pg_temp.event('evt_o2', 'customer.subscription.created',
  pg_temp.sub('sub_river', 'cus_riverside', 10, 'active', now()))), 'saved', 'Paid: 10 places for a year');
select is(pg_temp.said(pg_temp.event('evt_o2', 'customer.subscription.created',
  pg_temp.sub('sub_river', 'cus_riverside', 10, 'active', now()))), 'already', 'The same message twice changes nothing');
select is((select r.state from app.organisation_orders r where r.session = 'cs_first'), 'done', 'The order is done');
select is(pg_temp.dashboard('riverside') ->> 'state', 'going', 'The dashboard says it''s going');
select is(pg_temp.dashboard('riverside') -> 'places', '10'::jsonb, 'with 10 places');
select is(pg_temp.dashboard('riverside') -> 'next_places', '10'::jsonb, 'and 10 next year');
select is((select count(*) from app.subscriptions), 0::bigint, 'Nothing of it is anyone''s own subscription');
select is(pg_temp.said(pg_temp.event('evt_o3', 'invoice.paid',
  '{"id": "in_o1", "customer": "cus_riverside", "amount_paid": 18000}'::jsonb)), 'not-needed', 'Its payment gives nobody a free month');

-- Anyone with the link sees whose places they are before signing up.
select tests.as_nobody();
select is(public.look_at_place(pg_temp.code('riverside')) - 'until', '{"pays": null, "state": "open", "ends": false, "another": null,
  "covered": false, "organisation": "Riverside Homes", "shown_from": 5}'::jsonb, 'The link says whose places they are, to anyone who has it');
select ok((public.look_at_place(pg_temp.code('riverside')) ->> 'until')::timestamptz
  between now() + interval '1 year' - interval '2 seconds' and now() + interval '1 year' + interval '2 seconds',
  'and until when');

-- Sam's free trial is over: a place gives him everything until the end date.
select tests.as_test();
update app.trials set ends_at = now() - interval '5 days' where person_id = tests.id('sam');
select is(pg_temp.billing('sam') ->> 'access', 'ended', 'Sam''s free trial is over');
select tests.as_person('sam');
select is(public.take_place(pg_temp.code('riverside')) ->> 'organisation', 'Riverside Homes', 'Sam takes a place');
select is(pg_temp.billing('sam') ->> 'access', 'place', 'and has everything');
select is(pg_temp.billing('sam') -> 'ends_at', 'null'::jsonb, 'with no end while the places carry on');
select is(pg_temp.billing('sam') -> 'organisation_place' ->> 'ended', 'false', 'His phone knows it''s a place');
select tests.as_test();
select ok(app.can_plan(tests.id('sam')), 'Sam can change his plan');
select tests.as_person('sam');
select is(public.look_at_place(pg_temp.code('riverside')) ->> 'state', 'mine', 'The link says he has one already');
select lives_ok(format('select public.take_place(%L)', pg_temp.code('riverside')), 'Taking it again');
select is(pg_temp.with_places('riverside'), '{sam}'::text[], 'gives him one, not two');

-- Someone brand new, with no plan yet, can take one straight away.
select tests.as_person('newcomer');
select lives_ok(format('select public.take_place(%L)', pg_temp.code('riverside')), 'Someone new takes a place as they sign up');
select is(pg_temp.billing('newcomer') ->> 'access', 'place', 'and has everything');
select isnt(pg_temp.billing('newcomer') -> 'trial_ends_at', 'null'::jsonb, 'with a free trial of their own, started');

-- An organisation can't join its own places, or another's.
select tests.as_person('riverside');
select is(public.look_at_place(pg_temp.code('riverside')) ->> 'state', 'organisation-account', 'The organisation can''t take a place itself');
select is(pg_temp.refusal(format('select public.take_place(%L)', pg_temp.code('riverside'))), 'organisation-account', 'whatever it asks');

-- ---------------------------------------------------------------------------
-- 3. What the organisation learns (D876).

select is(public.organisation() -> 'in_use', 'null'::jsonb, 'Two people have joined, and it''s told nothing yet');
select tests.as_test();
select is(app.count_time('2026-12-26T05:59:00Z'), '2026-12-25T06:00:00Z'::timestamptz, 'Places are counted at 6am');
select is(app.count_time('2027-07-01T05:00:00Z'), '2027-07-01T05:00:00Z'::timestamptz, 'UK time, in summer too');
update app.organisations set counted_at = app.count_time(now()) - interval '1 minute';
select app.organisations_upkeep();
select is((select o.counted from app.organisations o where o.id = tests.id('riverside')), 2, 'After 6am the database has counted 2');
select is(pg_temp.dashboard('riverside') -> 'in_use', 'null'::jsonb, 'and the organisation is told only that it''s fewer than 5');
select tests.as_person('priya');
select lives_ok(format('select public.take_place(%L)', pg_temp.code('riverside')), 'Priya joins later that day');
select tests.as_test();
select app.organisations_upkeep();
select is((select o.counted from app.organisations o where o.id = tests.id('riverside')), 2, 'and it''s still 2 until the next morning');
select tests.as_person('riverside');
select is((select array_agg(k order by k) from jsonb_object_keys(public.organisation()) k),
  '{code,counted_at,ended_at,ends_at,has_customer,in_use,name,next_places,now,pence,period_end,period_start,places,price,shown_from,state,status}'::text[],
  'The dashboard''s whole answer: nothing in it is about a person');
select ok(public.organisation()::text !~ (tests.id('sam')::text || '|' || tests.id('priya')::text || '|sam@|priya@|Sam|Priya|joined'),
  'No id, name, address or time of anyone who joined');
select tests.as_person('priya');
select lives_ok('select public.give_place_back()', 'Priya gives hers back');
select is(pg_temp.with_places('riverside'), '{sam,newcomer}'::text[], 'and it''s free for someone else');
select is(pg_temp.billing('priya') ->> 'access', 'trial', 'She''s back in her own free trial');
select is(pg_temp.billing('priya') -> 'organisation_place', 'null'::jsonb, 'and nothing is said to have ended');
select tests.as_test();
select is((select o.counted from app.organisations o where o.id = tests.id('riverside')), 2, 'The count doesn''t move until the morning');
select ok(app.billing_for_support(tests.id('sam'))::text !~ 'Riverside', 'Support isn''t told which organisation');
select is(app.billing_for_support(tests.id('sam')) -> 'place' ->> 'ended', 'false', 'only that a place covers them');
select is(app.billing_for_support(tests.id('riverside')) ->> 'access', 'organisation', 'An organisation''s sign-in is said to be one');

-- Fewer than 5 in use is all it's ever told while that's so (D891): with 0 to
-- 10 people in Northgate's 10 places, everything it can ask for, each morning.
select pg_temp.sign_in_only('northgate');
select tests.as_person('northgate');
select public.name_organisation('Northgate Homes');
select tests.as_test();
update app.organisations set customer = 'cus_northgate' where id = tests.id('northgate');
select pg_temp.said(pg_temp.event('evt_n1', 'customer.subscription.created',
  pg_temp.sub('sub_north', 'cus_northgate', 10, 'active', now())));
insert into auth.users (id, email) select tests.id('north-' || n), 'north' || n || '@example.test' from generate_series(1, 10) n;
insert into public.people (id, nickname) select tests.id('north-' || n), 'North' from generate_series(1, 10) n;
create temp table told (used integer primary key, page jsonb, named jsonb, facts jsonb, hello jsonb, support jsonb, price jsonb,
  link_mine jsonb, link_out jsonb, link_person jsonb);
grant all on told to authenticated, anon;
-- What it's told once `used` are counted, by every step it can take as
-- itself, and by its link: as itself, signed out, and as someone new.
create function pg_temp.told_with(used integer) returns void language plpgsql as $$
begin
  perform tests.as_test();
  delete from app.organisation_places where organisation_id = tests.id('northgate');
  insert into app.organisation_places (organisation_id, person_id)
    select tests.id('northgate'), tests.id('north-' || n) from generate_series(1, used) n;
  update app.organisations set counted_at = now() - interval '1 day' where id = tests.id('northgate');
  perform app.organisations_upkeep();
  perform tests.as_person('northgate');
  -- (The two emails it gets are the same words, checked below.)
  delete from told t where t.used = told_with.used;
  insert into told values (used, public.organisation(), public.name_organisation('Northgate Homes'),
    public.organisation_facts(), public.hello(false) - 'now', public.support_status(), public.place_price(),
    public.look_at_place(pg_temp.code('northgate')));
  perform tests.as_nobody();
  update told t set link_out = public.look_at_place(pg_temp.code('northgate')) where t.used = told_with.used;
  perform tests.as_person('dev');
  update told t set link_person = public.look_at_place(pg_temp.code('northgate')) where t.used = told_with.used;
  perform tests.as_test();
end;
$$;
select pg_temp.told_with(n) from generate_series(0, 10) n;
select is((select array_agg(o.counted) from app.organisations o where o.id = tests.id('northgate')), '{10}'::integer[],
  'Northgate''s places are really counted');
select is((select jsonb_agg(t.page -> 'in_use' order by t.used) from told t),
  '[null, null, null, null, null, 5, 6, 7, 8, 9, 10]'::jsonb, 'The number is there from 5, and never below');
select is((select count(*) from told t, jsonb_path_query(to_jsonb(t) - 'used', 'strict $.**') v
    where t.used < 5 and case when jsonb_typeof(v) = 'number' then v::numeric between 1 and 4 end), 0::bigint,
  'Nothing it can ask for holds a number from 1 to 4, anywhere in the answer');
select is((select count(distinct to_jsonb(t) - 'used') from told t where t.used < 5), 1::bigint,
  'and every answer is the same, letter for letter, for 0, 1, 2, 3 and 4 in use (but for the clock in hello)');
select is((select jsonb_agg(jsonb_build_array(t.link_out -> 'state', t.link_person -> 'state') order by t.used) from told t where t.used in (0, 4, 9, 10)),
  '[["open", "open"], ["open", "open"], ["open", "open"], ["full", "full"]]'::jsonb,
  'The link itself says only when every place is in use, signed out or as someone new');
select ok((select bool_and((to_jsonb(t) - 'page' - 'named')::text !~ 'in_use|counted') from told t),
  'and nothing but the organisation''s own page ever holds a count');
create function pg_temp.emailed_with(used integer) returns jsonb language plpgsql as $$
declare
  was bigint := (select coalesce(max(q.id), 0) from net.http_request_queue q);
begin
  perform pg_temp.told_with(used);
  perform app.send_place_email(tests.id('northgate'), 'places-renew', now() + interval '30 days');
  perform app.send_place_email(tests.id('northgate'), 'places-payment', now());
  return (select jsonb_agg(convert_from(q.body, 'utf8')::jsonb - 'Headers' order by q.id) from net.http_request_queue q where q.id > was);
end;
$$;
create temp table emailed as select n as used, pg_temp.emailed_with(n) as emails from unnest('{1,4}'::integer[]) n;
select ok((select bool_and(jsonb_array_length(e.emails) = 2 and e.emails::text !~ '(in use|\m[1-4] of )') from emailed e),
  'Its two emails never say how many are in use');
select is((select count(distinct e.emails) from emailed e), 1::bigint, 'and are the same words for 1 as for 4');
select is((select t.page -> 'in_use' from told t where t.used = 4), 'null'::jsonb, 'Down from 10 to 4, the number goes again');
select tests.as_person('northgate');
select is(public.replace_place_link() - 'code', public.organisation() - 'code', 'Replacing the link answers with the same page');
select tests.as_test();
-- It has chosen fewer places, a payment has failed, or they've ended: the same.
update app.organisations set quantity = 10, status = 'past_due' where id = tests.id('northgate');
select is(pg_temp.dashboard('northgate') -> 'in_use', 'null'::jsonb, 'Nor while a payment is being tried again');
update app.organisations set status = 'canceled', ended_at = now() where id = tests.id('northgate');
select is(pg_temp.dashboard('northgate') ->> 'state', 'ended', 'Once they''ve ended');
select is(pg_temp.dashboard('northgate') -> 'in_use', 'null'::jsonb, 'the last count isn''t told either');
-- 5 is a setting, and a full link can't give away less than it.
select is((select s.shown_from from app.place_settings s), 5, 'The number is told from 5: a setting, beside the fewest places');
select throws_ok('update app.place_settings set shown_from = 11', '23514', null, 'It can''t be more than the fewest places');
select is(pg_temp.refusal($$ select app.set_place_price(150, 'price_local_place_year', 4, 'bpc_local_places_portal') $$), 'bad-prices',
  'nor the fewest places less than it');
update app.place_settings set shown_from = 3;
select is(pg_temp.dashboard('northgate') -> 'in_use', '4'::jsonb, 'Set to 3, it would be told 4');
update app.place_settings set shown_from = 5;
delete from app.organisation_places where organisation_id = tests.id('northgate');
delete from auth.users where id = tests.id('northgate') or email like 'north%@example.test';
delete from app.billing_jobs where customer = 'cus_northgate';

-- ---------------------------------------------------------------------------
-- 4. Never more people than places, and the link replaced (D878).

insert into auth.users (id, email) select tests.id('one-' || n), 'one' || n || '@example.test' from generate_series(1, 9) n;
insert into public.people (id, nickname) select tests.id('one-' || n), 'One' from generate_series(1, 9) n;
insert into auth.sessions (id, user_id) select tests.id('one-' || n || '-session'), tests.id('one-' || n) from generate_series(1, 9) n;
select lives_ok($$ insert into app.organisation_places (organisation_id, person_id, joined_at)
  select tests.id('riverside'), tests.id('one-' || n), clock_timestamp() + n * interval '1 microsecond' from generate_series(1, 8) n $$,
  'Eight more join: all 10 are taken');
select tests.as_person('one-9');
select is(public.look_at_place(pg_temp.code('riverside')) ->> 'state', 'full', 'The link says they''re all taken');
select is(pg_temp.refusal(format('select public.take_place(%L)', pg_temp.code('riverside'))), 'full', 'An 11th can''t join');
select tests.as_test();
select is(pg_temp.refusal($$ insert into app.organisation_places (organisation_id, person_id)
  values (tests.id('riverside'), tests.id('one-9')) $$), 'full', 'and the table itself refuses one, whatever asks');
select is(pg_temp.refusal($$ insert into app.organisation_places (organisation_id, person_id)
  values (tests.id('riverside'), tests.id('one-1')) $$), 'full', 'or a second for someone who has one');

create temp table links (which text primary key, code text);
grant all on links to authenticated, anon;
insert into links values ('old', pg_temp.code('riverside'));
select tests.as_person('riverside');
select isnt(public.replace_place_link() ->> 'code', (select code from links), 'The link is replaced');
select tests.as_person('dev');
select is(public.look_at_place((select code from links)) ->> 'state', 'not-found', 'The old one stops at once');
select is(pg_temp.refusal(format('select public.take_place(%L)', (select code from links))), 'not-found', 'and takes nobody');
select is(cardinality(pg_temp.with_places('riverside')), 10, 'Everyone who had joined still has their place');

-- ---------------------------------------------------------------------------
-- 5. More places, once paid for (D881).

select tests.as_supabase_admin();
insert into orders select 'more', (public.organisation_order_start(tests.id('riverside'), 'more', 5, 4932) ->> 'order')::uuid;
select public.organisation_order_page((select id from orders where name = 'more'), 'cs_more');
select is(public.organisation_order('cs_more') ->> 'state', 'open', 'Five more are chosen');
select is(pg_temp.dashboard('riverside') -> 'places', '10'::jsonb, 'and aren''t there until they''re paid for');
select is(pg_temp.said(pg_temp.event('evt_o4', 'checkout.session.completed',
  '{"id": "cs_more", "customer": "cus_riverside", "payment_status": "unpaid"}'::jsonb)), 'not-paid', 'A page finished unpaid adds none');
select is(pg_temp.said(pg_temp.event('evt_o5', 'checkout.session.completed',
  '{"id": "cs_more", "customer": "cus_riverside", "payment_status": "paid"}'::jsonb)), 'places-added', 'Paid: they''re there at once');
select is(pg_temp.dashboard('riverside') -> 'places', '15'::jsonb, '15 places');
select is(pg_temp.dashboard('riverside') -> 'next_places', '15'::jsonb, 'this year and next');
select tests.as_supabase_admin();
select is(public.organisation_order_ended((select id from orders where name = 'more'), 'paid') ->> 'result', 'already',
  'Hearing of it a second way adds no more');
select is(public.organisation_order('cs_more') -> 'quantity', '15'::jsonb, 'Stripe is to be told 15 for the next renewal');
select is(public.organisation_subscription(pg_temp.sub('sub_river', 'cus_riverside', 15, 'active', now()),
  extract(epoch from now() + interval '1 minute')::bigint, true) ->> 'result', 'saved', 'and is');
select is(public.organisation_order('cs_more') ->> 'state', 'done', 'so the order is done');
-- Fewer chosen before Stripe could be told of places just added: the choice
-- stands, and the check every 10 minutes doesn't put the larger number back (D882).
select tests.as_test();
update app.organisation_orders set state = 'paid' where session = 'cs_more';
select tests.as_supabase_admin();
select is(public.organisation_subscription(pg_temp.sub('sub_river', 'cus_riverside', 11, 'active', now()),
  extract(epoch from now() + interval '70 seconds')::bigint, true) ->> 'result', 'saved', 'Eleven are chosen for next year instead');
select is(public.organisation_order('cs_more') ->> 'state', 'done', 'so nothing is left to tell Stripe');
select is(pg_temp.dashboard('riverside') ->> 'places' || ' then ' || (pg_temp.dashboard('riverside') ->> 'next_places'),
  '15 then 11', 'and next year has 11');
select tests.as_supabase_admin();
select public.organisation_subscription(pg_temp.sub('sub_river', 'cus_riverside', 15, 'active', now()),
  extract(epoch from now() + interval '80 seconds')::bigint, true);
select tests.as_person('one-9');
select lives_ok(format('select public.take_place(%L)', pg_temp.code('riverside')), 'The 11th can join now');

-- ---------------------------------------------------------------------------
-- 6. People who are covered already (D880).

-- Priya pays for Solo, and takes a place too.
select tests.as_test();
insert into app.billing_customers (person_id, customer) values (tests.id('priya'), 'cus_priya');
insert into app.subscriptions (id, person_id, kind, every, status, pence, period_end, stripe_at)
values ('sub_priya', tests.id('priya'), 'solo', 'month', 'active', 299, now() + interval '20 days', 1);
select tests.as_person('priya');
select is(public.look_at_place(pg_temp.code('riverside')) ->> 'pays', 'solo', 'Priya is told she pays for Solo');
select lives_ok(format('select public.take_place(%L)', pg_temp.code('riverside')), 'She can take a place');
select is(pg_temp.billing('priya') ->> 'access', 'own', 'Her own subscription carries on until she cancels it');
select tests.as_test();
update app.subscriptions set ends_at = period_end where id = 'sub_priya';
select is(pg_temp.billing('priya') -> 'ends_at', 'null'::jsonb, 'Cancelled, nothing stops for her: the place carries on');
update app.subscriptions set status = 'canceled', ended_at = now() where id = 'sub_priya';
select is(pg_temp.billing('priya') ->> 'access', 'place', 'and once Solo ends, the place covers her');

-- Tom is covered by Jess's Couple.
insert into app.billing_customers (person_id, customer) values (tests.id('jess'), 'cus_jess');
insert into app.subscriptions (id, person_id, kind, every, status, pence, period_end, stripe_at)
values ('sub_jess', tests.id('jess'), 'couple', 'month', 'active', 449, now() + interval '20 days', 1);
select tests.as_person('tom');
select is(public.look_at_place(pg_temp.code('riverside')) -> 'covered', 'true'::jsonb, 'Tom is told Jess''s Couple covers him');
select lives_ok(format('select public.take_place(%L)', pg_temp.code('riverside')), 'He can take a place too');
select is(pg_temp.billing('jess') -> 'organisation_place', 'null'::jsonb, 'Jess isn''t told, and has no place of her own');
select tests.as_test();
update app.subscriptions set status = 'canceled', ended_at = now() where id = 'sub_jess';
update app.trials set ends_at = now() - interval '1 day' where person_id in (tests.id('jess'), tests.id('tom'));
select is(pg_temp.billing('tom') ->> 'access', 'place', 'Without Couple, Tom''s place covers him');
select is(pg_temp.billing('jess') ->> 'access', 'ended', 'and only him: a place is for one person');

-- A second organisation's place: one at a time.
insert into app.organisations (id, name, code, customer) values (tests.id('millbrook'), 'Millbrook Foods', app.new_place_code(), 'cus_mill');
select pg_temp.said(pg_temp.event('evt_m1', 'customer.subscription.created', pg_temp.sub('sub_mill', 'cus_mill', 10, 'active', now())));
select tests.as_person('tom');
select is(public.look_at_place(pg_temp.code('millbrook')) ->> 'another', 'Riverside Homes', 'Tom is told he has a place already');
select is(pg_temp.refusal(format('select public.take_place(%L)', pg_temp.code('millbrook'))), 'another', 'and isn''t moved without asking');
select lives_ok(format('select public.take_place(%L, true)', pg_temp.code('millbrook')), 'He chooses the new one');
select is(pg_temp.with_places('millbrook'), '{tom}'::text[], 'and has it');
select ok(not 'tom' = any (pg_temp.with_places('riverside')), 'and the old one is free');

-- The price goes up to £2.00: Riverside Homes keeps £18.00 a place, and anyone new pays £24.00 (D879, D900).
select tests.as_test();
select app.set_place_price(200, 'price_new_place_year', 10, 'bpc_local_places_portal');
select is(jsonb_build_array(pg_temp.dashboard('riverside') -> 'pence', public.place_price() -> 'year_pence'), '[1800, 2400]'::jsonb,
  'An organisation keeps the price it started with');
select app.set_place_price(150, 'price_local_place_year', 10, 'bpc_local_places_portal');

-- ---------------------------------------------------------------------------
-- 7. A new year with fewer places (D882).

-- Riverside has sam, newcomer, one-1 to one-8, one-9 and priya: 12 of 15.
select is(cardinality(pg_temp.with_places('riverside')), 12, '12 people have places at Riverside Homes');
select is(pg_temp.said(pg_temp.event('evt_o6', 'customer.subscription.updated',
  pg_temp.sub('sub_river', 'cus_riverside', 10, 'active', now()), now() + interval '2 minutes')), 'saved', 'It chooses 10 for next year');
select is(pg_temp.dashboard('riverside') ->> 'places' || ' then ' || (pg_temp.dashboard('riverside') ->> 'next_places'),
  '15 then 10', 'This year''s places stay until the new year');
select tests.as_person('priya');
select is(public.look_at_place(pg_temp.code('riverside')) ->> 'ends', 'true', 'The link tells Priya the same as her phone: hers won''t carry on');
select tests.as_person('sam');
select is(public.look_at_place(pg_temp.code('riverside')) ->> 'ends', 'false', 'and Sam that his may');
select tests.as_nobody();
select is(public.look_at_place(pg_temp.code('riverside')) ->> 'ends', 'true', 'Someone new isn''t told a place would carry on');
select tests.as_test();
select is(pg_temp.billing('priya') -> 'organisation_place' ->> 'ends', 'true', 'Priya, one of the last two to join, is told hers ends');
select is(pg_temp.billing('sam') -> 'organisation_place' ->> 'ends', 'false', 'Sam, the first, keeps his');
-- Subscribing before a place ends: the first payment waits until it has (D880).
select tests.as_person('priya');
select is(public.billing_facts() ->> 'free_until', pg_temp.billing('priya') -> 'organisation_place' ->> 'until',
  'If Priya subscribes now, she pays nothing until her place has ended');
select tests.as_person('sam');
select is(public.billing_facts() -> 'free_until', public.billing_facts() -> 'trial_ends_at',
  'For Sam, whose place carries on, there''s no such date');
select tests.as_test();
select is(pg_temp.said(pg_temp.event('evt_o7', 'customer.subscription.updated',
  pg_temp.sub('sub_river', 'cus_riverside', 10, 'active', now() + interval '1 year'), now() + interval '3 minutes')), 'saved', 'The new year starts');
select is(cardinality(pg_temp.with_places('riverside')), 10, '10 keep their places');
select ok(not (pg_temp.with_places('riverside') && '{priya,one9}'::text[]), 'and the last two to join don''t');
select is(pg_temp.billing('priya') -> 'organisation_place' ->> 'ended', 'true', 'Priya is told it ended');

-- The new year's payment doesn't go through: everyone keeps their place while Stripe tries.
select is(pg_temp.said(pg_temp.event('evt_o8', 'customer.subscription.updated',
  pg_temp.sub('sub_river', 'cus_riverside', 10, 'past_due', now() + interval '1 year'), now() + interval '4 minutes')), 'saved', 'A payment fails');
select is(pg_temp.dashboard('riverside') ->> 'state', 'payment-failed', 'The organisation is told');
select is(pg_temp.billing('sam') ->> 'access', 'place', 'Sam keeps everything meanwhile');
select is(pg_temp.billing('sam') -> 'organisation_place' -> 'until', 'null'::jsonb, 'and is told nothing about the organisation''s payment');

-- It ends: everyone is asked to subscribe, and nothing is deleted (brief 8.7 test 9).
select is(pg_temp.said(pg_temp.event('evt_o9', 'customer.subscription.deleted',
  pg_temp.sub('sub_river', 'cus_riverside', 10, 'canceled', now() + interval '1 year', false, now()),
  now() + interval '5 minutes')), 'saved', 'The places end');
select is(pg_temp.with_places('riverside'), '{}'::text[], 'for everyone');
select is(pg_temp.billing('sam') ->> 'access', 'ended', 'Sam is asked to subscribe');
select is(pg_temp.billing('sam') -> 'organisation_place' ->> 'organisation', 'Riverside Homes', 'and told whose place ended');

-- ---------------------------------------------------------------------------
-- 8. The emails (D888).

delete from app.billing_emails;
delete from net.http_request_queue;
delete from app.subscriptions;
update app.trials set ends_at = now() - interval '40 days';
-- Millbrook's places end in 3 days: it stopped them renewing.
update app.organisations set period_end = now() + interval '3 days' - interval '1 minute',
  ends_at = now() + interval '3 days' - interval '1 minute' where id = tests.id('millbrook');
select is((select array_agg(d.kind order by d.kind) from app.billing_emails_due() d), '{place-ends}'::text[],
  'Tom''s place is ending: he''s told, and Millbrook isn''t asked to pay');
-- Riverside starts again, and renews in 30 days.
select pg_temp.said(pg_temp.event('evt_r1', 'customer.subscription.created',
  pg_temp.sub('sub_river2', 'cus_riverside', 12, 'active', now() + interval '30 days' - interval '1 year' - interval '1 minute')));
select is(app.send_billing_emails(), 2, 'Both emails go');
select is(app.send_billing_emails(), 0, 'and never twice');
select is(pg_temp.emails_to('riverside@example.test') -> 0 ->> 'Subject',
  'Your PrePenny places renew on ' || app.moment_day_words(now() + interval '30 days' - interval '1 minute'), 'Riverside is told when');
select ok(position('Stripe will take £216.00 on ' in pg_temp.emails_to('riverside@example.test') -> 0 ->> 'Text') > 0,
  'and how much: 12 places at £18.00');
select ok(position('Millbrook Foods has paid for your place until then.' in pg_temp.emails_to('tom@example.test') -> 0 ->> 'Text') > 0,
  'Tom is told whose place ends');
select ok(position('subscribe from £1.99 a month, about 46p a week' in pg_temp.emails_to('tom@example.test') -> 0 ->> 'Text') > 0,
  'and what subscribing costs');
select pg_temp.said(pg_temp.event('evt_r2', 'customer.subscription.updated',
  pg_temp.sub('sub_river2', 'cus_riverside', 12, 'past_due', now() - interval '1 minute'), now() + interval '6 minutes'));
select is(app.send_billing_emails(), 1, 'A payment that didn''t go through is told at once');
select is((select count(*) from net.http_request_queue q, lateral (select convert_from(q.body, 'utf8')::jsonb) e(b)
    where (b ->> 'Subject') || ' ' || (b ->> 'Text') ~* ('[—–!]|seamless|effortless|empower|unlock|elevate|journey'
        || '|game-changer|revolutionise|supercharge|cutting-edge|leverage|robust|harness|delve|hassle-free'
        || '|stress-free|all-in-one|next-level|smart|simply|take control|financial freedom|peace of mind'
        || '|got you covered|say goodbye|in today''s world|AI-powered|transaction|recurrence|projection|accrual')
      or b ->> 'HTML' ~ '[—–]'), 0::bigint, 'No long dashes, exclamation marks or banned words in any of them');

-- ---------------------------------------------------------------------------
-- 9. Going, and what's kept.

select tests.as_person('riverside');
select is(pg_temp.refusal('select public.delete_organisation()'), 'places-going', 'With places going, its sign-in can''t be deleted');
select tests.as_test();
select pg_temp.said(pg_temp.event('evt_r3', 'customer.subscription.deleted',
  pg_temp.sub('sub_river2', 'cus_riverside', 12, 'canceled', now(), false, now()), now() + interval '7 minutes'));
delete from app.billing_jobs;
insert into app.organisation_orders (organisation_id, kind, places, pence)
  values (tests.id('riverside'), 'first', 10, 18000);
select tests.as_person('riverside');
select is(pg_temp.refusal('select public.delete_organisation()'), 'page-open',
  'Nor while a page it could pay on is open, so nothing paid is ever lost');
select tests.as_test();
update app.organisation_orders set state = 'closed' where organisation_id = tests.id('riverside');
select tests.as_person('riverside');
select is(public.delete_organisation(), '{"deleted": true}'::jsonb, 'Once they''ve ended, it can');
select tests.as_test();
select is((select count(*) from auth.users where id = tests.id('riverside')), 0::bigint, 'and its sign-in goes with it');
select is((select j.customer from app.billing_jobs j where j.job = 'forget-customer'), 'cus_riverside', 'and Stripe forgets it');
select is(pg_temp.billing('sam') -> 'organisation_place' ->> 'organisation', 'Riverside Homes', 'Sam is still told whose place ended');
update app.organisation_places set joined_at = now() - interval '90 days', ended_at = now() - interval '31 days' where ended_at is not null;
select app.organisations_upkeep();
select is((select count(*) from app.organisation_places p where p.ended_at is not null), 0::bigint,
  '30 days after a place ended, nothing says who had it');
select pg_temp.sign_in_only('never');
insert into app.organisations (id, name, code, made_at) values (tests.id('never'), 'Never paid', app.new_place_code(), now() - interval '31 days');
select app.organisations_upkeep();
select is((select count(*) from auth.users where id = tests.id('never')), 0::bigint, 'A sign-in that never paid goes after 30 days');

select * from finish();
rollback;
