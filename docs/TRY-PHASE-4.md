# Try Phase 4

What to check by hand in Phase 4, in one walkthrough, on the live app at https://prepenny.co.uk/app/, once step 4q is merged (each step added its own section as it was built, D526; step 4q put them in this order, D746). Step 4q-2, the owner's answers to questions 41 and 42, adds Part B6, which can be done on its own at any time. Your own plan isn't touched: the test accounts are made in Part C and deleted at the very end.

It takes about 5 hours in all, so it's in parts, each a good place to stop and come back to:

| Part | What | Time |
| --- | --- | --- |
| A | On GitHub and Supabase: nothing to tap in the app | 15 minutes |
| B | On your own phone, with Sam's example plan and no account | 90 minutes |
| C | Jess and Tom, two test accounts on two devices, step by step | 3 hours |
| D | The checks that need a later day or a later update | 25 minutes, over a few days |
| E | Delete the test accounts | 2 minutes |

You need:

- **Your phone**, device A, playing Jess in Part C.
- **A private or incognito window** on a computer, device B, playing Tom.
- **An ordinary browser window on a computer**, device C, for the support dashboard and the status page (from Part C, step 4j).
- **Two made-up "+" addresses** from your own Gmail. If your address is `yourname@gmail.com`, Gmail delivers mail for `yourname+jess4@gmail.com` and `yourname+tom4@gmail.com` to your own inbox, but PrePenny treats them as two new people. Put your own name where these steps say `yourname`.
- README.md parts N, W and X done, as each of steps 4b, 4j and 4k asked: Cloudflare's script switched off, the support dashboard's address and Cloudflare Access, and the status page.

Each step says what you should see. If something looks different, note the part, the step number and what you saw.

## Part A: on GitHub and Supabase (15 minutes)

These check that GitHub, Cloudflare and Supabase are doing their part (steps 4b, 4c, 4d, 4d-2, 4e and 4j). Nothing in the app is tapped, and no test account is needed.

1. Open https://github.com/TomiwaPro/Prepenny/actions and tap **Deploy**, then its newest run from `main`. It has a green tick. Tap **Put the app online**, then the step **Check the live pages are PrePenny's own**: it ends "each exactly as built, with its own security policy, and nothing of Cloudflare's written into them." It doesn't name Cloudflare's "its Real User Monitoring (RUM) script", and once Network Error Logging is off, there's no yellow warning naming "nel" either.
2. Back on **Actions**, tap **Dependabot's list**: its newest run has a green tick.
3. On the repository's page, tap **Insights**, then **Dependency graph**: the list includes next, react and @supabase/supabase-js, from `pnpm-lock.yaml`.
4. Tap **Security and quality**, then under **Findings**, **Dependabot**, then **Vulnerabilities**. Either there are no alerts, or each one names a package: ask Claude Code to update it.
5. Open https://github.com/TomiwaPro/Prepenny/actions and tap **Check**, then its newest run from `main`, then **Lint, type checks, tests and the database**, then the step **Check every building block for known security problems**. It says "332 checked against the list of known security problems, and this change brings in no serious one." with no yellow warning naming next.
6. If **Vulnerabilities** had an alert for next 16.4.3, it closed by itself once **Dependabot's list** ran after step 4d-2 was merged.
7. On a Monday: open https://github.com/TomiwaPro/Prepenny/actions and tap **Bank holidays**. The newest run says "schedule" and has a green tick. Tap it, then **Keep the site's list up to date**: its last step says "The site already has GOV.UK's list, so there's nothing to do.", or that it put the live app online again because GOV.UK's list changed.
8. Open https://github.com/TomiwaPro/Prepenny/actions, tap **Database**, then its newest run from `main`, then **Change the real database**. The step **Tell the database where the reminders function is** ends "The database knows where the reminders function is, and has started it once."
9. On supabase.com, open the project, then **Integrations**, **Cron**: `prepenny-reminders` runs every minute (every 15 minutes until step 4f) and its runs succeed; `prepenny-bank-holidays` runs on Mondays. Under **Edge Functions**, `reminders` is listed.
10. On github.com, **Actions**, then **Tax year**, then **Run workflow**, keeping **Branch: main**: a green tick, and its last step says "The pay calculator has the tax file for every tax year it needs now." From 1 March it turns red each morning until next year's file is added (step 4r).

## Part B: on your own phone, with Sam's example plan (90 minutes)

Steps 4b, 4d-2, 4d, 4n-2, 4o, 4p and 4q-2, on device A, with no test account: in your usual browser with your own plan where it says so, and otherwise in a private or incognito tab with **Look at an example plan**, so nothing of yours changes.

### B1. Every screen with the stricter security policy, and the front page (10 minutes)

Steps 4b and 4d-2, on device A.

1. Open https://prepenny.co.uk/app/. If "PrePenny has been updated. Tap to reload." shows, tap it. Home shows your plan. Tap **Coming up**, **Debts** and **More**: each opens with your figures.
2. In **More**, under **Colours**, choose **Dark**, then tap **Home**, and reload the page: it opens dark straight away, with no flash of light colours. That's one of the small scripts the policy now lists by name. Choose **Match this phone** again.
3. Turn on **Airplane mode**. Close PrePenny and open it again: Home shows your plan, with a note that starts "You're offline." Tap **Coming up** and **More**: each opens. Turn **Airplane mode** off.
4. In a private or incognito window, open https://prepenny.co.uk/. It says "Plan every penny before payday." Tap **Look at an example plan**: Home opens on Sam's example, with £267.54.
5. Go back to https://prepenny.co.uk/ and tap **Make my plan**: setup opens at "Part 1 of 3: Money in". On an iPhone, a sheet "Add PrePenny to your Home Screen first" opens first: tap **Make my plan here in Safari**, and setup opens.
6. Close the private window: nothing is kept.

### B2. Installing to the home screen, day 1 (2 minutes)

Step 4d. The suggestion on Home comes on the second day someone uses their own plan, in the browser rather than from the home screen, so day 2 is in Part D. If PrePenny already suggested it to you after step 4d went live and you answered it, it won't come back, which is right (D546): skip to Part D's home screen steps.

1. **Day 1:** open https://prepenny.co.uk/app/ in Chrome (Android) or Safari (iPhone), with your own plan. Nothing about the home screen shows.
2. **iPhone only:** in Safari, open a **Private** tab and go to https://prepenny.co.uk. Tap **Make my plan**. A sheet says "Add PrePenny to your Home Screen first" and "On an iPhone, a plan made here in Safari stays in Safari. PrePenny on your Home Screen starts empty, unless you sign in.", with **Show me how** and **Make my plan here in Safari**. Tap **Close**, then close the private tab: nothing is kept.

### B3. The new look: Home's charts, Light and Dark, fewer words (20 minutes)

Steps 4n-2, parts 1 and 2. In a private or incognito tab on device A: open https://prepenny.co.uk/app/ and tap **Look at an example plan**. Nothing here needs an account, so there's nothing to clean up afterwards.

Home:

1. The top is as it was: the balance card, **Lowest point ahead** £4.53, the example note, **This pay has to cover**, **Next due**, the four buttons and **+ Add an account**.
2. At the top right, beside **PrePenny**: **Light** with a sun and **Dark** with a moon (since step 4p, D727). The icon of the colours showing is in a filled circle: dark if your phone is in dark mode, light if not. Tap the other one: every colour changes at once. Close the preview and open it again: it stays as you chose.
3. Scroll down under **+ Add an account**: **Your balance, next 8 weeks**, a line with a dot at £4.53 on Sun 1 Nov and a dashed line marked "Warn me under £20". Under it: **Now** £237.54, **Lowest** £4.53, Sun 1 Nov, **Tight**, and the last day's figure. Tap **Show the figures**: a table of each week. Tap **Hide the figures**.
4. **Where this pay goes**: "£721.07 going out by Thu 29 Oct.", then Debt £591.07, Other £100.00, Spending money £30.00, each with a small picture and a bar, then **Left at the end** £46.47, the same as **This pay has to cover** above and **Left at the end** on Coming up.
5. **Next 6 months, in and out**: "More coming in than going out every month.", green and navy columns for October (from today) to March. **Show the figures** gives each month's figures.

More, the switch's partner:

6. Tap **More**, scroll to **Colours**: the one you chose on Home is chosen. Choose **Match this phone**, go back to **Home**: the switch matches your phone again.

Debts:

7. Tap **Debts**: **Owed now** £3,214.86 with **? Why** beside it, "6 debts.", then "Debt-free on Wed 15 Mar 2028" with **Estimate**, and a chart going down to £0.00, with a dot as each debt is paid off. **Show the figures**: Today £3,214.86, then each debt's paid-off day with what's still owed.
8. Tap **? Why**: "Why Owed now is £3,214.86", with the 6 debts, the Family loan's rate, the estimate and the chart in plain words. Tap **Close**.

Budgets (Sam's example has none, so add one):

9. Tap **More**, **Budgets**, **Add a budget**: name `Travel`, amount `25`, each week, and tap **Add budget**. Its card has a bar under "This week, to Thu 29 Oct", with "£0.00 spent" and "£25.00 left". Tap **Home**, **I spent**, choose **Travel**, type `4`, and save: back on **More**, **Budgets**, the bar is a little filled, with "£4.00 spent" and "£21.00 left". To put the example back as it was: **More**, **Start again with the example**.

Coming up and More, with fewer words:

10. Tap **Coming up**: under the heading, one short line. "How to read this" no longer opens by itself: tap **? How to read this** and it rises from the bottom with the longer explanation; tap **Got it**. Each payment has a small picture at the start of the line under its name. **Try a change in practice** is at the end, under the months.
11. Tap **More**: each row has one short line, and the cards have no sentence under their headings.

Fewer words:

12. Tap through **More**, then **Accounts**, **Budgets**, **Savings goals**, **Pay calculator**, **Your job**, **Share with my partner**, **Reminders**, **App lock**, **Add to home screen**, **Download my data** and **Import a backup**. Each starts with one short line under its heading, such as "Your accounts, with what the bank showed and when." Anything that warns you, such as what can't be undone, is still there.
13. On **Home**, tap **Update balance**: "What your bank shows now, so everything ahead starts from it." Tap **Close**.
14. **Help**, from the bottom of any screen, then **Every payment shows what you'll have left after it**: it has "The charts". **Each debt shows what's left and when it's paid off** has "The debt-free chart".

Very large text (your phone's text size at its largest):

15. On **Home**, **Light** and **Dark** sit under the PrePenny name if they don't fit beside it. Scroll to the charts and tap **Show the figures** under each: each week or month is a short block of its own, nothing is cut off, and the page never scrolls sideways.
16. On **Debts**, the same with the debt-free chart's **Show the figures**. Put the text size back.

With your phone's screen reader (TalkBack on Android, VoiceOver on iPhone), if you'd like to:

17. On **Home**, move to **Light** and **Dark**: it says "Light, radio button, selected" (or "Dark"; some phones say "checked"). Move to the other and double-tap: it says that one is selected. Move down to a chart: it reads the heading and the figures in words, never the picture. **Show the figures** says whether it's open.
18. On **Debts**, move to **Why** beside **Owed now**: it says "Why Owed now is £3,214.86". Turn the screen reader off.

### B4. The accessibility check, with TalkBack (35 minutes)

Step 4o. Most of this step can't be seen: the full list of what was checked, and how, is in `docs/ACCESSIBILITY-CHECK.md`. Do it on your Android phone, in Chrome, in an incognito tab (⋮ menu, then **New Incognito tab**): open https://prepenny.co.uk/app/ and tap **Look at an example plan**.

**What you can see (5 minutes).**
1. Tap **More**, then **Pay calculator**. Under **Pay**, **Kind of hours** has a small arrow pointing down at its right, drawn like the arrows on More's rows, not your phone's own. Tick **I pay into a workplace pension**: **Percentage that comes off** has "%" inside its box, after the number, as "£" sits inside **Pay an hour**.
2. Tap **Debts**, then **Credit card**, then **Change its details**. **Interest rate a year, if any** has "%" inside its box. Tap **Close**.
3. Make the text as large as it goes: open your phone's **Settings**, search for **Font size**, and drag its slider all the way to the right. On Home, tap **Spending money until payday**, then **Mark as paid**. The bar at the bottom says it's marked as paid (on a small phone, just "Change made."), with **Undo**, and it and the bar of four places under it cover less than half the screen. "Coming up" in that bar doesn't run into "Home" or "Debts". Tap **Undo**. Put the font size back.
4. Open https://prepenny.co.uk/pay-calculator/ (or the preview's) and scroll to the end: **Help** and **Something looks wrong**, the same line as at the end of every screen in the app.

**TalkBack, your phone's own screen reader (30 minutes).**

**Switching TalkBack on.** Before you start, set up the shortcut, so it's easy to switch off again: **Settings**, **Accessibility**, **TalkBack**, then turn on **TalkBack shortcut** (on some phones it's under **Accessibility**, **Volume key shortcut**). Then hold **both volume keys** together for 3 seconds: your phone says "TalkBack on". (Or, in the same place, turn on **Use TalkBack** and tap **Allow**.)

**Switching it off.** Hold **both volume keys** together for 3 seconds again: it says "TalkBack off". Without the shortcut: **Settings**, **Accessibility**, **TalkBack**, double-tap **Use TalkBack**, then double-tap **Stop** or **Turn off**.

**Using it.** With TalkBack on, a tap doesn't press anything: it puts a green box round what you tapped and reads it out.

- **Swipe right** with one finger: the next thing. **Swipe left**: the one before.
- **Double-tap** anywhere: presses what's in the green box.
- **Two fingers**: scroll the page.

TalkBack adds its own words after PrePenny's, such as "button", "link", "heading", "switch", "selected" or "double-tap to activate", and some phones say them in a slightly different order. What matters is PrePenny's own words, written below in quotes. A "−" in an amount is read as "minus".

**Home.** Put your finger on the PrePenny name at the top, then swipe right each time:

1. "PrePenny", then "Colours", and "Light", radio button, selected (or "Dark" first, if your phone is in dark mode; some phones say "checked" for "selected"), then the other, not selected.
2. On the one not selected, double-tap: every colour changes, and it says it's selected. Swipe back to the first and double-tap to put it back.
3. Swipe on: "Home", heading. Then "How much you have, how much you can spend, and what's due next."
4. "Current account", heading. "About £237.54 now". "Bank: £267.54". "Example plan, as on Sun 25 Oct 2026". Then "Left to spend until Fri 30 Oct", heading, "£30.00", and "Spend no more than £22.54 to keep at least £20 until Fri 30 Oct."
5. "Lowest point ahead", heading. Then "Why your lowest point is on Sun 1 Nov", button. Then "Tight", "£4.53", "Sun 1 Nov, after Rent" and "Under £20 from Mon 26 Oct."
6. Back on "Why your lowest point is on Sun 1 Nov", double-tap: a sheet rises, and it says "Why your lowest point is on Sun 1 Nov". Swipe right: "Close", button, then "Your lowest point is the least you'll have in Current account at the end of any day, looking 12 months ahead." Swipe left back to **Close**, double-tap: the sheet goes, and you're back on the "Why" button.
7. Keep swiping right: "This is an example plan. Nothing here is yours." and "Make my plan", button. Then "This pay has to cover", heading, "Going out by Thu 29 Oct", "£721.07", "Coming in", "£500.00".
8. "Next due", heading. "See everything coming up", link. Then each payment as one button: "Spending money until payday Sun 25 Oct minus £30.00 £237.54 left", then "Family loan Mon 26 Oct minus £125.00 £112.54 left", then "Driving lesson Mon 26 Oct minus £100.00 £12.54 left Tight".

**A change, and Undo.**

9. On "Spending money until payday", double-tap. A sheet: "Spending money until payday", then "Close", then "Change this payment, move it or skip it." Swipe on to "Mark as paid", button, and double-tap.
10. The sheet goes, and it says "Spending money until payday marked as paid.", with the green box on "Undo", button. Double-tap: it says "Change undone."

**The four buttons and a sheet.**

11. Swipe on from the payments: "Update balance", button, "Add a payment", button, "I spent", button, "Overtime or missed shift", button, then "+ Add an account", button.
12. On "Add a payment", double-tap. It says "Add a payment", then "Add a payment that's coming up, once or every so often." Swipe right through: "What kind", "Going out", radio button, selected (or checked), "Coming in", radio button, not selected, "Between accounts", radio button, then "Name", edit box, and "Amount", edit box.
13. Without typing anything, swipe on to **Add payment** (a button near the end) and double-tap. The green box goes to the **Name** box and it says "Name", edit box, then "Type a name, for example Car MOT." On **Amount** it says "Type an amount, for example 25." Swipe back to the top of the sheet and double-tap **Close**.

**The charts.**

14. Keep swiping down Home: "Your balance, next 8 weeks", heading, then "Warn me under £20", "Now", "£237.54", "Lowest", "£4.53 Sun 1 Nov Tight", "Sat 19 Dec", "£1,014.31". It never reads the picture itself.
15. Then "Show the figures", button, collapsed (or "Show the figures for Your balance, next 8 weeks"). Double-tap: it says expanded, and swiping on reads the table, week by week. Double-tap "Hide the figures".
16. "Where this pay goes", heading, "£721.07 going out by Thu 29 Oct.", then "Debt £591.07", "Other £100.00", "Spending money £30.00" and "Left at the end £46.47". Then "Next 6 months, in and out", heading, and "More coming in than going out every month."

**The end of the screen, and the bar of four places.**

17. Keep swiping: "Help", link, then "Something looks wrong", button. Then "Home", link, "Coming up", link, "Debts", link, "More", link. Nothing on Home comes after them.
18. On "Coming up", double-tap.

**Coming up.**

19. Put your finger near the top and swipe right: first the example's note, "This is an example plan. Nothing here is yours." and "Make my plan", as at the top of every screen but Home. Then "Coming up", heading, "How to read this", button, and "Every payment ahead, and what you'll have left after each."
20. "Current account", heading, "£267.54, as on Sun 25 Oct 2026", "Switch account", button, "By payday, showing everything", "Change view", button.
21. "Lowest point: £4.53 on Sun 1 Nov, after Rent Tight Under £20 from Mon 26 Oct. Open Fri 30 Oct below", button.
22. "This pay, until Thu 29 Oct", heading, then each payment, as on Home, ending with "Left at the end", "£46.47".
23. "Next paydays", heading, then "Fri 30 Oct Pay £603.06 in Lowest £4.53 Tight", button, collapsed. Double-tap: it says expanded, and swiping on reads that payday's payments. Double-tap it again: collapsed.

**Debts.**

24. Tap **Debts** at the bottom (swipe to it and double-tap). "Debts", heading, "What you owe, and when each debt is paid off."
25. "Owed now", heading, then "Why Owed now is £3,214.86", button, "£3,214.86", "6 debts.", "Debt-free on Wed 15 Mar 2028", "Estimate", and "Show the figures", button.
26. "Each debt", heading, then each debt as one link: "Pay-later card £466.07 Paid off on Thu 29 Oct 0% paid", and so on, then "Add a debt", button.

**More, and the help centre.**

27. Tap **More**. "More", heading, "The rest of your plan, and settings for this phone." Then "Your plan", heading, and each row as one link, its line under it read with it: "Accounts Balances, overdrafts and bank holidays", "Budgets What's spent and left", and so on.
28. Swipe to the end of More and double-tap "Help". "Help", heading. Swipe on: a search box, then each article as a link. Double-tap one: its title is read as a heading.

Switch TalkBack off (both volume keys for 3 seconds). If anything said something different, or you couldn't reach something by swiping, note the step number and what it said.

### B5. The speed check on your phone (11 minutes)

Step 4p. PrePenny was timed on the building computer slowed to match a £150 to £250 phone such as a Galaxy A15, on a slow 4G signal, and every result and its aim is in `docs/DECISIONS.md`, D725. This is the speed page on your own phone, the Galaxy S24 Ultra. It uses the example plan only, never your own plan, and sends nothing anywhere.

**Before you start (2 minutes).**

1. Charge your phone to at least half, or plug it in: a phone low on charge slows itself down. Turn **Power saving** off: open **Settings**, tap **Battery**, and turn off **Power saving** if it's on.
2. Close your other apps: open the recent apps screen (swipe up from the bottom of the screen and hold, or tap the button with three lines) and tap **Close all**.
3. Open **Chrome** and go to https://prepenny.co.uk/app/. Wait 30 seconds on that screen, so PrePenny's files are on the phone, as they are for someone who uses it. Your own plan shows as usual: the speed page never looks at it.

**The speed page (5 minutes).**

4. In the same Chrome tab, tap the address bar, type `prepenny.co.uk/speed/` and go. You see **Speed check** and "Times how fast PrePenny is on this phone, using the example plan. Nothing is sent anywhere." Nothing in PrePenny links to this page, so you always type it.
5. Tap **Start the speed check**. Keep the screen on and stay on this page. The line under the button counts "Step 1 of 5: this phone's speed" up to "Step 5 of 5: the engine", and the example plan's Home shows below while it's timed. It takes about 30 seconds.
6. **Results** appears, one line for each: this phone's speed score beside a Galaxy A15's 900, then the engine, Home opening the first time and again, the three charts, and a change, each with its aim and "Within the aim." or "Slower than the aim.". On your S24 Ultra the score should be well over 900, and the line under it says how many times longer each time would be on a Galaxy A15.
7. Tap **Copy the results**. It says "Copied." Paste them into your next message to Claude Code.
8. Tap **Check again** and copy the second run's results too. If either run says "Slower than the aim." anywhere, say so.

**Light and Dark at the top of Home (1 minute).**

9. Go back to https://prepenny.co.uk/app/. At the top right, beside **PrePenny**: **Light** with a sun and **Dark** with a moon. The icon of the colours showing is in a filled circle; the words are plain.
10. Tap the other one, on its word: every colour changes at once, and only its icon lights up as you press, with no grey box over the word. Press and hold a word: nothing is picked up as text. Tap the first one to go back.
11. In **More**, under **Colours**, choose **Match this phone**: Home follows your phone again.

**A first visit on mobile data (3 minutes).**

12. Turn **Wi-Fi** off, so the phone uses mobile data. In Chrome, tap ⋮, then **New Incognito tab**, and go to https://prepenny.co.uk/app/. Tap **Look at an example plan**. Home's figures show within about 5 seconds, even on a weak signal.
13. Straight away, tap **Update balance**: its sheet opens at once. Tap **Close**. Tap **Coming up** at the bottom and scroll down and up quickly: it moves smoothly, without jumps.
14. Close the incognito tab and turn **Wi-Fi** back on.

### B6. A spread budget comes down day by day, and What if's new line (step 4q-2, 10 minutes)

The owner's answers to questions 41 and 42 (D749, D750), and to the question on D755 (D757), in a private or incognito tab on device A with **Look at an example plan**, so nothing of yours changes. Sam's example is always on Sun 25 Oct 2026.

What if's line (question 42):

1. Tap **Coming up**, then **What if**. Tap the week that starts Fri 30 Oct to open it, tap that day's **Pay**, type `503.06` in **Amount** and tap **Save**. Under the Current account's two lowest points: "The lowest point in your other accounts doesn't change." (Savings isn't listed.)
2. Tap **Throw them away**, and **Throw them away** again: "Practice changes thrown away. Your real plan is exactly as it was."

A budget spread across the days, taken off day by day (question 41):

3. Tap **Home**, **More**, **Budgets**, **Add a budget**. Type `Food` in **Name** and `120` in **Amount**, choose **Month**, **Spread across the days** and **Current account**, leave **Already spent this month** empty, and tap **Add budget**. Food says "Spread across the days: £17.14 a day.", as October has 7 days left. On **Home**, Left to spend is £115.70, and the lowest point ahead is short on Thu 29 Oct: that's £120.00 of food for a week.
4. Tap **Update balance**, with **Current account** chosen, type `207.54` and tap **Next**: "The plan expected £220.40 by the end of today." and "Your bank shows £207.54." Tap **Next**, leave **Spending money until payday** unticked, as it's still to spend today, and tap **Done**.
5. Under "Balance updated": "Your bank shows £60.00 less than PrePenny expected since 8:30am today.", and "Take £60.00 off your spending money?". Choose **Yes, take it off**: one line only, "This week: £55.70 instead of £115.70." The £30.00 Spending money until payday, today's £17.14 of Food and £12.86 of Monday's come off, all this week.
6. Tap **Done**. The bar at the bottom says "£60.00 taken off your spending money.", and Left to spend is £55.70.
7. Tap **More**, **Budgets**: Food says "£90.00 a month, from Current account", October's £120.00 less what came off its days. Tap **Change Food**: **Amount** shows 90.00, with only "From this month on." under it.
8. Type `120` in **Amount**. Under "From this month on.", before saving: "£30.00 was taken off this month's Food. Saving puts it back." (D757). Type `100` instead: that line goes, as any other amount replaces what was taken off (D687). Type `120` again, and the line is back.
9. Tap **Save**: "£120.00 a month" again (D755). On **Home**, Left to spend is £85.70: Food's days are back, and the £30.00 Spending money until payday stays taken off.
10. Tap **More**, **Budgets**, **Change Food**, and type `120` in **Amount** again: nothing under it but "From this month on.", as nothing is taken off now. Tap **Close**.

Clean-up: close the private tab. Nothing of yours changed.

## Part C: Jess and Tom (3 hours)

Steps 4a to 4n and 4q, in the order they were built, with two test accounts: Jess on device A, your phone, and Tom on device B, a private window. Each part carries on from the one before. The test accounts and everything in them are deleted in Part E.

### C1. Shared budgets (step 4a, 10 minutes)

Each partner adds a budget to the joint account, is told first, and both phones show the same joint account. Then Jess leaves.

Jess's plan, on device A:

1. Open https://prepenny.co.uk/app/, tap **More**, then **Sign out**, then **Sign out** again. Your own plan is safe in your account.
2. Tap **Make my plan**. Name the account `Jess current account`, with `410`. Tap **Add another account**: `Joint account`, choose **Joint account**, `1050`. Tap **Next**.
3. On "How you're paid": name `Jess pay`, **Monthly, on a date**, next payday the 28th of this month (of next month if it's past), `2100`, into **Jess current account**, and **No** to extra hours. Tap **Next**, then **Skip this step** on each of the next three screens, then **Go to my plan**.
4. Tap **More**, then **Sign up or sign in**, and sign up with `yourname+jess4@gmail.com`.
5. Tap **More**, then **Share with my partner**, then **Choose shared accounts**. Tick **Joint account** only, tap **Share these accounts**, then **Yes, share**. Go back.
6. Under **Invite your partner**, type `Jess`, keep **Can edit** and **A link I send myself**, tap **Make the invite link**, then **Copy the link**, and send it to yourself so you can open it on device B.

Tom's plan, on device B, in a private or incognito window:

7. Open https://prepenny.co.uk/app/ and tap **Make my plan**. Name the account `Tom current account`, with `520`, and tap **Next**. On "How you're paid": `Tom pay`, **Monthly, on a date**, next payday the 15th of next month, `2350`, and **No** to extra hours. Tap **Next**, **Skip this step** three times, then **Go to my plan**.
8. Tap **More**, then **Sign up or sign in**, and sign up with `yourname+tom4@gmail.com`.
9. Open the invite link. It says your plan comes with you. Type `Tom` and tap **Ask to join**.
10. On device A, within a few seconds, "Tom wants to join your plan": tap **Allow**, then **Got it**. On device B, Home opens.

Each adds a budget, and is told first:

11. On device A, tap **More**, then **Budgets**, then **Add a budget**: name `Food`, amount `300`, **Month**, from **Joint account**. Above **Add budget** it says "Tom will see this money leave on your paydays." Choose **Jess current account** instead: the sentence goes. Choose **Joint account** again and tap **Add budget**.
12. On device B, the same with `Meals out`, `60`, **Month**, from **Joint account**: "Jess will see this money leave on your paydays." Tap **Add budget**.
13. Within a minute, on device A, **Budgets** says under Food "Tom sees this leave on your paydays." and under Meals out "Leaves on Tom's paydays." On device B, under Food "Leaves on Jess's paydays." and under Meals out "Jess sees this leave on your paydays." Food's "This month, to …" is the same day on both devices, and so is Meals out's.

The same joint account on both phones:

14. On both devices, tap **Coming up**, then **Switch account**, then **Joint account**. Food's −£300.00 is on Jess's next payday on both, Meals out's −£60.00 on Tom's, and every "Left after this" is the same. Nothing of Jess's pay shows on device B: no Jess current account and no Jess pay.

Jess leaves:

15. On device A, tap **More**, then **Share with my partner**, then **Leave this plan**. Choose **No, just my own things**, tap **Leave this plan**, then **Yes, leave**.
16. On device B, within a minute, **Budgets** says under Food "The person who added this has left the plan, so it now leaves on your paydays.", and its "This month, to …" is now the same day as Meals out's.
17. On device B, tap **More**, then **Share with my partner**. Under **Invite your partner**: "Whoever joins will see Food and Meals out leave on your paydays."

### C2. Bank holidays (step 4c, 5 minutes)

A new bank holiday can't be made up on the live app, so these check what you can see: the list on PrePenny's own site, why a payment moved, changing its rule, and no signal (the Monday check is in Part A). The note on Home when a new bank holiday moves a payment, and two phones agreeing, were tested with a made-up bank holiday on the building computer and on GitHub; `docs/screens/4c/home-note-360-light.png` shows the note.

On device A, Jess's plan from step 4a, signed in as `yourname+jess4@gmail.com`:

1. Open https://prepenny.co.uk/bank-holidays.json. It starts `{"version":"`, then a date and a long code, and further on lists `england-and-wales` with each bank holiday's date.
2. Open https://prepenny.co.uk/app/ and tap **Add a payment**. Name `Water`, amount `30`, **Next payment** 29/03/2027 (Mon 29 Mar 2027, Easter Monday), **Every month, or every few months**, and under **On a weekend or bank holiday**, **Move to the working day before**. Tap **Add payment**.
3. Tap **Coming up**, then **Change view**. Choose **By calendar month**, and close the sheet. Tap **Show another month** until May 2027 is listed. Under **Next months**, tap the line for March 2027: Water is on Thu 25 Mar 2027, as Easter Monday and Good Friday are bank holidays.
4. Tap Water. Under its date it says "Moved from Mon 29 Mar 2027: bank holiday". Close it. Tap the line for May 2027: Water is on Fri 28 May 2027. Tap it: "Moved from Sat 29 May 2027: weekend". Close it.
5. Tap Water in March again. Choose **This and all later ones**: "On a weekend or bank holiday" appears, with **Move to the working day before** chosen. Choose **Keep the date** and tap **Save**. Water is now on Mon 29 Mar 2027, and its sheet has no "Moved from" line. Tap **Undo** in the bar at the bottom: it's back on Thu 25 Mar 2027.
6. Turn on **Airplane mode**. Close PrePenny and open it again. Water is still on Thu 25 Mar 2027 in March. Turn **Airplane mode** off.
7. Tidy up: tap Water, then **Remove**, then **Remove this and all later ones**.

### C3. Reminders (step 4e, 12 minutes)

Reminders on your phone, device A, as Jess, with a shortfall you'll get within 15 minutes (the evening one is in Part D). On an iPhone, do this in PrePenny opened from your Home Screen (step 4d), not in Safari. Do it between 8am and about 6pm, so nothing waits for quiet hours.

1. **iPhone only:** in Safari, open https://prepenny.co.uk/app/more/ and tap **Reminders**. It says "On an iPhone, reminders only work in PrePenny opened from your Home Screen..." with **Show me how**. Close Safari and open PrePenny from your Home Screen.
2. On device A, signed in as `yourname+jess4@gmail.com` (sign in from **More** if you aren't), tap **More**, then **Reminders**. It starts "Notifications on this phone on payday, before money goes out and when you'd be short, so you know before it happens." Every box is unticked, and **This phone** says "Turn on a reminder above, and this phone gets it."
3. Tick **When you'd be short**. Your phone asks to allow notifications from PrePenny: tap **Allow**. The box stays ticked, "Saved." shows, and **This phone** says "This phone gets your reminders."
4. Tick **The evening before money goes out** too.
5. Tap **Home**, then **Add a payment**: name `Test short`, amount `5000`, **Next payment** tomorrow, from **Jess current account**. Tap **Add payment**.
6. Lock your phone. Within 15 minutes a notification from PrePenny says "You'll be £... short on [tomorrow's date]." Tap it: PrePenny opens on Home (after your PIN, if the app lock is on).
8. Back in **Reminders**, tick **Hide amounts in notifications**: from now on notifications say "Test short goes out tomorrow." with no amount. Then on Home, tap the **Test short** row, and **Remove this one**.

Signing out stops them, device A:

9. Add **Test short** again for tomorrow, as in step 5, then tap **More**, **Sign out**, **Sign out**. Any PrePenny notification still showing on the phone goes at once (step 4q, D736), and nothing more arrives from PrePenny on this phone, not in 15 minutes and not at 7pm. Sign in again with `yourname+jess4@gmail.com`; in **Reminders** your choices are still ticked, and **This phone** says "This phone doesn't get your reminders yet." with **Get reminders on this phone**. Untick every box: **This phone** says "Turn on a reminder above, and this phone gets it." Remove **Test short**.

If a notification never arrives, note which step, your phone, and whether **This phone** said "This phone gets your reminders."

### C4. Notifications in a shared plan (step 4f, 15 minutes)

Jess, on your phone (device A), is told about Tom's changes. Tom makes them on device B. A private or incognito window can't get notifications, so only device A gets them. Do it between 8am and about 8pm, so nothing waits for quiet hours. In step 4a Jess left the plan, so first Tom invites her back. On an iPhone, use PrePenny opened from your Home Screen on device A, as in step 4e.

Jess and Tom share a plan again:

1. On device B, open a private or incognito window, go to https://prepenny.co.uk/app/, tap **More**, then **Sign up or sign in**, and sign in with `yourname+tom4@gmail.com`.
2. On device B, tap **More**, then **Share with my partner**. Under **Invite your partner**, type `Tom`, keep **Can edit** and **A link I send myself**, tap **Make the invite link**, then **Copy the link**, and send it to yourself so you can open it on device A.
3. On device A, signed in as `yourname+jess4@gmail.com`, open the link. It says your plan comes with you. Type `Jess` and tap **Ask to join**. On device B, within a few seconds, "Jess wants to join your plan": tap **Allow**, then **Got it**. On device A, Home opens (if it says **Finish joining**, tap it).

Jess turns it on:

4. On device A, tap **More**, then **Reminders**. The first sentence ends "and when Tom changes something you both see." There's a box **When Tom changes something**, not ticked, with what it does under it. Tick it. If your phone asks to allow notifications, tap **Allow**. "Saved." shows, and **This phone** says "This phone gets your reminders."

One change, then three close together:

5. On device B, tap **Add a payment**: name `Car MOT`, amount `54.85`, **Next payment** a day next week, from **Joint account**. Tap **Add payment**.
6. Lock device A. About 2 to 3 minutes later, a notification from PrePenny says "Tom added Car MOT, −£54.85 on [the day you chose]." Tap it: PrePenny opens (on Activity, if PrePenny wasn't open).
7. On device B, add three payments one after another, each from **Joint account**: `Window cleaner` `12`, `Gym` `25` and `Phone` `30`. About 2 to 3 minutes after the last, one notification on device A says "Tom made 3 changes, including Phone, −£30.00."
8. On device A, add a payment yourself: `Dentist`, `65`, from **Joint account**. Nothing arrives on device A about it: nobody is told about their own changes.

Hidden amounts and shared warnings:

9. On device A, in **Reminders**, tick **Hide amounts in notifications**. On device B, add `Parking`, `8`, from **Joint account**. On device A: "Tom added Parking on [the day you chose]." with no amount.
10. On device A, in **Reminders**, tick **When you'd be short**. Its line says it covers "the ones you share with Tom". On device B, add `Boiler`, `5000`, **Next payment** tomorrow, from **Joint account**. Within about 3 minutes, on device A: "Joint account will be short on [tomorrow's date]." (no amount, as they're hidden), and soon after, "Tom added Boiler on [tomorrow's date]."

Turning it off:

11. On device A, in **Reminders**, untick **When Tom changes something**, **When you'd be short** and **Hide amounts in notifications**. On device B, add `Lunch`, `9`, from **Joint account**. Nothing arrives on device A, not in 5 minutes and not later.

If a notification never arrives, note which step, your phone, and whether **This phone** said "This phone gets your reminders." The last section deletes both test accounts, with everything in them.

### C5. The help centre (step 4g, 10 minutes)

The help centre in the app and on the website, its search with no signal, and Home's card when money is tight. On device A, signed in as `yourname+jess4@gmail.com`, as at the end of step 4f.

The help centre:

1. On device A, tap **More**. Near the end there's a **Help** card with **Help centre** and **Help when money is tight**. Tap **Help centre**. It lists 10 articles, each with a line under its title.
2. Tap **Help when money is tight**. StepChange, National Debtline and Citizens Advice each have their number and website, MoneyHelper has its debt advice locator, and Surviving Economic Abuse is near the end. Tap **0800 138 1111**: your phone offers to call it. Don't call: go back. Tap **stepchange.org**: StepChange's site opens beside PrePenny. Close it and go back to PrePenny.
3. Tap **Back to Help**. In **Search help**, type `debt`. It says how many articles have "debt", and lists them, **Each debt shows what's left and when it's paid off** first. Type `zebra`: "No article has "zebra". Try another word, such as balance or debt." Tap **Clear search**: all 10 are back.
4. Turn on airplane mode. Pull down to reload the page. Search for `backup email`, and open the article it finds: it opens. Turn airplane mode off.
5. On device B, in the private window, open https://prepenny.co.uk/help/sign-in-problems/. The same article, with **PrePenny** and **Open PrePenny** at the top and no bottom bar, as on any website.

Home's card when money is tight, on device A:

6. Tap **Add a payment**: name `Test big bill`, amount `3000`, **Next payment** tomorrow, **How often** **Every month, or every few months**, **From** **Jess current account**. Tap **Add payment**. Your plan is now short in three pay periods in a row, starting with the one you're in now.
7. On **Home**, under **Lowest point ahead**, a card in the same soft colour as other notes says "Free, confidential help is available.", with **See where to get help** and **Not now**. No red, and the lowest point hasn't moved down.
8. Tap **See where to get help**: Help when money is tight opens. Go back to **Home**.
9. Tap **Not now**. A line in its place says "Where to get help is in More, under Help, whenever you want it." Tap **Coming up**, then **Home**: the card has gone, and stays gone for 30 days on this phone. (The tests check the 30 days.)
10. Tap the `Test big bill` row under **Next due** (or on **Coming up**), then **Remove**, then **Remove this and all later ones**. The card doesn't come back.

If something looks different, note the step number and what you saw. The last section deletes the test accounts, with the test bill in them.

### C6. Help where it's needed, and the tour (step 4h, 10 minutes)

The "?" beside what can confuse, and the tour of Home (an open PrePenny updating itself is in Part D). On device A, signed in as `yourname+jess4@gmail.com`, as at the end of step 4g.

The "?" on Home:

1. On device A, open **Home**. Beside **Lowest point ahead** there's a small "?" with **Why**. The lowest point's figure and date are where they were, and on a small phone **Lowest point ahead** is still on screen without scrolling.
2. Tap **Why**. A sheet says "Why your lowest point is on" and the same date as Home, then that day's figure, the payment it's after and your next payday, as on Home. If Home says Tight or Short, the sheet says why. Tap **Every payment shows what you'll have left after it**: the help article opens. Go back to **Home**.

The tour:

3. Under the lowest point (and under the help card, if it's showing), a soft card says "New to PrePenny? Take a 60-second tour.", with **Show me** and **No thanks** side by side.
4. Tap **Show me**. A panel says "Step 1 of 5", **Your account**, with **Back**, **Next** and **End tour**, and the account card has a ring round it. Tap **Next**: step 2, **Lowest point ahead**, with your own figure and date. Tap **Back**: step 1. Tap **End tour**: the panel goes, and the card is still there.
5. Tap **Show me** again, and **Next** four times: **Next due**, **Update balance**, **Everything else** (the bottom bar is ringed, and the panel moves to the top). The last step's button says **Done**. Tap it. In the card's place: "The tour is in More, under Help, whenever you want it." Tap **Coming up**, then **Home**: the card has gone for good on this phone.
6. Tap **More**. Under **Help** there's **Take the tour**, "60 seconds around Home, step by step". Tap it: Home opens with the tour at step 1. Tap **End tour**.
7. Optional, with your phone's screen reader on (TalkBack on Android, VoiceOver on iPhone): on Home, move to the "?": it says "Why your lowest point is on" and the date. Open the tour from More: each step's words are read as it opens. Turn the screen reader off.

The other two "?":

8. Tap **Coming up**. If there's a **Not ticked yet** section (payments from before today that aren't ticked), tap **Why** beside it: "Why payments not ticked yet still count", with how many there are and the day you last checked your balance. Close it. If there's no such section, skip this.
9. On **Home**, tap **Update balance**, type what your test account shows (any figure, such as `400`), and tap **Next** twice. If step 3 lists payments to tick, tap **Why** under its line: "Why you tick what's already gone", naming the figure you typed, and the help article by its title, with no link: following one there would lose what you typed (step 4q, D734). Tap **Close**: you're back on step 3, nothing lost. Tap **Close** on Update balance too, so nothing is saved.

If something looks different, note the step number and what you saw. Nothing new to clean up: the tour's card is gone only on device A, and signing out, or deleting the test account in the last section, clears it.

### C7. Contact us, Something looks wrong and Suggest a feature (step 4i, 15 minutes)

Writing to support signed in and signed out, a screenshot with the consent message first, and reading it all in Supabase. On device A, signed in as `yourname+jess4@gmail.com`, as at the end of step 4h; device B is a private window, signed out. The emails go to your own Gmail inbox, as the test addresses are "+" addresses.

At the end of every screen:

1. On device A, open **Home** and scroll to the very end: under everything, after **+ Add an account**, a line with **Help** and **Something looks wrong**. The lowest point hasn't moved: on a small phone, **Lowest point ahead** is still on screen without scrolling. Tap **Coming up**, **Debts** and **More**: the same line is at the end of each, in the same order.

Something looks wrong, with a screenshot:

2. Take a screenshot of **Home** with your phone's buttons. Then tap **Something looks wrong**. A sheet says "Tell PrePenny support what looks wrong on this screen, and we'll look into it." Under **What looks wrong?**, type `Test 4i: the lowest point`.
3. Under **Add a picture or your plan?**, **No, just my words** is chosen. There's no button for a picture yet. Choose **A screenshot**: a soft box says "This picture may show your balances and payments. Only PrePenny support sees it, and it's deleted after 30 days.", then how, then **Choose a picture**.
4. Tap **Close**, then **Something looks wrong** again: what you typed and **A screenshot** are still there.
5. Tap **Choose a picture** and choose the screenshot from your photos. It says "Picture chosen: ... by ..., ... KB. Its hidden details have been taken out."
6. Under it: "PrePenny adds its version (...), your phone type (...) and which screen you're on, and nothing about your money." The phone type is short, such as "Android, Chrome 131". There's no box for an email address, as you're signed in.
7. Tap **Send**. It says **Sent**, "Thanks. We aim to answer within 1 working day, so by the end of [the next working day].", and "We've emailed yourname+jess4@gmail.com to say so, and we'll reply there."
8. In your Gmail, an email "PrePenny has your message" to `yourname+jess4@gmail.com`: it says when to expect an answer, and "For your privacy, this email doesn't repeat what you wrote." Nothing you typed is in it. At hello@prepenny.co.uk, "A message is waiting in PrePenny's support inbox": how many, and nothing you typed, and not who sent it. (If one came in the last 4 hours, the next comes once the 4 hours are up.)

Suggest a feature, and the "Not ticked yet" sheet:

9. Tap **More**. Under **Help**, there are **Contact us** and **Suggest a feature**. Tap **Suggest a feature**, type `Test 4i: an idea` and tap **Send**: "Thanks. Your idea has been sent to PrePenny." No email comes for an idea.
10. If **Coming up** has a **Not ticked yet** section, tap **Why** beside it: one line now says "If a payment from that day or before had already gone, your bank's figure already includes it. Until you tick it, PrePenny counts it twice." Close it.

Contact us on the website, signed out:

11. On device B, open a new private window and go to https://prepenny.co.uk/sign-in/. Under the sign-in buttons, "Can't sign in? Contact us": tap it. **Contact us** opens, with **Open PrePenny** at the top and no bottom bar.
12. Type `Test 4i: I can't sign in` and your address `yourname+tom4@gmail.com`, then tap **Send**. It says "We've sent a 6-digit code to yourname+tom4@gmail.com. Type it here to send your message. It lasts 10 minutes."
13. Type `000000` and tap **Send my message**: "That code doesn't match. Check the 6 numbers in the email from PrePenny." Type the code from the email "Your PrePenny code to send your message" and tap **Send my message**: **Sent**, with the working day and "We've emailed yourname+tom4@gmail.com to say so, and we'll reply there." The automatic reply arrives there too, with none of your words.

Reading them in Supabase:

14. On a computer, follow README.md part V, "Reading messages": the query lists your three test messages, newest first: `contact` from `yourname+tom4@gmail.com`, `idea` and `problem` from `yourname+jess4@gmail.com`, the problem with **on_screen** `home` and **attached** `picture`.
15. Look at the picture with step 3 there: it's your screenshot. (That its hidden details, such as a location, were taken out is checked by the tests, byte by byte.)

If something looks different, note the step number and what you saw. The last section deletes both test accounts, and deleting them deletes their messages too, those sent signed out from their addresses included.

### C8. Support tools (step 4j, 25 minutes)

The support dashboard, at its own address for support's own account alone; a reply; Jess letting support see her plan; and support's actions on Tom. README.md part W should be done: support's own address, Cloudflare Access, the GitHub secret and variables, and the dashboard's own two-step sign-in. Device A is your phone, signed in as `yourname+jess4@gmail.com`, in Tom's plan since step 4f. Device B is a private window. Device C is an ordinary browser window on a computer, for the support dashboard.

The dashboard is only at its own address, for support alone:

1. On device A, open https://prepenny.co.uk/app/support/. It says "This page isn't here", as for any address PrePenny doesn't have. Nothing in the app or on the website links to the dashboard.
2. On device A, open https://admin.prepenny.co.uk/. Cloudflare's own page asks for an email address before anything else. Type `yourname+jess4@gmail.com`: it never lets you through, and nothing of the dashboard loads.
3. On device C, open https://admin.prepenny.co.uk/. On Cloudflare's page, type support's own address, then the code Cloudflare emails to it (it arrives in your Gmail, forwarded). Then the dashboard's own page, "Sign in to PrePenny support": type support's address again, tap **Send me a code**, type the code from the email "Your PrePenny sign-in code", and tap **Sign in**. Then "Type the code from your authenticator app": type it, and tap **Continue**. **Support** opens: **Tax files** says "The pay calculator has the tax file for every tax year it needs now."; **Inbox** lists step 4i's test messages, newest first, each with its kind, when, who it's from and its first lines; then **Find an account** and **Usage**, with numbers only; and **Sign out** at the bottom.
4. Close that tab and open https://admin.prepenny.co.uk/ in a new one: the dashboard asks you to sign in again (Cloudflare may not, for a while). Nothing of the dashboard was kept on the computer. Sign in again as in step 3.

A reply, from a ready reply:

5. Tap the **Contact us** message from `yourname+tom4@gmail.com` ("Test 4i: I can't sign in"). Under **Reply**, choose **Someone in distress**: the box fills with Samaritans' 116 123 and the debt helplines. Add `Test 4j.` as a first line, and tap **Send reply**: "Reply sent to yourname+tom4@gmail.com.", and your words under **Replies**.
6. In your Gmail, "A reply from PrePenny support", from hello@prepenny.co.uk to `yourname+tom4@gmail.com`: your words, each line a paragraph, then "For your privacy, this email doesn't repeat what you wrote." Nothing Tom wrote in step 4i is in it.
7. Tap **Back to the inbox**, then the **Something looks wrong** message from `yourname+jess4@gmail.com`: your screenshot from step 4i shows, with when it's deleted.

Jess lets support see her plan:

8. On device B, go to https://prepenny.co.uk/app/, tap **More**, then **Sign up or sign in**, and sign in with `yourname+tom4@gmail.com`.
9. On device A, tap **More**, then under **Security**, **Let support see my plan**. It says "PrePenny support can't see your plan now. Without this, they see only a screenshot or a copy of your plan that you send them." (step 4q, D740), and "Support sees what you see: your own accounts and the shared ones, never Tom's private ones. Tom is told in Activity." Tap **Let support see it for 7 days**: "PrePenny support can see your plan until [now] on [a week today]."
10. On device B, tap **More**, then **Activity**: "Jess let PrePenny support see the plan until [a week today]."
11. On device C, under **Find an account**, type `yourname+jess4@gmail.com` and tap **Find**. Her account: when she signed up and last signed in, "Plan: shared with a partner", and "They let support see their plan until ...". Tap **See their plan**: Jess's accounts and the shared ones, each with its bank figure, lowest point and coming payments, and none of Tom's private accounts. Nothing on it can be tapped to change.
12. On device A, go back and open **Let support see my plan** again: "Support last looked at [just now]." Tap **Stop support seeing my plan**: it says support can't see your plan now.
13. On device C, reload the page: "They've stopped support seeing their plan, or its 7 days are over, so it can't be shown." On device B, **Activity**: "Jess stopped PrePenny support seeing the plan."

Support's actions, on Tom:

14. On device B, tap **More**, **Security**, **Two-step sign-in**, and turn it on with your own authenticator app, as in step 3e (it adds a second PrePenny line to the app, for Tom). Then **More**, **Security**, **Email addresses**, and add `yourname+tom4backup@gmail.com` as the backup email, with its code.
15. On device C, find `yourname+tom4@gmail.com`. Tap **Turn off two-step sign-in**, then **Start the 7-day wait**: "The 7-day wait has started. Two-step sign-in is turned off at [now] on [a week today], unless it's stopped." In Gmail, to `yourname+tom4@gmail.com`, "PrePenny support is turning off two-step sign-in", with **Stop it**, and the same to `yourname+tom4backup@gmail.com`. Tap **Stop it** in the first: a page "Keep two-step sign-in on"; tap **Stop it**: "It's stopped". On device C, reload: **Under way** says "Nothing is under way.", and **What support did** lists both, with the time.
16. On device C, tap **Turn off two-step sign-in** and **Start the 7-day wait** again. On device B, within a minute, every screen shows "PrePenny support is turning off two-step sign-in", with **Stop it**. Tap it: "It's stopped. Two-step sign-in stays on." 
17. On device C, tap **Send a link to their backup email**, then **Send the link**: "Link sent to yourname+tom4backup@gmail.com." In Gmail, to that address, "A link from PrePenny support to get back in". Open its **Get back in** in a new private window: "PrePenny support sent you this link to get back into your account.", with **Use the link from PrePenny support**. Tap it: "You've asked to get back in", and to `yourname+tom4@gmail.com`, "Someone asked to get into your PrePenny account", with **Stop it**. Tap that **Stop it**, then **Stop it** on its page, so nothing changes on Tom's account.
18. On device C, tap **Sign out everywhere**, then **Sign out everywhere** again: "Signed out of 1 phone or computer. They've been emailed." Within a minute device B is signed out, and Gmail has "PrePenny support signed you out" to `yourname+tom4@gmail.com`.

Support's own account in the app, which never has a plan:

19. On device B (signed out after step 18), open https://prepenny.co.uk/, tap **Already have an account? Sign in**, and sign in with support's own address, and its authenticator code if asked. It shows only "This is PrePenny support's account." and "Open the support dashboard instead.", with **Sign out**, on every page: no setup and no plan. Tap **Sign out**, then sign in again with `yourname+tom4@gmail.com` (and Tom's authenticator code) for the last section.

If something looks different, note the step number and what you saw. The last section deletes both test accounts, and with them everything support kept about them. Afterwards, remove the second PrePenny line, for Tom, from your authenticator app.

### C9. Service status, and four fixes (step 4k, 15 minutes)

PrePenny's status page, its links, the note on your phone with no signal, the dashboard's status card, and the fixes. README.md part X should be done: the UptimeRobot account, its four checks and the status page, and the GitHub variable `STATUS_PAGE_URL`. Device A is your phone, still signed in as `yourname+jess4@gmail.com` from step 4j. Device C is a computer, for the support dashboard and the status page.

The status page:

1. On device C, open the status page's address (README.md part X, step 3). It's titled PrePenny and lists **The app**, **Signing in**, **Saving changes** and **Reminders**, each up. Nothing on it names you, an address or an account.
2. On device A, tap **More**: under **Help**, the last row is **PrePenny's status**, "Whether the app, signing in, saving changes and reminders are working now". Tap it: the status page opens on its own, and PrePenny is still there when you go back.
3. On device A, tap **More**, **Contact us**: above the form, "If PrePenny isn't working, its status page says whether it's down for everyone." with **PrePenny's status**. Tap it: the same page.
4. On device C, open https://prepenny.co.uk/contact/: the same line and link. Then https://prepenny.co.uk/help/: at the end, **Can't sign in? Contact us** and **PrePenny's status**. The same at the end of any article.

No note about the server when it's only your phone:

5. On device A, open Home and turn on flight mode. The note says "You're offline. Changes are saved on this phone and will be sent when you're back online." Tap **Update balance** and save the balance as it is (the same figure), then tap **Undo** on the bar, so Jess's plan is as it was: both are saved on the phone. No note says PrePenny's server isn't answering.
6. Turn flight mode off. Within a minute the note goes, and **More** says your plan is saved in your account.

The note when PrePenny's server isn't answering can't be tried by hand without stopping the live server for everyone, so it's only tested on the building computer: `docs/screens/4k/server-down-320-light.png` shows it.

The support dashboard:

7. On device C, open https://admin.prepenny.co.uk/ and sign in as support (Cloudflare's code, the dashboard's code, then the authenticator app's). At the top, **PrePenny's status**: **The app**, **Signing in**, **Saving changes** and **Reminders**, each **Working**, and "Checked at" the time now. Tap **Check again**: the time changes. Tap **Open the status page**: the same page as step 1.
8. Further down, under **Usage**, **Opened PrePenny in the last 7 days** is at least 1: Jess's phone in steps 2 to 6 (fix 2). It counts a phone only while PrePenny is on its screen, on any version.

The picture fix:

9. On device A, take a screenshot with your phone's buttons. In PrePenny, at the end of Home, tap **Something looks wrong**, then **A screenshot**, then **Choose a picture**, and choose it. "Picture chosen: ..." shows within a second or two, while the screen keeps scrolling smoothly. Close the sheet without sending.

If you have 5 minutes, try README.md's "If support's authenticator app is lost", so you know it works before you need it:

10. On supabase.com, the **prepenny** project, **SQL Editor**, **New query**: `select app.turn_off_support_two_step();`, then **Run**. It says "Two-step sign-in is off for PrePenny support's account, and it has been signed out everywhere. ..."
11. On device C, reload the dashboard: it asks you to sign in again. Sign in as in step 7: it shows **Set up two-step sign-in**. Set it up with your authenticator app, then remove the older "PrePenny support" line from the app: its codes no longer work.

If something looks different, note the step number and what you saw. The last section deletes the test accounts, Jess's included.

### C10. Shared plans, tidying up (step 4l, 20 minutes)

The new words when a payment you were changing was removed, on two people's phones and on one person's two; "From Jess" becoming one move; bringing a phone's own plan in; and an undo from the bar marked in Activity. Device A is your phone, signed in as `yourname+jess4@gmail.com`, in Tom's plan since step 4f. Device B is the private window signed in as `yourname+tom4@gmail.com` since step 4j. Device C is a computer, for a private window of its own. Gym, £25 from **Joint account**, was added by Tom in step 4f.

The other person removed it, after your change:

1. On device A, turn on flight mode. Tap **Coming up**, **Switch account**, **Joint account**, then the next **Gym**. Type `30` as its amount, keep **Just this one**, and tap **Save**.
2. On device B, tap **Coming up**, then the same **Gym**, then **Skip this one**.
3. On device A, turn flight mode off. Within a minute, "Changed on two phones" opens by itself: "Tom removed Gym on [its date] after you changed it to £30. Tom can bring it back from Activity.", with only **Got it**. Tap it.
4. On device B, tap **More**, **Activity**, then **Undo this change** under "You removed Gym on [its date].": "Change undone." On device A, within a minute, that Gym is back at −£25.00.

Your own other phone removed it, before your change:

5. On device C, open a private window, go to https://prepenny.co.uk/app/, tap **More**, then **Sign up or sign in**, and sign in with `yourname+jess4@gmail.com`.
6. On device A, turn on flight mode. On device C, tap **Coming up**, **Switch account**, **Joint account**, the next **Gym**, then **Skip this one**.
7. On device A, still in flight mode, open that **Gym**, type `30`, keep **Just this one**, and tap **Save**. Turn flight mode off. Within a minute: "Your other phone removed Gym on [its date] before this one changed it to £30. You can bring it back from Activity." Tap **Got it**.
8. On device A, tap **More**, **Activity**, then **Undo this change** under "You removed Gym on [its date].". Gym is back on device A, and on device C within a minute. Close device C's private window.

An undo from the bar, marked in Activity:

9. On device A, open the next **Gym**, type `26`, keep **Just this one**, tap **Save**, then **Undo** on the bar at the bottom.
10. On device A, **More**, **Activity**: "You changed Gym on [its date] from £25.00 to £26.00." says **Undone**, with no **Undo this change**, and above it "You undid a change to Gym." has **Undo this change**. On device B, **More**, **Activity**: "Jess changed Gym on [its date] from £25.00 to £26.00." says **Undone** too.

"From Jess" becomes one move:

11. On device A, tap **Add a payment**: choose **Between accounts**, name `Bills money`, amount `50`, **From** **Jess current account**, **To** **Joint account**, **Next payment** the 1st of next month, **Every month, or every few months**, then **Add payment**.
12. On device B, **Coming up**, **Joint account**: on the 1st, "From Jess" +£50.00. Note the **Lowest point ahead** at the top of Coming up.
13. On device A, tap **More**, **Share with my partner**, **Choose shared accounts**, tick **Jess current account**, and tap **Share these accounts**. The sheet says, under what it said before: "Bills money becomes one move from Jess current account to Joint account, in place of From Jess. Tom will see its name and note." Tap **Yes, share**.
14. On device B, within a minute, **Coming up**, **Joint account**: "Bills money" on the 1st, and no "From Jess". The lowest point ahead is the same as in step 12. **Switch account** lists **Jess current account** now, as it's shared.

Bringing a phone's own plan in:

15. On device C, open a new private window, go to https://prepenny.co.uk/app/, and tap **Make my plan**. Name the account `Tom cash`, with `80`, and tap **Next**, then **Skip this step** on each screen, then **Go to my plan**. Tap **Add a payment**: `Secret gift`, `43.21`, a day next week, **Add payment**.
16. On device C, tap **More**, then **Sign up or sign in**, and sign in with `yourname+tom4@gmail.com`, with the code from the email and your authenticator app's code for Tom (from step 4j).
17. The page says "Bring this phone's plan in" and "Your account is in a plan you share with Jess, and this phone has a plan of its own. ..." Choose **Bring it into the shared plan**, tap **Bring it in**, then **Yes, bring it in**. Home opens: the shared plan.
18. On device C, **More**, **Accounts**: **Tom cash** is there. On device B, within a minute, the same. On device A, **More**, **Accounts**: no **Tom cash**; and **Activity** says nothing about it. Close device C's private window.

The status page, asked often:

19. On device C, open the status page's address and reload it a few times: the four parts stay **Up**. In the support dashboard, tap **Check again** twice within a minute: "Checked at" stays the same, as each answer is kept for 60 seconds.

If something looks different, note the step number and what you saw. The last section deletes both test accounts, with everything in them, Tom cash included.

### C11. Card limits (step 4m, 15 minutes)

A limit on a card, what's used of it, the words when the plan takes it over, a pay-later budget on a card, the card reminder (it comes the next morning, in Part D), and a shared card on both phones. Device A is your phone, signed in as `yourname+jess4@gmail.com`, in Tom's plan since step 4f, with reminders on since step 4e. Device B is the private window signed in as `yourname+tom4@gmail.com`.

A card of Jess's own, with a limit:

1. On device A, tap **Debts**, then **Add a debt**. Name `Test card`, choose **Credit card**, **What you owe now** `420.99`, **Statement day of the month**: the day of the month 4 days from today (on Tue 24 Nov, `28`). **Limit, if it has one**: type `0` first and tap **Add this debt**: it says "Type the limit, for example 1200." Type `1200`, tick **I don't have payments planned for it yet**, and tap **Add this debt**.
2. On the Debts tab, **Test card** says "£420.99 of £1,200.00 used". Tap it: the **Limit** card says "£420.99 of £1,200.00 used" and "What you owe on it now."
3. Tap **Change its details**, type `400` as the limit, and tap **Save**. The **Limit** card says "£420.99 of £400.00 used" and, in amber, "£20.99 over the limit now." Tap **Undo** on the bar: back to £1,200.00 and no warning.
4. On device B, tap **Debts**: no **Test card**. It's Jess's alone, and so is its limit.

A pay-later budget on the card:

5. On device A, tap **More**, **Budgets**, **Add a budget**. Name `Test food`, amount `100`, choose **As one pay-later bill each month**, **Day of the month the bill is paid** `20`, **From** **Jess current account**. Under **Which card is it on?**, choose **Test card**, then **Add budget**.
6. Tap **I spent** on Home: `25` from **Test food**, today. Then **Debts**, **Test card**: "£445.99 of £1,200.00 used" and "What you owe on it now, plus £25.00 spent on it from Test food that its bill hasn't paid yet." Tap **Update from statement**: under **What the statement shows now** it says "Leave out what's spent from Test food: PrePenny counts it from your budget." Close the sheet without saving.
7. **More**, **Budgets**, **Change Test food**, choose **None of these** under **Which card is it on?**, **Save**: **Test card** is back to "£420.99 of £1,200.00 used".

The reminder, and a shared card:

8. On device A, tap **More**, **Reminders**, and tick **Before a card's statement**: "Saved." Leave **Hide amounts in notifications** as it is.
9. On device A, **Debts**, **Test card**, then under **Who sees it** tap **Share this debt with Tom**, and **Yes, share it**. On device B, within a minute, **Debts**: **Test card** with "£420.99 of £1,200.00 used".
10. On device B, open **Test card**, **Change its details**, type `1500` as the limit, **Save**. On device A, within a minute, it says "£420.99 of £1,500.00 used".

If something looks different, note the step number and what you saw. Test card and Test food go with the test accounts in the last section.

### C12. Your bank shows less (step 4n, 15 minutes)

What the bank shows against what PrePenny expected, taking it off spending money with Undo, "No, leave it as it is", the bank showing more, and "Can view only" on the other phone. Device A is your phone, signed in as `yourname+jess4@gmail.com`, in Tom's plan since step 4f. Device B is the private window signed in as `yourname+tom4@gmail.com`. Do it all on the same day.

Spending money in the joint account:

1. On device A, tap **Add a payment**: **Going out**, name `Test spending`, amount `54`, **Next payment** today, **Every week, or every few weeks**, **Type** **Spending money**, from **Joint account**. Tap **Add payment**.

Less, taken off, then Undo:

2. On device A, tap **Update balance**, choose **Joint account**, type any amount and tap **Next**. Note the figure in "The plan expected £... by the end of today." Tap **Back**, and type that figure plus 14 (if it says £500.00, type `514`): the bank is £40.00 short of what PrePenny expected, with this week's £54.00 still to spend. Tap **Next**: step 2 says only "The plan expected £... by the end of today." and "Your bank shows £....", with no "That's ... more." under them (D688). Tap **Next** again.
3. Tick everything in the list except **Test spending**, which is still to spend, and tap **Done**.
4. Under "Balance updated": "Your bank shows £40.00 less than PrePenny expected since [the day of the joint account's last update]." (or "since [its time] today" if that was today), then **Lowest point ahead**, then "Take £40.00 off your spending money?" with **Yes, take it off** and **No, leave it as it is**, neither chosen.
5. Tap **Done** without choosing: "Choose Yes or No first." Choose **Yes, take it off**: a line such as "This week: £14.00 instead of £54.00." ("This month: ..." if your plan goes by calendar month). Tap **Done**. The bar at the bottom says "£40.00 taken off your spending money."
6. On device B, within a minute, tap **More**, **Activity**: "Jess took £40.00 off Test spending." **Coming up**, **Joint account**: today's Test spending is −£14.00.
7. On device A, tap **More**, **Activity**, then **Undo this change** under "You took £40.00 off Test spending.": "Change undone." On device B, within a minute, that line says **Undone**, and Test spending is −£54.00 again.

"No, leave it as it is", and more:

8. On device A, **Update balance** on **Joint account** again: type £10.00 less than in step 2, **Next**, **Next**, leave **Test spending** unticked, **Done**. "Your bank shows £10.00 less than PrePenny expected since [the time] today." Choose **No, leave it as it is**, tap **Done**: the sheet closes and Test spending is still −£54.00.
9. Again, typing £12.30 more than in step 8: "Your bank shows £12.30 more than PrePenny expected since [the time] today.", with no question. Tap **Done**.

"Can view only" sees the words, but no offer:

10. On device B, tap **More**, **Share with my partner**, **Change what Jess can do**, choose **Can view only**, **Save**.
11. On device A, wait a minute, then **Update balance** on **Joint account**, typing £10.00 less than in step 9, **Next**, **Next**, leave **Test spending** unticked, **Done**. It says "Your bank shows £10.00 less than PrePenny expected since [the time] today." with the lowest point, and no question. (If it still asks, your phone hasn't heard the change yet: choose **No, leave it as it is**, tap **Done**, then **Got it** when "A change wasn't saved" opens, wait another minute and try again.) Tap **Done**. Within a minute, "A change wasn't saved" opens: "You can look at this plan but not change it." Tap **Got it**.
12. On device B, set Jess back to **Can edit**.

Clean-up: on device A, **Coming up**, **Joint account**, tap today's **Test spending**, then **Remove this and all later ones**. The balance updates stay in the joint account's history, and go with the test accounts in the last section.

If something looks different, note the step number and what you saw.

### C13. Phase 4's checks (step 4q, 5 minutes)

What the outside review of Phase 4 found and step 4q fixed, where it can be seen by hand. Device A is your phone, signed in as `yourname+jess4@gmail.com`; device B the private window signed in as `yourname+tom4@gmail.com`.

1. On device A, tap **Debts**. If one of the test debts is paid off but still listed, the line under **Owed now** counts only the debts still owed, as its **? Why** does (D740). If none is, skip this.
2. On device A, tap **More**, **Help**, **Help centre**, and type `card` in **Search help**. The articles found are listed. With TalkBack on (Part B4), the search box says it controls the list of articles, which is called "Articles found" while you search (D740). Tap **Clear search**.
3. On device A, open the help article **Updating your balance keeps your plan true to your bank**. Under "Taking it off your spending money": "With **Can view only**, PrePenny says what your bank shows for a shared account, but doesn't ask. For an account of your own, it asks as usual." (D740).

The rest of step 4q's fixes are on the server, or need a later day: the next day's checks are in Part D. Every one of them has a test that fails without its fix (D732 to D745).

## Part D: on a later day, or after a later update (25 minutes, over a few days)

These need time to pass: an evening, a morning, a second day, or the next pull request going live.

### D1. The evening reminder (step 4e, that evening)

On device A, after Part C3, with **The evening before money goes out** ticked and `Test short` added for the next day (add it again if it's been removed):

1. That evening at 7pm, UK time, a notification says "Test short goes out tomorrow. You'll be £... short on [tomorrow's date]."

### D2. The card reminder (step 4m, the next morning)

After Part C11, with **Before a card's statement** ticked:

1. The next morning, 3 days before the statement day, at about 9am: device A shows "PrePenny: Test card statement on [the date]. £420.99 of £1,500.00 used." (with amounts hidden, the first sentence only). Nothing comes before 8am.

### D3. Installing to the home screen, day 2 (step 4d, 10 minutes)

The day after Part B2, on device A, in the same browser, with your own plan:

1. **Day 2:** open it again in the same browser. Under the lowest point: "Add PrePenny to your home screen." with **Show me how** (or **Add to home screen** on Android, where Chrome offers it) and **Not now**.
2. Tap **Show me how**. A sheet shows the steps for your phone first, numbered. Close it. In its place on Home: "The steps are in More, under Home screen, whenever you want them." Open PrePenny again, the next day too: the suggestion doesn't come back. On Android, if the first button says **Add to home screen**, tap it and confirm with Chrome's **Install** instead: Home then says "PrePenny is on your home screen now. Open it from there." Go to step 4.

The steps, and adding it, device A:

3. Tap **More**. Under **Home screen**, tap **Add to home screen**. Your phone's steps are first. Follow them.
4. Open PrePenny from the new icon on your home screen. It opens without the browser's address bar. On an iPhone, while it opens, the screen shows PrePenny's icon and name on the cream paper colour, not a white screen. On an iPhone, sign in there with your own address: your plan comes down, as the home-screen app keeps its own storage.
5. In PrePenny, tap **More**: under **Home screen** it now says "PrePenny is on this phone's home screen".
6. Switch your phone to dark mode and open PrePenny from the home screen again. On an iPhone, the opening screen should be dark navy: if it's still cream, note it (D550: no source says whether an iPhone uses the dark one). On Android it stays light: Chrome doesn't read dark colours for it yet (D550). Switch dark mode back if you like.
7. **Android only:** press and hold PrePenny's icon. It offers **Update balance** and **I spent**. Tap **Update balance**: PrePenny opens with Update balance open (with the app lock on, after your PIN). Close it without saving.

### D4. A new day while PrePenny stays open (step 4q, 2 minutes)

1. On device A, with your own plan, open PrePenny in the evening and leave it open on **Home**, with the phone locked, until the next morning.
2. Pick up the phone and open PrePenny. Within a minute, the balance card says "Checked" and yesterday's date, no longer "Checked today" (D735). Tap **Update balance**: step 3 lists anything due today to tick, and once saved, Home says "Checked today". If you don't want to save, tap **Close**.

### D5. An open PrePenny updating itself (steps 4h and 4q, after the next merge, 10 minutes)

This can only be seen when a later pull request goes live, such as Phase 5's first.

1. Open https://prepenny.co.uk/app/ on device A, in Chrome, with your own plan.
2. Leave PrePenny open on **More**. Switch to another app, or lock the phone.
3. When the next step's pull request has been merged and its **Deploy** run on GitHub has a green tick (**Actions**, then **Deploy**), go back to PrePenny. With a signal, within a few seconds a note at the bottom says "PrePenny has been updated. Tap to reload."
4. Don't tap it. Within a minute or so (longer on a weak signal), the screen loads afresh by itself, still on **More**, and the note has gone: More now has whatever that step added. It doesn't load again after that.
5. To see it wait for a safe moment, the next time an update goes live: before switching away, open **Update balance** and type a figure. Going back, nothing reloads while the sheet is open, and what you typed stays. Tap **Close**: the new version loads straight away.
6. To see it with no signal: turn on airplane mode before going back to PrePenny. Nothing changes, and PrePenny works as usual. Turn airplane mode off: within a few seconds, the note.
7. Signed out, on device B: open https://prepenny.co.uk/app/ in the private window, tap **Look at an example plan**, then **More**, and leave the tab open. After the next merge goes live, switch back to that tab: the note, then the new version by itself, as on device A.
8. With the app lock on (**More**, **Security**, **App lock**), the next time an update goes live: open PrePenny, type your PIN, then switch to another app straight away, before the note shows, and leave it for more than 5 minutes. Come back: PrePenny asks for your PIN, even though the new version loaded while it was away (step 4q, D736). Within 5 minutes, it doesn't ask.

## Part E: delete the test accounts (2 minutes)

1. On device B, tap **More**, then **Delete my account and all my data**, then **Send me a code**. Type the code from the email to `yourname+tom4@gmail.com`, type `delete` in **Type delete to confirm**, and tap **Delete my account and all my data**. It says the account and all its data have been deleted, and an email says it's done.
2. On device A, the same with the code sent to `yourname+jess4@gmail.com`.
3. Close the private window. On device A, tap **Already have an account? Sign in** and sign in with your own address: your own plan comes back.

If a deletion can't be done, README.md part H has a query that removes test accounts by their addresses, and only those.

Afterwards, remove the second PrePenny line, for Tom, from your authenticator app (Part C8).
