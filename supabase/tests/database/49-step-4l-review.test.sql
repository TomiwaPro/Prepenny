-- Step 4l's outside review (D665): sharing an account, making it private
-- again, then sharing it once more.
-- - Making it private works with the person's own pay and its job on it:
--   putting the job back on the pay removes its link, which was refused.
-- - Sharing it again brings back the links to her private card and job
--   that making it private had put back on their payments, where before
--   they stayed removed and her card lost its payments.
-- - Tom reads none of it, at any point.

begin;
create extension if not exists pgtap with schema extensions;

select plan(13);

select tests.make_jess_alone();

-- Tom joins with "Can edit", and Jess shares the joint account.
select tests.as_person('jess');
create temporary table kept (name text primary key, value text);
grant all on kept to authenticated;
insert into kept select 'link', public.make_invite(tests.id('plan'), 'editor', 'Jess', null) ->> 'token';
select tests.as_person('tom');
select public.ask_to_join((select value from kept where name = 'link'), 'Tom');
select tests.as_person('jess');
select public.answer_join((select (public.hello() -> 'join_requests' -> 0 ->> 'invite')::uuid), true);
select public.share_accounts(tests.id('plan'), array[tests.id('joint')], gen_random_uuid(), '2026-11-07T09:00:00Z');

-- What links her card payment and her pay have now, read past every rule.
create function pg_temp.links() returns text language sql as $$
  select (select debt_id is not null from public.series where id = tests.id('jess-card-payment'))::text || ' '
    || (select pay_profile_id is not null from public.series where id = tests.id('jess-pay'))::text || ' '
    || (select count(*) from public.private_links l where l.plan_id = tests.id('plan') and not l.deleted
      and (l.debt_id = tests.id('jess-card') or l.series_id = tests.id('jess-pay')))::text
$$;

select tests.as_person('jess');
select is(public.share_accounts(tests.id('plan'), array[tests.id('jess-current')], gen_random_uuid(),
    '2026-11-07T10:00:00Z') ->> 'saved', 'new', 'Jess shares her current account');
select tests.as_test();
select is(pg_temp.links(), 'false false 2',
  'Her card payment and her pay keep their card and job apart, in two private links');

select tests.as_person('jess');
select is(public.make_private(tests.id('plan'), 'account', tests.id('jess-current'), gen_random_uuid(),
    '2026-11-07T11:00:00Z') ->> 'saved', 'new',
  'She makes it private again, with her own pay and its job on it: no longer refused');
select tests.as_test();
select is(pg_temp.links(), 'true true 0', 'The card and the job are back on their payments, and the links removed');
select is((select private_to from public.series where id = tests.id('jess-pay')), tests.id('jess'),
  'Her pay is hers alone again');

select tests.as_person('jess');
select is(public.share_accounts(tests.id('plan'), array[tests.id('jess-current')], gen_random_uuid(),
    '2026-11-07T12:00:00Z') ->> 'saved', 'new', 'She shares it again');
select tests.as_test();
select is(pg_temp.links(), 'false false 2',
  'Both links come back: her card still has its payments, and her pay its job');
select is((select private_to from public.private_links where plan_id = tests.id('plan') and not deleted
    and debt_id = tests.id('jess-card')), tests.id('jess'), 'still private to her');
select is((select count(*) from public.private_links where plan_id = tests.id('plan')
    and (debt_id = tests.id('jess-card') or series_id = tests.id('jess-pay'))), 2::bigint,
  'with the same ids as the first time, so phones keep one row each');

-- Tom, at the end: nothing of her card or job.
select tests.as_person('tom');
select is_empty($$ select * from tests.readable_rows() where readable_rows like 'private_links:%' $$,
  'Tom reads none of her links');
select is((select debt_id from public.series where id = tests.id('jess-card-payment')), null,
  'Her card payment names no card on his side');
select is((select pay_profile_id from public.series where id = tests.id('jess-pay')), null,
  'and her pay no job');
select is_empty($$ select 1 from jsonb_array_elements(public.plan_changes(tests.id('plan'), 0, 0) -> 'rows') r
    where r::text like '%' || tests.id('jess-card') || '%' or r::text like '%' || tests.id('jess-job') || '%' $$,
  'and bringing the plan down gives him neither');

select * from finish();
rollback;
