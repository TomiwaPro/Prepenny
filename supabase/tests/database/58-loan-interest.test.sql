-- Step 5b-5: a loan can have an interest rate (D868).
--
-- Proves: a loan, an overdraft and money owed to a person save with a rate;
-- a pay-later debt still can't; only a credit card has "0% until", a
-- statement day or a minimum (D98); and a card changed to a loan keeps its
-- rate but must lose its statement day.

begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

select tests.make_jess_and_tom('editor');

create function pg_temp.debt(name text, kind text, rate text) returns void
language sql as $$
  insert into public.debts (id, plan_id, name, kind, balance, balance_on, balance_at, starting_balance, interest_rate)
  values (tests.id(name), tests.id('plan'), initcap(replace(name, '-', ' ')), kind, 500000,
    '2026-12-21', '2026-12-21T10:00:00Z', 500000, rate)
$$;
grant execute on function pg_temp.debt(text, text, text) to authenticated;

select tests.in_an_edit('jess');
select lives_ok($$ select pg_temp.debt('car-loan', 'loan', '9.9') $$,
  'A loan saves with its interest rate');
select lives_ok($$ select pg_temp.debt('overdraft', 'overdraft', '39.9') $$, 'and an overdraft');
select lives_ok($$ select pg_temp.debt('mum', 'owed-to-a-person', '2') $$, 'and money owed to a person');
select lives_ok($$ select pg_temp.debt('van-loan', 'loan', null) $$, 'and a loan with none');
select throws_ok($$ select pg_temp.debt('sofa', 'pay-later', '19.9') $$, '23514', null,
  'A pay-later debt has no rate');
select throws_ok($$ update public.debts set statement_day = 10 where id = tests.id('car-loan') $$,
  '23514', null, 'A loan has no statement day');
select throws_ok($$ update public.debts set zero_interest_until = '2027-06-30' where id = tests.id('car-loan') $$,
  '23514', null, 'nor "0% until"');
select throws_ok($$ update public.debts set minimum_rule = '{"kind":"typed","amount":500}' where id = tests.id('car-loan') $$,
  '23514', null, 'nor a minimum');
insert into public.debts (id, plan_id, name, kind, balance, balance_on, balance_at, starting_balance,
  interest_rate, statement_day)
values (tests.id('card'), tests.id('plan'), 'Card', 'credit-card', 40000, '2026-12-21',
  '2026-12-21T10:00:00Z', 40000, '24.9', 10);
select lives_ok($$ update public.debts set kind = 'loan', statement_day = null where id = tests.id('card') $$,
  'A card changed to a loan keeps its rate, once its statement day is cleared, as the app does');

select * from finish();
rollback;
