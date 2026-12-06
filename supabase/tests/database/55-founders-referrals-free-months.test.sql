-- Step 5c: founders' prices, refer a friend, "Can't afford it this month"
-- and the billing emails (brief 4.17, D786 to D806).
--
-- Proves:
-- 1. Founders' places: 500 numbered places, so a 501st can't be kept; one
--    each; held while Stripe's page is open and given back when it closes
--    unpaid; taken by the subscription; the price lost for good when the
--    subscription ends or moves to Couple, and the place never comes back.
--    (Many people at the same moment: apps/web/e2e/founders-referrals.spec.ts.)
-- 2. "Can't afford it this month": up to 3 in any 12 months, for the person
--    who pays, only when the next payment is within 31 days, never asking
--    why; a payment that didn't go through is let go instead.
-- 3. Refer a friend: a month for each only once the friend's first whole
--    payment has gone through, never at sign-up or in the trial; never your
--    own code, or another address of your own; the same card refuses it;
--    12 a year at most.
-- 4. Couple: a free month for someone a partner's Couple covers goes on that
--    Couple, so both have it; only the payer can tap "Can't afford it".
-- 5. Support gives more, recorded with the time: a month on a subscription,
--    or 30 more days of everything for someone with none.
-- 6. The billing emails: who gets which, and when; never more than 20 a
--    day; with the support caps, sign-in codes keep at least 44 of Resend's
--    100 a day; their words.

begin;
create extension if not exists pgtap with schema extensions;

select plan(125);

update app.support_test set scale = 1 where only_one;
delete from net.http_request_queue;
delete from app.billing_jobs;
delete from app.founders_places;
delete from app.support_person;

select tests.make_jess_and_tom('editor');
select tests.make_person('sam');
select tests.make_person('priya');
select tests.make_person('sue');
update auth.users set email_confirmed_at = now() where id = tests.id('sue');
insert into app.support_person (only_one, email_key) values (true, app.address_key('support:sue@example.test'));
select tests.turn_on_two_step('sue', true);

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
grant execute on function pg_temp.billing(text) to authenticated, service_role;

-- How many founders' places are left, as anyone sees it.
create function pg_temp.left_now() returns text language sql security definer as $$
  select public.founders_places() ->> 'left'
$$;
grant execute on function pg_temp.left_now() to authenticated, service_role;

-- A message from Stripe, as Stripe sends it.
create function pg_temp.event(id text, kind text, object jsonb) returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'object', 'event', 'type', kind,
    'created', extract(epoch from clock_timestamp())::bigint, 'livemode', false,
    'data', jsonb_build_object('object', object))
$$;

-- A subscription as Stripe describes it: paid up to `period_end`, on its day.
create function pg_temp.sub(id text, customer text, kind text, every text, pence bigint, status text,
  period_end timestamptz, trial_end timestamptz default null, cancel boolean default false) returns jsonb
language sql as $$
  select jsonb_build_object('id', id, 'object', 'subscription', 'customer', customer, 'status', status,
    'cancel_at_period_end', cancel, 'cancel_at', null, 'ended_at', null,
    'trial_end', extract(epoch from trial_end)::bigint, 'livemode', false,
    'billing_cycle_anchor', extract(epoch from period_end)::bigint,
    'items', jsonb_build_object('data', jsonb_build_array(jsonb_build_object(
      'current_period_start', extract(epoch from period_end - interval '1 month')::bigint,
      'current_period_end', extract(epoch from period_end)::bigint,
      'price', jsonb_build_object('id', 'price_' || kind || '_' || every, 'lookup_key',
        'prepenny_' || kind || '_' || every, 'unit_amount', pence, 'currency', 'gbp',
        'recurring', jsonb_build_object('interval', every))))))
$$;

-- An invoice Stripe says was paid, as the 2026-11-18.endive version has it.
create function pg_temp.paid(id text, customer text, subscription text, pence bigint) returns jsonb
language sql as $$
  select jsonb_build_object('id', id, 'object', 'invoice', 'customer', customer, 'status', 'paid',
    'amount_paid', pence, 'billing_reason', 'subscription_cycle', 'livemode', false,
    'parent', jsonb_build_object('type', 'subscription_details',
      'subscription_details', jsonb_build_object('subscription', subscription)))
$$;

-- Stripe's message, as the billing function passes it on; then back to the test.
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

create function pg_temp.months(name text) returns text[] language sql security definer as $$
  select coalesce(array_agg(f.why || ':' || f.state order by f.made_at, f.why), '{}')
  from app.free_months f where f.person_id = tests.id(name)
$$;
grant execute on function pg_temp.months(text) to authenticated, service_role;

create function pg_temp.code(name text) returns text language sql security definer as $$
  select code from app.referral_codes where person_id = tests.id(name)
$$;
grant execute on function pg_temp.code(text) to authenticated, service_role;

create function pg_temp.next_of(sub text) returns timestamptz language sql security definer as $$
  select period_end from app.subscriptions where id = sub
$$;
grant execute on function pg_temp.next_of(text) to authenticated, service_role;

-- "Can't afford it this month", as the billing function asks once Stripe is ready.
create function pg_temp.afford(name text, sub text, how text, moved_from timestamptz, moved_to timestamptz)
returns text language plpgsql as $$
begin
  perform tests.as_supabase_admin();
  return public.billing_afford(tests.id(name), sub, how, extract(epoch from moved_from)::bigint,
    extract(epoch from moved_to)::bigint) ->> 'free_month';
end;
$$;

-- The billing function's jobs, as it's given them.
create function pg_temp.jobs() returns setof jsonb language plpgsql as $$
declare
  tick text;
begin
  perform tests.as_test();
  select s.tick into tick from app.billing_settings s;
  perform tests.as_supabase_admin();
  return query select jsonb_array_elements(public.billing_jobs(tick));
end;
$$;

create function pg_temp.queued_for(name text) returns bigint language sql security definer as $$
  select count(*) from app.billing_jobs j join app.free_months f on f.id = j.free_month
  where f.person_id = tests.id(name) and j.job = 'free-month'
$$;

-- The billing emails queued to an address, newest first.
create function pg_temp.emails_to(address text) returns jsonb language sql security definer as $$
  select coalesce(jsonb_agg(convert_from(q.body, 'utf8')::jsonb order by q.id desc), '[]')
  from net.http_request_queue q
  where convert_from(q.body, 'utf8')::jsonb -> 'To' -> 0 ->> 'Email' = address
$$;

insert into app.billing_customers (person_id, customer) values (tests.id('jess'), 'cus_jess'),
  (tests.id('tom'), 'cus_tom'), (tests.id('sam'), 'cus_sam'), (tests.id('priya'), 'cus_priya'),
  (tests.id('alex'), 'cus_alex');

-- ---------------------------------------------------------------------------
-- 1. Founders' places.

select is(app.founders_places_in_all(), 500, 'There are 500 founders'' places (brief 4.17)');
select is(pg_temp.refusal($$ insert into app.founders_places (place, state, held_until) values (501, 'held', now()) $$),
  'new row for relation "founders_places" violates check constraint "founders_places_place_check"',
  'A 501st place can''t be kept: the table holds places 1 to 500 only');
select is(pg_temp.refusal($$ insert into app.founders_places (place, state, held_until) values (0, 'held', now()) $$),
  'new row for relation "founders_places" violates check constraint "founders_places_place_check"',
  '... nor a place 0');
select tests.as_nobody();
select is(public.founders_places(), '{"in_all": 500, "left": 500}'::jsonb,
  'Anyone, signed in or not, sees how many places are left, and nothing else');

select tests.as_supabase_admin();
select is(public.billing_hold_place(tests.id('jess')), '{"place": 1, "old_session": null}'::jsonb,
  'Jess''s Checkout page holds the first place');
select is((public.billing_place_session(tests.id('jess'), 'cs_jess_1') ->> 'saved')::boolean, true,
  'and the page''s id is kept with it');
select is(public.billing_hold_place(tests.id('jess')), '{"place": 1, "old_session": "cs_jess_1"}'::jsonb,
  'Asking again holds the same place, and gives back the old page to close in Stripe');
select is(pg_temp.left_now(), '499', 'A held place isn''t left for anyone else');
select is(pg_temp.billing('jess') -> 'founders' ->> 'mine', 'held', 'Jess''s phone hears her place is held');
select is((public.billing_release_place(tests.id('jess'), 'cs_jess_other') ->> 'released')::boolean, false,
  'A place isn''t given back for another page');
select is((public.billing_release_place(tests.id('jess'), 'cs_jess_1') ->> 'released')::boolean, true,
  'Choosing another plan gives the place back');
select is(pg_temp.left_now(), '500', 'so it''s left again');

-- Every place but the last is taken, then two people want the last one.
select tests.as_test();
insert into app.founders_places (place, state, subscription, taken_at)
select n, 'taken', 'sub_filler_' || n, now() from generate_series(1, 499) n;
select tests.as_supabase_admin();
select is(pg_temp.left_now(), '1', 'With 499 taken, one is left');
select is(public.billing_hold_place(tests.id('sam')) ->> 'place', '500', 'Sam holds the 500th');
select is(pg_temp.refusal($$ select public.billing_hold_place(tests.id('priya')) $$), 'founders-full',
  'Priya, a moment later, is told they''ve all gone');
select is(pg_temp.left_now(), '0', 'None is left');
select is(pg_temp.billing('priya') -> 'founders' ->> 'left', '0', 'and Priya''s phone offers no founders'' price');

-- Sam's page closes unpaid: Stripe says it expired, and the place is left again.
select public.billing_place_session(tests.id('sam'), 'cs_sam_1');
select tests.as_test();
update app.founders_places set held_until = now() - interval '1 minute' where place = 500;
select app.billing_tick();
select is((select count(*) from app.billing_jobs j where j.job = 'founders-place' and j.place = 500), 1::bigint,
  'Once Sam''s page has closed, the billing function is asked what Stripe says about it');
select tests.as_supabase_admin();
select public.billing_place_checked(500::smallint, 'cs_sam_1', 'expired');
select is(pg_temp.left_now(), '1', 'Stripe says it expired unpaid: the place is left again');

-- Priya holds it, pays, and her subscription takes it.
select is(public.billing_hold_place(tests.id('priya')) ->> 'place', '500', 'Priya holds the last place');
select public.billing_place_session(tests.id('priya'), 'cs_priya_1');
select is(pg_temp.said(pg_temp.event('evt_priya_sub', 'customer.subscription.created',
    pg_temp.sub('sub_priya', 'cus_priya', 'founders', 'month', 199, 'trialing', now() + interval '20 days',
      now() + interval '20 days'))), 'saved', 'Stripe''s message about Priya''s founders'' subscription is saved');
select is(pg_temp.billing('priya') -> 'own' ->> 'kind', 'founders', 'Her subscription is Founders');
select is((select state || ':' || subscription from app.founders_places where place = 500), 'taken:sub_priya',
  'and it takes her place');
select is(pg_temp.billing('priya') -> 'founders' ->> 'mine', 'taken', 'Her phone hears it''s hers');

-- A page Stripe says was paid takes the place even before Stripe's message comes.
select tests.as_test();
delete from app.founders_places where place = 499;
select tests.as_supabase_admin();
select public.billing_hold_place(tests.id('alex'));
select public.billing_place_session(tests.id('alex'), 'cs_alex_1');
select public.billing_place_checked(499::smallint, 'cs_alex_1', 'complete', 'sub_alex');
select tests.as_test();
select is((select state || ':' || subscription from app.founders_places where place = 499), 'taken:sub_alex',
  'A page Stripe says was paid takes its place at once, before the subscription''s own message');

-- Priya cancels and her subscription ends: the price is gone for good, and
-- the place never comes back.
select is(pg_temp.said(pg_temp.event('evt_priya_end', 'customer.subscription.deleted',
    pg_temp.sub('sub_priya', 'cus_priya', 'founders', 'month', 199, 'canceled', now() + interval '20 days'))),
  'saved', 'Priya''s subscription ends');
select is(pg_temp.billing('priya') -> 'founders' ->> 'mine', 'lost', 'Her founders'' price has gone');
select is(pg_temp.left_now(), '0', 'and her place doesn''t come back');
select tests.as_supabase_admin();
select is(pg_temp.refusal($$ select public.billing_hold_place(tests.id('priya')) $$), 'founders-gone',
  'She can''t have a founders'' price again');

-- Moving a founders' subscription to Couple on Stripe's portal gives up the price.
select tests.as_test();
update app.founders_places set person_id = tests.id('alex') where place = 499;
insert into app.subscriptions (id, person_id, kind, every, status, pence, stripe_price, period_end, stripe_at)
values ('sub_alex', tests.id('alex'), 'founders', 'month', 'active', 199, 'price_founders_month',
  now() + interval '10 days', 1);
select is((select lost_at is null from app.founders_places where place = 499), true, 'Alex is a founder');
select pg_temp.said(pg_temp.event('evt_alex_couple', 'customer.subscription.updated',
  pg_temp.sub('sub_alex', 'cus_alex', 'couple', 'month', 449, 'active', now() + interval '10 days')));
select is(pg_temp.billing('alex') -> 'founders' ->> 'mine', 'lost', 'Moving to Couple gives up the founders'' price');

-- A deleted account's place stays taken.
select tests.as_test();
delete from auth.users where id = tests.id('priya');
select is((select state || ':' || coalesce(person_id::text, 'nobody') from app.founders_places where place = 500),
  'taken:nobody', 'Deleting the account leaves its place taken: places never come back');
select tests.make_person('priya');
insert into app.billing_customers (person_id, customer) values (tests.id('priya'), 'cus_priya');

select tests.as_test();
delete from app.founders_places;
delete from app.prices where kind = 'founders';
select is(pg_temp.left_now(), '0', 'With no founders'' price set, nothing is offered');
select tests.as_supabase_admin();
select is(pg_temp.refusal($$ select public.billing_hold_place(tests.id('sam')) $$), 'founders-full',
  '... and no place can be held');
select tests.as_test();
insert into app.prices (kind, every, pence, stripe_price) values ('founders', 'month', 199, 'price_founders_month'),
  ('founders', 'year', 1499, 'price_founders_year');

-- ---------------------------------------------------------------------------
-- 2. "Can't afford it this month" (D792).

-- Jess pays Solo, and her next payment is in 10 days.
select pg_temp.said(pg_temp.event('evt_jess_sub', 'customer.subscription.created',
  pg_temp.sub('sub_jess', 'cus_jess', 'solo', 'month', 299, 'active', date_trunc('day', now()) + interval '10 days 9 hours')));
select tests.as_supabase_admin();

select ok(pg_temp.afford('jess', 'sub_jess', 'move', pg_temp.next_of('sub_jess'), pg_temp.next_of('sub_jess') + interval '1 month')
  is not null, 'Jess taps "Can''t afford it this month": no question, and it''s noted as being given');
select is(pg_temp.billing('jess') -> 'free_months' ->> 'afford_used', '1', 'One of her 3 is used');
select is(pg_temp.refusal($$ select pg_temp.afford('jess', 'sub_jess', 'let-go', pg_temp.next_of('sub_jess'), pg_temp.next_of('sub_jess') + interval '1 month') $$),
  'afford-not-now', 'A payment is only let go of after one didn''t go through');
select ok(pg_temp.afford('jess', 'sub_jess', 'move', pg_temp.next_of('sub_jess'), pg_temp.next_of('sub_jess') + interval '1 month')
  is not null, 'The second');
select ok(pg_temp.afford('jess', 'sub_jess', 'move', pg_temp.next_of('sub_jess'), pg_temp.next_of('sub_jess') + interval '1 month')
  is not null, 'The third');
select is(pg_temp.refusal($$ select pg_temp.afford('jess', 'sub_jess', 'move', pg_temp.next_of('sub_jess'), pg_temp.next_of('sub_jess') + interval '1 month') $$),
  'afford-used-up', 'A fourth in 12 months is refused');
select ok((pg_temp.billing('jess') -> 'free_months' ->> 'afford_next_at')::timestamptz
    between now() + interval '1 year' - interval '1 minute' and now() + interval '1 year' + interval '1 minute',
  'and her phone hears the next is free a year after the first');
select tests.as_test();
update app.free_months set made_at = made_at - interval '1 year 1 day'
  where id = (select id from app.free_months where person_id = tests.id('jess') order by made_at limit 1);
select ok(pg_temp.afford('jess', 'sub_jess', 'move', pg_temp.next_of('sub_jess'), pg_temp.next_of('sub_jess') + interval '1 month')
  is not null, 'A year after the first, one is free again');

-- When Stripe couldn't be asked, the month isn't counted.
select tests.as_test();
delete from app.free_months where person_id = tests.id('jess');
select tests.as_supabase_admin();
select public.billing_free_month_done(pg_temp.afford('jess', 'sub_jess', 'move', pg_temp.next_of('sub_jess'),
  pg_temp.next_of('sub_jess') + interval '1 month')::uuid, 'failed');
select is(pg_temp.billing('jess') -> 'free_months' ->> 'afford_used', '0',
  'When Stripe couldn''t be asked, nothing is used');

-- Given: Stripe's answer is saved, and the phone hears what it did.
select tests.as_supabase_admin();
select public.billing_free_month_done(
  pg_temp.afford('jess', 'sub_jess', 'move', pg_temp.next_of('sub_jess'), pg_temp.next_of('sub_jess') + interval '1 month')::uuid,
  'given', pg_temp.sub('sub_jess', 'cus_jess', 'solo', 'month', 299, 'trialing',
    date_trunc('day', now()) + interval '10 days 9 hours' + interval '1 month',
    date_trunc('day', now()) + interval '10 days 9 hours' + interval '1 month'),
  extract(epoch from clock_timestamp())::bigint);
select is(pg_temp.billing('jess') -> 'free_months' -> 'last' ->> 'why', 'afford', 'Jess''s phone hears it''s given');
select is((pg_temp.billing('jess') -> 'own' ->> 'trial_end')::timestamptz,
  date_trunc('day', now()) + interval '10 days 9 hours' + interval '1 month',
  'and her next payment is a month later, on the same day');

-- Not when the next payment is more than 31 days away, or it's been cancelled.
select is(pg_temp.refusal($$ select pg_temp.afford('jess', 'sub_jess', 'move', now() + interval '40 days', now() + interval '70 days') $$),
  'afford-not-now', 'Not with the next payment more than 31 days away');
select is(pg_temp.refusal($$ select pg_temp.afford('sam', 'sub_sam', 'move', now() + interval '5 days', now() + interval '35 days') $$),
  'afford-not-now', 'Not without a subscription of their own');
select pg_temp.said(pg_temp.event('evt_sam_sub', 'customer.subscription.created',
  pg_temp.sub('sub_sam', 'cus_sam', 'solo', 'month', 299, 'active', now() + interval '5 days', null, true)));
select is(pg_temp.refusal($$ select pg_temp.afford('sam', 'sub_sam', 'move', now() + interval '5 days', now() + interval '35 days') $$),
  'afford-not-now', 'Not on a subscription that''s been cancelled: it stops anyway');

-- After a payment that didn't go through, that payment is let go of.
select pg_temp.said(pg_temp.event('evt_sam_failed', 'customer.subscription.updated',
  pg_temp.sub('sub_sam', 'cus_sam', 'solo', 'month', 299, 'past_due', now() + interval '28 days')));
select ok(pg_temp.afford('sam', 'sub_sam', 'let-go', now() - interval '2 days', now() + interval '28 days')
  is not null, 'After a payment that didn''t go through, Sam''s is let go of');

-- Only the person asking: the step is the billing function's, never the phone's.
select tests.as_person('jess');
select is(pg_temp.refusal($$ select public.billing_afford(tests.id('jess'), 'sub_jess', 'move', 1, 2) $$),
  'permission denied for function billing_afford', 'A phone can''t give itself a free month');

-- ---------------------------------------------------------------------------
-- 3. Refer a friend (D793, D794).

select tests.as_test();
delete from app.free_months;
delete from app.billing_jobs;
delete from app.subscriptions where person_id in (tests.id('tom'), tests.id('priya'), tests.id('sam'));

select tests.as_person('jess');
select ok((public.referral_code() ->> 'code') ~ '^[2-9A-HJ-NP-Z]{8}$', 'Jess''s code is 8 letters and numbers');
select is(public.referral_code() ->> 'code', pg_temp.code('jess'),
  'and it''s the same each time');
select is(pg_temp.refusal(format('select public.use_friend_code(%L)', public.referral_code() ->> 'code')),
  'friend-code-own', 'Jess can''t use her own code');
select is(pg_temp.refusal($$ select public.use_friend_code('ZZZZZZZZ') $$), 'friend-code-unknown',
  'A code that isn''t anyone''s is refused');

-- Another address of Jess's own.
select tests.as_test();
select is(app.owner_address('YourName.Jess+second@googlemail.com'), 'yournamejess@gmail.com',
  'At Gmail, dots, a "+" and googlemail.com don''t make another address');
select is(app.owner_address('your.name+2@example.test'), 'your.name@example.test',
  'Elsewhere, a "+" doesn''t, but dots do, as other providers count them');
select tests.as_test();
update auth.users set email = 'yourname.jess@gmail.com' where id = tests.id('jess');
update auth.users set email = 'yournamejess+friend@googlemail.com' where id = tests.id('sam');
select tests.as_person('sam');
select is(pg_temp.refusal(format('select public.use_friend_code(%L)',
    pg_temp.code('jess'))),
  'friend-code-own', 'Another address of Jess''s own can''t use her code');
select tests.as_test();
update auth.users set email = 'sam@example.test' where id = tests.id('sam');
insert into app.backup_emails (person_id, email) values (tests.id('sam'), 'yourname.jess@gmail.com');
select tests.as_person('sam');
select is(pg_temp.refusal(format('select public.use_friend_code(%L)',
    pg_temp.code('jess'))),
  'friend-code-own', 'nor can an account whose backup email is Jess''s');
select tests.as_test();
delete from app.backup_emails where person_id = tests.id('sam');

-- Priya, a real friend, uses Jess's code.
select tests.as_person('priya');
select is(public.use_friend_code(lower(pg_temp.code('jess')))
  ->> 'result', 'saved', 'Priya uses Jess''s code, typed in small letters');
select is(public.use_friend_code(pg_temp.code('jess')) ->> 'result',
  'saved', 'Using it again changes nothing');
select tests.as_person('tom');
select public.referral_code();
select tests.as_person('priya');
select is(pg_temp.refusal(format('select public.use_friend_code(%L)',
    pg_temp.code('tom'))),
  'friend-code-already', 'A second friend''s code can''t replace the first');
select is(pg_temp.billing('priya') -> 'free_months' ->> 'from_a_friend', 'waiting',
  'Priya''s phone hears it''s waiting for her first payment');
select is(pg_temp.billing('jess') -> 'free_months' ->> 'friends_waiting', '1', 'Jess''s, that one friend is waiting');
select is(pg_temp.months('priya'), '{}'::text[], 'Using a code gives nothing yet: not at sign-up');

-- Sam has subscribed before, so he's too late to come with a code.
select tests.as_test();
insert into app.subscriptions (id, person_id, kind, every, status, stripe_at)
values ('sub_sam_old', tests.id('sam'), 'solo', 'month', 'canceled', 1);
select tests.as_person('sam');
select is(pg_temp.refusal(format('select public.use_friend_code(%L)',
    pg_temp.code('tom'))),
  'friend-code-too-late', 'Someone who has subscribed before can''t come with a code');

-- Priya subscribes in her trial: nothing is paid, so nothing is given.
select is(pg_temp.said(pg_temp.event('evt_priya_sub_2', 'customer.subscription.created',
    pg_temp.sub('sub_priya_2', 'cus_priya', 'solo', 'month', 299, 'trialing', now() + interval '25 days',
      now() + interval '25 days'))), 'saved', 'Priya subscribes in her free trial');
select is(pg_temp.said(pg_temp.event('evt_priya_trial_invoice', 'invoice.paid',
    pg_temp.paid('in_priya_0', 'cus_priya', 'sub_priya_2', 0))), 'nothing-paid',
  'Stripe''s £0 invoice for the free days is noted as nothing paid');
select is(pg_temp.months('priya'), '{}'::text[], 'Nothing is given in the trial');
select is(pg_temp.said(pg_temp.event('evt_priya_part', 'invoice.paid',
    pg_temp.paid('in_priya_1', 'cus_priya', 'sub_priya_2', 120))), 'saved', 'A part payment of £1.20 is noted');
select is(pg_temp.months('priya'), '{}'::text[], 'A part payment isn''t her first whole payment: nothing yet');
select is(pg_temp.months('jess'), '{}'::text[], '... for Jess either');
select is(pg_temp.said(pg_temp.event('evt_priya_paid', 'invoice.paid',
    pg_temp.paid('in_priya_2', 'cus_priya', 'sub_priya_2', 299))), 'saved',
  'Priya''s first whole payment of £2.99 goes through');
select is(pg_temp.months('priya'), '{friend:waiting}'::text[], 'Now Priya has a free month on its way');
select is(pg_temp.months('jess'), '{referrer:waiting}'::text[], 'and so does Jess');
select is(pg_temp.queued_for('priya') + pg_temp.queued_for('jess'), 2::bigint,
  'The billing function is asked to give both');
select is(pg_temp.said(pg_temp.event('evt_priya_paid_again', 'invoice.paid',
    pg_temp.paid('in_priya_3', 'cus_priya', 'sub_priya_2', 299))), 'saved', 'Her next payment');
select is(pg_temp.months('jess'), '{referrer:waiting}'::text[], 'gives nothing more: one month each, once');
select is((select state from app.referrals where friend_id = tests.id('priya')), 'given', 'The referral is done');

-- The billing function's job: both customers, to compare their cards.
select tests.as_supabase_admin();
select is((select j -> 'free_month' -> 'compare'
    from pg_temp.jobs() j
    where j -> 'free_month' ->> 'why' = 'friend'), '["cus_priya", "cus_jess"]'::jsonb,
  'The billing function gets both Stripe customers to compare their cards, and nothing about a card');
select is((select j -> 'free_month' -> 'target' ->> 'id'
    from pg_temp.jobs() j
    where j -> 'free_month' ->> 'why' = 'referrer'), 'sub_jess', 'Jess''s month goes on her subscription');

-- The same card: both months are refused.
select public.billing_free_month_done((select (j -> 'free_month' ->> 'id')::uuid from pg_temp.jobs() j
    where j -> 'free_month' ->> 'why' = 'referrer'), 'refused');
select tests.as_test();
select is(pg_temp.months('jess') || pg_temp.months('priya'), '{referrer:refused,friend:refused}'::text[],
  'Paid with the same card: neither month is given');
select is((select state || ':' || refused_why from app.referrals where friend_id = tests.id('priya')),
  'refused:same-card', 'and the referral says why, for support');
select is((select count(*) from app.billing_jobs where job = 'free-month'), 0::bigint, 'Nothing is left to give');

-- An address shared by the time the friend pays: refused too.
select tests.as_test();
delete from app.referrals;
delete from app.free_months;
delete from app.subscription_payments;
insert into app.referrals (friend_id, referrer_id, state) values (tests.id('priya'), tests.id('jess'), 'waiting');
insert into app.backup_emails (person_id, email) values (tests.id('priya'), 'yourname.jess+old@gmail.com');
select pg_temp.said(pg_temp.event('evt_priya_paid_4', 'invoice.paid',
  pg_temp.paid('in_priya_4', 'cus_priya', 'sub_priya_2', 299)));
select is((select state || ':' || refused_why from app.referrals where friend_id = tests.id('priya')),
  'refused:same-address', 'A friend whose backup email is the referrer''s own, by the time they pay, gets nothing');
select is(pg_temp.months('jess'), '{}'::text[], 'and neither does the referrer');
select tests.as_test();
delete from app.backup_emails where person_id = tests.id('priya');

-- 12 a year at most.
delete from app.referrals;
delete from app.free_months;
delete from app.subscription_payments;
insert into app.free_months (person_id, why, state, given_at)
select tests.id('jess'), 'referrer', 'given', now() from generate_series(1, 12);
insert into app.referrals (friend_id, referrer_id, state) values (tests.id('priya'), tests.id('jess'), 'waiting');
select pg_temp.said(pg_temp.event('evt_priya_paid_5', 'invoice.paid',
  pg_temp.paid('in_priya_5', 'cus_priya', 'sub_priya_2', 299)));
select is((select count(*) from app.free_months where person_id = tests.id('jess') and state = 'refused'
    and refused_why = 'limit'), 1::bigint, 'Jess''s 13th month from friends in a year is refused');
select is(pg_temp.billing('jess') -> 'free_months' ->> 'friend_used', '12', 'She''s had her 12');
select is(pg_temp.months('priya'), '{friend:waiting}'::text[], 'Priya still gets hers');
select tests.as_test();
update app.free_months set made_at = now() - interval '1 year 1 day'
  where id = (select id from app.free_months where person_id = tests.id('jess') and state = 'given' limit 1);
select is(pg_temp.billing('jess') -> 'free_months' ->> 'friend_used', '11',
  'A month given more than a year ago no longer counts');

-- ---------------------------------------------------------------------------
-- 4. Couple.

select tests.as_test();
delete from app.referrals;
delete from app.free_months;
delete from app.billing_jobs;
select pg_temp.said(pg_temp.event('evt_jess_couple', 'customer.subscription.updated',
  pg_temp.sub('sub_jess', 'cus_jess', 'couple', 'month', 449, 'active', now() + interval '12 days')));
select is(pg_temp.billing('tom') ->> 'access', 'partner', 'Jess''s Couple covers Tom');
select is((app.free_month_target(tests.id('tom'))).id, 'sub_jess',
  'A free month for Tom goes on Jess''s Couple, so both have it');
select tests.as_supabase_admin();
select is(pg_temp.refusal($$ select pg_temp.afford('tom', 'sub_jess', 'move', now() + interval '12 days', now() + interval '42 days') $$),
  'afford-not-now', 'Only Jess, who pays, can tap "Can''t afford it this month"');
select ok(pg_temp.afford('jess', 'sub_jess', 'move', pg_temp.next_of('sub_jess'),
  pg_temp.next_of('sub_jess') + interval '1 month') is not null,
  'Jess taps it, and the Couple payment moves for both');

-- A month waiting for a subscription goes on as soon as one starts.
select tests.as_test();
insert into app.free_months (person_id, why, state) values (tests.id('sam'), 'friend', 'waiting');
select is(pg_temp.queued_for('sam'), 0::bigint, 'Sam''s month waits: he has no subscription');
select pg_temp.said(pg_temp.event('evt_sam_new', 'customer.subscription.created',
  pg_temp.sub('sub_sam_new', 'cus_sam', 'solo', 'month', 299, 'active', now() + interval '20 days')));
select is(pg_temp.queued_for('sam'), 1::bigint, 'and goes on when he subscribes');

-- ---------------------------------------------------------------------------
-- 5. Support gives more (D795).

select tests.as_test();
delete from app.support_actions;
delete from app.free_months where person_id = tests.id('jess');
select tests.as_person('jess');
select is(pg_temp.refusal($$ select public.support_give_free_month(tests.id('tom')) $$), 'not-allowed',
  'Only support can give a free month from the dashboard');
select tests.as_person_with_second_step('sue');
select is(public.support_give_free_month(tests.id('jess')) ->> 'how', 'payment',
  'Support gives Jess a month: her next payment moves');
select public.support_give_free_month(tests.id('jess'));
select public.support_give_free_month(tests.id('jess'));
select is(public.support_give_free_month(tests.id('jess')) ->> 'how', 'payment',
  'A fourth from support is never refused: support can give more than 3');
select is(pg_temp.months('jess'), '{support:waiting,support:waiting,support:waiting,support:waiting}'::text[],
  'All four are on their way');
select tests.as_test();
select is((select count(*) from app.support_actions where person_id = tests.id('jess') and action = 'free-month'
    and at > now() - interval '1 minute'), 4::bigint, 'Each is recorded with the time');
select tests.as_person_with_second_step('sue');
select is((public.support_account(tests.id('jess')) -> 'actions' -> 0 ->> 'action'), 'free-month',
  'and support sees it on the account');
select is(jsonb_array_length(public.support_account(tests.id('jess')) -> 'billing' -> 'free_months'), 4,
  '... with the free months');
select is(pg_temp.billing('jess') -> 'free_months' ->> 'afford_used', '0',
  'Support''s four use none of Jess''s 3');

-- Priya, with no subscription and her trial over: 30 more days of everything.
select tests.as_test();
delete from app.subscriptions where person_id = tests.id('priya');
update app.trials set ends_at = now() - interval '2 days' where person_id = tests.id('priya');
select is(pg_temp.billing('priya') ->> 'access', 'ended', 'Priya''s trial has ended');
select tests.as_person_with_second_step('sue');
select is(public.support_give_free_month(tests.id('priya')) ->> 'how', 'access',
  'Support gives Priya, with no subscription, a free month');
select is(pg_temp.billing('priya') ->> 'access', 'grace', 'She can plan again');
select ok((pg_temp.billing('priya') ->> 'ends_at')::timestamptz between now() + interval '30 days' - interval '1 minute'
  and now() + interval '30 days' + interval '1 minute', 'for 30 days');

-- ---------------------------------------------------------------------------
-- 6. The billing emails (D796).

select tests.as_test();
delete from app.billing_emails;
delete from net.http_request_queue;
delete from app.subscription_payments;
delete from app.subscriptions;
update app.trials set ends_at = now() + interval '60 days';

select is(app.billing_emails_a_day(), 20, '20 billing emails a day at most');
select ok(100 - app.billing_emails_a_day() - app.support_codes_emails_a_day() - app.support_replies_emails_a_day()
    - 6 - app.support_own_emails_a_day() >= 44,
  'With support''s 21 and 15, sign-in codes and the account''s own emails keep at least 44 of Resend''s 100 a day');

-- Priya subscribed in her trial: her first payment, £2.99, is 3 days away.
insert into app.subscriptions (id, person_id, kind, every, status, pence, period_end, trial_end, stripe_at)
values ('sub_priya_3', tests.id('priya'), 'solo', 'month', 'trialing', 299,
  now() + interval '3 days' - interval '1 minute', now() + interval '3 days' - interval '1 minute', 1);
-- Jess pays Couple yearly and has paid before: £34.99, 7 days away.
insert into app.subscriptions (id, person_id, kind, every, status, pence, period_end, stripe_at)
values ('sub_jess_year', tests.id('jess'), 'couple', 'year', 'active', 3499,
  now() + interval '7 days' - interval '1 minute', 1);
insert into app.subscription_payments (subscription, person_id, most_pence)
values ('sub_jess_year', tests.id('jess'), 3499);
-- Sam's trial ends in 3 days, with no subscription. Tom's does too, but
-- Jess's Couple covers him.
update app.trials set ends_at = now() + interval '3 days' - interval '1 minute' where person_id in (tests.id('sam'), tests.id('tom'));
-- Alex's trial ends in 10 days: too soon to say.
update app.trials set ends_at = now() + interval '10 days' where person_id = tests.id('alex');

select is((select array_agg(d.kind || ':' || (select nickname from public.people p where p.id = d.person_id)
    order by d.kind) from app.billing_emails_due() d),
  '{first-payment:Priya,renewal:Jess,trial-ends:Sam}'::text[],
  'Due now: Priya''s first payment, Jess''s yearly renewal, and Sam''s trial; not Tom, covered, or Alex, not yet');
select is(app.send_billing_emails(), 3, 'All three are sent');
select is(app.send_billing_emails(), 0, 'and never twice');

select is(pg_temp.emails_to('priya@example.test') -> 0 ->> 'Subject',
  'Your first PrePenny payment is on ' || app.moment_day_words(now() + interval '3 days' - interval '1 minute'),
  'Priya''s subject says when');
select ok(position('Stripe will take £2.99 for PrePenny Solo on ' in pg_temp.emails_to('priya@example.test') -> 0 ->> 'Text') > 0,
  'Her email says how much, for what, and when');
select ok(position('Cancelling takes two taps, and then nothing is taken.' in pg_temp.emails_to('priya@example.test') -> 0 ->> 'Text') > 0,
  'and how to stop it');
select ok(position('Stripe will take £34.99 for another year of PrePenny Couple on ' in pg_temp.emails_to('yourname.jess@gmail.com') -> 0 ->> 'Text') > 0,
  'Jess''s renewal says how much and when');
select ok(position('That''s about 67p a week.' in pg_temp.emails_to('yourname.jess@gmail.com') -> 0 ->> 'Text') > 0,
  'with the price in weeks: £34.99 a year is about 67p');
select ok(position('subscribe from £1.99 a month, about 46p a week' in pg_temp.emails_to('sam@example.test') -> 0 ->> 'Text') > 0,
  'Sam''s trial email gives the founders'' price while places are left');
select ok(position('nothing is deleted' in pg_temp.emails_to('sam@example.test') -> 0 ->> 'Text') > 0,
  'and says nothing is deleted');
select is((select count(*) from net.http_request_queue q, lateral (select convert_from(q.body, 'utf8')::jsonb) e(b)
    where (b ->> 'Subject') || ' ' || (b ->> 'Text') ~* ('[—–!]|seamless|effortless|empower|unlock|elevate|journey'
        || '|game-changer|revolutionise|supercharge|cutting-edge|leverage|robust|harness|delve|hassle-free'
        || '|stress-free|all-in-one|next-level|smart|simply|take control|financial freedom|peace of mind'
        || '|got you covered|say goodbye|in today''s world|AI-powered|transaction|recurrence|projection|accrual')
      or b ->> 'HTML' ~ '[—–]'), 0::bigint,
  'No long dashes, exclamation marks or banned words in any of them');

-- 30 first payments in 3 days: 20 go today, the rest the next day, all in time.
select tests.as_test();
delete from app.billing_emails;
delete from net.http_request_queue;
delete from app.subscriptions;
delete from app.subscription_payments;
update app.trials set ends_at = now() + interval '60 days';
insert into auth.users (id, email) select tests.id('many-' || n), 'many' || n || '@example.test' from generate_series(1, 30) n;
insert into public.people (id, nickname) select tests.id('many-' || n), 'Many' from generate_series(1, 30) n;
insert into app.subscriptions (id, person_id, kind, every, status, pence, period_end, trial_end, stripe_at)
select 'sub_many_' || n, tests.id('many-' || n), 'solo', 'month', 'trialing', 299,
  now() + interval '6 days', now() + interval '6 days', 1 from generate_series(1, 30) n;
select is(app.send_billing_emails(), 0, 'With 30 first payments in 6 days, none needs to go early yet');
update app.subscriptions set period_end = now() + interval '4 days', trial_end = now() + interval '4 days'
  where id like 'sub_many_%';
select is(app.send_billing_emails(), 10, 'In 4 days: 10 go a day early, so the 20 a day keeps up');
update app.billing_emails set sent_at = sent_at - interval '25 hours';
update app.subscriptions set period_end = now() + interval '3 days', trial_end = now() + interval '3 days'
  where id like 'sub_many_%';
select is(app.send_billing_emails(), 20, 'The next day, 20 go: the day''s most');
select is(app.send_billing_emails(), 0, 'and no more that day');
select is((select count(*) from app.billing_emails where sent_at > now() - interval '24 hours'), 20::bigint,
  'Never more than 20 in 24 hours');

select * from finish();
rollback;
