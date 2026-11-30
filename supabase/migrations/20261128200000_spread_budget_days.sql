-- Step 4q-2: question 41 (D749).
--
-- "Take £40.00 off your spending money?" counts a budget spread across the
-- days day by day, so this week's days come off first, then next week's, in
-- the order the money leaves the account. A day taken lower is kept as the
-- budget's one-off change for that day, in the same table that already keeps
-- a week taken lower (step 4n, D682) and a pay-later bill's real amount
-- (D111): `taken_off` is how much less that day leaves. It follows the
-- budget's privacy, as every change on a budget does, and nothing else
-- changes: saving, syncing, Activity's copy of the record and the privacy
-- rules already take every column of the table.
--
-- A phone on the version before never sends this column, and a column a
-- phone leaves out keeps its value (save_edit, app.sent_columns), so it can't
-- wipe what another phone took off. It can't save anything anyway until it
-- has updated itself (D386).

alter table public.payment_changes add column taken_off app.pence check (taken_off > 0);

-- Only a budget's day is taken lower this way, never a payment of a series.
alter table public.payment_changes add constraint payment_changes_taken_off_on_budgets
  check (taken_off is null or budget_id is not null);

comment on column public.payment_changes.taken_off is
  'A day of a budget spread across the days, taken lower on its own: how much less it leaves that day, in pence (step 4q-2, D749).';
