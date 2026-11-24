-- Step 4m: card limits (questions 17 and 18, D667 to D675).
--
-- Proves: a card's limit follows the card's own privacy, so nobody reads a
-- limit on a card they can't see, by any request; only a credit card or a
-- pay-later card has one, above zero; a pay-later budget is on a card only
-- when everyone who reads the budget can read the card (D291, D673), and
-- the card stays a card while it is; sharing an account or making a card
-- private takes off a link a shared budget could no longer hold, and is
-- never refused for it; leaving takes the link with the card; and the card
-- statement reminder is chosen, claimed once only, stopped by turning it
-- off, quiet hours and hidden amounts, like every other reminder.

begin;
create extension if not exists pgtap with schema extensions;

select plan(59);

select tests.make_jess_and_tom('editor');

-- A refusal's message, as the phone gets it.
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

-- A pay-later budget, £200.00 a month, the bill on the 29th, on a card or none.
create function pg_temp.pay_later(name text, account text, card text) returns void language sql as $$
  insert into public.budgets (id, plan_id, account_id, name, amount, every, leaves, starts_on, bill_day, made_at, card_id)
  values (tests.id(name), tests.id('plan'), tests.id(account), initcap(replace(name, '-', ' ')), 20000, 'month',
    'pay-later', '2026-11-01', 29, '2026-11-01T09:00:00Z', case when card is not null then tests.id(card) end)
$$;
grant execute on function pg_temp.pay_later(text, text, text) to authenticated;

-- A card or loan in the plan, shared unless it's someone's.
create function pg_temp.debt(name text, kind text, card_limit bigint, whose text default null) returns void
language sql as $$
  insert into public.debts (id, plan_id, private_to, belongs_to, name, kind, balance, balance_on, balance_at,
    starting_balance, card_limit)
  values (tests.id(name), tests.id('plan'), case when whose is not null then tests.id(whose) end,
    case when whose is not null then tests.id(whose) end, initcap(replace(name, '-', ' ')), kind, 10000,
    '2026-11-01', '2026-11-01T09:00:00Z', 10000, card_limit)
$$;
grant execute on function pg_temp.debt(text, text, bigint, text) to authenticated;

-- The scheduled job's tick, which only the database knows.
create function pg_temp.tick() returns text language sql security definer as $$
  select tick from app.reminder_server
$$;
grant execute on function pg_temp.tick() to anon, authenticated, service_role;

-- 9am on Thu 12 Nov 2026, London time (GMT): 3 days before a statement on Sun 15 Nov. And 10pm.
create function pg_temp.morning() returns timestamptz language sql as $$ select timestamptz '2026-11-12 09:05:00+00' $$;
create function pg_temp.night() returns timestamptz language sql as $$ select timestamptz '2026-11-12 22:05:00+00' $$;
grant execute on function pg_temp.morning(), pg_temp.night() to service_role;

-- ---------------------------------------------------------------------------
-- 1. The limit follows the card's privacy.

select has_column('public', 'debts', 'card_limit', 'A debt can have a limit');
select has_column('public', 'budgets', 'card_id', 'A budget can say which card it''s on');

select tests.as_person('jess');
select is((select card_limit::bigint from public.debts where id = tests.id('jess-card')), 120000::bigint,
  'Jess reads her private card''s £1,200.00 limit');
select tests.as_person('tom');
select is_empty($$ select 1 from public.debts where id = tests.id('jess-card') $$,
  'Tom can''t read Jess''s private card');
select is_empty($$ select 1 from public.debts where card_limit is not null $$,
  'so he reads no limit at all');
select is_empty($$ select r from jsonb_array_elements(public.plan_changes(tests.id('plan'), 0, 0) -> 'rows') r
    where r::text like '%' || tests.id('jess-card') || '%' or r::text like '%120000%' $$,
  'Bringing the plan down gives him nothing of her card, its limit included');
select is_empty($$ select * from tests.rows_naming(array[tests.id('jess-card')::text]) $$,
  'and no row he can read names it');

-- Only a card has a limit, above zero.
select tests.in_an_edit('jess');
select throws_ok($$ select pg_temp.debt('jess-loan', 'loan', 50000, 'jess') $$, '23514', null,
  'A loan has no limit');
select throws_ok($$ update public.debts set card_limit = 0 where id = tests.id('jess-card') $$, '23514', null,
  'A limit is above zero');
select lives_ok($$ select pg_temp.debt('store-card', 'pay-later', 50000, 'jess') $$,
  'A pay-later card can have one');

-- A shared card: both read its limit.
select lives_ok($$ select pg_temp.debt('joint-card', 'credit-card', 50000) $$, 'Jess adds a shared card');
select tests.as_person('tom');
select is((select card_limit::bigint from public.debts where id = tests.id('joint-card')), 50000::bigint,
  'Tom reads a shared card''s limit');
select tests.in_an_edit('tom');
select lives_ok($$ update public.debts set card_limit = 60000 where id = tests.id('joint-card') $$,
  'and, as he can edit, changes it');

-- ---------------------------------------------------------------------------
-- 2. Which card a pay-later budget is on (D670, D673).
-- Privacy is refused; anything that isn't a card is no card.

select tests.in_an_edit('tom');
select lives_ok($$ select pg_temp.pay_later('groceries', 'joint', 'joint-card') $$,
  'A shared budget on a shared card');
select tests.as_person('jess');
select is((select card_id from public.budgets where id = tests.id('groceries')), tests.id('joint-card'),
  'which Jess reads');

select tests.in_an_edit('jess');
select is(pg_temp.refusal($$ select pg_temp.pay_later('joint-shop', 'joint', 'jess-card') $$), 'link-to-private',
  'A shared budget can''t name Jess''s private card (D291)');
select tests.in_an_edit('tom');
select is(pg_temp.refusal($$ select pg_temp.pay_later('tom-shop', 'tom-current', 'jess-card') $$), 'not-found',
  'Tom can''t put a budget on Jess''s private card: to him it isn''t there');
select tests.in_an_edit('jess');
select lives_ok($$ select pg_temp.pay_later('jess-lunch', 'jess-current', 'jess-card') $$,
  'Jess''s own budget on her own card');
select lives_ok($$ select pg_temp.pay_later('jess-treats', 'jess-current', 'joint-card') $$,
  'and on the shared card');
select lives_ok($$ select pg_temp.debt('joint-loan', 'loan', null) $$, 'A shared loan');
select lives_ok($$ select pg_temp.pay_later('joint-bills', 'joint', 'joint-loan') $$,
  'A budget written as on a loan, as no phone sends one, is saved');
select is((select card_id from public.budgets where id = tests.id('joint-bills')), null::uuid,
  'on no card: a budget is on a card, never a loan (D670)');
select throws_ok($$ insert into public.budgets (id, plan_id, account_id, name, amount, every, leaves, starts_on,
      made_at, card_id)
    values (tests.id('joint-petrol'), tests.id('plan'), tests.id('joint'), 'Petrol', 5000, 'week', 'at-start',
      '2026-11-01', '2026-11-01T09:00:00Z', tests.id('joint-card')) $$, '23514', null,
  'and only a pay-later budget is on one');
select is(pg_temp.refusal($$ update public.debts set kind = 'loan', card_limit = null where id = tests.id('joint-card') $$),
  'not-a-card', 'A card stays a card while a budget is on it');

-- ---------------------------------------------------------------------------
-- 3. A card made private, and an account shared (D673).

-- Tom has budgets of his own on the shared card: groceries, shared, and his
-- own coffee, private to him. Jess has one of her own too, shared: snacks.
select tests.in_an_edit('tom');
select lives_ok($$ select pg_temp.pay_later('tom-coffee', 'tom-current', 'joint-card') $$,
  'Tom''s own budget on the shared card');
select tests.in_an_edit('jess');
select lives_ok($$ select pg_temp.pay_later('jess-snacks', 'joint', 'joint-card') $$,
  'and a shared one of Jess''s');
select tests.as_person('jess');
select is(pg_temp.refusal($$ select public.make_private(tests.id('plan'), 'debt', tests.id('joint-card'),
    tests.id('refused-edit'), '2026-11-07T11:00:00Z') $$), 'partner-budget',
  'While Tom has budgets of his own on it, Jess can''t make the card private, and is told so');
select tests.as_test();
select is((select count(*) from public.edits where id = tests.id('refused-edit')), 0::bigint,
  'and nothing of it is saved');
select tests.in_an_edit('tom');
update public.budgets set card_id = null where id in (tests.id('groceries'), tests.id('tom-coffee'));
select tests.as_person('jess');
select is(public.make_private(tests.id('plan'), 'debt', tests.id('joint-card'), tests.id('private-edit'),
    '2026-11-07T11:00:00Z') ->> 'saved', 'new', 'Once Tom takes them off it, Jess makes the card private');
select tests.as_test();
select is((select card_id from public.budgets where id = tests.id('jess-snacks')), null::uuid,
  'Her own shared budget comes off it, as a shared budget can''t name a private card');
select is((select card_id from public.budgets where id = tests.id('jess-treats')), tests.id('joint-card'),
  'Her own private budget stays on it');
select tests.as_person('tom');
select is_empty($$ select 1 from public.debts where id = tests.id('joint-card') $$,
  'Tom reads nothing of the card or its limit');

-- A card's kind is changed by someone who can't see a budget on it: not
-- refused, so nothing gives that budget away. His budget is then on no card.
select tests.in_an_edit('jess');
select lives_ok($$ select pg_temp.debt('joint-card-3', 'credit-card', 30000) $$, 'A third shared card');
select tests.in_an_edit('tom');
select lives_ok($$ select pg_temp.pay_later('tom-lunch', 'tom-current', 'joint-card-3') $$,
  'with Tom''s own budget on it');
select tests.in_an_edit('jess');
select lives_ok($$ update public.debts set kind = 'loan', card_limit = null where id = tests.id('joint-card-3') $$,
  'Jess, who can''t see it, changes the card to a loan');

-- An account of Jess's own, with her budget on her own card, shared.
select tests.writing_as('jess');
insert into public.accounts (id, plan_id, private_to, name, kind, warning_level, belongs_to)
values (tests.id('jess-spare'), tests.id('plan'), tests.id('jess'), 'Jess spare', 'current', 2000, tests.id('jess'));
select tests.in_an_edit('jess');
select lives_ok($$ select pg_temp.pay_later('jess-fuel', 'jess-spare', 'jess-card') $$,
  'Jess''s budget in another account of hers, on her own card');
select tests.as_person('jess');
select is(public.share_accounts(tests.id('plan'), array[tests.id('jess-spare')], tests.id('share-spare'),
    '2026-11-07T12:00:00Z') ->> 'saved', 'new', 'She shares that account: nothing refuses it');
select tests.as_test();
select is((select (private_to, card_id) from public.budgets where id = tests.id('jess-fuel')),
  (null::uuid, null::uuid), 'The budget is shared now, and off her private card');
select tests.as_person('tom');
select is_empty($$ select * from tests.rows_naming(array[tests.id('jess-card')::text]) $$,
  'Nothing Tom can read names her card');

-- ---------------------------------------------------------------------------
-- 4. Leaving takes the link with the card.

select tests.in_an_edit('jess');
select lives_ok($$ select pg_temp.debt('joint-card-2', 'credit-card', 80000) $$, 'Another shared card');
select tests.in_an_edit('tom');
select lives_ok($$ select pg_temp.pay_later('joint-fuel', 'joint', 'joint-card-2') $$, 'with a shared budget on it');
select tests.as_person('tom');
select is(public.leave_plan(tests.id('plan'), true, tests.id('tom-plan'), tests.id('leave-edit'),
    '2026-11-08T09:00:00Z') ->> 'saved', 'new', 'Tom leaves with a copy');
select tests.as_test();
select is((select b.card_id from public.budgets b where b.plan_id = tests.id('tom-plan') and b.name = 'Joint Fuel'),
  (select d.id from public.debts d where d.plan_id = tests.id('tom-plan') and d.name = 'Joint Card 2'),
  'His copy of the budget is on his copy of the card');
select is((select d.card_limit::bigint from public.debts d where d.plan_id = tests.id('tom-plan') and d.name = 'Joint Card 2'),
  80000::bigint, 'with its limit');
select is((select b.card_id from public.budgets b where b.plan_id = tests.id('tom-plan') and b.name = 'Groceries'),
  null::uuid, 'His copy of groceries is on no card: that card is Jess''s alone');
select is((select card_id from public.budgets where id = tests.id('joint-fuel')), tests.id('joint-card-2'),
  'Jess''s plan keeps its own budget on its card');
select is((select b.card_id from public.budgets b where b.plan_id = tests.id('tom-plan') and b.name = 'Tom Lunch'),
  null::uuid, 'His own budget left on the card that became a loan comes with him, on no card');

-- ---------------------------------------------------------------------------
-- 5. The card statement reminder (D674).

select tests.as_person('jess');
select is(public.choose_reminders(false, false, false, false, false, false, true) ->> 'card', 'true',
  'Jess turns on the card reminder alone');
select is(public.my_reminders() ->> 'payday', 'false', 'and nothing else');
select is(public.choose_reminders(false, false, false, false, false, false) ->> 'card', 'true',
  'A phone from before step 4m, which sends no card choice, keeps it as it is');
select ok(public.add_push_address('https://fcm.googleapis.com/fcm/send/jess', 'B' || repeat('A', 86), repeat('S', 22))
  ->> 'this_phone' is not null, 'Her phone gets reminders with only the card one on');

select tests.as_supabase_admin();
select ok(tests.id('jess')::text in (select p ->> 'person'
    from jsonb_array_elements(public.reminder_work(pg_temp.tick(), pg_temp.morning()) -> 'people') p),
  'At 9am she may be due one');
select is((select p -> 'choices' ->> 'card' from jsonb_array_elements(public.reminder_work(pg_temp.tick(),
    pg_temp.morning()) -> 'people') p where p ->> 'person' = tests.id('jess')::text), 'true',
  'and the function is told her card choice');
select ok(public.reminder_plan(pg_temp.tick(), tests.id('jess'), tests.id('jess-session')) is not null,
  'Her plan is read for it, as her own phone reads it');
select is(public.claim_reminder(pg_temp.tick(), tests.id('jess'), 'card', '2026-11-15', false, pg_temp.morning()) ->> 'sent',
  'true', 'The reminder for the statement on Sun 15 Nov goes to her phone');
select is(public.claim_reminder(pg_temp.tick(), tests.id('jess'), 'card', '2026-11-15', false, pg_temp.morning()) ->> 'why',
  'sent', 'once only');
select is(public.claim_reminder(pg_temp.tick(), tests.id('jess'), 'card', '2026-11-16', false, pg_temp.night()) ->> 'why',
  'quiet', 'Nothing in quiet hours');
select is(public.claim_reminder(pg_temp.tick(), tests.id('jess'), 'card', '2026-11-16', true, pg_temp.morning()) ->> 'why',
  'changed', 'Worked out with amounts hidden while she shows them, it isn''t sent (D561)');
select tests.as_person('jess');
select public.choose_reminders(false, false, false, false, false, false, false);
select tests.as_supabase_admin();
select is(public.claim_reminder(pg_temp.tick(), tests.id('jess'), 'card', '2026-11-17', false, pg_temp.morning()) ->> 'why',
  'changed', 'Turned off, it stops straight away (D563)');

select * from finish();
rollback;
