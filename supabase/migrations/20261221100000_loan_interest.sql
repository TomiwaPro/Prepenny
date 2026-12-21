-- Step 5b-5: a loan can have an interest rate (D868).
--
-- A loan, an overdraft or money owed to a person can say its yearly rate,
-- and PrePenny adds its interest each month straight after that month's
-- first payment. A pay-later debt still has no rate, and only a credit card
-- has "0% until", a statement day or a minimum (D98).

alter table public.debts drop constraint debts_check1;
alter table public.debts add constraint debts_card_details
  check (kind = 'credit-card' or (zero_interest_until is null and statement_day is null
    and minimum_rule is null));
alter table public.debts add constraint debts_no_rate_on_pay_later
  check (kind <> 'pay-later' or interest_rate is null);

comment on column public.debts.interest_rate is
  'The yearly interest rate as a percentage, "24.9": a credit card''s, or a loan''s or anything else''s but pay later (D98, D868).';
