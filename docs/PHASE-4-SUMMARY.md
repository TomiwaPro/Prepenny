# Phase 4 summary

Where PrePenny stands at the end of Phase 4, polish (27 Nov 2026), in plain English. The details are in `PLAN.md` and `docs/DECISIONS.md`. Phase 4 is done apart from step 4r, the 2027-28 tax year, which waits for GOV.UK to publish next year's rates in the new year.

## What PrePenny does now

**For everyone, on one phone, with or without an account** (Phases 1 and 2): set up a plan in 6 screens, about 5 minutes, or look around Sam's example; see the balance after every payment, the lowest point ahead, Tight and Short with the exact amount and date; update the balance, tick, add, change, move or remove any payment and undo it; "I spent", overtime and missed shifts; debts with the day each is paid off; budgets and savings goals; What if; and the take-home pay calculator, free at `/pay-calculator/`. It works with no signal.

**With an account** (Phase 3): sign in with a code by email or with Google; the plan kept in the account and on every phone; changes made offline sent later; a shared plan with a partner, with private accounts kept private; Activity and History; signed-in devices, two-step sign-in, a backup email and an app lock; download, import and delete everything.

**What Phase 4 added:**

- **Reminders** (4e): payday, the evening before money goes out, when you'd be short, and a weekly summary, with quiet hours from 9pm to 8am and a choice to hide amounts. **In a shared plan** (4f): "Tom added Car MOT, −£54.85 on Fri 13 Nov." a few minutes after Tom's change. **Before a card's statement** (4m).
- **Help** (4g): ten articles in the app and on the website, searchable with no signal; **Help when money is tight**, with StepChange, National Debtline, MoneyHelper, Citizens Advice and Surviving Economic Abuse; a calm card on Home when the plan is short three paydays running.
- **Help where it's needed** (4h): a "? Why" beside Home's lowest point, Coming up's Not ticked yet and Update balance's ticking step, and a 60-second tour of Home, offered once.
- **Contact us, Something looks wrong and Suggest a feature** (4i), with a screenshot or a copy of the plan only after a clear consent message; an automatic reply; pictures and plan copies deleted after 30 days.
- **The support dashboard** (4j) at admin.prepenny.co.uk, for support's own account alone, and **Let support see my plan** for 7 days. **PrePenny's status page** (4k), and a note in the app when PrePenny's server isn't answering.
- **Card limits** (4m): "£420.99 of £1,200.00 used", and a warning before the plan takes a card over its limit. **"Your bank shows less than PrePenny expected"** (4n), with the offer to take it off spending money.
- **Home's charts, the Light and Dark control, and fewer words everywhere** (4n-2, 4p).
- **Bank holidays** from GOV.UK's newest list each week, the same on both phones of a shared plan, with "Moved from Tue 8 Dec: bank holiday" (4c). **Shared budgets** follow the payday of the person who added them (4a). **Installing to the home screen** (4d). **Shared plans tidied up** (4l).
- **Checks:** every building block checked for known security problems on every change (4b); every screen checked against WCAG 2.2 AA's 55 points (4o); and the speed check, with PrePenny timed on this computer slowed to a £150 to £250 phone, and a speed page for a real phone (4p).

## What step 4q checked and fixed

- **The six people's journeys** again, signed in, on two phones, now with reminders from the real reminders function, Jess told when Tom changes something, help, Contact us, support seeing the plan while it's allowed, Sam's card limit on both phones, and "your bank shows less" taken off the spending money, with both phones agreeing on every day's balance a year ahead (D744).
- **The security test** now tries everything Phase 4 added: Contact us and its files, support access, the support dashboard's steps and actions, and the status function, as Tom, as someone in no plan, as someone signed out, and as Tom once he can view only, with Jess's real records. Nothing of hers came back or changed. Then each Phase 4 privacy rule was broken on purpose, one at a time, and each time its check failed (D743).
- **An outside review** by four reviewers, each reading one part of Phase 4's code fresh, found 16 things. 15 are fixed, each with a test that fails without its fix (D732 to D740). The most important three:
  - A partner could get the dates of the other's private pay, by naming it as their own main pay and adding a shared budget. Only the dates, never an amount, but it shouldn't have been possible. Fixed (D732).
  - An update loading while PrePenny was in the background could open the plan past the app lock. Fixed (D736).
  - Left open overnight, PrePenny still thought it was yesterday, so Update balance next morning saved the balance on the wrong day. Fixed (D735).
  - The 16th is a money rule, so it's question 41 for you.
- **PLAN.md items 23 and 105** are done (D742, D741), and every Phase 4 item in `PLAN.md` is done or moved to a named phase with its reason (D747).

## Every outside service and account

What each is for, what it costs today, and what to keep safe. Prices were read on each service's own page on 27 Nov 2026. Today PrePenny costs about **£2 a month**, the two web addresses; everything else is on a free plan.

| Service | What it's for | Costs now | Keep safe |
| --- | --- | --- | --- |
| **GitHub** | The code, every check on every change, putting updates online, and the secrets the checks use | £0: the repository is public, and GitHub's checks are free for public repositories | Your GitHub sign-in, with two-step sign-in on. The 18 secrets and 7 variables under **Settings**, **Secrets and variables**, **Actions**: never paste a secret anywhere else |
| **Cloudflare** | Hosts prepenny.co.uk and the support dashboard (Workers); the web addresses' settings (DNS); hello@prepenny.co.uk and support's address forwarded to your Gmail (Email Routing); Cloudflare Access in front of the dashboard (Zero Trust) | £0: Workers' free plan allows 100,000 requests a day; Zero Trust Free is "$0 forever" for up to 50 users, though it asked for a card | Your Cloudflare sign-in; the API token in GitHub's `CLOUDFLARE_API_TOKEN` (make a new one if it's ever seen); Access's policy that lets only support's address in |
| **Supabase** (London) | The database, sign-in, live updates, the get-back-in, reminders and status functions, and the scheduled jobs | £0 on the free plan. It has no backups, and it pauses after 7 days unused (Phase 5's step 5a moves to Pro) | Your Supabase sign-in; the access token, project ref and database password in GitHub's secrets; never share the project's secret key |
| **Resend** | Every email: sign-in codes, invites, the get-back-in emails, support's replies, the deletion email | £0: 3,000 emails a month, 100 a day. It keeps emails 30 days, which is why no email ever has an amount, payment name or note | Your Resend sign-in; its API key in GitHub's `RESEND_API_KEY` |
| **Google Cloud** | "Continue with Google" | £0 | The client secret in GitHub's `GOOGLE_CLIENT_SECRET`; until the privacy notice is reviewed, only named test users can use it (launch checklist item 7) |
| **UptimeRobot** | The status page, and the four checks every 5 minutes | £0: its free plan is "Good for personal and commercial projects" | Your UptimeRobot sign-in; the status page's address is the GitHub variable `STATUS_PAGE_URL` |
| **Your web address company** | prepenny.co.uk, and prepenny.com sending people there | About £10 a year each, about £2 a month for both | Your sign-in there, and the renewal dates: if a name lapses, sign-in emails stop |
| **Your Gmail** | Receives hello@prepenny.co.uk and support's address, forwarded by Cloudflare | £0 | Two-step sign-in on it: whoever reads it can sign in to the support dashboard's first step |
| **An authenticator app** | Support's two-step sign-in on the dashboard (and your own, if you use it) | £0 | Its key for PrePenny support, kept somewhere safe (README.md, "If support's authenticator app is lost") |

No account is needed for GOV.UK (its bank holiday list and tax rates are read from its public pages) or for the phones' push services (Apple's, Google's and Mozilla's), which only ever pass on sealed messages they can't read.

## Using the support dashboard

1. On a computer, open https://admin.prepenny.co.uk/. Type support's address and the code Cloudflare emails; then on the dashboard's own page, support's address again, **Send me a code**, the code from that email, **Sign in**; then the authenticator app's code. Nothing is kept on the computer: closing the tab signs you out.
2. **At the top:** PrePenny's status, with **Check again**, and the **Tax files** card, which turns yellow from 1 March if next year's file is missing.
3. **Inbox:** every Contact us message, problem and idea, newest first. Tap one to read it, with any screenshot or plan copy (deleted after 30 days). To reply, choose a ready reply, such as **Someone in distress** (with Samaritans' 116 123 and the debt helplines), change anything, and tap **Send reply**. It goes from hello@prepenny.co.uk. Never write an amount, a payment name or a note in a reply.
4. **Find an account** by the address someone signs in with, or their backup email: when they signed up and last signed in, their kind of plan and recent error codes, never their money. Their plan shows only while they've let support see it, from **More**, **Security**, **Let support see my plan**; the ready reply **Can we see your plan?** says how.
5. **Actions**, each recorded and emailed to the person: **Sign out everywhere**; **Turn off two-step sign-in**, after a 7-day wait they can stop, for someone who lost their authenticator app; and **Send a link to their backup email**, for someone whose backup address is kept locked by someone else. Support never moves an account to a new address.
6. **Usage:** counts only, such as how many opened PrePenny in the last 7 days.

## What to do if something breaks

| What you see | What to do |
| --- | --- |
| A red cross on a pull request's checks | Don't merge. Ask Claude Code to fix it, giving the pull request's number. The live app is unchanged (README.md, "If something goes wrong") |
| The live app didn't change after merging | **Actions**: if **Check** on `main` is red, nothing went live, on purpose, so ask Claude Code. If **Deploy** is red, open it and tap **Re-run all jobs** |
| An update needs taking back | Open the merged pull request, tap **Revert**, then **Create pull request**, and merge that |
| The status page says a part is down | Open the support dashboard's status card and tap **Check again**. If **Signing in** or **Saving changes** is down for more than a few minutes, look at Supabase's own status page (status.supabase.com) and your Supabase project; if **The app** is down, Cloudflare's |
| PrePenny stopped working after a week with nobody using it | Supabase's free plan pauses a project after 7 days unused: on supabase.com, open the project and tap **Restore**. Phase 5's step 5a ends this |
| No sign-in emails arrive | On resend.com, look at **Emails**: if it says the daily limit of 100 is reached, they go again the next day; if the domain isn't verified, README.md part B |
| Reminders stopped | On supabase.com, **Integrations**, **Cron**: `prepenny-reminders` should run every minute with green runs; under **Edge Functions**, `reminders`. Ask Claude Code, with what it shows |
| Someone can't sign in | They write through **Contact us** (on the sign-in page). Find their account on the dashboard and use the ready replies (README.md part W, "Using it") |
| Support's authenticator app is lost | README.md, "If support's authenticator app is lost": one line in Supabase's SQL Editor |
| An email about a security problem in a building block (Dependabot) | Ask Claude Code to update it, quoting the email |
| From 1 March, the **Tax year** check is red each morning | Next year's tax file is missing: that's step 4r, once GOV.UK publishes the rates |
| GitHub says a key has expired (Cloudflare or Supabase) | Make a new one with README.md's steps for it, and replace the GitHub secret |

## What's left

- **Step 4r**, the 2027-28 tax year, once GOV.UK publishes next year's rates and thresholds.
- **Phase 5, ready to launch**, proposed in `PLAN.md` for your approval (question 43): Supabase's paid plan and the preview database; subscriptions with Stripe in test mode, founders, referrals and places for organisations; the front page and search engines; the privacy notice, terms and accessibility statement for a legal check; error reports and monitoring; the real cheap-phone check, testing with three people, and the launch checklist. About £34 a month more once it's done, plus Stripe's share of each payment (about 27p of a £2.99 month), and some one-off costs (a company, the trade mark, the ICO's fee if it applies, the solicitor).
- **Phase 6, the app stores.**
- **Waiting for you** (`PLAN.md`, "Waiting for the owner"): testing with three people (question 1), and questions 41 to 46.
- **Your walkthrough:** `docs/TRY-PHASE-4.md`, in one order, about 5 hours in parts, ending with deleting the test accounts.
