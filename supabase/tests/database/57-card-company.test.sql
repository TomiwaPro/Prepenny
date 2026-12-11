-- Step 5b-4: three kinds of debt (D856). A credit card can say its company,
-- as a Klarna Card is one, so it sits in Klarna's group.
--
-- Proves: a credit card saves with a company, by the same rules as a
-- pay-later debt's (D847); a loan, an overdraft and money owed to a person
-- still have none; and a card changed to a loan must lose its company.

begin;
create extension if not exists pgtap with schema extensions;

select plan(7);

select tests.make_jess_and_tom('editor');

create function pg_temp.debt(name text, kind text, company text) returns void
language sql as $$
  insert into public.debts (id, plan_id, name, kind, balance, balance_on, balance_at, starting_balance, company)
  values (tests.id(name), tests.id('plan'), initcap(replace(name, '-', ' ')), kind, 12000,
    '2026-12-11', '2026-12-11T10:00:00Z', 12000, company)
$$;
grant execute on function pg_temp.debt(text, text, text) to authenticated;

select tests.in_an_edit('jess');
select lives_ok($$ select pg_temp.debt('klarna-card', 'credit-card', 'Klarna') $$,
  'A credit card from Klarna saves with its company');
select lives_ok($$ select pg_temp.debt('bank-card', 'credit-card', null) $$, 'and a bank''s card with none');
select throws_ok($$ select pg_temp.debt('other-card', 'credit-card', ' Klarna') $$, '23514', null,
  'A card''s company has no spaces at either end, as a pay-later debt''s');
select throws_ok($$ select pg_temp.debt('car-loan', 'loan', 'Klarna') $$, '23514', null,
  'A loan has no company');
select throws_ok($$ select pg_temp.debt('overdraft', 'overdraft', 'Klarna') $$, '23514', null,
  'nor an overdraft');
select throws_ok($$ select pg_temp.debt('mum', 'owed-to-a-person', 'Klarna') $$, '23514', null,
  'nor money owed to a person');
select throws_ok($$ update public.debts set kind = 'loan' where id = tests.id('klarna-card') $$, '23514', null,
  'A card changed to a loan loses its company first, as the app clears it');

select * from finish();
rollback;
