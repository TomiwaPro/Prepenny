-- The shape of the rules, for every table at once (ARCHITECTURE.md 3.6). A
-- table added later without its rules fails here before anyone can use it.

begin;
create extension if not exists pgtap with schema extensions;

select plan(13);

select is_empty(
  $$ select tablename from pg_tables where schemaname = 'public' and not rowsecurity $$,
  'Every table has its privacy rules switched on'
);

select is_empty(
  $$ select table_name from information_schema.role_table_grants
     where table_schema = 'public' and grantee in ('anon', 'PUBLIC')
     union
     select table_name from information_schema.role_column_grants
     where table_schema = 'public' and grantee in ('anon', 'PUBLIC') $$,
  'Someone who isn''t signed in is granted nothing on any table'
);

select is_empty(
  $$ select table_name || ' ' || privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and grantee = 'authenticated'
       and privilege_type not in ('SELECT', 'INSERT', 'UPDATE') $$,
  'A signed-in person can never delete a row, empty a table or change its triggers'
);

-- The first check on every record table and on the plan's own row refuses a
-- person's insert or update outside save_edit (D345). Triggers run in order of
-- name, so it's the first by name of those before each insert and update.
select is_empty(
  $$ select t from unnest(app.record_tables() || array['plans']) t
     where (select g.tgname from pg_trigger g
              join pg_class c on c.oid = g.tgrelid join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname = t and not g.tgisinternal
              and g.tgtype & 2 = 2 and g.tgtype & 1 = 1
            order by g.tgname limit 1) is distinct from 'a0_only_through_save_edit'
        or not exists (select 1 from pg_trigger g
              join pg_class c on c.oid = g.tgrelid join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname = t and g.tgname = 'a0_only_through_save_edit'
              and g.tgtype & 23 = 23
              and g.tgfoid = 'app.only_through_save_edit()'::regprocedure) $$,
  'Every record table and the plan''s own row refuse a person''s change outside save_edit, before any other check'
);

-- The paydays a shared budget follows (step 4a, D512) are the database's own,
-- read by everyone in the plan and written by nobody else: their rules are
-- checked in 33-shared-budget-paydays.test.sql. So is a plan's bank holiday
-- list (step 4c, D536), written only by use_bank_holidays: its rules are
-- checked in 34-bank-holidays.test.sql.
select set_eq(
  $$ select t from tests.every_table() t
     where t not in ('people', 'plans', 'plan_members', 'invites', 'edits', 'notices', 'paydays',
       'bank_holidays') $$,
  $$ select unnest(app.record_tables()) $$,
  'Every other table is a plan record table, with the same rules as the rest'
);

select is_empty(
  $$ select t || '.' || c
     from unnest(app.record_tables()) t,
          unnest(array['id', 'plan_id', 'private_to', 'version', 'seq', 'list_order', 'created_at',
            'created_by', 'changed_at', 'changed_by', 'edit_id', 'deleted']) c
     where not exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = t and column_name = c) $$,
  'Every plan record has the sync fields from ARCHITECTURE.md 3.1'
);

select is_empty(
  $$ select t from unnest(app.record_tables()) t
     where (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = t) <> 3 $$,
  'Every plan record table has exactly three rules: read, add and change'
);

-- What if's practice changes stay on the phone only (D264, D301).
select hasnt_table('public', 'practice_changes',
  'Practice changes have no table: they stay on the phone');

select is_empty(
  $$ select 'ticks and changes' where not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'ticks' and column_name = 'payment_number')
     or not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'payment_changes' and column_name = 'payment_number') $$,
  'Each tick and each change keeps its payment number (PLAN.md item 4)'
);

-- The only functions a signed-in person can use are the checks the rules
-- call, each answering only about the person asking, and from step 3c the
-- four steps the phone calls and what they call in turn (D324): since step
-- 3d, the server's time and the notice for a change a newer one replaced.
-- Step 3e adds the phone's look at its sign-in, the signed-in devices and
-- the backup email, in the Data API's part only. Step 3f adds invites,
-- joining, sharing accounts and claiming pay, and the two marks the
-- series check reads. Step 3g adds Activity, undo for one's own changes,
-- roles, and making things private or shared, with the checks they call.
-- Step 3h adds the person's own account for "Download my data", a new plan
-- in place of their own for "Import a backup", and "Delete my account".
select set_eq(
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'app') and has_function_privilege('authenticated', p.oid, 'execute') $$,
  array['session_id', 'session_ok', 'my_plans', 'my_edit_plans', 'my_owned_plans', 'my_partners', 'my_own_pay',
    'refuse', 'from_a_person', 'check_chosen_privacy', 'check_link', 'account_privacy', 'family_problem',
    'record_tables', 'begin_edit', 'nudge', 'send_nudge', 'family_rules_problem', 'sent_columns', 'may_hear',
    'server_time', 'tell_clashes', 'save_edit', 'plan_changes', 'start_plan', 'remove_plan',
    'hello', 'my_devices', 'end_device', 'end_other_devices', 'backup_email', 'add_backup_email',
    'confirm_backup_email', 'remove_backup_email', 'send_get_in_code', 'stop_get_back_in',
    'stop_get_back_in_with_link',
    'sharing_now', 'claiming_now',
    'make_invite', 'cancel_invite', 'look_at_invite', 'ask_to_join', 'answer_join', 'sharing',
    'share_accounts', 'claim_pay',
    -- Step 3f-2 (D426): joining with a plan of one's own.
    'look_at_my_invite', 'join_with_my_plan',
    -- Step 3g: Activity, undo, roles, and who sees what, with what they call.
    'plan_activity', 'undo_change', 'change_role', 'make_private', 'share_record',
    'privacy_step', 'undo_writes', 'mark_undone', 'server_kind', 'others_in', 'check_made_at',
    -- Leaving (D468) and a payment's history (D469).
    'leave_plan', 'leaving_now', 'payment_history',
    -- Step 3h: download my data, import a backup and delete my account.
    'my_account_data', 'replace_plan', 'delete_my_account',
    -- Step 3i: when a change reached the account, for plan_changes (D492).
    'utc_exact',
    -- Step 4c: a newer bank holiday list for the plan (D536).
    'use_bank_holidays',
    -- Step 4e: the person's own reminders, and this phone's push address (D562).
    'my_reminders', 'choose_reminders', 'add_push_address', 'remove_push_address',
    -- Step 4i: Contact us, Something looks wrong and Suggest a feature (D601).
    'support_code', 'send_support',
    -- Step 4j: support access, error codes, the stop link for a two-step
    -- wait, and support's own steps, each refusing anyone but support (D617).
    'my_support_access', 'give_support_access', 'end_support_access', 'note_error_code',
    'stop_two_step_off_with_link', 'support_status', 'support_inbox', 'support_message',
    'support_file', 'support_reply', 'support_plan', 'support_find', 'support_account',
    'support_sign_out', 'support_start_two_step_wait', 'support_stop_two_step_wait',
    'support_send_backup_link', 'support_usage', 'stop_two_step_off',
    -- Step 4l: bringing a phone's own plan in, with the move it calls; the
    -- undo bar's undo, with its mark; and the mark the series check reads
    -- while "From Jess" becomes one move (D654, D656, D657).
    'bring_phone_plan', 'bring_into', 'save_undo', 'mark_bar_undo', 'merging_now',
    -- and, from its outside review, its plan sent up part by part (D665).
    'bring_phone_part', 'being_brought', 'bringing_mine', 'start_bringing', 'note_bringing',
    'check_bringing',
    -- Step 5b: the prices, the person's own facts for the billing function,
    -- and whether they can plan, for importing a backup (D760, D762, D763).
    'prices', 'billing_facts', 'founders_places', 'referral_code', 'use_friend_code',
    'support_give_free_month', 'i_can_plan',
    -- Step 5d: an organisation's own steps, and a person's place (D876 to D882).
    'place_price', 'organisation', 'name_organisation', 'replace_place_link', 'delete_organisation',
    'organisation_facts', 'look_at_place', 'take_place', 'give_place_back'],
  'A signed-in person can use only the checks the privacy rules call, and the steps the phone calls'
);

-- Of those, only the steps the phone calls are in the part the Data API shows.
select set_eq(
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute') $$,
  array['save_edit', 'plan_changes', 'start_plan', 'remove_plan',
    'hello', 'my_devices', 'end_device', 'end_other_devices', 'backup_email', 'add_backup_email',
    'confirm_backup_email', 'remove_backup_email', 'send_get_in_code', 'stop_get_back_in',
    'stop_get_back_in_with_link',
    'make_invite', 'cancel_invite', 'look_at_invite', 'ask_to_join', 'answer_join', 'sharing',
    'share_accounts', 'claim_pay',
    -- Step 3f-2 (D426): joining with a plan of one's own.
    'look_at_my_invite', 'join_with_my_plan',
    -- Step 3g: Activity, undo, roles, and who sees what.
    'plan_activity', 'undo_change', 'change_role', 'make_private', 'share_record',
    'leave_plan', 'payment_history',
    -- Step 3h: download my data, import a backup and delete my account.
    'my_account_data', 'replace_plan', 'delete_my_account',
    -- Step 4c: a newer bank holiday list for the plan (D536).
    'use_bank_holidays',
    -- Step 4e: the person's own reminders, and this phone's push address (D562).
    'my_reminders', 'choose_reminders', 'add_push_address', 'remove_push_address',
    -- Step 4i: Contact us, Something looks wrong and Suggest a feature (D601).
    'support_code', 'send_support',
    -- Step 4j: support access, error codes, the stop link for a two-step
    -- wait, and support's own steps, each refusing anyone but support (D617).
    'my_support_access', 'give_support_access', 'end_support_access', 'note_error_code',
    'stop_two_step_off_with_link', 'support_status', 'support_inbox', 'support_message',
    'support_file', 'support_reply', 'support_plan', 'support_find', 'support_account',
    'support_sign_out', 'support_start_two_step_wait', 'support_stop_two_step_wait',
    'support_send_backup_link', 'support_usage', 'stop_two_step_off',
    -- Step 4l: bringing a phone's own plan in, and the undo bar's undo (D656, D657).
    'bring_phone_plan', 'save_undo', 'bring_phone_part',
    -- Step 5b: the prices, and the person's own facts for the billing function (D760, D763).
    'prices', 'billing_facts', 'founders_places', 'referral_code', 'use_friend_code',
    'support_give_free_month',
    -- Step 5d: an organisation's own steps, and a person's place (D876 to D882).
    'place_price', 'organisation', 'name_organisation', 'replace_place_link', 'delete_organisation',
    'organisation_facts', 'look_at_place', 'take_place', 'give_place_back'],
  'The Data API''s part holds only the steps the phone calls'
);

-- Since step 3e, someone who isn't signed in can ask for a code to get back
-- in with their backup email; since step 3e hardening, use the stop link
-- too. Typing the code goes through the get-back-in function, with
-- Supabase's admin key (supabase/functions/get-back-in). Since step 4i, ask
-- for a code to prove their address and write to support. Since step 4j,
-- use the stop link for a two-step wait. Since step 5b, read the prices
-- (D763). Since step 5d, read a place's price, and what an organisation's
-- link says to whoever has it (D879, D880). Nothing else.
select set_eq(
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'app') and has_function_privilege('anon', p.oid, 'execute') $$,
  array['send_get_in_code', 'stop_get_back_in_with_link', 'support_code', 'send_support',
    'stop_two_step_off_with_link', 'prices', 'founders_places', 'place_price', 'look_at_place'],
  'Someone who isn''t signed in can only ask for a code at a backup email, use a stop link, write to support, read the prices and how many founders'' places are left, and look at an organisation''s link they have'
);

-- The three steps that finish getting back in, and since step 4j the link
-- from support, are for the get-back-in function alone, with Supabase's
-- admin key, and each checks it's that key.
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('get_back_in_with_code', 'get_back_in_finished', 'get_back_in_not_finished',
         'get_back_in_with_link')
       and (has_function_privilege('anon', p.oid, 'execute')
         or has_function_privilege('authenticated', p.oid, 'execute')
         or not has_function_privilege('service_role', p.oid, 'execute')
         or position('app.from_supabase_admin()' in p.prosrc) = 0) $$,
  'Only Supabase''s admin key can finish getting back in, and each step checks it'
);

select * from finish();
rollback;
