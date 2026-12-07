-- Step 5b-3: a pay-later debt's company (D847).
--
-- Proves: a pay-later debt can say its company, and only a pay-later debt;
-- it's 1 to 40 characters with no spaces at either end; it follows the
-- debt's own privacy, so nobody reads the company of a debt they can't
-- see, by any request; and a debt saved before step 5b-3 has none and
-- keeps saving.

begin;
create extension if not exists pgtap with schema extensions;

select plan(12);

select tests.make_jess_and_tom('editor');

-- A pay-later purchase, shared unless it's someone's.
create function pg_temp.purchase(name text, company text, whose text default null) returns void
language sql as $$
  insert into public.debts (id, plan_id, private_to, belongs_to, name, kind, balance, balance_on, balance_at,
    starting_balance, company)
  values (tests.id(name), tests.id('plan'), case when whose is not null then tests.id(whose) end,
    case when whose is not null then tests.id(whose) end, initcap(replace(name, '-', ' ')), 'pay-later', 23900,
    '2026-12-07', '2026-12-07T10:00:00Z', 23900, company)
$$;
grant execute on function pg_temp.purchase(text, text, text) to authenticated;

select has_column('public', 'debts', 'company', 'A debt can say its company');

-- Only a pay-later debt has one, 1 to 40 characters, with no spaces at either end.
select tests.in_an_edit('jess');
select lives_ok($$ select pg_temp.purchase('jess-boots', 'Klarna', 'jess') $$,
  'Jess adds a private purchase from Klarna');
select lives_ok($$ select pg_temp.purchase('joint-sofa', 'PayPal') $$, 'and a shared one from PayPal');
select lives_ok($$ select pg_temp.purchase('joint-lamp', null) $$,
  'A pay-later debt with no company, as every one made before step 5b-3, still saves');
select throws_ok($$ select pg_temp.purchase('joint-rug', '') $$, '23514', null, 'A company isn''t empty');
select throws_ok($$ select pg_temp.purchase('joint-rug', ' Klarna') $$, '23514', null,
  'and has no spaces at either end');
select throws_ok($$ select pg_temp.purchase('joint-rug', repeat('x', 41)) $$, '23514', null,
  'and is 40 characters at most');
select lives_ok($$ select pg_temp.purchase('joint-rug', repeat('x', 40)) $$, '40 is fine');
select throws_ok($$ update public.debts set kind = 'loan' where id = tests.id('joint-sofa') $$, '23514', null,
  'A loan has no company: it goes with the kind, as the engine clears it');

-- It follows the debt's privacy.
select tests.as_person('tom');
select is((select company from public.debts where id = tests.id('joint-sofa')), 'PayPal',
  'Tom reads the shared purchase''s company');
select is_empty($$ select 1 from public.debts where company = 'Klarna' $$,
  'but no company of Jess''s private purchase');
select is_empty($$ select r from jsonb_array_elements(public.plan_changes(tests.id('plan'), 0, 0) -> 'rows') r
    where r::text like '%' || tests.id('jess-boots') || '%' or r::text like '%Klarna%' $$,
  'Bringing the plan down gives him nothing of it, its company included');

select * from finish();
rollback;
