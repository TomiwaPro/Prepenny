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

## Step 5b-3: pay later made easy (25 minutes)

On the pull request's preview, before it's merged: the preview link is on the pull request, in the comment that says the preview is ready. Use a private or incognito tab on your phone, so nothing is kept. Previews have signing in off, so there are no test accounts, and there's nothing to set up. The Klarna purchases are your made-up example. Type 5b-3-1's dates up to Fri 18 Dec 2026, while Amazon's first payment, Sat 19 Dec, is still to come; 5b-3-3's example is always Fri 18 Dec, so it works any day.

### 5b-3-1. Three Klarna purchases in setup (8 minutes)

1. Open the preview link, tap **Make my plan**, type 86.40 and tap **Next**. Tap **Skip this step** on Your pay, and again on Home and bills.
2. **Debts**: tap **Yes**. Type Temu for **Name** ("What you bought, for example Trainers.") and choose **Pay later, such as Klarna**. The boxes change: **Which company?** (Klarna, Clearpay, PayPal, Another), **Each payment**, **How often?** (Every month, Every 2 weeks, Every week, none chosen), **Next payment**, **Last payment** ("As your pay-later app shows it.") and a tick, **The last payment is a different amount**. There's no **What you owe now**.
3. Tap **Next** without filling them in. It stays on Debts, with "Choose the company.", "Type each payment, for example 39.00.", "Choose how often it's paid." and "Choose a date." under each date.
4. Choose **Klarna**, type 39.00, choose **Every month**, and pick Fri 25 Dec 2026 for **Next payment** and Sat 25 Dec 2027 for **Last payment**. Under them: "13 payments: £507.00 left, paid off on Sat 25 Dec 2027."
5. Tap **Add another debt**: Samsung, **Pay later, such as Klarna**, **Klarna**, 45.00, **Every month**, Sun 3 Jan 2027 and Wed 3 Nov 2027: "11 payments: £495.00 left, paid off on Wed 3 Nov 2027."
6. Tap **Add another debt**: Amazon, **Pay later, such as Klarna**, **Klarna**, 128.00, **Every month**, Sat 19 Dec 2026 and Tue 19 Jan 2027. Tick **The last payment is a different amount** and type 111.00 in **Amount of the last payment**: "2 payments: £239.00 left, paid off on Tue 19 Jan 2027."
7. Tap **Next**. **Here's your plan** says "First debt paid off" and "Amazon, Tue 19 Jan 2027". Tap **Go to my plan**.
8. Tap **Debts**. **Owed now** is £1,241.00, "Debt-free on Sat 25 Dec 2027". Under **Each debt**: "Klarna", "£1,241.00 left in all", then Amazon £239.00, "Paid off on Tue 19 Jan 2027"; Samsung £495.00, "Paid off on Wed 3 Nov 2027"; and Temu £507.00, "Paid off on Sat 25 Dec 2027".

### 5b-3-2. Add a debt, with a company typed in (3 minutes)

1. Still on **Debts**, tap **Add a debt**. **Pay-later purchase** is already chosen, with the same boxes; **Pay-later card or other plan** is the form it had before.
2. Type Shoes, choose **Another** and type Zilch in **The company's name**. Type 25.00, choose **Every 2 weeks**, and pick Tue 22 Dec 2026 and Tue 19 Jan 2027: "3 payments: £75.00 left, paid off on Tue 19 Jan 2027."
3. Tap **Add this debt**: "Shoes added." **Owed now** is £1,316.00, and "Zilch", "£75.00 left in all" is its own group, with Shoes in it.

### 5b-3-3. The pay-later example (10 minutes)

1. Close the private tab, open a new one, and open the preview link again. Tap **Look at a pay-later example**. It's Fri 18 Dec 2026, Morgan's payday, with the three Klarna purchases typed in the evening before.
2. Home starts with "It's payday". "Due before Thu 24 Dec" has **Amazon (Klarna)**, £128.00, Sat 19 Dec, and "Left to spend until Thu 24 Dec" is £737.60.
3. Tap **Coming up**: Amazon (Klarna) is in this pay's list on Sat 19 Dec. Open the next one, from Thu 24 Dec: Temu (Klarna), £39.00, Fri 25 Dec. Each payment is its own line on its own day.
4. Tap **Debts**: "Klarna", "£1,241.00 left in all", with Amazon, Samsung and Temu, as in 5b-3-1.
5. Tap **Temu**. It says "Pay-later plan from Klarna" and £507.00, with **Change its payments** and no **Update from statement**.
6. Tap **Change its payments**: "Type its payments as your pay-later app shows them. PrePenny works out what's left." The boxes start as planned: Klarna, 39.00, Every month, Fri 25 Dec 2026 and Sat 25 Dec 2027.
7. Change **Last payment** to Fri 25 Jun 2027: "7 payments: £273.00 left, paid off on Fri 25 Jun 2027." Tap **Save its payments**: "Temu's payments changed." with **Undo**. Temu says £273.00, "£0.00 paid of £273.00".
8. Tap **Undo**: Temu is £507.00 again, paid off on Sat 25 Dec 2027.

### 5b-3-4. Clean up (1 minute)

Close the private tab: nothing is kept, and your own plan on the live app was never touched. There are no test accounts to delete, as the preview has signing in off.

### 5b-3-5. On the live app (3 minutes)

After it's merged, on device A, in a private or incognito tab, so your own plan stays as it is. No test account is needed.

1. Open https://prepenny.co.uk/, tap **Make my plan**, type 86.40, then **Skip this step** twice.
2. **Debts**: **Yes**, then a purchase of your own made up, such as Trainers, **Klarna**, 40.00, **Every month**, next payment a date next week, from the 1st to the 28th of its month, and last payment the same day 2 months after it: "3 payments: £120.00 left, paid off on" that last day.
3. Tap **Next**, then **Go to my plan**, then **Debts**: "Klarna", "£120.00 left in all", with Trainers in it.
4. Close the private tab: nothing is kept.

## Step 5b-4: pay is what came in, and three kinds of debt (20 minutes)

Nothing to set up. On the pull request's preview, before it's merged: the preview link is on the pull request, in the comment that says the preview is ready. Use a private or incognito tab on your phone, so nothing is kept. Previews have signing in off, so there are no test accounts. The examples are made up and always on the same day, so this works any day.

### 5b-4-1. Home, More and Your pay (5 minutes)

1. Open the preview link and tap **Look at an example plan**.
2. Home has three buttons: **Update balance** across the top, then **Add a payment** and **I spent** side by side. There's no **Overtime or missed shift**. Tap each: each opens its own sheet; close it.
3. Tap **More**. Under **Your plan** there's **Your pay**, "Pay pattern and other income", and no **Pay calculator** or **Your job**.
4. Tap **Your pay**. Under **Make your plan more exact**: **My pay changes in a pattern**, **Put part of it aside, such as for tax**, **Add another income** and **Which is your main pay?**. There's no **Overtime and missed shifts**.
5. In the address bar, add `app/pay/` after the preview's address and open it: it goes to **Your pay**. The same for `app/job/`.

### 5b-4-2. On payday, type what came in (3 minutes)

1. Close the private tab, open a new one, open the preview link and tap **Look at a payday example**. Home starts with "It's payday".
2. **What came in** says "About £520.00 was planned." Pretend extra shifts made it more: type 548.20 and tap **Save what came in**. The card says "£548.20 came in today."
3. Tap **More**, then **Help centre**, then **On payday, Home shows what came in and what's due**: "Extra shifts or fewer hours just mean typing what came in."

### 5b-4-3. The three kinds of debt (8 minutes)

1. Close the private tab, open a new one, open the preview link, tap **Make my plan**, type 86.40 and tap **Next**. Tap **Skip this step** on Your pay, and again on Home and bills.
2. **Debts**: tap **Yes** and type Credit card for **Name**. **What kind?** has three choices, none chosen, each with its line:
   - **Card with a limit**: "One bill each month, up to a limit. For example a credit card, or Klarna Card."
   - **Pay later**: "Each thing you bought is paid in set payments. For example Klarna Pay in 3, Clearpay, Zilch."
   - **Loan or something else**: "A bank loan, car finance, or money owed to family."
3. Tap **Next** without choosing: "Choose what kind of debt it is."
4. Choose **Card with a limit**, type 600 for **What you owe now**, 50 for **Paid each month**, and a date next week for **Next payment**. Tap **Next**, then **Go to my plan**.
5. Tap **Debts**, then **Add a debt**: the same three kinds, none chosen. Type Klarna Card for **Name** and choose **Card with a limit**. It asks **Which company, if any?**: choose **Klarna**. Type 120 for **What you owe now** and 500 for **Limit, if it has one**, tick **I don't have payments planned for it yet**, and tap **Add this debt**: "Klarna Card added."
6. "Klarna" is a group, with Klarna Card in it: "£120.00 of £500.00 used". Tap it: "Card with a limit from Klarna".

### 5b-4-4. Debts made before (2 minutes)

1. Close the private tab, open a new one, open the preview link and tap **Look at an example plan**, then **Debts**.
2. Tap **Credit card**: "Card with a limit". Back to Debts, tap **Sofa finance**: "Pay later". Back again, tap **Family loan**: "Loan or something else, in euros". Every amount is as it was before this step.

### 5b-4-5. The pay calculator on the website (1 minute)

1. Open the preview link with `pay-calculator/` after it. Fill in some hours and a rate, then tap **Work out take-home pay**.
2. It shows the take-home pay, and nothing offers to start a plan or fill anything in.

### 5b-4-6. Clean up (1 minute)

Close the private tab: nothing is kept, and your own plan on the live app was never touched. There are no test accounts to delete, as the preview has signing in off.

After it's merged, open PrePenny on your own phone with a signal: within a minute or two it updates itself, and Home has the three buttons. Your plan's figures are the same as before.

## Step 5b-5: debts that end by themselves (27 minutes)

Nothing to set up. On the pull request's preview, before it's merged: the preview link is on the pull request, in the comment that says the preview is ready. Use a private or incognito tab on your phone, so nothing is kept. Previews have signing in off, so there are no test accounts. Sam's example is always on Sun 25 Oct 2026, so the dates below work any day.

### 5b-5-1. A loan says when it's paid off (4 minutes)

1. Open the preview link, tap **Look at an example plan**, then **Debts**, then **Add a debt**.
2. Choose **Loan or something else**. Type 1000 for **What you owe now**, 300 for **Each payment** and 26/12/2026 for **Next payment**, and choose **Every month, or every few months**. There's no **When it ends**. Under the dates: "4 payments, the last one £100.00 on Fri 26 Mar 2027. Then this debt is paid off." In the same box, under it: "No interest is counted. If it has interest, type its interest rate above."
3. Type Car loan for **Name**: the line now says "Then Car loan is paid off."
4. Change **Each payment** to 250: "4 payments, last on Fri 26 Mar 2027. Then Car loan is paid off." Change it back to 300.
5. Tap **Add this debt**. Car loan says "Paid off on Fri 26 Mar 2027". Tap it: under **Left now**, "No interest added, because no rate is saved". 4 payments, and the last, Fri 26 Mar 2027, is −£100.00 and says "Last payment: what's left". Nothing comes after it.

### 5b-5-2. Paying extra moves the end (3 minutes)

1. Tap **Home**, then **Add a payment**. Type Extra for **Name**, 300 for **Amount** and 15/01/2027 for **Next payment**, and choose **Once**.
2. Choose **Debt** for **Type**, then **Debt: Car loan** under **Paying off a debt, or saving towards a goal**. Under it: "1 payment, on Fri 15 Jan 2027. Car loan is paid off on Fri 26 Feb 2027." and "No interest is counted. If it has interest, add its rate in the Debts tab." Tap **Add payment**.
3. Tap **Debts**: Car loan now says "Paid off on Fri 26 Feb 2027", a month sooner. Tap it: its last payment is Fri 26 Feb 2027, −£100.00, "Last payment: what's left".
4. Tap **Home**, then **Add a payment**, and type Phone, 20, and a date, every month. An ordinary bill still asks **When it ends**. Close it.

### 5b-5-3. A payment smaller than the interest (4 minutes)

1. Tap **Debts**, then **Add a debt**. Type Store card for **Name**, choose **Card with a limit**, type 600 for **What you owe now**, tick **I don't have payments planned for it yet**, and tap **Add this debt**.
2. Tap **Store card**, then **Change its details**. Type 24.9 for the interest rate and 10 for the statement day, and tap **Save**.
3. Tap **Add a payment** on its page. Type 10 for **Amount** and 26/12/2026 for **Next payment**, choose **Every month, or every few months** and **Keep the date**, and choose **Debt: Store card** if it isn't already. Under it: "At this amount, Store card is never paid off. The interest is as much as each payment, or more." Its rate is saved, so there's no line about interest.
4. Change **Amount** to 50: "15 payments, the last one £14.07 on Sat 26 Feb 2028. Then Store card is paid off. This includes interest, so it's an estimate." Close it without saving.

### 5b-5-4. Sam's Credit card (2 minutes)

1. Close the private tab, open a new one, open the preview link, tap **Look at an example plan**, then **Debts**, then **Credit card**.
2. It's paid off on Wed 15 Mar 2028, as before. That payment is now −£20.99, not −£25.00, and says "Last payment: what's left", with no button to fix it. Nothing comes after it: before this step, seven more £25.00 payments followed, to Sun 15 Oct 2028.
3. Tap **Sofa finance**, a pay-later purchase: its payments are as typed from the pay-later app, as before.

### 5b-5-5. Setup's Debts step (2 minutes)

1. Close the private tab, open a new one, open the preview link, tap **Make my plan**, type 86.40 and tap **Next**. Tap **Skip this step** on Your pay, and again on Home and bills.
2. **Debts**: tap **Yes**, type Credit card, choose **Card with a limit**, type 600 for **What you owe now**, 50 for **Paid each month**, and a date next week for **Next payment**. Under it, a line says "12 payments, last on", a date 11 months after that one, then "Then Credit card is paid off." In the same box, under it: "No interest is counted. If it has interest, add its rate in the Debts tab." Setup asks no rate.

### 5b-5-6. A loan's interest rate (6 minutes)

Your decisions D868 and D869.

1. Close the private tab, open a new one, open the preview link, tap **Look at an example plan**, then **Debts**, then **Add a debt**.
2. Choose **Loan or something else**. Type Car loan for **Name**, 5000 for **What you owe now**, 200 for **Each payment** and 26/12/2026 for **Next payment**, and choose **Every month, or every few months**. In the box under the dates: "25 payments, last on Tue 26 Dec 2028. Then Car loan is paid off." and "No interest is counted. If it has interest, type its interest rate above."
3. Scroll up: under **What it started at, if you know** there's a box **Interest rate a year, if any**, "As a percentage, for example 9.9." Type 9.9. The second line goes, and the first says "28 payments, the last one £171.14 on Mon 26 Mar 2029. Then Car loan is paid off. This includes interest, so it's an estimate."
4. Clear the rate: the second line comes back, with 25 payments. Type 9.9 again and tap **Add this debt**.
5. Tap **Car loan**. There's no "No interest added" line. Each payment is followed by "Interest, estimate": the first, Sat 26 Dec, is +£39.60, then +£38.28 on Tue 26 Jan 2027. The Debts tab looks 24 months ahead, so the last rows are Tue 26 Sep 2028, and the top says "£1,148.01 still left on Wed 25 Oct 2028".
6. Tap **Change its details**: **Interest rate a year, if any** says 9.9. Clear it and tap **Save**. Under **Left now**: "No interest added, because no rate is saved", and the "Interest, estimate" rows have gone.

### 5b-5-7. A last payment you type is kept (5 minutes)

Your decision D867.

1. Close the private tab, open a new one, open the preview link, tap **Look at an example plan**, then **Debts**, then **Add a debt**. As in 5b-5-1, add Car loan: **Loan or something else**, 1000, 300 a month from 26/12/2026. Tap **Add this debt**, then **Car loan**.
2. Its last payment, Fri 26 Mar 2027, is −£100.00, "Last payment: what's left". Say the lender's letter says the last payment is £180.00. Tap that payment, type 180 for **Amount**, leave **Just this one** chosen, and tap **Save**. "Car loan changed for just this one."
3. That payment is now −£180.00, as typed, and says "£80.00 more than what's left" and "Paid off", with a button "Make it £100.00 and stop after it". Don't tap it. Nothing comes after it, and Car loan is still paid off on Fri 26 Mar 2027.
4. Tap the payment again, type 50 for **Amount**, and tap **Save**. It's −£50.00, as typed, with no line about what's left. A new last payment follows, Mon 26 Apr 2027, −£50.00, "Last payment: what's left": a typed amount less than what's left changes nothing else. Car loan is now paid off on Mon 26 Apr 2027.

### 5b-5-8. Clean up (1 minute)

Close the private tab: nothing is kept, and your own plan on the live app was never touched. There are no test accounts to delete, as the preview has signing in off.

After it's merged, open PrePenny on your own phone with a signal: within a minute or two it updates itself. If one of your debts is a card or a loan, its payments now stop on the day it's paid off, and the last one is what's left, unless you typed its amount yourself. Nothing before that day changes. A loan with no rate saved now says "No interest added, because no rate is saved": add its rate in **Change its details** if it has interest.

## Tidy-up: security alerts and a security policy (4 minutes)

No test accounts, so nothing to clean up.

1. **Switch on private reports,** before or after merging. Signed in to GitHub, open https://github.com/TomiwaPro/Prepenny/settings/security_analysis, find **Private vulnerability reporting** and tap **Enable**. It then says **Disable**. GitHub changes its menus now and then, so a word may be slightly different.
2. **After merging,** open https://github.com/TomiwaPro/Prepenny/security/policy: it shows the page "Security", with the two ways to tell PrePenny.
3. **The alerts:** a few minutes after merging, open https://github.com/TomiwaPro/Prepenny/security/dependabot: the 5 alerts have gone from **Open**.
4. **Step 5b-5 goes live with this one** (D871). About an hour after merging, do step 5b-5's section above.

## Step 5c: founders, refer a friend and a free month (53 minutes)

Before you start: step 5c merged, and its **Database** run has a green tick (5c-1). Stripe is still in test mode, so no real money moves.

You'll use:

- `yourname+found5c@gmail.com` on device A: a founder.
- `yourname+friend5c@gmail.com` on device B: one of your own addresses, which can't be your friend.
- **A second address of your own that isn't a "+" or dotted version of your Gmail**, such as a free Outlook.com address, written `sam@example.com` below: the friend. PrePenny treats every `yourname+…@gmail.com` as you, so only another address can show a referral working.
- Stripe's test cards: **4242 4242 4242 4242** for the founder and **5555 5555 5555 4444** for the friend, each with any date in the future, any 3 numbers and any postcode. Two different cards, as the same card can't give free months (D823).

### 5c-1. The Database workflow and Stripe (5 minutes)

1. Open https://github.com/TomiwaPro/Prepenny/actions, tap **Database**, then its newest run from `main`, then **Change the real database**. **Stripe, in test mode** ends "In Stripe: products, 1 made and 2 found again; prices, 2 made and 4 found again; the customer portal's settings brought up to date; invoice.paid added to the webhook's messages." Every later run says "products, 0 made and 3 found again; prices, 0 made and 6 found again" and "the webhook already sends invoice.paid."
2. If instead the run has a yellow warning **Stripe's messages**, do README.md part AD, then carry on.
3. On stripe.com, in test mode, **Product catalogue**: **PrePenny Founders**, with £1.99 a month and £14.99 a year, beside PrePenny Solo and PrePenny Couple. No second copy of any.
4. **Settings**, then **Payments**, then **Payment methods**: a setting called **PrePenny: card only**, with **Cards**, **Apple Pay** and **Google Pay** on, and everything else (Klarna, Link, Revolut Pay and so on) off.
5. **Developers** (or **Workbench**), **Webhooks** (or **Event destinations**), then PrePenny's: its events are `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` and `invoice.paid`.

### 5c-2. The founders' price (10 minutes)

On device A, in a private or incognito tab.

1. Open https://prepenny.co.uk/, tap **Make my plan**, type a balance and tap **Next**. Tap **Skip this step** on Your pay and on Home and bills, **No** on Debts, then **Go to my plan**. Tap **More**, then **Sign up or sign in**, and sign up with `yourname+found5c@gmail.com`.
2. Tap **Subscription**. Note the date in "Free trial: 30 days left, until" a date. Tap **Subscribe**. Under "Who's it for?", **Solo at the founders' price: just me** is chosen, with "500 of 500 founders' places left. You keep this price while you stay subscribed." (fewer than 500 if you've tried it before). "Every month: £1.99, about 46p a week" is chosen, and "Every year: £14.99, about 29p a week" is there too.
3. Under "Which day of the month?", choose the day of the date you noted, so your first payment is the day your trial ends. (If that's the 29th, 30th or 31st, choose any day, and do 5c-3 on another day of the month.) Tap **Continue to Stripe**.
4. Stripe's page says **Test mode**, "PrePenny Founders" and £1.99. The ways to pay are a card, and Apple Pay or Google Pay if this phone has one. No Klarna, Link or Revolut Pay. Pay with **4242 4242 4242 4242**.
5. Back on **Subscription**: "You've subscribed to Founders.", "Founders, £1.99 a month, about 46p a week." and "You have one of the 500 founders' places. You keep this price while you stay subscribed."
6. On device B, in a private window, open https://prepenny.co.uk/, make a plan as in step 1 and sign up with `yourname+friend5c@gmail.com`. **More**, **Subscription**, **Subscribe**: one fewer place left than in step 2. Close the sheet with **Close**.
7. On device A, **More**, **Cancel my subscription**. The sheet also says "You'll lose the founders' price. If you subscribe again, it's £2.99 a month, about 69p a week." Tap **Keep my subscription**.
8. On **Subscription**, tap **Update your card or see receipts**. Stripe's portal offers PrePenny Founders and PrePenny Couple only. Don't change anything; tap the link back to PrePenny.

### 5c-3. "Can't afford it this month" (5 minutes)

On device A, still `yourname+found5c@gmail.com`, whose first payment is in 30 days.

1. On **Subscription**, a card **Can't afford it this month** says "If you can't afford it this month, your £1.99 on" the first payment's date "can move to" the same day a month later, "Nothing extra to pay, and no questions." and "You can do this 3 times a year."
2. Tap **Can't afford it this month**. Nothing asks why. Within a few seconds: "Done. Your next payment is £1.99 on" the new date. The card goes, as the next payment is now more than a month away.
3. On stripe.com, **Customers**, open this customer: its subscription is **Trialing** until the new date.

### 5c-4. Refer a friend (18 minutes)

1. On device A, **More**: under **Subscription**, **Refer a friend**, "You both get a free month". Tap it. **Your link** shows `https://prepenny.co.uk/app/#friend=` and 8 letters and numbers, and "Your code:" the same 8. Note the code. "How it works" has 3 lines, and "Free months from friends this year: 0 of 12."
2. Tap **Copy link**: "Link copied."
3. Under "A friend's code", type your own code and tap **Use this code**: "That's your own code. Send it to a friend instead."
4. On device B (`yourname+friend5c@gmail.com`), **More**, **Refer a friend**. Type the code from step 1 and tap **Use this code**: "That's your own code. Send it to a friend instead." Both addresses are yours, so they can't refer each other.
5. On a third private window (device B again is fine, after closing its window), open the link from step 1, typed in full. PrePenny opens on **Make my plan**, and the address bar no longer shows `#friend=`. Go through every screen of setup, as a friend would:
   - Tap **Make my plan**, type 86.40 and tap **Next**.
   - **Your pay**: leave **Every week**, pick today's date for the next payday, whatever day it is, and type 520. On a Saturday, Sunday or bank holiday, a line under the date says "Paid early on" the working day before, "so your plan starts with the next one," and the day the next pay comes (D840). Tap **Next**.
   - **Home and bills**: type 650 for Rent and the 1st of next month. Tick **Phone**, type 18 and a date in the next few days, then **Next**.
   - **Debts**: tap **Yes**, type Credit card, choose **Credit card** under **What kind?**, then 600, 50 and a date next week, then **Next**.
   - **Here's your plan** says "First debt paid off" and "Credit card". Tap **Go to my plan**: on a weekday that isn't a bank holiday, Home starts with "It's payday". On a weekend or bank holiday it doesn't, as that pay came the working day before; it starts with "It's payday" on the day the line under the date named.

   Then sign up from **More** with `sam@example.com` (your second address).
6. **More**, **Subscription**: "A friend referred you. Once your first payment goes through, you both get a free month." On device A, reload **Refer a friend**: "1 friend is waiting for their first payment."
7. To see the free months without waiting 30 days, end this friend's trial: on supabase.com, **prepenny**, **SQL Editor**, **New query**, paste this with your second address in place of `sam@example.com`, and **Run**. It says "Success. No rows returned".

   ```sql
   update app.trials set ends_at = now()
   where person_id = (select id from auth.users where email = 'sam@example.com');
   ```

8. On the friend's window, reload, then **Subscribe**. Choose today's day of the month (on the 29th to the 31st, do this step another day), so the whole price is taken now. Pay with **5555 5555 5555 4444**.
9. Within a minute, reload **Subscription**: "A friend referred you, so you have a free month. Your next payment is now on" a date two months away. **Refer a friend**: "A friend referred you, and you both got a free month."
10. On device A, reload **Subscription**: "A friend's first payment went through, so you have a free month. Your next payment is now on" a month after the date in 5c-3. **Refer a friend**: "Free months from friends this year: 1 of 12."

### 5c-5. Support's free month, and the counts (5 minutes)

On device C, the support dashboard at https://admin.prepenny.co.uk, signed in as support.

1. **Usage** also shows "Billing emails sent in the last 24 hours, out of 20 a day at most", "Billing emails waiting to go" and "Founders' places left".
2. Find `yourname+found5c@gmail.com`. Its **Subscription** card says "Plan type: Solo at the founders' price, paid every month", "Founders' place: theirs, while they stay subscribed", "\"Can't afford it this month\" used in the last 12 months: 1 of 3", "Free months from friends in the last 12 months: 1 of 12" and "Referred 1 friend", and under **Free months**, each one with what it did.
3. Under **Actions**, tap **Give a free month**. It asks "Give a free month?" Tap **Give a free month**: "Free month given: their next payment moves a month later." **What support did** shows "Gave a free month, at" the time.
4. On device A, reload **Subscription**: "PrePenny has given you a free month. Your next payment is now on" a month later again. No email comes for it: **Actions** says "apart from a free month".

### 5c-6. The email before a trial ends (5 minutes, then up to an hour's wait)

1. On supabase.com, **SQL Editor**, run this, which makes `yourname+friend5c@gmail.com`'s trial end in 2 days:

   ```sql
   update app.trials set ends_at = now() + interval '2 days'
   where person_id = (select id from auth.users where email = 'yourname+friend5c@gmail.com');
   ```

2. Within the hour (emails go at 37 minutes past), your inbox gets "Your PrePenny free trial ends on" that day: "Your free trial ends on" the day, "When it ends, nothing is deleted. You can still see your plan, update your balance, tick payments and get warnings.", "To keep changing your plan, subscribe from £1.99 a month, about 46p a week. Nothing is taken unless you subscribe.", a **See how to subscribe** button, and "We send this once, before your free trial ends."

The emails before a first payment and before a yearly renewal follow the same pattern, and the end-to-end tests check their words (D825).

### 5c-7. Delete the test accounts (5 minutes)

1. On each window, **More**, **Delete my account and all my data**, with the code sent to `yourname+found5c@gmail.com`, `yourname+friend5c@gmail.com` and `sam@example.com`.
2. Within 10 minutes, on stripe.com, **Customers**: the founder's and the friend's customers have gone, with their subscriptions.
3. The founders' place stays taken, by nobody, as places never come back (D819): **Usage** shows one fewer. Every test place, subscription and free month is cleared before launch, with the live keys (D816, launch checklist item 12).
4. Close every private window.

If a deletion can't be done, README.md part H has a query that removes test accounts by their addresses, and only those.

## Step 5d: places for organisations (50 minutes)

Before you start: step 5d merged, and its **Database** run has a green tick (5d-1). Stripe is still in test mode, so no real money moves.

You'll use:

- `yourname+places5d@gmail.com` on device A, in a private or incognito tab: an organisation, Riverside Homes.
- `yourname+sam5d@gmail.com` on device B, in a private window: someone who joins.
- Stripe's test card **4242 4242 4242 4242**, with any date in the future, any 3 numbers and any postcode.
- supabase.com, **prepenny**, **SQL Editor**, for a few short queries that save you waiting until tomorrow morning or a year, or signing up five people.

### 5d-1. The Database workflow and Stripe (5 minutes)

1. Open https://github.com/TomiwaPro/Prepenny/actions, tap **Database**, then its newest run from `main`, then **Change the real database**. **Stripe, in test mode** ends "In Stripe: products, 1 made and 3 found again; prices, 1 made and 6 found again; the customer portal's settings brought up to date; the messages PrePenny needs were added to the webhook." If there's a yellow warning **Stripe's messages**, do README.md part AD first.
2. On stripe.com, in test mode, **Product catalogue**: **PrePenny place for one person**, £18.00 a year. No second copy.
3. Check the one setting in README.md, part AE: if all retries for a payment fail, **cancel the subscription**.

### 5d-2. Get 10 places (8 minutes)

On device A.

1. Open https://prepenny.co.uk/. Under **Already have an account? Sign in** is **For organisations**. Tap it.
2. "£1.50 a person a month, paid once a year: £18.00 for each place." Under **How many places?**, type 9 and tap **Get these places**: "Type a number from 10 to 1,000, for example 25." Type 10: "10 places: £180.00 a year." Read the rest of the page. Under **What you see, and what you never see** it says "While fewer than 5 are in use, you see only that it's fewer than 5. That helps protect the first people who join." Then tap **Get these places**.
3. **Sign in for your organisation** says "You chose 10 places, £180.00 a year. Sign in first, then pay." Type `yourname+places5d@gmail.com`, tap **Send me a code**, and type the 6-digit code from the email. The email says "Or open this link on the phone or computer you're signing in on:".
4. **Name your organisation**: type Riverside Homes and tap **Save**.
5. **Get places** says "10 places: £180.00 today, then once a year on the same date until you stop." Tap **Continue to Stripe**. Stripe's page shows £180.00 a year and a card only, with Apple Pay or Google Pay if this phone has one. Pay with **4242 4242 4242 4242**.
6. Back on PrePenny: "Paid. You have 10 places. Share your link below.", "Fewer than 5 of 10 places in use", and "Next payment: £180.00 on" today's date next year.

### 5d-3. Sam joins (8 minutes)

1. On device A, tap **Copy link** and send it to device B (an email to yourself is fine).
2. On device B, open the link. Before anything asks you to sign in, it says "Riverside Homes has paid for places on PrePenny.", then **What Riverside Homes can see**, **What they could still work out** and **What they never see**. Check you'd trust it if you were Sam.
3. Tap **Sign up or sign in** and sign up with `yourname+sam5d@gmail.com`. You come back to the link's page. Tap **Use my place**: "You have your place through Riverside Homes."
4. Tap **Open PrePenny** and make a short plan (a balance, then skip the rest). **More**, then **Subscription**: "You have a place through Riverside Homes. Everything works, and you pay nothing.", "It's paid for until" the date from 5d-2, and "Riverside Homes only sees how many places are in use, never who has one." There's no **Subscribe**.

### 5d-4. What the organisation sees (8 minutes)

1. On device A, load the page again. It still says "Fewer than 5 of 10 places in use" and "Counted once a day, at 6am." Nothing says anyone has joined.
2. To count now, as if it were tomorrow morning, run this in the **SQL Editor**, then wait up to 10 minutes:

   ```sql
   update app.organisations set counted_at = counted_at - interval '1 day'
   where id = (select id from auth.users where email = 'yourname+places5d@gmail.com');
   ```

3. Check the count was made, in the **SQL Editor**. It answers 1: that's Sam.

   ```sql
   select counted from app.organisations
   where id = (select id from auth.users where email = 'yourname+places5d@gmail.com');
   ```

4. Load the page on device A again. It says exactly the same as before Sam joined: "Fewer than 5 of 10 places in use". Look at every part of the page: there's no name, email address, time or smaller number anywhere, and nothing to tap that shows more.
5. To see the number as it shows from 5 on, without signing up four more people, lower the setting for a minute. It's for every organisation, so only do this while your test one is the only one:

   ```sql
   update app.place_settings set shown_from = 1;
   ```

   Load the page on device A again: "1 of 10 places in use".
6. **Put it straight back**, then load the page once more: "Fewer than 5 of 10 places in use".

   ```sql
   update app.place_settings set shown_from = 5;
   ```

### 5d-5. More places, fewer places and a new link (8 minutes)

On device A.

1. Under **Add or remove places**, type 15. As you bought the places today, it says "5 more places: £90.00 today, for the 365 days left of your 365-day year." and what a year costs from the renewal: £270.00. (366 days if a 29 February is in the year.) Tap **Continue to Stripe** and pay with the same card: "Paid. You have 15 places. Share your link below."
2. Type 12: "You keep all 15 places until" the renewal, then "you have 12 places, for £216.00 a year. Nothing is paid back for this year." Tap **Change to 12 places**. **Payments** now says £216.00 for 12 places.
3. Type 15 again and tap **Keep 15 places**: "Done. You keep your 15 places."
4. Tap **Replace the link**, then **Yes, replace it**. On device B, open the old link in a new tab: "This link has stopped working. It may have been replaced by a new one, or the places may have ended." On **Subscription**, Sam's place is still there.
5. Tap **Update your card or see invoices**. Stripe's page shows the card and the invoice, and no way to change or cancel anything else. Go back.

### 5d-6. The end date, without waiting a year (up to an hour's wait)

1. On device A, **Payments**, tap **Stop renewing**, then **Yes, stop renewing**: "Done. Your places end on" the renewal date. On device B, **Subscription** now says "It ends on" that date, and "Nothing in your plan is deleted, and you can subscribe if you want to carry on." **Subscribe** is there.
2. In the **SQL Editor**, run this. It ends Sam's own free trial, and moves the end of the places to 3 days from now:

   ```sql
   update app.trials set ends_at = now()
   where person_id = (select id from auth.users where email = 'yourname+sam5d@gmail.com');
   update app.organisations set ends_at = now() + interval '3 days'
   where id = (select id from auth.users where email = 'yourname+places5d@gmail.com');
   ```

3. Within the hour (emails go at 37 minutes past), Sam gets the email "Your PrePenny place ends on" that day. Its words are below.
4. On stripe.com, in test mode, **Customers**, open Riverside Homes, open its subscription, and cancel it **Immediately**, with no refund.
5. After a minute, on device B, load Home again. It says "Your place through Riverside Homes has ended." and "You can still update your balance and tick payments. To change your plan, subscribe." Update the balance: it works. On device A, load the page again: **Your places have ended**.

### 5d-7. The loan's rate box (2 minutes)

On your own phone, in your own plan: **Debts**, **Add a debt**, choose **Loan or something else**, type `abc` under **Interest rate a year, if any** and tap **Add this debt**: under the box, "Type the rate as a percentage, for example 9.9.", the same example as its hint. Choose **Card with a limit** and do the same: "for example 24.9." Close without saving, so nothing in your plan changes.

### The emails' words

The tests check these. Amounts and dates are examples.

**To the organisation, about a month before a renewal.** Subject: "Your PrePenny places renew on Sat 1 Jan". "Your places renew on Sat 1 Jan". "Stripe will take £180.00 on Sat 1 Jan for 10 places for another year, at £18.00 a place." "To have more or fewer places, or to stop, open your places before then. If you stop, nothing is taken." Button: **Open your places**. "We email about a month before a yearly payment, so it's never a surprise."

**To the organisation, when a yearly payment doesn't go through.** Subject: "The payment for your PrePenny places didn't go through". "Your payment didn't go through". "Stripe couldn't take £180.00 for 10 places for this year. It will try again over the next few days." "To keep your places, open them and update your card. Everyone who has joined keeps their place while Stripe is still trying. If the payment never goes through, all the places end." Button: **Open your places**. "We email when a payment for your places doesn't go through."

**To someone whose place is about to end.** Subject: "Your PrePenny place ends on Sat 1 Jan". "Your place ends on Sat 1 Jan". "Riverside Homes has paid for your place until then. When it ends, nothing is deleted. You can still see your plan, update your balance, tick payments and get warnings." "To keep changing your plan, subscribe from £1.99 a month, about 46p a week. Nothing is taken unless you subscribe." Button: **See how to subscribe**. "We send this once, before your place ends."

**The organisation's sign-in email** is the usual one, with one line changed: "Or open this link on the phone or computer you're signing in on:".

### 5d-8. Delete the test accounts (4 minutes)

1. On device B, **More**, **Delete my account and all my data**, with the code sent to `yourname+sam5d@gmail.com`.
2. On device A, under **Your organisation**, tap **Delete this sign-in**, then **Yes, delete it**: "Deleted. PrePenny keeps nothing about your organisation." It's only there once the places have ended (5d-6). If you stopped before that, cancel the subscription on stripe.com first, as in 5d-6 step 4.
3. Within 10 minutes, on stripe.com, **Customers**: Riverside Homes has gone.
4. In the **SQL Editor**, check the setting from 5d-4 is back. It answers 5:

   ```sql
   select shown_from from app.place_settings;
   ```

5. Close every private window.

If a deletion can't be done, README.md part H has a query that removes test accounts by their addresses, and only those. It works for an organisation's address too.
