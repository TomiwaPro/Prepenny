-- Step 4m: card limits (questions 17 and 18, D667 to D675).
--
-- 1. A credit card or a pay-later card can have a limit (D669): a column on
--    the card's own row, so it follows the card's privacy. Nobody reads a
--    limit on a card they can't see, because nobody reads the card.
-- 2. A pay-later budget can say which card it's spent on (D670). A budget
--    names only a card everyone who reads the budget can read (D291, D673):
--    a shared budget a shared card, a private one its own person's card or
--    a shared one. When a budget's account is shared, or a card is made
--    private, a link that would name a private card from a shared budget
--    comes off, so sharing never shows a private card and is never refused
--    for it. Leaving takes the link with the card when the card goes too.
-- 3. A reminder 3 days before a card's statement day (D668, D674), with
--    the other reminders: off until it's turned on, through the same claim,
--    quiet hours and "Hide amounts in notifications". Its words are worked
--    out by the reminders function from the plan as the person's own phone
--    reads it, so a partner's reminder never names a private card.
--
-- Refusals hold codes only, never a name or an amount (CLAUDE.md).

-- ---------------------------------------------------------------------------
-- 1. The limit.

alter table public.debts add column card_limit app.pence check (card_limit > 0);
alter table public.debts add constraint debts_limit_on_cards
  check (card_limit is null or kind in ('credit-card', 'pay-later'));

comment on column public.debts.card_limit is
  'A credit card''s or pay-later card''s limit, in its own minor units (step 4m, D669). Private with the card.';

-- ---------------------------------------------------------------------------
-- 2. Which card a pay-later budget is on.

alter table public.budgets add column card_id uuid references public.debts (id);
alter table public.budgets add constraint budgets_card_on_pay_later
  check (card_id is null or leaves = 'pay-later');

comment on column public.budgets.card_id is
  'The card a pay-later budget is spent on (step 4m, D670): a credit card or pay-later card everyone who reads the budget can read.';

-- After the budget's privacy is filled in from its account (a_privacy), and
-- before the sync fields: the card is in the plan, one the person can see,
-- and readable by everyone who reads the budget (D291); on anything that
-- isn't a card, the budget is on no card. Run as the
-- person, under the privacy rules, so a card they can't see is refused
-- exactly as one that doesn't exist. When only the budget's privacy has
-- changed (its account shared), a card it can no longer name comes off.
create function app.check_budget_card() returns trigger
language plpgsql set search_path = '' as $$
declare
  card record;
begin
  if new.card_id is null then
    return new;
  end if;
  select true as seen, d.private_to as private, d.kind as kind, d.deleted as deleted into card
    from public.debts d where d.id = new.card_id and d.plan_id = new.plan_id;
  if tg_op = 'UPDATE' and new.card_id is not distinct from old.card_id
      and new.private_to is distinct from old.private_to
      and (card.seen is not true or (card.private is not null and card.private is distinct from new.private_to)) then
    new.card_id := null;
    return new;
  end if;
  -- A budget left as it was, on a card that's gone since, keeps saving.
  if tg_op = 'UPDATE' and new.card_id is not distinct from old.card_id and card.deleted is true then
    return new;
  end if;
  perform app.check_link(new.private_to, coalesce(card.seen, false), card.private);
  -- On something that isn't a card, as a copy made on leaving can be when a
  -- shared card became a loan, it's on no card (D670): never refused, so a
  -- copy is never stopped by it. A phone never sends one: its engine refuses.
  if card.kind not in ('credit-card', 'pay-later') then
    new.card_id := null;
  end if;
  return new;
end;
$$;

create trigger a_q_card before insert or update on public.budgets
  for each row execute function app.check_budget_card();

-- A card made private: refused while the other person has a budget of their
-- own on it ("partner-budget"), as making something private is while they
-- have their own things linked to it (D462); their budget stays theirs to
-- see. Otherwise the person's own shared budgets on it come off it, as a
-- shared budget can't name a private card (D673). With the database's own
-- rights, inside the edit that made it private.
create function app.cards_kept_apart() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.private_to is not null and new.private_to is distinct from old.private_to then
    if exists (select 1 from public.budgets b
        where b.plan_id = new.plan_id and b.card_id = new.id and not b.deleted
          and b.created_by is distinct from new.private_to) then
      raise exception using errcode = 'P0001', message = 'partner-budget';
    end if;
    update public.budgets b set card_id = null
      where b.plan_id = new.plan_id and b.card_id = new.id
        and b.private_to is distinct from new.private_to;
  end if;
  return null;
end;
$$;

create trigger z_card_kept_apart after update of private_to on public.debts
  for each row execute function app.cards_kept_apart();

-- A card stays a card while a budget is on it (as the engine's "not-a-card").
-- Run as the person, under the privacy rules: only budgets they can see
-- count, so this never gives away a budget private to someone else. A budget
-- they can't see is on no card while its card isn't one (D670).
create function app.card_stays_a_card() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.kind not in ('credit-card', 'pay-later') and not new.deleted and exists (
      select 1 from public.budgets b
      where b.plan_id = new.plan_id and b.card_id = new.id and not b.deleted) then
    perform app.refuse('not-a-card');
  end if;
  return new;
end;
$$;

create trigger a_q_card_kind before update of kind on public.debts
  for each row execute function app.card_stays_a_card();

revoke all on function app.check_budget_card(), app.cards_kept_apart(), app.card_stays_a_card()
  from public, anon, authenticated, service_role;

-- Leaving: a budget the leaver keeps keeps its card when the card goes with
-- them, and comes off it otherwise. As step 3g, with that one line.
create or replace function app.leave_row(t text, one jsonb, me uuid, target uuid, ids jsonb, folds jsonb, copy boolean)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  key text := one ->> 'id';
  job jsonb := folds -> 'jobs' -> key;
begin
  one := one || jsonb_build_object('plan_id', target);
  if copy then
    one := one || jsonb_build_object('id', ids ->> key);
  end if;
  case t
    when 'accounts', 'debts', 'pay_profiles' then
      one := one || jsonb_build_object('private_to', me, 'belongs_to', me);
    when 'goals' then
      one := one || jsonb_build_object('private_to', me, 'belongs_to', me,
        'account_id', ids ->> (one ->> 'account_id'));
      if one ->> 'account_id' is null then return null; end if;
    when 'budgets', 'balance_updates' then
      one := one || jsonb_build_object('account_id', ids ->> (one ->> 'account_id'));
      if one ->> 'account_id' is null then return null; end if;
      -- Step 4m: the card a pay-later budget is on, when it goes with them too;
      -- otherwise it comes off (D673).
      if t = 'budgets' then
        one := one || jsonb_build_object('card_id', ids ->> (one ->> 'card_id'));
      end if;
    when 'series' then
      one := one || jsonb_build_object(
        'account_id', ids ->> (one ->> 'account_id'),
        'to_account_id', ids ->> (one ->> 'to_account_id'),
        'set_aside_account_id', ids ->> (one ->> 'set_aside_account_id'),
        'family_id', ids ->> (one ->> 'family_id'),
        'split_from', ids ->> (one ->> 'split_from'),
        'budget_id', ids ->> (one ->> 'budget_id'),
        'debt_id', coalesce(ids ->> (one ->> 'debt_id'), ids ->> (folds -> 'family_debt' ->> (one ->> 'family_id'))),
        'goal_id', coalesce(ids ->> (one ->> 'goal_id'), ids ->> (folds -> 'family_goal' ->> (one ->> 'family_id'))),
        'pay_profile_id', coalesce(ids ->> (one ->> 'pay_profile_id'), ids ->> (job ->> 'pay_profile_id')),
        'cycle_pay_weeks', coalesce(nullif(one -> 'cycle_pay_weeks', 'null'::jsonb), job -> 'cycle_pay_weeks'),
        'paid_to', case when one ->> 'paid_to' = me::text then me end,
        'locked_to', null, 'mirrored_by', null);
      if one ->> 'pay_profile_id' is null then
        one := one || jsonb_build_object('cycle_pay_weeks', null);
      end if;
      if one ->> 'account_id' is null or one ->> 'family_id' is null
        or (one ->> 'to_account_id' is null and (one ->> 'direction') = 'transfer')
        or (one ->> 'set_aside_account_id' is null and one ->> 'set_aside_percent' is not null) then
        return null;
      end if;
    when 'payment_changes', 'ticks' then
      one := one || jsonb_build_object('series_id', ids ->> (one ->> 'series_id'),
        'budget_id', ids ->> (one ->> 'budget_id'), 'locked_to', null);
      if coalesce(one ->> 'series_id', one ->> 'budget_id') is null then return null; end if;
      if t = 'ticks' then
        one := one || jsonb_build_object(
          'in_balance_update', ids ->> (one ->> 'in_balance_update'),
          'in_debt_update', coalesce(ids ->> (one ->> 'in_debt_update'), ids ->> (folds -> 'tick_debt' ->> key)),
          'id', app.derived_id(target, 'ticks', coalesce(one ->> 'series_id', one ->> 'budget_id'),
            one ->> 'original_date', case when (one ->> 'set_aside')::boolean then 'set-aside' else '' end));
      else
        one := one || jsonb_build_object('id', app.derived_id(target, 'payment_changes',
          coalesce(one ->> 'series_id', one ->> 'budget_id'), one ->> 'original_date', ''));
      end if;
    when 'spends' then
      one := one || jsonb_build_object('budget_id', ids ->> (one ->> 'budget_id'));
      if one ->> 'budget_id' is null then return null; end if;
    when 'pay_weeks' then
      one := one || jsonb_build_object('pay_profile_id', ids ->> (one ->> 'pay_profile_id'));
      if one ->> 'pay_profile_id' is null then return null; end if;
    when 'pay_adjustments' then
      one := one || jsonb_build_object('family_id', ids ->> (one ->> 'family_id'), 'locked_to', null);
      if one ->> 'family_id' is null then return null; end if;
    when 'pay_adjustment_details' then
      one := one || jsonb_build_object('private_to', me, 'adjustment_id', ids ->> (one ->> 'adjustment_id'));
      if one ->> 'adjustment_id' is null then return null; end if;
      one := one || jsonb_build_object('id', app.derived_id(target, 'pay-adjustment-details', one ->> 'adjustment_id'));
    when 'settings' then
      one := one || jsonb_build_object('private_to', me, 'id', app.derived_id(target, 'settings', me::text),
        'main_pay_family_id', ids ->> (one ->> 'main_pay_family_id'));
    else
      return null;
  end case;
  return one;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. The card statement reminder (D668, D674).

alter table app.reminder_choices add column card boolean not null default false;

comment on column app.reminder_choices.card is
  'Whether the person gets a reminder 3 days before each card''s statement day (step 4m, D674).';

alter table app.reminders_sent drop constraint reminders_sent_kind_check;
alter table app.reminders_sent add constraint reminders_sent_kind_check
  check (kind in ('payday', 'evening', 'shortfall', 'weekly', 'card'));

-- Who may be due something now: as step 4f, with the card reminder.
create or replace function app.due_for_reminders(moment timestamptz, test_person uuid default null)
returns setof app.reminder_choices
language sql stable security definer set search_path = '' as $$
  select c.* from app.reminder_choices c
  where (c.payday or c.evening or c.shortfall or c.weekly or c.partner or c.card)
    and app.reminder_slot(moment) is not null
    and app.plan_mark(c.person_id) <> ''
    and jsonb_array_length(app.live_addresses(c.person_id)) > 0
    and (c.looked_at is null or c.looked_at < app.reminder_slot(moment)
      or c.looked_mark is distinct from app.plan_mark(c.person_id)
      or app.partner_changes_waiting(c.person_id))
    and (test_person is null or not (select s.test_clock from app.reminder_server s)
      or c.person_id = test_person)
$$;

revoke all on function app.due_for_reminders(timestamptz, uuid)
  from public, anon, authenticated, service_role;

-- What the reminders function does now: as step 4f, with the card choice.
create or replace function public.reminder_work(tick text, at_time timestamptz default null,
  test_person uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  moment timestamptz;
  slot timestamptz;
  private_key text;
begin
  perform app.check_tick(tick);
  moment := app.reminder_time(at_time);
  slot := app.reminder_slot(moment);
  select s.decrypted_secret into private_key from vault.decrypted_secrets s
    where s.name = app.signing_key_name();
  return jsonb_build_object(
    'now', app.utc_exact(moment),
    -- Null on the real project: the stand-in push service of the local tests only.
    'testPushPrefix', (select s.test_push_prefix from app.reminder_server s),
    'key', case when private_key is null then null
      else jsonb_build_object('publicKey', (select s.public_key from app.reminder_server s),
        'privateJwk', private_key::jsonb) end,
    'people', case when slot is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
          'person', c.person_id,
          'session', (select a.session_id from app.push_addresses a
            where a.person_id = c.person_id and app.session_reads(c.person_id, a.session_id)
            order by a.made_at desc limit 1),
          'mark', app.plan_mark(c.person_id),
          'version', c.version,
          'choices', jsonb_build_object('payday', c.payday, 'evening', c.evening,
            'shortfall', c.shortfall, 'weekly', c.weekly, 'hideAmounts', c.hide_amounts,
            'partner', c.partner, 'card', c.card),
          'known', (select coalesce(jsonb_agg(jsonb_build_object('accountId', k.account_id,
              'date', k.short_on) order by k.short_on, k.account_id), '[]'::jsonb)
            from app.known_shortfalls k where k.person_id = c.person_id),
          'partner', case when c.partner and app.partner_since(c.person_id) is not null then
            jsonb_build_object(
              'plan', (select m.plan_id from app.plan_now(c.person_id) m),
              'since', app.utc_exact(app.partner_since(c.person_id)),
              'settledTo', app.utc_exact(app.partner_settled_to(c.person_id, moment))) end)
        order by c.looked_at nulls first)
      from (
        select * from app.due_for_reminders(moment, test_person) d
        order by d.looked_at nulls first
        limit 50
      ) c), '[]'::jsonb) end);
end;
$$;

-- The person's plan as their own phone reads it, now also for someone with
-- only the card reminder on.
create or replace function public.reminder_plan(tick text, person uuid, session uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.check_tick(tick);
  if not exists (
    select 1 from app.reminder_choices c
    where c.person_id = person and (c.payday or c.evening or c.shortfall or c.weekly or c.partner or c.card)
  ) or not exists (
    select 1 from app.push_addresses a where a.person_id = person and a.session_id = session
  ) then
    return null;
  end if;
  return app.plan_as(person, session);
end;
$$;

-- Takes one reminder once only, as step 4e, with the card reminder: still
-- turned on, amounts shown or hidden as when its words were worked out.
-- For a card reminder, the day is the statement day it's about.
create or replace function public.claim_reminder(tick text, person uuid, kind text, for_day date,
  hide_amounts boolean, at_time timestamptz default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  choices app.reminder_choices;
  phones jsonb;
begin
  perform app.check_tick(tick);
  select * into choices from app.reminder_choices c where c.person_id = person for update;
  if not found or choices.hide_amounts is distinct from hide_amounts or not (case kind
      when 'payday' then choices.payday when 'evening' then choices.evening
      when 'shortfall' then choices.shortfall when 'weekly' then choices.weekly
      when 'card' then choices.card else false end) then
    return jsonb_build_object('sent', false, 'why', 'changed');
  end if;
  if app.reminder_slot(app.reminder_time(at_time)) is null then
    return jsonb_build_object('sent', false, 'why', 'quiet');
  end if;
  phones := app.live_addresses(person);
  if jsonb_array_length(phones) = 0 then
    return jsonb_build_object('sent', false, 'why', 'no-phone');
  end if;
  insert into app.reminders_sent (person_id, kind, for_day, sent_at)
    values (person, kind, for_day, app.reminder_time(at_time))
    on conflict do nothing;
  if not found then
    return jsonb_build_object('sent', false, 'why', 'sent');
  end if;
  return jsonb_build_object('sent', true, 'phones', phones);
end;
$$;

-- Their choices, with the card one.
create or replace function public.my_reminders() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  choices app.reminder_choices;
begin
  if not app.session_ok() then
    perform app.refuse('not-allowed', '42501');
  end if;
  select * into choices from app.reminder_choices c where c.person_id = auth.uid();
  return jsonb_build_object(
    'payday', coalesce(choices.payday, false),
    'evening', coalesce(choices.evening, false),
    'shortfall', coalesce(choices.shortfall, false),
    'weekly', coalesce(choices.weekly, false),
    'hide_amounts', coalesce(choices.hide_amounts, false),
    'partner', coalesce(choices.partner, false),
    'card', coalesce(choices.card, false),
    'this_phone', (select a.endpoint from app.push_addresses a
      where a.session_id = app.session_id() and a.person_id = auth.uid()),
    'public_key', (select s.public_key from app.reminder_server s));
end;
$$;

-- Turns the reminders on or off, as step 4f, with the card one. A phone
-- from before step 4m sends no card choice: it's kept as it is.
drop function public.choose_reminders(boolean, boolean, boolean, boolean, boolean, boolean);
create function public.choose_reminders(payday boolean, evening boolean, shortfall boolean,
  weekly boolean, hide_amounts boolean, partner boolean default null, card boolean default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  was app.reminder_choices;
  partner_now boolean;
  card_now boolean;
begin
  if not app.session_ok() then
    perform app.refuse('not-allowed', '42501');
  end if;
  if payday is null or evening is null or shortfall is null or weekly is null
      or hide_amounts is null then
    perform app.refuse('bad-choice');
  end if;
  select * into was from app.reminder_choices c where c.person_id = auth.uid() for update;
  partner_now := coalesce(partner, was.partner, false);
  card_now := coalesce(card, was.card, false);
  insert into app.reminder_choices as c (person_id, payday, evening, shortfall, weekly, hide_amounts,
      partner, card)
    values (auth.uid(), payday, evening, shortfall, weekly, hide_amounts, partner_now, card_now)
    on conflict (person_id) do update set payday = payday, evening = evening,
      shortfall = shortfall, weekly = weekly, hide_amounts = hide_amounts, partner = partner_now,
      card = card_now, changed_at = now(), version = c.version + 1, looked_at = null, looked_mark = null;
  if partner_now and not coalesce(was.partner, false) then
    update app.reminder_choices c
      set told_plan = (select m.plan_id from app.plan_now(auth.uid()) m), told_to = now()
      where c.person_id = auth.uid();
  end if;
  if not (payday or evening or shortfall or weekly or partner_now or card_now) then
    delete from app.push_addresses a where a.person_id = auth.uid();
  end if;
  if not shortfall then
    delete from app.known_shortfalls k where k.person_id = auth.uid();
  end if;
  return public.my_reminders();
end;
$$;

revoke all on function
  public.choose_reminders(boolean, boolean, boolean, boolean, boolean, boolean, boolean)
  from public, anon;
grant execute on function
  public.choose_reminders(boolean, boolean, boolean, boolean, boolean, boolean, boolean)
  to authenticated;

-- Support's counts (D623): people with any reminder on, the card one too.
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
      where c.payday or c.evening or c.shortfall or c.weekly or c.partner or c.card),
    'waiting', (select count(*) from app.support_messages m where m.kind <> 'idea' and m.replied_at is null),
    'now', app.server_time());
end;
$$;
