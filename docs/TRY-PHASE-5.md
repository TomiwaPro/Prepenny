# Try Phase 5

What to check by hand in Phase 5, on the live app at https://prepenny.co.uk/app/, each step's section added as it's built (D526). Your own plan isn't touched: each section makes its own test accounts and deletes them at its end. Step 5i will put the sections in one order.

You need, for every section:

- **Your phone**, device A, and **a private or incognito window** on a computer, device B.
- **Made-up "+" addresses** from your own Gmail. If your address is `yourname@gmail.com`, Gmail delivers mail for `yourname+solo5@gmail.com` to your own inbox, but PrePenny treats it as a new person. Put your own name where these steps say `yourname`.

Each step says what you should see. If something looks different, note the section, the step number and what you saw.

## Step 5b: subscriptions, in Stripe's test mode (47 minutes)

Before you start: README.md part AC done (a Stripe account in test mode, its two keys in GitHub's secrets, and the webhook), and step 5b merged. Stripe's test mode takes no real money: every card below is one of Stripe's test cards, and no real card ever works there.

You'll use two test accounts, `yourname+solo5@gmail.com` and `yourname+tom5@gmail.com`, and Stripe's test card **4242 4242 4242 4242**, with any date in the future, any 3 numbers for the security code, and any postcode.

### 5b-1. The Database workflow and Stripe (5 minutes)

1. Open https://github.com/TomiwaPro/Prepenny/actions, tap **Database**, then its newest run from `main`, then **Change the real database**. The step **Put the billing function online** has a green tick. **Tell the database where the billing function is** ends "The database knows where the billing function is." **Stripe, in test mode** ends "Stripe's test keys are in the Vault, and the prices are in Stripe and the database." then "In Stripe: products, 0 made and 2 found again; prices, 0 made and 4 found again; the customer portal's settings made." The run that failed on Sat 5 Dec made the products and prices before Stripe refused the portal's settings, and this run found them again (D781). Every later run says "products, 0 made and 2 found again; prices, 0 made and 4 found again; the customer portal's settings brought up to date."
2. On stripe.com, in test mode (the Dashboard says **Test mode** or **Sandbox** at the top), open **Product catalogue**: exactly one **PrePenny Solo**, with £2.99 a month and £24.99 a year, and one **PrePenny Couple**, with £4.49 a month and £34.99 a year. No second copy of either.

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

### 5b-4b. Changing plan on Stripe's portal, in the free trial (5 minutes)

Added with the fix to the portal's settings (D781, D782). `yourname+solo5@gmail.com` is still in its free trial, so changing plan there must take nothing until the day PrePenny said.

1. On device A, on **Subscription**, note the date in "No payment until". Tap **Update your card or see receipts**.
2. In Stripe's portal, tap the button to change your plan (it may say **Update subscription** or **Update plan**). Both PrePenny Solo and PrePenny Couple are offered, each monthly and yearly. Choose **PrePenny Couple**, monthly, and confirm. Stripe takes no payment: the free trial goes on.
3. Tap the link back to PrePenny. Within a few seconds, **Subscription** says "Couple, £4.49 a month, about £1.04 a week." and still "No payment until" the same date. On stripe.com, **Customers**, open your test customer: its subscription is still **Trialing**, now for PrePenny Couple.
4. Open the portal again and change back to **PrePenny Solo**, monthly, so 5b-6 shows Solo. Then tap **Cancel subscription** and look: Stripe asks no reason for cancelling. Don't confirm it: tap the link back to PrePenny.

Nothing to clean up here: 5b-8 deletes this test account, and Stripe forgets its customer with it.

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

## Step 5b-2: simple setup and the payday card (33 minutes)

Part 1, on the pull request's preview, before it's merged: the preview link is on the pull request, in the comment that says the preview is ready. Use a private or incognito tab on your phone, so nothing is kept. Previews have signing in off, so there are no test accounts. The example person is made up: Morgan, a shift worker paid about £520 every Friday. Sections 5b-2-5 to 5b-2-7 are for the live app, once it's merged, and use one test account.

### 5b-2-1. Setup in 5 screens (7 minutes)

1. Open the preview link. The welcome says "Set it up once, about 3 minutes." Tap **Make my plan**.
2. **Your balance** asks only what your bank shows today, and "It's overdrawn, below £0.00". Tick it: "Overdraft limit, if you have one" appears; untick it. Type 86.40 and tap **Next**.
3. **Your pay** asks how often (leave **Every week**), the next payday (Friday's date) and "About how much comes in, after tax": type 520. Tap **Next**.
4. **Home and bills**: choose **Rent**, type 650 and the 1st of next month. Tick **Phone**: it asks only Amount, Next payment, How often and How many months apart. Type 18 and a date this week, and tap **Next**.
5. **Debts**, still "Part 2 of 3: Money out", asks "Do you owe on any cards or loans?" with **Yes** and **No**, and no **Next** yet. Tap **Yes**: a card, "A debt", asks only Name; "What kind?", with **Credit card**, **Pay later, such as Klarna** and **Loan or something else**, none chosen; What you owe now; Paid each month; and Next payment. Type Credit card, 600, 50 and a date next week, and tap **Next**: it stays on Debts, with "Choose what kind of debt it is." under What kind?. Choose **Credit card** and tap **Next**.
6. **Here's your plan**, "Part 3 of 3: Your plan", says "First debt paid off" and "Credit card", with the date of its 12th payment: 11 months after the one you typed. Tap **Go to my plan**. On Home, under the balance, Left to spend says "After what's due, keeping at least £20."
7. Tap **Debts**: Credit card, £600.00, "Paid off on" the same date. Tap it, then **Change its details**: **Credit card** is already chosen under **What kind**. Type 1200 in **Limit, if it has one** and tap **Save**: the debt says "£600.00 of £1,200.00 used".

### 5b-2-1b. Setup with no debts (2 minutes)

1. Close the private tab, open a new one, and open the preview link again. Tap **Make my plan**, type 86.40 and tap **Next**.
2. Tap **Skip this step** on Your pay, and again on Home and bills.
3. On **Debts**, tap **No**: Here's your plan opens straight away.

### 5b-2-2. More, Your pay (4 minutes)

1. Tap **More**, then **Your pay**. It says "About £520.00, every Friday, next" and Friday's date.
2. Tap **My pay changes in a pattern**. Type 452 and 469, tap **Add a payday** twice, then 592 and 618, and tap **Save the pattern**. The card now says "About £452.00" and "It changes in a pattern."
3. Tap **Coming up**: the next four Fridays show £452.00, £469.00, £592.00 and £618.00, then £452.00 again. Around Christmas and New Year, payday moves to the Thursday before.

### 5b-2-3. The payday card (5 minutes)

1. Close the private tab, open a new one, and open the preview link again. Tap **Look at a payday example**. It's Fri 11 Dec 2026, Morgan's payday.
2. Home starts with "It's payday" and "What came in, what's due before Fri 18 Dec, and what's left." The box has £520.00; "Due before Fri 18 Dec" is £249.00: Phone £18.00, Council tax £131.00, Energy £72.00 and Broadband £28.00; "Left to spend until Fri 18 Dec" is £345.60.
3. Change the box to 548.20 and tap **Save what came in**. It says "£548.20 came in today." with **Change**, Left to spend is £373.80, and the balance card says about £642.80.
4. Tap **Mark paid** next to Phone: it says "Paid", and "Phone marked as paid." with **Undo**. Left to spend stays £373.80, and the balance card says about £624.80.
5. Tap **Undo**: Phone has **Mark paid** again.

### 5b-2-4. Clean up (1 minute)

Close the private tab: nothing is kept, and your own plan on the live app was never touched.

### 5b-2-5. On the live app: setup on a payday (5 minutes)

After it's merged. On device A, in a private or incognito tab, so your own plan stays as it is. Today is the payday in this section, so the card shows straight away.

1. Open https://prepenny.co.uk/. The welcome says "Set it up once, about 3 minutes." Tap **Make my plan**.
2. **Your balance**: type 86.40 and tap **Next**.
3. **Your pay**: leave **Every week**, pick today's date for the next payday, type 520, and tap **Next**.
4. **Home and bills**: tick **Phone**, type 18 and a date in the next 6 days, and tap **Next**.
5. **Debts**: tap **No**. **Here's your plan** opens. Tap **Go to my plan**.
6. Home starts with "It's payday". The box has 520.00, with "About £520.00 was planned. Change it to what your bank shows." "Due before" the same day next week is £18.00, just Phone, and "Left to spend until" that day is £568.40: £86.40 + £520.00 − £18.00, keeping £20 back.

### 5b-2-6. On the live app: the payday card on two devices (6 minutes)

1. On device A, change the box to 548.20 and tap **Save what came in**. It says "£548.20 came in today.", Left to spend is £596.60, and the balance card says "About £634.60 now".
2. Tap **More**, then **Sign up or sign in**, and sign up with `yourname+payday5@gmail.com`.
3. On device B, open a private or incognito window, go to https://prepenny.co.uk/app/, tap **More**, then **Sign up or sign in**, and sign in with `yourname+payday5@gmail.com`. Home shows the same: "£548.20 came in today." and £596.60.
4. On device B, tap **Mark paid** next to Phone. Within a few seconds, device A shows Phone as "Paid" too, and Left to spend stays £596.60 on both.

### 5b-2-7. Delete the test account (3 minutes)

1. On device A, tap **More**, then **Delete my account and all my data**, then **Send me a code**. Type the code from the email to `yourname+payday5@gmail.com`, type `delete`, and tap **Delete my account and all my data**. It says it's deleted.
2. Close both private windows: nothing is kept. This account never reached Stripe, so there's nothing to delete there.

## Fix: weekend payday in setup (5 minutes)

On the pull request's preview, before it's merged, on a **Saturday or Sunday**: the preview link is on the pull request, in the comment that says the preview is ready. Use a private or incognito tab on your phone, so nothing is kept, and there's nothing to set up. On a weekday there's nothing to see, unless a bank holiday is near, so the end-to-end tests set up on every day of the week instead (D840).

### Fix-1. A payday paid early on a Friday that has gone (4 minutes)

1. Open the preview link, tap **Make my plan**, type 267.54 and tap **Next**.
2. **Your pay**: leave **Every week**, pick this Sunday's date for **Next payday** (today's, on a Sunday), and type 520. Under the date it says "Paid early on" this weekend's Friday, "so your plan starts with the next one," and the Friday after. On Sun 6 Dec: "Paid early on Fri 4 Dec, so your plan starts with the next one, Fri 11 Dec."
3. Change **Next payday** to next Friday's date: the line goes. Change it back to this Sunday's: the line comes back.
4. Tap **Next**. **Home and bills** opens, with no "That couldn't be saved, so nothing was changed. Try again."
5. Tap **Skip this step**, then **No** on Debts, then **Go to my plan**. Home has no "It's payday" card, as no pay comes in today.
6. Tap **Coming up**: under **Next paydays**, the first is the Friday the line said, with "Pay £520.00 in".

### Fix-2. Clean up (1 minute)

Close the private tab: nothing is kept, and your own plan on the live app was never touched.
