-- Step 5b-4: three kinds of debt, by how it's paid back (D856).
--
-- "Card with a limit" is kept as a credit card, and a pay-later company's
-- card, such as Klarna Card, is one too: it can say its company, so the
-- Debts tab puts it in that company's group with its purchases. A credit
-- card's company follows the same rules as a pay-later debt's (D847): 1 to
-- 40 characters, with no spaces at either end, private with the debt. A
-- loan, an overdraft or money owed to a person still has none.

alter table public.debts drop constraint debts_company_on_pay_later;
alter table public.debts add constraint debts_company_on_cards
  check (company is null or (kind in ('pay-later', 'credit-card') and char_length(company) between 1 and 40
    and company = btrim(company)));

comment on column public.debts.company is
  'A card''s or pay-later debt''s company, such as Klarna (steps 5b-3 and 5b-4, D847, D856). Private with the debt.';
