# Try Phase 5

What to check by hand in Phase 5, on the live app at https://prepenny.co.uk/app/, each step's section added as it's built (D526). Your own plan isn't touched: each section makes its own test accounts and deletes them at its end. Step 5i will put the sections in one order.

You need, for every section:

- **Your phone**, device A, and **a private or incognito window** on a computer, device B.
- **Made-up "+" addresses** from your own Gmail. If your address is `yourname@gmail.com`, Gmail delivers mail for `yourname+solo5@gmail.com` to your own inbox, but PrePenny treats it as a new person. Put your own name where these steps say `yourname`.

Each step says what you should see. If something looks different, note the section, the step number and what you saw.

## Step 5b: subscriptions, in Stripe's test mode (42 minutes)

Before you start: README.md part AC done (a Stripe account in test mode, its two keys in GitHub's secrets, and the webhook), and step 5b merged. Stripe's test mode takes no real money: every card below is one of Stripe's test cards, and no real card ever works there.

You'll use two test accounts, `yourname+solo5@gmail.com` and `yourname+tom5@gmail.com`, and Stripe's test card **4242 4242 4242 4242**, with any date in the future, any 3 numbers for the security code, and any postcode.

### 5b-1. The Database workflow and Stripe (5 minutes)

1. Open https://github.com/TomiwaPro/Prepenny/actions, tap **Database**, then its newest run from `main`, then **Change the real database**. The step **Put the billing function online** has a green tick. **Tell the database where the billing function is** ends "The database knows where the billing function is." **Stripe, in test mode** ends "Stripe's test keys are in the Vault, and the prices are in Stripe and the database (4 new in Stripe)." On later runs it says "(0 new in Stripe)".
2. On stripe.com, in test mode (the Dashboard says **Test mode** or **Sandbox** at the top), open **Product catalogue**: **PrePenny Solo** has £2.99 a month and £24.99 a year, and **PrePenny Couple** £4.49 a month and £34.99 a year.

### 5b-2. The free trial, and subscribing (10 minutes)

On device A, in a private or incognito tab, so your own plan stays as it is.

1. Open https://prepenny.co.uk/, tap **Make my plan**, type a balance on the first screen, skip the rest, and tap **Go to my plan**.
2. Tap **More**. Under **Subscription**, the line says "Free trial on this phone: 30 days left" (or 29).
3. Under **Your account**, tap **Sign up or sign in**, and sign up with `yourname+solo5@gmail.com`. Back on **More**, the line says "Free trial: 30 days left" (or 29).
4. Tap **Subscription**. It says "Free trial: 29 days left, until" a date, "Everything works until then. No card needed." and, at the bottom, "Payments are on Stripe's own page. PrePenny never sees your card."
5. Tap **Subscribe**. A sheet asks "Who's it for?" with **Solo: just me** chosen, "How often do you want to pay?" with "Every month: £2.99, about 69p a week" chosen and "Every year: £24.99, about 48p a week", and "Which day of the month?", with the day after your next payday, or the 1st. Choose **The 1st**. The box under it says "No payment until" the 1st after your trial ends, "Then £2.99 on the 1st of each month."
6. Tap **Continue to Stripe**. Stripe's own page opens, at checkout.stripe.com, saying **Test mode**, with "PrePenny Solo", your email address filled in, and "30 days free" or a trial until that date. Pay with the test card 4242 4242 4242 4242.
7. You're back on **Subscription**: "Waiting for Stripe to say your payment went through." changes within a few seconds to "You've subscribed to Solo.", then "Solo, £2.99 a month, about 69p a week.", "No payment until" that date, "when your free trial has ended.", and "Paid on the 1st of each month."
8. On stripe.com, **Customers**: one customer, with your test address and nothing else about you. Open it: one subscription, **Trialing**, for PrePenny Solo.

### 5b-3. The same message twice, and cancelling in two taps (5 minutes)

1. On stripe.com, **Developers** (or **Workbench**), **Webhooks** (or **Event destinations**), then PrePenny's destination: the newest events were delivered with **200 OK**. Open the newest **customer.subscription.created** and tap **Resend**. It's delivered with **200 OK** again, and its answer says `"result":"already"`: PrePenny noted it the first time, and the second changes nothing.
2. On device A, tap **More**. Under **Subscription**, the line says "Solo, £2.99 a month". Tap **Cancel my subscription** (tap 1). A sheet asks "Cancel your subscription?", "Solo stops on" that date, "and you won't pay again. Until then, everything works." Tap **Yes, cancel it** (tap 2). It says "Cancelled. Solo ends on" that date.
3. Tap **Subscription**: "Solo ends on" that date, "You won't pay again." Tap **Keep my subscription**: "Solo carries on. Nothing else has changed." On stripe.com, the subscription no longer says it cancels.

### 5b-4. Changing the day you pay, and Stripe's portal (5 minutes)

1. On **Subscription**, tap **Change the day you pay**, and choose another day. While you're in the free trial, it says "Your first payment moves from" one date "to" the other, then "Then £2.99 on" that day "of each month." Tap **Save**: "You'll pay on" that day "from now on."
2. Tap **Update your card or see receipts**. Stripe's own portal opens, saying **Test mode**, with PrePenny Solo, your card ending 4242, and **Cancel subscription**. Tap the link back to PrePenny: **Subscription** opens again.

### 5b-5. When the trial ends without paying (10 minutes)

The trial lasts 30 days, so this ends it early, for a second test account only.

1. On device B, open https://prepenny.co.uk/, tap **Make my plan**, type a balance, skip the rest, tap **Go to my plan**, then sign up from **More** with `yourname+tom5@gmail.com`. On Home, tap **Add a payment** and add one: name "Phone bill", £20.00, next payment in a few days.
2. On supabase.com, open the **prepenny** project, then **SQL Editor**, **New query**, paste this, and tap **Run**:

   ```sql
   update app.trials set ends_at = now()
   where person_id = (select id from auth.users where email = 'yourname+tom5@gmail.com');
   ```

   It says "Success. No rows returned". Only that test account's trial ends.
3. On device B, reload the page. Home shows, under the lowest point ahead, "Your free trial has ended." and "You can still update your balance and tick payments. To change your plan, subscribe.", with **See how to subscribe**. The balance, the lowest point and the Phone bill are all still there.
4. Tap **Add a payment**. A sheet says "Subscribe to change your plan", "Your free trial has ended.", "Subscribe from £2.99 a month, about 69p a week." and "Nothing has been deleted. You can still see your plan, update your balance, tick payments and see warnings." Tap **Not now**.
5. Tap **Update balance**, type a new balance, and go through to **Done**: it saves, as always.
6. Under **Next due**, tap **Phone bill**. The sheet says "Changing payments needs a subscription. You can still mark it as paid." Tap **Skip this one**: the "Subscribe to change your plan" sheet opens; tap **Not now**. Tap **Mark as paid**: it's ticked.
7. Tap **More**, then **What if**: "What if needs a subscription." Go back to **More**, tap **Share with my partner**: under the invite, "Subscribe to share your plan".
8. Tap **More**, then **Subscription**: "Your free trial ended on" today, what still works, and **Subscribe**.

### 5b-6. Support sees the plan type and state (3 minutes)

On device C, the support dashboard at https://admin.prepenny.co.uk, signed in as support.

1. Find `yourname+solo5@gmail.com`. Its account has a **Subscription** card: "Can plan: their own subscription", "Plan type: Solo, paid every month", "State: subscribed, first payment still to come", "Paid on day 1 of the month" (or the day you chose) and "PrePenny never has their card details. Stripe keeps them." Nothing else about the card shows anywhere.
2. Find `yourname+tom5@gmail.com`: "Can plan: no. They can still see the plan, update the balance and tick payments" and "No subscription".

### 5b-7. The bank holiday list's own pull request (2 minutes)

Since step 5b, the **Bank holidays** workflow never adds anything to another pull request (D779).

1. Open https://github.com/TomiwaPro/Prepenny/actions, tap **Bank holidays** on the left, then **Run workflow**, keeping **Branch: main**, then **Run workflow**.
2. Open the new run. **Update the built-in list in a pull request of its own** has a green tick and, while GOV.UK's list hasn't changed since, ends "Main's built-in list is GOV.UK's already, so there's nothing to do." **Keep the site's list up to date** has a green tick too.
3. Whenever GOV.UK changes its list, a Monday run opens a pull request called "Update the bank holiday list from GOV.UK" instead, with its **Check** running. Merge it once that passes. If the run has a yellow warning "Pull request not opened", follow its link, then **Create pull request** (README.md, "Bank holidays").

### 5b-8. Delete the test accounts (3 minutes)

1. On device A, tap **More**, then **Delete my account and all my data**, then **Send me a code**. Type the code from the email to `yourname+solo5@gmail.com`, type `delete`, and tap **Delete my account and all my data**. It says it's deleted.
2. Within 10 minutes, on stripe.com, **Customers**: that customer has gone, and so has its subscription. That's PrePenny asking Stripe to forget it, so nobody is ever charged for an account that has gone.
3. On device B, the same with the code sent to `yourname+tom5@gmail.com`. That account never reached Stripe.
4. Close both private windows: nothing is kept.

If a deletion can't be done, README.md part H has a query that removes test accounts by their addresses, and only those. A customer left in Stripe's test mode can be deleted there too: open it, then **Actions**, **Delete customer**. Test mode never takes real money.
