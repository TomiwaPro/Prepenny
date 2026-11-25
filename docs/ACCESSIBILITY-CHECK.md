# Accessibility check: WCAG 2.2 AA

Step 4o, 25 Nov 2026 (D706, D708 to D716). Every point of WCAG 2.2 at levels A and AA, how it was checked, and what was found. The brief asks PrePenny to meet WCAG 2.2 AA (Part 6).

**What was checked:** every screen and sheet of the app on Sam's example plan, setup's welcome and its six screens, the website's pages (the front page, the pay calculator, the help centre and its articles, Contact us, sign in and sign up, getting back in, joining a shared plan, and the two "Stop" pages), the not-found page, and the support dashboard. 42 screens and pages, setup's six screens, the support dashboard's page, 29 sheets and the tour, at 320px and 360px wide, in light and dark.

**How:** on the building computer, with the end-to-end tests in a real browser (Chromium), as a phone with a touch screen. Every check below that says "every screen" runs on every push from now on.

- **axe**, the automatic checker, against WCAG 2.2 A and AA, on every screen and sheet, in light and dark (`e2e/checks.spec.ts`). For this step it was also run once with its best-practice and experimental rules, which found the landmarks point below.
- **The keyboard**: Tab all the way round every screen and sheet, with a visible outline at every stop, and focus kept inside an open sheet.
- **Four text sizes and spacings** on every screen and sheet: 200% text, 400% text, WCAG 1.4.12's wider spacing, and a laptop browser zoomed to 400% (a window 320 by 256). In each, nothing may go off the side, be cut off, or be under 44px to tap (`e2e/large-text.ts`).
- **The new checks** in `e2e/accessibility.spec.ts`, for the points axe can't see.
- **Reading the code** for what a test can't show, such as keyboard shortcuts or time limits.

**What still needs a person:** what a screen reader actually says on a real phone. That's your 30 minutes with TalkBack (`docs/TRY-PHASE-4.md`, step 4o). VoiceOver on an iPhone isn't covered by it. Signing in past the email step, and the support dashboard's views once signed in, need the local database, which couldn't be downloaded on the building computer: GitHub's run checks them, with the same checks. A paid audit by an expert waits until before launch, with the accessibility statement (D706).

Results: **found and fixed** (with the decision), **passes**, or **not used** where PrePenny has nothing the point is about.

## 1. Perceivable

| Point | How it was checked | Result |
| --- | --- | --- |
| 1.1.1 Non-text content (A) | axe on every screen and sheet; every icon, chart picture and the colour switch's sun and moon are hidden from screen readers, and each has words beside it | Passes. Charts' figures are in words and in **Show the figures** (D697) |
| 1.2.1 to 1.2.5 Audio and video (A, AA) | PrePenny has no audio or video | Not used |
| 1.3.1 Info and relationships (A) | axe; every box has its label, every group of choices its question, every mistake is linked to its box; headings in order on every screen | Passes. Found with axe's extra rules: the notes at the top of a screen were outside the screen's main part, and the website's top line was in no landmark. Found by the outside review: the help centre's pages had two footers. Fixed (D711) |
| 1.3.2 Meaningful sequence (A) | The order screen readers read in, from the page's structure, against what's on screen | Passes |
| 1.3.3 Sensory characteristics (A) | Read every instruction: none says "the button on the right" or "the green one" | Passes |
| 1.3.4 Orientation (AA) | Every screen in a phone turned sideways (740 by 360), and the home-screen app's details don't lock it | Passes |
| 1.3.5 Identify input purpose (AA) | Every box that asks about the person: email boxes say "email", nicknames "nickname", sign-in codes "one-time code" | Passes |
| 1.4.1 Use of colour (A) | Tight, Short, Paid off, estimates and charts always have words too (VOICE.md) | Passes |
| 1.4.2 Audio control (A) | No sound | Not used |
| 1.4.3 Contrast, minimum (AA) | axe on every screen and sheet in light and dark; every colour pair in `test/unit/colours.test.ts` | Passes. The lowest is 5.35 to 1 |
| 1.4.4 Resize text (AA) | Every screen and sheet at 200% text, 320px and 360px | Found and fixed: at 200% on a 320px phone, "Coming" in the bottom bar was wider than its place and touched its neighbours (D708) |
| 1.4.5 Images of text (AA) | No pictures of words; the charts' words are real text | Passes |
| 1.4.10 Reflow (AA) | Every screen and sheet zoomed to 400% on a laptop, a window 320 by 256: never sideways | Passes. The undo bar and the bottom bar there cover 48% of the window, under half (D708) |
| 1.4.11 Non-text contrast (AA) | Text box borders, the focus outline, round buttons and tick boxes, the switch, chart lines and bars, measured against what's around them | Passes. The charts' helper lines and a budget bar's empty part are under 3 to 1 but carry no figure of their own, so they stay as approved (D716) |
| 1.4.12 Text spacing (AA) | Every screen and sheet with WCAG's wider spacing | Found and fixed: What if's "Paid off on" dates pushed the page 9px sideways (D712) |
| 1.4.13 Content on hover or focus (AA) | Nothing appears on hover or focus alone: "? Why" opens a sheet when tapped | Passes |

## 2. Operable

| Point | How it was checked | Result |
| --- | --- | --- |
| 2.1.1 Keyboard (A) | Tab all the way round every screen and sheet; every journey test also works the screens | Passes |
| 2.1.2 No keyboard trap (A) | Tab round every screen and sheet; Escape closes every sheet, and focus goes back to what opened it | Passes. The app lock's screen keeps focus on purpose until the PIN is typed, with **Forgot your PIN?** inside it |
| 2.1.4 Character key shortcuts (A) | The code has no keyboard shortcuts | Not used |
| 2.2.1 Timing adjustable (A) | Read every time limit: the undo bar has none (D186); a sign-in code that runs out can be sent again; the app lock after 5 minutes away is for safety, loses nothing, and is the person's own choice | Passes |
| 2.2.2 Pause, stop, hide (A) | Nothing moves for more than a moment: Home's grey blocks pulse only while the plan is worked out | Passes |
| 2.3.1 Three flashes (A) | Nothing flashes | Passes |
| 2.4.1 Bypass blocks (A) | Each screen starts with its own content; the bottom bar comes after it, and every screen has landmarks and headings to jump by | Passes |
| 2.4.2 Page titled (A) | Every page's title, checked against its heading | Found and fixed: the sign-up page was titled "Sign in", and the not-found page had no title of its own (D710) |
| 2.4.3 Focus order (A) | Tab order on every screen and sheet; the order with the undo bar showing (item 21), after four kinds of change, at four sizes | Passes: the page, then **Help** and **Something looks wrong**, then **Undo**, then the bottom bar, as they are on screen (D708) |
| 2.4.4 Link purpose (A) | Every link's words say where it goes | Passes |
| 2.4.5 Multiple ways (AA) | The bottom bar, More's list, and the help centre's search | Passes |
| 2.4.6 Headings and labels (AA) | Every screen's heading and every box's label describe them | Passes |
| 2.4.7 Focus visible (AA) | A 3px outline at every Tab stop on every screen and sheet | Passes |
| 2.4.11 Focus not obscured (AA, new in 2.2) | Every Tab stop on four screens after a change, at the usual size, 200% and 400% text and zoomed: is any of it under the undo bar or the bottom bar? And with the update note showing too | Found and fixed: at 400% text the bars covered 85% to 99% of the screen, and the room kept under a page for the undo bar was a guess, so a long name could hide the last line under it. With very large text the update note now waits while the undo bar shows (D708). Now nothing the keyboard reaches is under them |
| 2.5.1 Pointer gestures (A) | No swipes, pinches or paths: everything is a tap | Passes |
| 2.5.2 Pointer cancellation (A) | Every control acts when the finger lifts, as buttons and links do | Passes |
| 2.5.3 Label in name (A) | axe; every "?" button's name starts with "Why", the word on it (D700) | Passes |
| 2.5.4 Motion actuation (A) | Nothing reacts to shaking or tilting | Not used |
| 2.5.7 Dragging movements (AA, new in 2.2) | No dragging: sheets close with **Close** or Escape, the switch with a tap | Passes |
| 2.5.8 Target size, minimum (AA, new in 2.2) | Every tap target 44 by 44px or more on every screen and sheet, at the usual text size and at 200% and 400% (WCAG asks 24) | Passes |

## 3. Understandable

| Point | How it was checked | Result |
| --- | --- | --- |
| 3.1.1 Language of page (A) | Every page says it's in British English | Passes |
| 3.1.2 Language of parts (AA) | Everything is in English | Passes |
| 3.2.1 On focus (A) | Moving to a control never changes anything | Passes |
| 3.2.2 On input (A) | Choosing an answer never moves to another screen; Light or Dark change the colours, which is what they're for | Passes |
| 3.2.3 Consistent navigation (AA) | The bottom bar is the same, in the same order, on every screen of the app | Passes |
| 3.2.4 Consistent identification (AA) | The same thing has the same name everywhere: Undo, Help, Close, Show the figures | Passes |
| 3.2.6 Consistent help (A, new in 2.2) | Every screen of the app, setup's six screens and every page of the website: does it end with **Help** then **Something looks wrong**, after everything else? | Found and fixed: the website's pages had none, or different links, and the not-found page had none (D711) |
| 3.3.1 Error identification (A) | Every mistake is said in words beside its box, in red, read with the box, and focus goes to the first | Passes |
| 3.3.2 Labels or instructions (A) | Every box has a label, and a hint where it needs one | Passes |
| 3.3.3 Error suggestion (AA) | Every mistake says what to do: "Type an amount, for example 25." | Passes |
| 3.3.4 Error prevention, legal, financial, data (AA) | Every change can be undone; deleting the account needs a code and typing "delete"; importing a backup asks first | Passes |
| 3.3.7 Redundant entry (A, new in 2.2) | Setup, signing up and every form: nothing asked twice, apart from a new PIN typed again, which is for safety | Passes |
| 3.3.8 Accessible authentication, minimum (AA, new in 2.2) | Signing in, two-step sign-in, getting back in and the app lock: nothing to remember unless a password manager or pasting can help | Found and fixed: the PIN boxes told password managers not to fill them in (D709); and so a password manager never suggests letters, the boxes say a PIN is 4 to 8 numbers. Signing in needs nothing remembered: an email code, its link, or Google |

## 4. Robust

| Point | How it was checked | Result |
| --- | --- | --- |
| 4.1.2 Name, role, value (A) | axe on every screen and sheet; every control's name; switches, open-and-close buttons and round buttons say their state | Passes |
| 4.1.3 Status messages (AA) | The undo bar, the update note, "Working it out", sending, search results and problems are each read out without moving focus | Passes |

4.1.1 Parsing was removed from WCAG 2.2.

## Beyond WCAG: what the owner asked for

| Check | Result |
| --- | --- |
| Text at 400% on every screen and sheet, at 320px and 360px | Found and fixed: every page went off the side, by up to 271px (D712) |
| Nothing under the undo bar or the bottom bar at 200% text (item 21) | Found and fixed: they covered 52% of a 320 by 640 phone after ticking a payment with a long name (D708) |
| With reduced motion, nothing moves, on every screen and sheet | Passes |
| Charts' colours in light and dark | Passes (D716): the parts that carry figures are 3.3 to 15.7 to 1 against the card |
