-- Step 5b-3: pay later made easy (D843 to D848).
--
-- A pay-later debt can say its company (D847): Klarna, Clearpay, PayPal or
-- another the person types, so Debts can list each company's purchases
-- together. A column on the debt's own row, so it follows the debt's
-- privacy: nobody reads the company of a debt they can't see, because
-- nobody reads the debt. Only a pay-later debt has one, from 1 to 40
-- characters, with no spaces at either end, as the engine checks.
--
-- Everything else a purchase needs is already stored: what's owed, and its
-- payments as a series linked to the debt, ending after a count, with a
-- different last amount when there is one and its last payment's move.

alter table public.debts add column company text;
alter table public.debts add constraint debts_company_on_pay_later
  check (company is null or (kind = 'pay-later' and char_length(company) between 1 and 40
    and company = btrim(company)));

comment on column public.debts.company is
  'A pay-later debt''s company, such as Klarna (step 5b-3, D847). Private with the debt.';
