-- Step 5b: subscriptions in test mode (brief 4.17, brief 8.7 tests 7 and 8,
-- D760 to D772).
--
-- Proves: everyone new has a 30-day trial; the prices are settings anyone
-- can read, without Stripe's ids; when a trial ends nothing is deleted, and
-- ticks, balance updates and spends still save while every other change,
-- an invite and importing a backup are refused with "subscribe", unless the
-- change was made before the trial ended; a message from Stripe changes a
-- subscription only from the billing function, never from live mode, and the
-- same message twice changes nothing the second time; an older message
-- arriving late never replaces a newer one; a subscription keeps only what
-- it needs, and nothing about a card; a Couple subscription covers everyone
-- in the payer's plan, and whoever it stops covering when someone leaves
-- keeps it until the end of what's paid for; and deleting an account leaves
-- only its Stripe customer's id, to be forgotten in Stripe.

begin;
create extension if not exists pgtap with schema extensions;

select plan(81);

select tests.make_jess_and_tom('editor');

create function pg_temp.refusal(statement text) returns text language plpgsql as $$
declare
  code text;
begin
  execute statement;
  return 'no refusal';
exception when others then
  get stacked diagnostics code = message_text;
  return code;
end;
$$;
grant execute on function pg_temp.refusal(text) to anon, authenticated, service_role;

-- A change through save_edit as the person acting now, made at `made_at`.
create function pg_temp.save(edit text, made_at text, kind text, writes jsonb) returns jsonb language sql as $$
  select public.save_edit(tests.id('plan'), tests.id(edit), made_at, kind, writes)
$$;
grant execute on function pg_temp.save(text, text, text, jsonb) to authenticated;

create function pg_temp.now_text() returns text language sql as $$ select app.utc_exact(now()) $$;
grant execute on function pg_temp.now_text() to authenticated;
create function pg_temp.days_ago(days int) returns text language sql as $$
  select app.utc_exact(now() - make_interval(days => days))
$$;
grant execute on function pg_temp.days_ago(int) to authenticated;

-- A new current account, as a phone sends one.
create function pg_temp.account(name text, person text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('table', 'accounts', 'id', tests.id(name), 'version', null,
    'row', jsonb_build_object('name', 'Current', 'kind', 'current', 'warning_level', 2000,
      'belongs_to', tests.id(person))))
$$;
grant execute on function pg_temp.account(text, text) to authenticated;

-- A message from Stripe about a subscription, as Stripe sends it.
create function pg_temp.event(id text, kind text, created bigint, sub jsonb, live boolean default false)
returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'object', 'event', 'type', kind, 'created', created, 'livemode', live,
    'data', jsonb_build_object('object', sub))
$$;
grant execute on function pg_temp.event(text, text, bigint, jsonb, boolean) to service_role;

-- 9am UTC on the 1st of next month: the end of a month that's been paid for
-- and isn't over yet, whatever day this runs (D905).
create function pg_temp.next_first() returns timestamptz language sql as $$
  select (date_trunc('month', now() at time zone 'utc') + interval '1 month 9 hours') at time zone 'utc'
$$;
grant execute on function pg_temp.next_first() to service_role;

-- A subscription as Stripe describes it: its price, its state, and its
-- month, paid on the 1st: from 1 Dec 2026 9am UTC to 1 Jan 2027, unless the
-- test needs one that isn't over yet and gives its end.
create function pg_temp.sub(id text, customer text, price text, lookup text, pence bigint, status text,
  cancel boolean default false, period_end timestamptz default '2027-01-01T09:00:00Z')
returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'object', 'subscription', 'customer', customer, 'status', status,
    'cancel_at_period_end', cancel, 'cancel_at', null, 'ended_at', null, 'trial_end', null, 'livemode', false,
    'billing_cycle_anchor', 1796115600,
    'default_payment_method', 'pm_card_should_never_be_kept',
    'items', jsonb_build_object('data', jsonb_build_array(jsonb_build_object(
      'current_period_start',
        extract(epoch from (period_end at time zone 'utc' - interval '1 month') at time zone 'utc')::bigint,
      'current_period_end', extract(epoch from period_end)::bigint,
      'price', jsonb_build_object('id', price, 'lookup_key', lookup, 'unit_amount', pence, 'currency', 'gbp',
        'recurring', jsonb_build_object('interval', 'month'))))))
$$;
grant execute on function pg_temp.sub(text, text, text, text, bigint, text, boolean, timestamptz) to service_role;

create function pg_temp.billing(name text) returns jsonb language sql security definer as $$
  select app.billing_json(tests.id(name))
$$;
grant execute on function pg_temp.billing(text) to authenticated, service_role;

create function pg_temp.trial_ended(name text) returns void language sql as $$
  update app.trials set ends_at = now() - interval '1 day' where person_id = tests.id(name)
$$;

-- A new rent for Jess's plan, and a tick, a balance update and a spend.
-- A one-off new amount for the rent, each on a month of its own.
create function pg_temp.rent_change(amount bigint, month int default 1) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('table', 'payment_changes', 'id', tests.id('rent-change-new-' || amount),
    'version', null, 'row', jsonb_build_object('series_id', tests.id('rent'),
    'original_date', make_date(2027, month, 1)::text, 'payment_number', month + 1, 'amount', amount)))
$$;
create function pg_temp.tick(name text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('table', 'ticks', 'id', tests.id(name), 'version', null,
    'row', jsonb_build_object('series_id', tests.id('rent'), 'original_date', '2026-12-01', 'payment_number', 1,
    'paid_on', '2026-12-01', 'ticked_at', '2026-12-01T09:00:00Z')))
$$;
create function pg_temp.balance(name text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('table', 'balance_updates', 'id', tests.id(name), 'version', null,
    'row', jsonb_build_object('account_id', tests.id('joint'), 'balance', 60000, 'checked_on', '2026-12-01',
    'checked_at', '2026-12-01T09:05:00Z')))
$$;
create function pg_temp.spend(name text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('table', 'spends', 'id', tests.id(name), 'version', null,
    'row', jsonb_build_object('budget_id', tests.id('joint-food'), 'amount', 450, 'spent_on', '2026-12-01',
    'recorded_at', '2026-12-01T10:00:00Z')))
$$;
grant execute on function pg_temp.rent_change(bigint, int), pg_temp.tick(text), pg_temp.balance(text),
  pg_temp.spend(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 1. The trial and the prices.

select ok((select t.ends_at between now() + interval '29 days 23 hours' and now() + interval '30 days 1 hour'
    from app.trials t where t.person_id = tests.id('jess')),
  'Someone new has a free trial of 30 days');
select is(pg_temp.billing('jess') ->> 'access', 'trial', 'Jess''s phone hears she''s in her trial');

-- The local Supabase has made-up prices of its own (seed.sql): none, as on
-- the real project before the Database workflow sets them.
delete from app.prices;
select tests.as_nobody();
select is(public.prices(), '[]'::jsonb, 'With no prices set, there are none to show, and nothing breaks');
select tests.as_test();
-- Step 5c adds the founders' two prices, and their portal's settings (D818).
select is(app.set_prices('[{"kind":"solo","every":"month","pence":299,"price":"price_solo_month"},
  {"kind":"solo","every":"year","pence":2499,"price":"price_solo_year"},
  {"kind":"couple","every":"month","pence":449,"price":"price_couple_month"},
  {"kind":"couple","every":"year","pence":3499,"price":"price_couple_year"},
  {"kind":"founders","every":"month","pence":199,"price":"price_founders_month"},
  {"kind":"founders","every":"year","pence":1499,"price":"price_founders_year"}]'::jsonb, 'bpc_test_portal',
  'bpc_test_founders_portal'),
  'set', 'The Database workflow sets the six prices and both portals'' settings');
select is(pg_temp.refusal($$ select app.set_prices('[{"kind":"solo","every":"month","pence":299,"price":"price_a"}]'::jsonb, null, null) $$),
  'bad-prices', 'All six prices are set together, never one alone');
select tests.as_nobody();
select is(public.prices(), '[{"kind":"solo","every":"month","pence":299},{"kind":"solo","every":"year","pence":2499},
  {"kind":"founders","every":"month","pence":199},{"kind":"founders","every":"year","pence":1499},
  {"kind":"couple","every":"month","pence":449},{"kind":"couple","every":"year","pence":3499}]'::jsonb,
  'Anyone, signed in or not, reads the prices, without Stripe''s ids');
select is(pg_temp.refusal($$ select public.billing_facts() $$), 'permission denied for function billing_facts',
  'Someone who isn''t signed in can''t ask for anyone''s billing facts');

select tests.as_person('jess');
select is(public.billing_facts() ->> 'email', 'jess@example.test', 'Jess''s billing facts have her sign-in email');
select is(public.billing_facts() -> 'prices' -> 0 ->> 'price', 'price_solo_month',
  'The billing function, asking as Jess, reads the prices with Stripe''s ids');
select is(pg_temp.refusal($$ select public.billing_keys() $$), 'permission denied for function billing_keys',
  'Jess can''t read Stripe''s keys');
select is(pg_temp.refusal($$ select public.stripe_event(pg_temp.event('evt_jess', 'customer.subscription.created', 1, '{}'::jsonb)) $$),
  'permission denied for function stripe_event', 'Jess can''t send a message as if it were from Stripe');

-- ---------------------------------------------------------------------------
-- 2. Stripe's test keys, kept in the Vault.

select tests.as_test();
select is(pg_temp.refusal($$ select app.use_stripe('sk_live_51abcdefghijklmnop', 'whsec_abcdefghijklmnop') $$),
  'not-a-test-key', 'A live key is refused, so nothing can take real money');
select is(app.use_stripe('sk_test_51abcdefghijklmnop', 'whsec_abcdefghijklmnop'), 'set',
  'A test key and the webhook''s secret go into the Vault');
select tests.as_supabase_admin();
select is(public.billing_keys() ->> 'secret_key', 'sk_test_51abcdefghijklmnop',
  'The billing function, with Supabase''s own secret key, reads the test key');

-- ---------------------------------------------------------------------------
-- 3. Brief 8.7 test 7: a trial ends without paying.

select tests.as_test();
select pg_temp.trial_ended('jess');
create temp table counts_before as
  select t, tests.readable(t) as n from unnest(tests.record_tables()) t;
grant select on counts_before to authenticated;
select is(pg_temp.billing('jess') ->> 'access', 'ended', 'Jess''s trial has ended');

select tests.as_person('jess');
select tests.through_the_data_api();
select is(pg_temp.refusal($$ select pg_temp.save('rent-560', pg_temp.now_text(), 'just-this-one', pg_temp.rent_change(56000)) $$),
  'subscribe', 'Changing a payment is refused with "subscribe"');
select is(pg_temp.save('tick-after', pg_temp.now_text(), 'tick', pg_temp.tick('tick-after')) ->> 'saved', 'new',
  'Ticking a payment still saves');
select is(pg_temp.save('balance-after', pg_temp.now_text(), 'update-balance', pg_temp.balance('balance-after')) ->> 'saved', 'new',
  'Updating the balance still saves');
select is(pg_temp.save('spend-after', pg_temp.now_text(), 'spend', pg_temp.spend('spend-after')) ->> 'saved', 'new',
  'Recording what was spent still saves');
select is(pg_temp.refusal($$ select pg_temp.save('remove-rent', pg_temp.now_text(), 'remove-this-and-later',
    jsonb_build_array(jsonb_build_object('table', 'series', 'id', tests.id('rent'),
      'version', (select version from public.series where id = tests.id('rent')), 'row', null))) $$),
  'subscribe', 'Removing a payment is refused with "subscribe"');
select is(pg_temp.refusal($$ select pg_temp.save('undo-tick-and-rent', pg_temp.now_text(), 'undo',
    pg_temp.rent_change(57000) || pg_temp.tick('another-tick')) $$),
  'subscribe', 'A change with a tick and a new amount together is refused whole, so nothing of it saves');
select is((select count(*) from public.ticks where id = tests.id('another-tick'))::int, 0,
  '... and its tick wasn''t saved either');

-- A change made with no signal before the trial ended, and sent after,
-- counts from when it was made: but only one made in the last 7 days, and
-- never before the account existed (D778). A phone says when its change was
-- made, so an older time would otherwise keep anyone planning for good.
select tests.as_test();
update public.people set created_at = now() - interval '40 days' where id = tests.id('jess');
select tests.as_person('jess');
select tests.through_the_data_api();
select is(pg_temp.save('made-before', pg_temp.days_ago(2), 'just-this-one', pg_temp.rent_change(55500, 2)) ->> 'saved', 'new',
  'A change made 2 days ago, before the trial ended, with no signal, and sent after, still saves');
select is(pg_temp.refusal($$ select pg_temp.save('made-8-days', pg_temp.days_ago(8), 'just-this-one', pg_temp.rent_change(55600, 7)) $$),
  'subscribe', '... but one said to be made 8 days ago is refused with "subscribe"');
select tests.as_test();
update public.people set created_at = now() - interval '3 days' where id = tests.id('jess');
select tests.as_person('jess');
select tests.through_the_data_api();
select is(pg_temp.refusal($$ select pg_temp.save('made-before-account', pg_temp.days_ago(5), 'just-this-one', pg_temp.rent_change(55700, 8)) $$),
  'subscribe', '... and so is one said to be made before the account existed');
select tests.as_test();
update public.people set created_at = now() - interval '40 days' where id = tests.id('jess');
select ok(app.never_needs_subscription('leave')
    and app.never_needs_subscription('make-private') and app.never_needs_subscription('change-role')
    and not app.never_needs_subscription('first-copy')
    and not app.never_needs_subscription('just-this-one') and not app.never_needs_subscription('undo'),
  'Leaving, making something private and changing what a partner can do never need a subscription');
select tests.as_person('jess');
select tests.through_the_data_api();
select is(pg_temp.refusal($$ select public.replace_plan(tests.id('plan'), gen_random_uuid(), 'england-and-wales') $$),
  'subscribe', 'Importing a backup is refused with "subscribe"');
select tests.as_test();
select is((select count(*) from counts_before b where tests.readable(b.t) < b.n)::int, 0,
  'Nothing in the plan was deleted when the trial ended');

-- Tom is still in his trial, so his changes to the same plan save.
select tests.as_person('tom');
select tests.through_the_data_api();
select is(pg_temp.save('tom-rent', pg_temp.now_text(), 'just-this-one', pg_temp.rent_change(56500, 3)) ->> 'saved', 'new',
  'Tom, still in his trial, can change the shared rent');

-- Alex, alone in a plan of his own with his trial over, can't invite anyone.
select tests.as_test();
select pg_temp.trial_ended('alex');
select tests.as_person('alex');
select tests.through_the_data_api();
select public.start_plan(tests.id('alex-plan'), 'england-and-wales');
select is(pg_temp.refusal($$ select public.make_invite(tests.id('alex-plan'), 'editor', 'Sam', null) $$),
  'subscribe', 'Sharing the plan is refused with "subscribe"');

-- A plan's first copy only moves what's on the phone into the account, so
-- it saves after the trial, but only into a plan started in the last 7 days
-- (D778): a phone can name any change a first copy.
select is(public.save_edit(tests.id('alex-plan'), tests.id('alex-first'), pg_temp.now_text(), 'first-copy',
    pg_temp.account('alex-current', 'alex')) ->> 'saved', 'new',
  'A first copy into a plan just started saves, with the trial over');
-- The plan's start, kept fixed by its own trigger, moved back here only.
select tests.as_test();
alter table public.plans disable trigger before_write;
update public.plans set created_at = now() - interval '8 days' where id = tests.id('alex-plan');
alter table public.plans enable trigger before_write;
select tests.as_person('alex');
select tests.through_the_data_api();
select is(pg_temp.refusal($$ select public.save_edit(tests.id('alex-plan'), tests.id('alex-again'), pg_temp.now_text(),
    'first-copy', pg_temp.account('alex-savings', 'alex')) $$),
  'subscribe', '... but a change named a first copy, into a plan started 8 days ago, is refused with "subscribe"');

-- Bringing a phone's plan into a shared plan adds to that plan, so it needs
-- a subscription like any other change (D778).
select tests.as_test();
select pg_temp.trial_ended('tom');
select tests.as_person('tom');
select tests.through_the_data_api();
select is(pg_temp.refusal($$ select public.bring_phone_part(tests.id('plan'), tests.id('tom-phone-plan'),
    (select p.nation from public.plans p where p.id = tests.id('plan')), 'england-and-wales', true,
    tests.id('tom-bring'), pg_temp.now_text(), pg_temp.account('tom-phone-current', 'tom')) $$),
  'subscribe', 'Bringing a phone''s plan into the shared plan, with the trial over, is refused with "subscribe"');
select tests.as_test();
update app.trials set ends_at = now() + interval '30 days' where person_id = tests.id('tom');

-- ---------------------------------------------------------------------------
-- 4. Brief 8.7 test 8: messages from Stripe.

select tests.as_supabase_admin();
select is(public.billing_customer(tests.id('jess'), 'cus_jess') ->> 'customer', 'cus_jess',
  'The billing function notes Jess''s Stripe customer');
select is(public.billing_customer(tests.id('jess'), 'cus_jess_again') ->> 'customer', 'cus_jess',
  'A second customer made at the same moment doesn''t replace the first');
select is(pg_temp.refusal($$ select public.stripe_event(pg_temp.event('evt_live', 'customer.subscription.created',
    1796115600, pg_temp.sub('sub_jess', 'cus_jess', 'price_solo_month', 'prepenny_solo_month', 299, 'active'), true)) $$),
  'live-mode', 'A message from live mode is refused: nothing here comes from real money');
select is(public.stripe_event(pg_temp.event('evt_created', 'customer.subscription.created', 1796115600,
    pg_temp.sub('sub_jess', 'cus_jess', 'price_solo_month', 'prepenny_solo_month', 299, 'active'))) ->> 'result',
  'saved', 'Stripe says Jess subscribed to Solo');
select is(pg_temp.billing('jess') ->> 'access', 'own', 'Jess can plan again');
select is(pg_temp.billing('jess') -> 'own' ->> 'kind', 'solo', '... with Solo');
select is((pg_temp.billing('jess') -> 'own' ->> 'charge_day')::int, 1, '... paid on the 1st of each month');
select is(pg_temp.billing('jess') -> 'own' ->> 'period_end', '2027-01-01T09:00:00.000000Z',
  '... and her next payment is on Fri 1 Jan 2027');

select tests.as_test();
create temp table saved_once as select * from app.subscriptions where id = 'sub_jess';
select tests.as_supabase_admin();
select is(public.stripe_event(pg_temp.event('evt_created', 'customer.subscription.created', 1796115600,
    pg_temp.sub('sub_jess', 'cus_jess', 'price_solo_month', 'prepenny_solo_month', 299, 'active'))) ->> 'result',
  'already', 'The same message from Stripe again is noted as already done');
select tests.as_test();
select ok((select s.updated_at = o.updated_at and s.status = o.status from app.subscriptions s, saved_once o
    where s.id = 'sub_jess'), '... and changes nothing the second time');
select tests.as_supabase_admin();
select is(public.stripe_event(pg_temp.event('evt_created', 'customer.subscription.created', 1796115600,
    pg_temp.sub('sub_jess', 'cus_jess', 'price_solo_month', 'prepenny_solo_month', 299, 'canceled'))) ->> 'result',
  'already', 'Even with something different in it, a message with the same id changes nothing');
select tests.as_test();
select is((select status from app.subscriptions where id = 'sub_jess'), 'active', '... Jess''s subscription is still going');
select tests.as_supabase_admin();

select is(public.stripe_event(pg_temp.event('evt_cancel', 'customer.subscription.updated', 1796200000,
    pg_temp.sub('sub_jess', 'cus_jess', 'price_solo_month', 'prepenny_solo_month', 299, 'active', true))) ->> 'result',
  'saved', 'Stripe says Jess cancelled');
select is(pg_temp.billing('jess') -> 'own' ->> 'ends_at', '2027-01-01T09:00:00.000000Z',
  'Her subscription stops at the end of what she''s paid for');
select is(pg_temp.billing('jess') ->> 'access', 'own', '... and until then everything still works');
select is(public.stripe_event(pg_temp.event('evt_older', 'customer.subscription.updated', 1796150000,
    pg_temp.sub('sub_jess', 'cus_jess', 'price_solo_month', 'prepenny_solo_month', 299, 'active', false))) ->> 'result',
  'older', 'An older message arriving late never replaces a newer one');
select is(public.stripe_event(pg_temp.event('evt_same_second', 'customer.subscription.created', 1796200000,
    pg_temp.sub('sub_jess', 'cus_jess', 'price_solo_month', 'prepenny_solo_month', 299, 'incomplete'))) ->> 'result',
  'older', 'A subscription''s first message, in the same second as a later one, doesn''t replace it');
select is(public.stripe_event(pg_temp.event('evt_not_ours', 'customer.subscription.created', 1796200000,
    pg_temp.sub('sub_other', 'cus_someone_else', 'price_solo_month', 'prepenny_solo_month', 299, 'active'))) ->> 'result',
  'not-ours', 'A customer PrePenny doesn''t know is noted and left alone');
-- invoice.paid is read from step 5c on (D822), so another kind stands in here.
select is(public.stripe_event(pg_temp.event('evt_invoice', 'customer.updated', 1796200001, '{}'::jsonb)) ->> 'result',
  'not-needed', 'Other messages are noted and change nothing');

select tests.as_test();
select set_eq($$ select column_name::text from information_schema.columns
    where table_schema = 'app' and table_name = 'subscriptions' $$,
  array['id', 'person_id', 'kind', 'every', 'status', 'pence', 'stripe_price', 'period_start', 'period_end',
    'ends_at', 'ended_at', 'trial_end', 'charge_day', 'extra_pence', 'extra_on', 'stripe_at', 'updated_at'],
  'A subscription keeps only what it needs: nothing about a card, an address or a name');
select set_eq($$ select column_name::text from information_schema.columns
    where table_schema = 'app' and table_name = 'stripe_events' $$,
  array['id', 'type', 'result', 'received_at'], 'A message from Stripe is kept as its id and type only');
select is_empty($$ select 1 from app.subscriptions where row_to_json(subscriptions)::text like '%pm_card%' $$,
  'Nothing of the card Stripe mentioned was kept');

-- Stripe's last word on Jess's Solo: it ended.
select tests.as_supabase_admin();
select is(public.stripe_event(pg_temp.event('evt_deleted', 'customer.subscription.deleted', 1798794100,
    pg_temp.sub('sub_jess', 'cus_jess', 'price_solo_month', 'prepenny_solo_month', 299, 'canceled', true)
    || '{"ended_at": 1798794100}'::jsonb)) ->> 'result', 'saved', 'Stripe says Jess''s subscription ended');
select is(pg_temp.billing('jess') ->> 'access', 'ended', 'Jess is asked to subscribe again');

-- A payment that didn't go through: Stripe tries again, and Jess keeps everything meanwhile.
select is(public.stripe_event(pg_temp.event('evt_past_due', 'customer.subscription.created', 1798800000,
    pg_temp.sub('sub_jess_2', 'cus_jess', 'price_solo_month', 'prepenny_solo_month', 299, 'past_due'))) ->> 'result',
  'saved', 'Stripe says a payment didn''t go through and it will try again');
select is(pg_temp.billing('jess') ->> 'access', 'own', 'Jess keeps everything while Stripe tries again');

-- A price that changes: Jess stays on her old price, whose lookup key has
-- moved to the new one, and her subscription is still Solo, monthly (D763).
select tests.as_test();
select app.set_prices('[{"kind":"solo","every":"month","pence":349,"price":"price_solo_month_new"},
  {"kind":"solo","every":"year","pence":2499,"price":"price_solo_year"},
  {"kind":"couple","every":"month","pence":449,"price":"price_couple_month"},
  {"kind":"couple","every":"year","pence":3499,"price":"price_couple_year"},
  {"kind":"founders","every":"month","pence":199,"price":"price_founders_month"},
  {"kind":"founders","every":"year","pence":1499,"price":"price_founders_year"}]'::jsonb, 'bpc_test_portal',
  'bpc_test_founders_portal');
select tests.as_supabase_admin();
select is(public.stripe_event(pg_temp.event('evt_renewed', 'customer.subscription.updated', 1798800050,
    pg_temp.sub('sub_jess_2', 'cus_jess', 'price_solo_month', null, 299, 'active'))) ->> 'result', 'saved',
  'Stripe renews Jess''s subscription on her old price, which has no lookup key any more');
select is(pg_temp.billing('jess') -> 'own' ->> 'kind', 'solo', '... and it''s still Solo');
select is(pg_temp.billing('jess') -> 'own' ->> 'every', 'month', '... paid every month');
select is(public.stripe_event(pg_temp.event('evt_unknown_price', 'customer.subscription.updated', 1798800060,
    pg_temp.sub('sub_jess_2', 'cus_jess', 'price_never_seen', null, 299, 'active'))) ->> 'result', 'saved',
  'A price PrePenny never knew...');
select is(pg_temp.billing('jess') -> 'own' ->> 'kind', 'solo', '... keeps the kind saved before, rather than losing it');

-- What a new day adds is noted even when Stripe's message about the move
-- arrived first, so the billing function's own answer is the older one.
select is(public.billing_subscription(pg_temp.sub('sub_jess_2', 'cus_jess', 'price_solo_month', null, 299, 'active'),
    1798800000, 167) ->> 'result', 'older', 'The billing function''s answer is older than Stripe''s message');
select is((pg_temp.billing('jess') -> 'own' ->> 'extra_pence')::int, 167,
  '... and what the new day adds is noted all the same');

-- Only a subscription that ended counts towards a change made before it
-- ended: one Stripe gave up on gave nothing to plan with.
select tests.as_test();
update app.subscriptions set ended_at = now() - interval '2 days' where id = 'sub_jess';
update app.subscriptions set status = 'unpaid', period_end = now() + interval '1 month',
  ended_at = null, ends_at = null where id = 'sub_jess_2';
select ok(not app.may_plan(tests.id('jess'), now() - interval '1 minute'),
  'Once Stripe stops trying, a change made then is refused, however far its period reached');
update app.subscriptions set status = 'past_due' where id = 'sub_jess_2';
select tests.as_supabase_admin();

-- ---------------------------------------------------------------------------
-- 5. Couple: one payment for a shared plan (D766).

select tests.as_test();
select pg_temp.trial_ended('tom');
select is(pg_temp.billing('tom') ->> 'access', 'ended', 'Tom''s trial has ended too, and Jess''s Solo covers only her');
select tests.as_supabase_admin();
select public.stripe_event(pg_temp.event('evt_couple', 'customer.subscription.updated', 1798800100,
  pg_temp.sub('sub_jess_2', 'cus_jess', 'price_couple_month', 'prepenny_couple_month', 449, 'active',
    period_end => pg_temp.next_first())));
select is(pg_temp.billing('tom') ->> 'access', 'partner', 'Jess changes to Couple: it covers Tom too');
select is(pg_temp.billing('tom') ->> 'payer', tests.id('jess')::text, '... and Tom''s phone knows Jess pays');
select tests.as_person('tom');
select tests.through_the_data_api();
select is(pg_temp.save('tom-couple', pg_temp.now_text(), 'just-this-one', pg_temp.rent_change(57500, 4)) ->> 'saved', 'new',
  'Tom can change the shared plan, covered by Jess''s Couple subscription');

-- Jess, who pays, leaves the plan: Tom keeps it until the end of what she's paid for.
select tests.as_test();
update public.plan_members set left_at = now() where plan_id = tests.id('plan') and person_id = tests.id('jess');
select is(pg_temp.billing('tom') ->> 'access', 'grace', 'Jess leaves: Tom keeps everything for now');
select is(pg_temp.billing('tom') ->> 'ends_at',
  to_char(pg_temp.next_first() at time zone 'utc', 'YYYY-MM-DD"T09:00:00.000000Z"'),
  '... until the end of what Jess has paid for');
select is(pg_temp.billing('jess') ->> 'access', 'own', 'Jess keeps her subscription');

-- ---------------------------------------------------------------------------
-- 6. Deleting an account forgets its Stripe customer (D769).

select tests.as_test();
select app.delete_person(tests.id('jess'));
select is((select count(*) from app.billing_jobs where job = 'forget-customer' and customer = 'cus_jess')::int, 1,
  'Deleting Jess''s account leaves a job to forget her Stripe customer, which ends her subscription in Stripe');
select is_empty($$ select 1 from app.subscriptions where person_id = tests.id('jess')
    union all select 1 from app.billing_customers where person_id = tests.id('jess')
    union all select 1 from app.trials where person_id = tests.id('jess') $$,
  'Nothing else of Jess''s billing is kept');
select is_empty($$ select 1 from app.billing_jobs where row_to_json(billing_jobs)::text like '%' || tests.id('jess') || '%' $$,
  'The job names her Stripe customer only, never her');
create function pg_temp.tick() returns text language sql security definer as $$
  select tick from app.billing_settings where one
$$;
grant execute on function pg_temp.tick() to service_role;
select tests.as_supabase_admin();
select is(pg_temp.refusal($$ select public.billing_jobs('0000000000000000000000000000000000000000000000000000000000000000') $$),
  'not-allowed', 'Without the database''s own tick, nobody can start the billing function''s work');
select is(public.billing_jobs(pg_temp.tick()) -> 0 ->> 'customer', 'cus_jess', 'The billing function is given the job');
select is(public.billing_job_done((public.billing_jobs(pg_temp.tick()) -> 0 ->> 'id')::bigint, true) ->> 'done', 'true',
  'Once Stripe has forgotten the customer, the job goes');
select is(public.billing_jobs(pg_temp.tick()), '[]'::jsonb, '... and nothing is left of it');

select * from finish();
rollback;
