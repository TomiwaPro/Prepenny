# Design

The look: calm and premium, like a well-made bank statement with a modern layout. Rounded cards on a warm paper background, navy and cream, one font.

The owner's approved sample is the "Your pick" board at https://claude.ai/artifact/WHH7uQgMVdBkAMBCBJ2qek

Where the sample and this file differ, this file wins. Two known differences:

- The sample shows the month in the date tile at 11px. Build it at 12px, the smallest size allowed.
- The sample loads Figtree from Google Fonts because it is a mock-up. The app self-hosts it (D23).

## Font

- Figtree, self-hosted, weights 400, 500, 600 and 700. No second font.
- Every amount uses tabular, lining figures (`font-variant-numeric: tabular-nums lining-nums`) so digits line up.
- Smallest text 12px. Text must scale to 200% without breaking.
- **Very large text** (step 4o, D708, D712): at 400% nothing goes off the side of the screen or is cut off. A word wider than the screen goes on to the next line; an amount in a row is as large as fits the phone on one line, as the balance is. Four things stop growing at twice their size, as at 200% text, so they never take more of the screen than they do there: the bottom navigation's words, the undo bar's words, the update note's words and a chart's labels. Below 200% none of this changes anything.

## Type sizes (px / weight)

| Use | Size / weight |
| --- | --- |
| Balance | 46 / 700, letter-spacing −0.8px |
| Key figure (lowest point) | 30 / 700 |
| Page heading: each screen's title, setup's included (D713) | 22 / 700 |
| Setup's first screen: "Plan every penny before payday.", and the not-found page's heading (D713) | 20 / 600 |
| Section heading | 17 / 700 |
| Payment name | 16 / 600 |
| Body text | 15 to 16 / 400 |
| Second lines | 13 to 14 / 400 |
| Labels and navigation | 12 / 600 to 700 |

## Colours (light mode)

| Role | Colour |
| --- | --- |
| Paper (page background) | #F4EFE6 |
| Card | #FFFDF8 |
| Sunk (date tiles) | #EFE8DA |
| Ink (main text) | #1A2238 |
| Ink muted (second lines) | #4A5060 |
| Navy (brand, main button, balance card) | #14213D |
| Navy raised (block inside the balance card) | #22304F |
| Text on navy | #F4EFE6 |
| Muted text on navy | #C9BFA8 |
| Brass (thin lines and borders only, never text) | #A8864B |
| Row dividers | #EDE5D6 |
| Card edges | #E3D9C6 |
| Button borders | #D9D2C3 |
| Active navigation pill | #E6E2D6 |
| Money in | #1E6B3A |
| Tight | text #7A4E00 on #FBF0D9 |
| Short | text #A1281E on #FBE4E1 |

Every text and background pair must pass WCAG 2.2 AA (4.5:1).

Checked on 27 Oct 2026: every text pair above passes. The lowest is Money in on Sunk, 5.35:1. Brass is 2.97:1 on paper, too low for text, so it stays lines and borders only.

### Dark mode, the text box border and the focus outline

Approved by the owner on 3 Nov 2026 (D164, D176). Dark mode uses the same roles. Two roles were added: **Navy as text** (links, outlined buttons, the wordmark and the active navigation item) and the two lines WCAG needs at 3:1 against the colours around them.

| Role | Light | Dark |
| --- | --- | --- |
| Paper | #F4EFE6 | #0E1424 |
| Card | #FFFDF8 | #172036 |
| Sunk | #EFE8DA | #212B44 |
| Ink | #1A2238 | #F2ECE0 |
| Ink muted | #4A5060 | #B9B2A3 |
| Navy | #14213D | #22345E |
| Navy raised | #22304F | #2E4272 |
| Text on navy | #F4EFE6 | #F4EFE6 |
| Muted text on navy | #C9BFA8 | #D3C9B3 |
| Brass (lines only) | #A8864B | #B08E55 |
| Row dividers | #EDE5D6 | #27314B |
| Card edges | #E3D9C6 | #2C3752 |
| Button borders | #D9D2C3 | #3B4662 |
| Active navigation pill | #E6E2D6 | #2B3757 |
| Money in | #1E6B3A | #74CC92 |
| Tight | #7A4E00 on #FBF0D9 | #F2C46A on #3B2D0F |
| Short | #A1281E on #FBE4E1 | #FFB2A6 on #4B1D18 |
| Navy as text | #14213D | #F2ECE0 |
| Text box border | #7A7365 | #8790A6 |
| Focus outline (3px, 2px outside the control) | #14213D | #F4EFE6 |

Every text pair passes 4.5:1 in both modes, and the text box border and focus outline pass 3:1 against Paper, Card and Sunk. `apps/web/test/unit/colours.test.ts` checks them all.

## Shape and space

- 4px spacing scale: every gap between things and every padding inside them is 4, 8, 12, 16, 20, 24 or 32px (D713). Screen side padding 16px. 12px between cards. Card padding 14 to 18px, the one exception. A few spacings aren't gaps and are listed, each with its reason, in `apps/web/test/unit/spacing.test.ts`: an invisible tap area that keeps a small control 44px to tap, the nudge that lines a round button or tick box up with its first line, and the centring of a drawn arrow.
- Corners: balance card 20px, cards 16px, buttons, tiles and inner blocks 12px, status pills fully rounded.
- No shadows, no gradients. Cards stand apart from the paper by colour alone, and rows by 1px lines.
- Tap targets at least 44 by 44px. Buttons 48px tall.

## Parts (from the approved sample)

- **Balance card:** navy. Label, balance, "Checked today, Sun 8 Nov", a 1px brass line, then a raised block with "Left to spend". When money has moved since the check, the figure is "About £237.54 now", with "Bank: £267.54 today" or "Bank: £500.00 on Sun 8 Nov" under it, always on one line at 320px (D430, D450). In Sam's example the line says "Example plan, as on Sun 25 Oct 2026" instead, under "Bank: £267.54" when money has moved (D440).
- **Figure card:** label, status pill (always with the word), big figure, date and cause, one line of context.
- **Payment row:** date tile (day number over month), name with date below, then amount with "£X left" below, right-aligned.
- **Actions:** three buttons, all the same height, words on even lines. One navy main button, Update balance, across the top; Add a payment and I spent outlined, side by side under it; one under another when big text needs the room. On Home, "+ Add an account" sits under them (D441, D442, D855).
- **Bottom navigation:** Home, Coming up, Debts, More (D208). Simple line icons (1.7 stroke, round ends) with a label under each, and the active item in a soft pill. 64px tall. Each place is at least as wide as its longest word, so "Coming" never runs into its neighbours at 200% text on a 320px phone (D708).
- **Undo bar** (D186, D284, D708): navy, 8px above the navigation, its words in second-line size and **Undo** underlined. With very large text it says shorter words ("Rent changed."), and "Change made." when even those would make it and the navigation cover half the screen. The page keeps exactly the bar's height clear under its last line, so nothing is ever under it. With very large text the update note waits while the bar shows.
- **Text boxes:** a 1px text box border, 12px corners, 48px tall. An amount has "£", or its currency's sign, inside the border before the number; a percentage has "%" inside the border after it (D714). A list to choose from, such as "Kind of hours", has PrePenny's own arrow: a 10px chevron pointing down, drawn as the arrows on the rows that open a screen are, in Ink muted, 16px from the right (D715). With the phone's high contrast colours on, the browser draws its own.
- **Editing** opens in a bottom sheet on phones and a centred dialog on laptops.
- **Home screen suggestion** (D547): on Home under the lowest point, like the bank holiday note, in the sunk colour: its line in 16 / 600, one sentence in second-line size, then two outlined buttons side by side where they fit, one under the other where they don't. Home keeps its one navy button.
- **Help card on Home** (D586): when money is tight, the same as the Home screen suggestion, under the lowest point, with its line only: "Free, confidential help is available.", then **See where to get help** and **Not now**. Never Short's red.
- **Help articles** (D587): the title and its first paragraph at the top, as on every screen, then the rest in one card: section headings 17 / 700, body 15 to 16 / 400 with lists marked, and links underlined in Navy as text, each at least 44px tall with padding the words around it don't move for.
- **The "?" beside what can confuse** (D596): a slim outlined pill in the line it's beside, the "?" in a small round sunk tile, then "Why" in 13 / 600, Navy as text. It never makes its line taller, so it never moves Home's lowest point (D442), and it's still 44 by 44px to tap, with padding the words around it don't move for. Its focus outline hugs the pill. Screen readers hear the title of the sheet it opens. Beside **Lowest point ahead** on Home, **Not ticked yet** on Coming up, Update balance's ticking step, and since step 4n-2 (D628, D698) wherever an explanation moves off a screen, starting with **Owed now** on Debts.
- **The tour card on Home** (D597): as the Home screen suggestion, under the lowest point and the help card: its line ("New to PrePenny? Take a 60-second tour.") in 16 / 600, then **Show me** and **No thanks**, outlined, side by side even at 320px.
- **The tour** (D597): a panel with a 1px brass edge on the card colour, no shadow, above the bottom bar or at the top, out of the way of the part of Home each step is about, which is ringed in the focus colour (3px, 3px outside it). "Step 2 of 5" in 12 / 700 muted, the step's title in 17 / 700, its words in 15 / 400, then **Back**, **Next** (navy, **Done** on the last step) and **End tour**, 48px tall, on one row at 320px. Home isn't dimmed behind it. It rises gently as it opens, and not at all with reduced motion.
- **Help and Something looks wrong** (D603, D711): the last thing on every screen of the app, setup and the website, after everything else, so nothing above it moves: a 1px row-divider line, then **Help** and **Something looks wrong**, underlined, in Navy as text, 16 / 600, each at least 44 by 44px to tap with padding the words around them don't move for, side by side where they fit and one under the other where they don't. The same place and order on every screen.
- **The consent message** (D602): in the sunk colour with 12px corners, its words first in 15 to 16 / 600, then what to do in second-line size, then one outlined button that opens the photos or files. The button is only ever under the message.
- **Charts** (step 4n-2, D626, approved by the owner on 25 Nov 2026, D698): drawn by PrePenny itself, no chart library, in a card like any other: its heading in 17 / 700, the picture, then its words. Lines are 2px in Navy as text, with a faint wash of the same colour under them (8%, a tint, not a gradient); amounts down the left and dates under it in 12 / 600 muted; lines across in the row divider colour, £0 in the card edge colour. The "warn me" amount is a dashed brass line (brass stays lines only), and a dot (12px, ringed in the card colour) marks the lowest point in Tight's or Short's text colour when it is one, with the word beside it. Money in is Money in's green; money out is Navy as text. Bars are thin (8px, 4px corners), and what's left at the end of a pay is an outlined bar, ruled off by a brass line like a total. A budget's bar is 10px, its empty part the button border colour, as it sits on the sunk panel. Every chart has its figures in words beside it, and **Show the figures**, underlined in Navy as text, 44px to tap, opens them as a table. The picture is hidden from screen readers. With very large text on a narrow phone, only the first and last dates show under a chart.
- **Light and dark control** (D627, D698; its look the owner's, D727): at the top right of Home, beside the PrePenny name, without making that line taller (D442): **Light** with a small sun, then **Dark** with a small moon, the words in 13 / 600, Navy as text, each icon 14px in a 24px round space before its word. Only the icon of the colours showing sits in a filled circle: navy with a cream sun in light, cream with a navy moon in dark; the other icon and both words are plain. Each side is 44px to tap, and a tap on either changes to it. Pressed, only the icon lights up, in the active navigation pill's colour: no box or flash over the icon and its word, and the words can't be picked up as text. The keyboard's focus outline goes round the side it's on. It follows the phone until tapped; **Match this phone** stays in More, under Colours.
- **Payment icons** (D628, D698): a small line picture for each type of payment (pay, benefits, rent, bills, debt, spending money, savings, other), drawn for PrePenny in the same 1.7 stroke with round ends as the navigation, in the muted ink: 15px at the start of the line under the name on Coming up's rows, so a name keeps its whole width at 320px, and 18px before each kind in "Where this pay goes". Home's Next due rows stay as they are (D442). Screen readers skip them: the name says what it is.
- **Pages for organisations** (step 5d, D875 to D891): PrePenny's name, one heading and one line, then cards, as on the public pay calculator, at the app's own width even on a computer. The dashboard's order is what's needed first: a payment that didn't go through goes to the top, then **Places in use**, **Your link**, **Add or remove places**, **Payments** and **Your organisation**. "7 of 10 places in use", or "Fewer than 5 of 10 places in use" (D891), is in the lowest point's size, with no bar, chart or colour: it's a count, not a target. On the link's page, what the organisation could still work out is plain points in the card, and what it never sees is in the sunk colour under it. What a change will cost, or do, is in the sunk colour above its button, worked out as the number is typed. A payment that didn't go through is said in 600 weight in the sunk colour, never red: red is for Short, and for mistakes in what was typed.
- **What an organisation can and can't see** (step 5d, D876): on the link's page, before anything asks someone to sign in: **What Riverside Homes can see** as a card's heading, then **What they never see** as a list in the sunk colour.
- **Setup's parts** (D356): the top of each setup screen says its part in words, "Part 2 of 3: Money out", with "Skip this step" beside it, over a bar of three equal parts with 4px between them, 8px tall and fully rounded. Each part fills in Navy as text as far as the screen showing; the empty part is the card edge colour. The bar is only a picture: the words say the same.

## Every screen says what it's for (D213)

A rule for every screen from now on, agreed by the owner on 4 Nov 2026.

- Each screen starts with one plain sentence saying what it's for, so a 16-year-old understands it straight away. On a page it sits under the heading; on a sheet, under its title.
- **Fewer words** (step 4n-2, D628, D698): that sentence is short, and each thing on a screen has one short line at most. Explanations move into a "? Why" sheet beside what they explain, or into the screen's "How to read this" sheet, which no longer opens by itself on the first visit.
- Every control says in words what it does. Where a word alone isn't enough, a line beside or under it says what a tap does: "Open Fri 30 Oct below", "Tap one to see every payment in it."
- No switch whose options look like separate buttons. A choice is a list with a round button beside each word, under a heading that asks or says what's being chosen, such as "What happened?" or "Group payments".
- A line that opens and closes is a button that tells screen readers whether it's open.
- The only control without a word is the small "?" for help (brief 4.16), and screen readers hear what it opens: "How to read this". Since D216 and D596 it has words too: "? How to read this" on Coming up, and "? Why" beside what can confuse, which screen readers hear as the title of the sheet it opens, such as "Why your lowest point is on Sun 1 Nov".

## Never

- Gradients, glowing blobs, glass effects, stock illustrations, rows of three icon cards, emoji.
- A component library's default look. If a library is used for behaviour (sheets, dialogs), restyle it fully with these tokens.
- Decorative icons. Icons only in navigation, a few actions, the light and dark control, and since step 4n-2 a small one for each type of payment (D628, D698). One mark isn't PrePenny's own: Google's "G", in Google's colours, on "Continue with Google", as Google's rules ask (D307).
- Red, amber or green for anything except money states, with one exception: red for Short, and for mistakes in what was typed, such as "Type an amount, for example 25." beside its box (D276).
