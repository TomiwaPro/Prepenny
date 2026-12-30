// Every word people read in the app, in British English (docs/VOICE.md). One
// file, so the app can be translated later. Amounts and dates come in already
// formatted by lib/money.ts and lib/dates.ts.
//
// `pnpm lint` runs scripts/check-voice.ts over this file: it fails on any
// banned word from VOICE.md, a long dash, an exclamation mark or an emoji.

/** "1 account", "2 accounts", "no savings goals". */
function count(n: number, one: string, many: string): string {
  if (n === 0) return `no ${many}`;
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

export const strings = {
  app: {
    name: 'PrePenny',
    tagline: 'Plan every penny before payday.',
    description:
      "See what's left after every payment, the lowest point ahead and when each debt is paid off.",
    title: (page: string) => `${page}, PrePenny`,
  },

  welcome: {
    lookAtExample: 'Look at an example plan',
    /** Only in a pull request's preview (step 5b-2): a made-up shift worker on payday. */
    lookAtPayday: 'Look at a payday example',
    /** Only in a pull request's preview (step 5b-3): the same worker a week on, with three Klarna purchases. */
    lookAtPayLater: 'Look at a pay-later example',
    /** The welcome's buttons (step 2e). */
    makeMyPlan: 'Make my plan',
    /** Said before setup starts (D356, D810). */
    once: 'Set it up once, about 3 minutes. After that, just keep it up to date.',
    carryOn: 'Carry on making my plan',
    goToMyPlan: 'Go to my plan',
    loading: 'Getting PrePenny ready.',
  },

  /** First-time setup (brief 4.1, D163, step 2e). */
  setup: {
    pageTitle: 'Make your plan',
    /** The top of each screen: "Part 2 of 3: Money out" (D356). */
    partOf: (part: number, of: number, name: string) => `Part ${part} of ${of}: ${name}`,
    parts: {
      'money-in': 'Money in',
      'money-out': 'Money out',
      'your-plan': 'Your plan',
    },
    skip: 'Skip this step',
    next: 'Next',
    back: 'Back',
    remove: 'Remove',
    removeNamed: (name: string) => `Remove ${name}`,
    cantRemove: 'Something added after this uses it. Remove that first.',
    notSaved: "This phone couldn't save your plan, so it will go when PrePenny closes.",
    problem: "That couldn't be saved, so nothing was changed. Try again.",
    beforeToday: "Pick today or a later date. If it's already gone, update your balance instead.",
    startBeforeToday: 'Pick today or a later date.',
    dateError: 'Choose a date.',
    nameError: 'Type a name.',
    amountError: 'Type an amount, for example 25.',
    sameAccount: 'Choose two different accounts.',
    which: (name: string) => `Which ${name}`,
    added: 'Added so far',
    account: {
      /** Only the balance since step 5b-2: everything else is in More, Accounts. */
      title: 'Your balance',
      intro: 'Start with what your bank shows today, so PrePenny can work forward from it.',
      moreLater:
        'Savings and other accounts, and when PrePenny warns you, are in More, Accounts, whenever you want them.',
      name: 'Name of the account',
      firstName: 'Current account',
      nameError: 'Type a name, for example Current account.',
      kind: 'What kind of account',
      current: 'Current account',
      savings: 'Savings',
      joint: 'Joint account',
      balance: 'Type what your bank shows today',
      overdrawn: "It's overdrawn, below £0.00",
      balanceError: 'Type what your bank shows, for example 237.54.',
      overdraft: 'Overdraft limit, if you have one',
      overdraftHint: "Leave it empty if you don't have one.",
      overdraftError: 'Type your overdraft limit, for example 500, or leave it empty.',
      warning: 'Warn me when it goes under',
      warningHint: 'PrePenny marks the days your balance will be under this as Tight.',
      warningError: 'Type an amount, for example 20.',
      addAnother: 'Add another account',
      anotherHeading: 'Another account',
      removeForm: 'Remove this account',
      nation: 'Which part of the UK do you live in?',
      nationHint: 'For bank holidays, when banks move payments.',
      nations: {
        'england-and-wales': 'England and Wales',
        scotland: 'Scotland',
        'northern-ireland': 'Northern Ireland',
      },
      card: (balance: string, warning: string) => `${balance} today. Tight under ${warning}.`,
      cardOverdraft: (balance: string, overdraft: string, warning: string) =>
        `${balance} today, with a ${overdraft} overdraft. Tight under ${warning}.`,
    },
    pay: {
      /** Three questions since step 5b-2: how often, next payday, about how much. */
      title: 'Your pay',
      intro: 'When it comes in and about how much, so PrePenny can plan payday to payday.',
      /** "Every Friday, about £520" (step 5b-2). */
      about: 'About how much comes in, after tax',
      aboutHint:
        'If it changes, type a usual amount. On payday you can put in what really came in.',
      aboutError: 'Type about how much comes in, for example 520.',
      moreLater:
        'A pay pattern, putting part aside and other money coming in are in More, Your pay, whenever you want them.',
      name: 'Name',
      firstName: 'Pay',
      nameError: 'Type a name, for example Pay.',
      kind: 'What kind of money',
      kinds: {
        pay: 'Pay from work',
        benefits: 'Benefits, such as Universal Credit',
        other: 'Something else, such as a student loan',
      },
      often: 'How often are you paid?',
      oftens: {
        weekly: 'Every week',
        'two-weekly': 'Every 2 weeks',
        'four-weekly': 'Every 4 weeks',
        monthly: 'Monthly, on a date',
        'last-working-day': 'On the last working day of the month',
        dates: 'On chosen dates, such as a student loan',
        irregular: 'It changes: plan with a weekly estimate',
      },
      nextPayday: 'Next payday',
      /** Setup's pay, when the next payday was paid early on a day that has gone (D840, Way B). */
      paidEarly: (gone: string, first: string) =>
        `Paid early on ${gone}, so your plan starts with the next one, ${first}.`,
      nextPayment: 'Next payment',
      notLastWorkingDay: (date: string) => `Choose a month's last working day, such as ${date}.`,
      amount: 'How much comes in, after tax',
      amountWeekly: 'About how much comes in each week',
      irregularHint: 'It is planned as an estimate, every week on that day.',
      pattern: 'My pay changes in a pattern',
      patternHint: 'For pay that goes round, such as a 4-week rota. Up to 8 paydays.',
      patternAmount: (number: number) => `Payday ${number}`,
      patternAmountOn: (number: number, date: string) => `Payday ${number}, ${date}`,
      patternError: 'Type an amount for each payday, for example 452.17.',
      addPayday: 'Add a payday',
      removePayday: 'Remove the last payday',
      into: 'Into',
      isEstimate: 'This is an estimate',
      setAside: 'Put part of it aside, such as for tax',
      percent: 'How much, as a percentage',
      percentHint: 'Moved on the same day it comes in.',
      percentError: 'Type a percentage from 1 to 100, for example 25.',
      setAsideTo: 'Move it to',
      addAnother: 'Add another income',
      anotherHeading: 'Another income',
      removeForm: 'Remove this income',
      mainPay: 'Which is your main pay?',
      mainPayHint: 'Your plan runs from one main payday to the next.',
      card: (amount: string, often: string) => `${amount}, ${often}`,
      mainPayLabel: 'Main pay',
    },
    /** Screen 3: rent or mortgage at the top, then the bills, on one screen (D356). */
    homeBills: {
      title: 'Home and bills',
      intro: 'Your rent or mortgage first, then tick the bills you pay.',
    },
    rent: {
      heading: 'Rent or mortgage',
      which: 'Which do you pay',
      rent: 'Rent',
      mortgage: 'Mortgage',
      none: "I don't pay rent or a mortgage",
      /** Leaves rent out for now, as Skip on the old rent step did (D356). */
      later: "I'll add it later",
      amount: 'Amount',
      amountError: "Type the amount, for example 550. Or choose I'll add it later.",
      from: 'From',
      card: (amount: string, often: string) => `${amount}, ${often}`,
    },
    bills: {
      tick: 'Tick the ones you pay',
      names: {
        'council-tax': 'Council tax',
        energy: 'Energy',
        water: 'Water',
        phone: 'Phone',
        broadband: 'Broadband',
        'tv-licence': 'TV licence',
        insurance: 'Insurance',
        subscriptions: 'Subscriptions',
      },
      name: 'Name',
      amount: 'Amount',
      from: 'From',
      isEstimate: 'This is an estimate',
      tenMonths: '10 payments, April to January',
      tenMonthsHint: 'Nothing in February or March.',
      tenMonthsDate:
        'The 10 payments leave out February and March. Choose a date in another month.',
      addAnother: 'Add another bill',
      anotherHeading: 'Another bill',
      removeBill: 'Remove this bill',
      card: (amount: string, often: string) => `${amount}, ${often}`,
    },
    debts: {
      title: 'Debts',
      intro: "Add anything you're paying off, to see the date each one is paid off.",
      /** The short step's first question (D798): No moves on in one tap. */
      question: 'Do you owe on any cards or loans?',
      yes: 'Yes',
      no: 'No',
      nameHint: 'For example Credit card or Car loan.',
      shortNameError: 'Type a name, for example Credit card.',
      perMonth: 'Paid each month',
      perMonthError: 'Type what you pay each month, for example 50.',
      /**
       * Each debt's kind, by how it's paid back, with nothing chosen at the
       * start (D265, D856): the same in setup and the Debts tab's Add a debt.
       */
      kind: 'What kind?',
      kinds: {
        card: {
          label: 'Card with a limit',
          hint: 'One bill each month, up to a limit. For example a credit card, or Klarna Card.',
        },
        'pay-later': {
          label: 'Pay later',
          hint: 'Each thing you bought is paid in set payments. For example Klarna Pay in 3, Clearpay, Zilch.',
        },
        loan: {
          label: 'Loan or something else',
          hint: 'A bank loan, car finance, or money owed to family.',
        },
      },
      kindError: 'Choose what kind of debt it is.',
      addAnother: 'Add another debt',
      moreLater: 'Interest, card limits and the rest are in the Debts tab, whenever you want them.',
      cardOwed: (owed: string) => `${owed} owed`,
      add: 'Add a debt',
      addKinds: 'A card with a limit, pay later, or a loan or something else.',
      none: 'I have no debts',
      heading: 'A debt',
      name: 'Name',
      nameError: 'Type a name, for example Sofa finance.',
      currency: 'Currency',
      currencies: { GBP: 'Pounds (£)', EUR: 'Euros (€)', USD: 'US dollars ($)' },
      /** The sign in front of an amount in each currency. */
      signs: { GBP: '£', EUR: '€', USD: '$' },
      removeForm: 'Remove this debt',
      rate: (code: string) => `How many ${code} to £1`,
      rateHint: 'The rate you want to plan with, for example 1.1612.',
      rateError: 'Type the rate, for example 1.1612.',
      owed: 'What you owe now',
      owedError: 'Type what you owe, for example 453.77.',
      started: 'What it started at, if you know',
      startedHint: 'For the progress bar. Leave it empty to start from what you owe now.',
      startedError: 'Type an amount, for example 600, or leave it empty.',
      interest: 'Interest rate a year, if any',
      interestHint: 'As a percentage, for example 24.9.',
      /** A loan's or something else's rate, since step 5b-5 (D868). */
      loanInterestHint: 'As a percentage, for example 9.9.',
      interestError: 'Type the rate as a percentage, for example 24.9.',
      /** For a loan or something else, to match its hint (step 5d, D889). */
      loanInterestError: 'Type the rate as a percentage, for example 9.9.',
      statementDay: 'Statement day of the month',
      statementDayHint: 'Needed with an interest rate. A number from 1 to 31.',
      statementDayError: 'Type the statement day, a number from 1 to 31.',
      payments: 'How you pay it',
      payment: 'Each payment',
      noPayments: "I don't have payments planned for it yet",
      from: 'From',
      isEstimate: 'This is an estimate',
      card: (owed: string, kind: string) => `${owed} owed, ${kind}`,
      cardPayment: (amount: string, often: string) => `${amount}, ${often}`,
      save: 'Add this debt',
    },
    spending: {
      title: 'Spending money',
      intro: 'Money for everyday things, such as food and travel.',
      food: 'Food',
      travel: 'Travel',
      name: 'Name',
      amount: 'Amount',
      every: 'Every',
      week: 'Week',
      month: 'Month',
      leaves: (name: string) => `How ${name} leaves your account`,
      leavesNoName: 'How it leaves your account',
      atStart: 'All at the start of the week or month (safest)',
      spread: 'Spread across the days',
      payLater: 'As one pay-later bill each month',
      payLaterHint: 'A pay-later bill comes once a month.',
      billDay: 'Day of the month the bill is paid',
      billDayError: 'Type the bill day, a number from 1 to 31.',
      from: 'From',
      /** A budget in setup starts this week or month (D230). */
      startsWeek: (start: string, end: string) => `It starts this week, ${start} to ${end}.`,
      startsMonth: (start: string, end: string) => `It starts this month, ${start} to ${end}.`,
      startsPayLater: 'It starts with the card bill for this month.',
      alreadySpentWeek: 'Already spent this week',
      alreadySpentMonth: 'Already spent this month',
      alreadySpentHint:
        "What you've spent from it so far. Your bank balance already shows it. If you're not sure, leave it empty and all of it is planned to go today.",
      alreadySpentError: 'Type an amount, for example 6, or leave it empty.',
      addAnother: 'Add another budget',
      anotherHeading: 'Another budget',
      removeBudget: 'Remove this budget',
      card: (amount: string, every: string) => `${amount} ${every}`,
      aWeek: 'a week',
      aMonth: 'a month',
    },
    /** A savings goal's boxes, in the goal sheet that "Add a goal" and More open (D356). */
    savings: {
      name: 'What are you saving for?',
      nameError: 'Type a name, for example Holiday.',
      target: 'Target',
      targetError: 'Type the target, for example 1200.',
      targetDate: 'By, if you have a date',
      targetDateError: 'Pick today or a later date, or leave it empty.',
      keptIn: 'Kept in',
      newAccount: 'A new savings account',
      newName: 'Name of the savings account',
      newNameError: 'Type a name, for example Savings.',
      newBalance: 'What it has in it today',
      saved: 'Already saved towards it',
      savedHint: "Leave it empty if you're starting from nothing.",
      savedError: 'Type an amount, for example 300, or leave it empty.',
      move: 'Move into it',
      moveHint: 'Leave it empty to plan no moves for now.',
      moveError: 'Type an amount, for example 50, or leave it empty.',
      moveOften: 'How often',
      eachPayday: (date: string) => `Each payday, from ${date}`,
      ownWhen: 'Another way',
      from: 'From',
      moveName: (goal: string) => `Saving for ${goal}`,
      card: (target: string, account: string) => `${target} target, kept in ${account}`,
    },
    plan: {
      title: "Here's your plan",
      intro:
        'This is what PrePenny worked out from what you typed. You can change any of it later.',
      lowestPoint: 'Lowest point ahead',
      lowestOn: (date: string) => date,
      lowestOnAfter: (date: string, name: string) => `${date}, after ${name}`,
      inAccount: (account: string) => `In ${account}, looking 12 months ahead.`,
      leftToSpendUntil: (date: string) => `Left to spend until ${date}`,
      leftToSpendTo: (date: string) => `Left to spend to ${date}`,
      firstDebt: 'First debt paid off',
      firstGoal: 'First savings goal reached',
      onDate: (name: string, date: string) => `${name}, ${date}`,
      onDateEstimate: (name: string, date: string) => `${name}, ${date}, estimate`,
      paidOffOn: (date: string) => `Paid off on ${date}`,
      reachedOn: (date: string) => `Reached on ${date}`,
      goToMyPlan: 'Go to my plan',
      working: 'Working out your plan.',
      /** The plan's last words (D356). */
      fromNow:
        'From now on: update your balance when you check your bank, and tick payments as they go out.',
      /** Savings left setup: this card opens the savings goal form (D356). */
      goalAsk: 'Saving for something?',
      goalLine: "Set a target and see the date you'll get there.",
      addGoal: 'Add a goal',
      addAnotherGoal: 'Add another goal',
      goalAdded: (name: string) => `${name} added.`,
      goalRemoved: (name: string) => `${name} removed.`,
    },
    often: {
      once: (date: string) => `once, on ${date}`,
      weekly: (weekday: string) => `every ${weekday}`,
      everyWeeks: (every: number, weekday: string) => `every ${every} weeks, on a ${weekday}`,
      monthlyDay: (day: string) => `monthly on the ${day}`,
      everyMonthsDay: (every: number, day: string) => `every ${every} months on the ${day}`,
      monthlyLastDay: 'on the last day of the month',
      monthlyLastWorkingDay: 'on the last working day of the month',
      monthlyWeekday: (position: string, weekday: string) =>
        `monthly on the ${position} ${weekday}`,
      dates: (dates: string) => `on ${dates}`,
      irregular: (weekday: string) => `about every ${weekday}, an estimate`,
      leaveOut: (months: string) => `, not in ${months}`,
      next: (often: string, date: string) => `${often}, next ${date}`,
    },
  },

  /** A list of names in words: "Food", "Food and Treats", "Food, Petrol and Treats" (step 4m). */
  names: (names: readonly string[]) =>
    names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`,

  dates: {
    weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    weekdaysLong: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    /** "9:14am", "12:05pm". */
    time: (hour: number, minutes: string, morning: boolean) =>
      `${hour}:${minutes}${morning ? 'am' : 'pm'}`,
    /** "1st", "2nd", "13th", "22nd". */
    ordinal: (day: number) => {
      const tens = day % 100;
      if (tens >= 11 && tens <= 13) return `${day}th`;
      const unit = day % 10;
      if (unit === 1) return `${day}st`;
      if (unit === 2) return `${day}nd`;
      if (unit === 3) return `${day}rd`;
      return `${day}th`;
    },
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    monthsLong: [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ],
  },

  /** The eight payment types (D79). */
  types: {
    pay: 'Pay',
    benefits: 'Benefits',
    rent: 'Rent or mortgage',
    bills: 'Bills',
    debt: 'Debt',
    'spending-money': 'Spending money',
    savings: 'Savings',
    other: 'Other',
  },

  /** A row's second line: its date, and whether it's an estimate or paid. */
  rows: {
    estimate: (date: string) => `${date}, estimate`,
    paid: (date: string) => `${date}, paid`,
    estimatePaid: (date: string) => `${date}, estimate, paid`,
    /** Money coming in, once it's ticked (D278). */
    arrived: (date: string) => `${date}, arrived`,
    estimateArrived: (date: string) => `${date}, estimate, arrived`,
    lowestPoint: 'Lowest point ahead',
    left: (amount: string) => `${amount} left`,
  },

  nav: {
    label: 'Main',
    home: 'Home',
    comingUp: 'Coming up',
    debts: 'Debts',
    more: 'More',
  },

  banners: {
    example: 'This is an example plan. Nothing here is yours.',
    /** The example banner's button (step 2e). */
    backToMyPlan: 'Go back to my plan',
    backToMakingMyPlan: 'Go back to making my plan',
    makeMyPlan: 'Make my plan',
    offline: "You're offline. PrePenny keeps working with what's on this phone.",
    /** Signed in, from step 3c, when changes are sent to the account (D174). */
    offlineSending:
      "You're offline. Changes are saved on this phone and will be sent when you're back online.",
    /** Signed in, with a signal, when the server can't take changes for now (ARCHITECTURE.md 4.5). */
    cantSend: "Changes can't be sent right now. They're saved on this phone.",
    updated: 'PrePenny has been updated. Tap to reload.',
    /** After a tap on the note, while the new version is still coming onto the phone (step 4h, D594). */
    gettingNewVersion: "Getting the new version. It opens by itself once it's on this phone.",
  },

  /** PrePenny's status page, and the note when its server isn't answering (step 4k, D643 to D645). */
  statusPage: {
    /** The link's words, on More, Contact us and the website's help pages. */
    link: "PrePenny's status",
    /** Under the link on More (D213). */
    moreLine: 'Whether PrePenny is working now',
    /** What screen readers hear after the link's words: it opens a page of its own. */
    opensPage: 'Opens the status page',
    /** On Contact us, in the app and on the website. */
    contactLine: "If PrePenny isn't working, its status page says whether it's down for everyone.",
    /** Signed in, with a signal, when PrePenny's server isn't answering. */
    serverDown:
      "PrePenny's server isn't answering right now, so changes can't be sent to your account. They're saved on this phone and will be sent when it's back.",
    /** The link in that note. */
    serverDownLink: "See PrePenny's status",
  },

  /** On every page of a pull request's preview, never the live app (step 3e-2, D407). */
  preview: {
    line: "Test version: don't use real details.",
  },

  status: {
    tight: 'Tight',
    short: 'Short',
  },

  loading: {
    plan: 'Working out your plan.',
  },

  errors: {
    plan: "Your plan couldn't be worked out. Close PrePenny and open it again.",
    screenHeading: "This screen couldn't be shown",
    screen: 'Try again. If it happens again, close PrePenny and open it again.',
    tryAgain: 'Try again',
  },

  home: {
    heading: 'Home',
    /** What Home is for, in one plain sentence (D213). */
    purpose: "How much you have, how much you can spend, and what's due next.",
    /** The light and dark control at the top right (step 4n-2, D627; its look, D727): its name, and its two choices. */
    colourChoice: 'Colours',
    lightSwitch: 'Light',
    darkSwitch: 'Dark',
    checkedToday: (date: string) => `Checked today, ${date}`,
    checked: (date: string) => `Checked ${date}`,
    /**
     * Sam's example, in place of "Checked today, Sun 25 Oct", whatever the
     * real date (D133, D440): "Example plan, as on Sun 25 Oct 2026".
     */
    exampleAsOn: (date: string) => `Example plan, as on ${date}`,
    /**
     * The big figure when money has moved since the bank was checked (D430):
     * "About £237.54 now", with these two words smaller around the figure.
     */
    about: 'About',
    now: 'now',
    /**
     * Under it, short enough for one line at 320px (D450): "Bank: £267.54
     * today" or "Bank: £500.00 on Sun 8 Nov"; in Sam's example "Bank:
     * £267.54", with the example's day on the next line (D440).
     */
    bankShowed: 'Bank:',
    bankShowedToday: 'today',
    bankShowedOn: (date: string) => `on ${date}`,
    /** Under the four buttons: opens the same form as More, Accounts (D431, D442). */
    addAccount: '+ Add an account',
    leftToSpendUntil: (date: string) => `Left to spend until ${date}`,
    leftToSpendTo: (date: string) => `Left to spend to ${date}`,
    spendNoMoreThan: (amount: string, warning: string, date: string) =>
      `Spend no more than ${amount} to keep at least ${warning} until ${date}.`,
    underEvenSpendingNothing: (warning: string, date: string) =>
      `You'll go under ${warning} on ${date}, even if you spend nothing.`,
    /**
     * Left to spend with no spending money in the plan (step 5b-2): the most
     * that can be spent after everything due, keeping the warning level.
     */
    afterDue: (warning: string) => `After what's due, keeping at least ${warning}.`,
    payLaterLeft: (amount: string, date: string) => `On the card: ${amount} left until ${date}.`,
    mainPayEnded: 'Your main pay has no more paydays planned. Choose another to plan by payday.',
    lowestPointAhead: 'Lowest point ahead',
    lowestOnAfter: (date: string, name: string) => `${date}, after ${name}`,
    underWarningFrom: (warning: string, date: string) => `Under ${warning} from ${date}.`,
    shortOn: (amount: string, date: string) => `${amount} short on ${date}.`,
    thisPayHasToCover: 'This pay has to cover',
    /** On payday, once the pay is ticked (D206). */
    payCameInToday: (amount: string) => `Pay ${amount}, came in today`,
    /** On payday, before the pay is ticked (D206). */
    payComingInToday: (amount: string) => `Pay ${amount}, coming in today`,
    goingOutBy: (date: string) => `Going out by ${date}`,
    comingIn: 'Coming in',
    nextDue: 'Next due',
    seeComingUp: 'See everything coming up',
    nothingDue: (date: string) => `Nothing is due up to ${date}.`,
    /**
     * Once, when a newer bank holiday list moves a payment, until "Got it"
     * (step 4c, D539, the owner's answer to PLAN.md question 4): "A new bank
     * holiday on Mon 8 May 2028 moved Rent to Fri 5 May 2028."
     */
    holidayMovedOne: (holiday: string, name: string, to: string) =>
      `A new bank holiday on ${holiday} moved ${name} to ${to}.`,
    /** More than one payment, one new bank holiday, then each payment on its own line. */
    holidayMovedSome: (holiday: string, count: number) =>
      `A new bank holiday on ${holiday} moved ${count} payments:`,
    holidayMovedTo: (name: string, to: string) => `${name} to ${to}`,
    /** More than one new bank holiday. */
    holidaysMovedSome: (count: number) => `New bank holidays moved ${count} payments:`,
    holidayMovedFromTo: (name: string, holiday: string, to: string) =>
      `${name} from ${holiday} to ${to}`,
    /** After the first 3. */
    holidayMovedMore: (count: number) => (count === 1 ? 'And 1 more.' : `And ${count} more.`),
    holidayGotIt: 'Got it',
    /** "It's payday", first on Home on a payday (step 5b-2). */
    payday: {
      heading: "It's payday",
      intro: (date: string) => `What came in, what's due before ${date}, and what's left.`,
      cameIn: 'What came in',
      planned: (amount: string) => `${amount} was planned. Change it to what your bank shows.`,
      plannedAbout: (amount: string) =>
        `About ${amount} was planned. Change it to what your bank shows.`,
      amountError: 'Type what came in, for example 548.20.',
      save: 'Save what came in',
      /** Once the trial has ended, only marking it as arrived still saves (D762). */
      itCameIn: 'It came in',
      comingInToday: (amount: string) => `${amount} coming in today.`,
      cameInToday: (amount: string) => `${amount} came in today.`,
      change: 'Change',
      changeCameIn: 'Change what came in',
      dueBefore: (date: string) => `Due before ${date}`,
      nothingDue: (date: string) => `Nothing else is due before ${date}.`,
      markPaid: 'Mark paid',
      markPaidFor: (name: string) => `Mark paid: ${name}`,
      paid: 'Paid',
      afterDue: (warning: string) => `After what's due, keeping at least ${warning}.`,
      underEvenSpendingNothing: (warning: string, date: string) =>
        `You'll go under ${warning} on ${date}, even if you spend nothing.`,
      savedCameIn: (name: string, amount: string) => `${name}: ${amount} came in.`,
      savedShort: 'Pay saved.',
    },
  },

  /**
   * The charts (step 4n-2, D626): three on Home under Next due, the
   * debt-free chart on Debts and a bar for each budget. Each chart is only a
   * picture; the words beside it say the same in figures, for screen
   * readers and for anyone who can't tell its colours apart.
   */
  charts: {
    /** Opens and closes a chart's figures as a table. */
    showFigures: 'Show the figures',
    hideFigures: 'Hide the figures',
    balance: {
      heading: 'Your balance, next 8 weeks',
      /** When the lowest point ahead is later than 8 weeks, the chart goes as far as it. */
      headingTo: (date: string) => `Your balance up to ${date}`,
      now: 'Now',
      lowest: 'Lowest',
      warnUnder: (amount: string) => `Warn me under ${amount}`,
      shortUnder: (amount: string) => `Short under ${amount}`,
      /** The table's headings. */
      weekFrom: 'Week from',
      atEnd: 'At the end',
    },
    pay: {
      heading: 'Where this pay goes',
      /** With no main pay, or once it has stopped (D84). */
      headingMonth: "Where this month's money goes",
      goingOutBy: (amount: string, date: string) => `${amount} going out by ${date}.`,
      leftAtEnd: 'Left at the end',
      shortAtEnd: 'Short at the end',
      nothing: 'Nothing going out.',
    },
    months: {
      heading: 'Next 6 months, in and out',
      comingIn: 'Coming in',
      goingOut: 'Going out',
      /** This month is counted from today. */
      fromToday: (month: string, date: string) => `${month}, from ${date}`,
      month: 'Month',
      moreInEvery: 'More coming in than going out every month.',
      moreInSome: (count: number, of: number) =>
        count === 1
          ? `More coming in than going out in 1 of ${of} months.`
          : `More coming in than going out in ${count} of ${of} months.`,
      moreOutEvery: 'More going out than coming in every month.',
      moreOutSome: (count: number, of: number) =>
        count === 1
          ? `More going out than coming in for 1 of ${of} months.`
          : `More going out than coming in for ${count} of ${of} months.`,
      sameEvery: 'The same coming in as going out every month.',
      nothing: 'Nothing coming in or going out.',
    },
    debts: {
      free: (date: string) => `Debt-free on ${date}`,
      stillOwed: (amount: string, date: string) => `${amount} still owed on ${date}`,
      /** The table's headings. */
      date: 'Date',
      paidOff: 'Paid off',
      stillOwedHead: 'Still owed',
      today: 'Today',
    },
    budget: {
      spent: (amount: string) => `${amount} spent`,
      left: (amount: string) => `${amount} left`,
      over: (amount: string) => `${amount} over`,
    },
  },

  actions: {
    label: 'Quick actions',
    updateBalance: 'Update balance',
    addPayment: 'Add a payment',
    spent: 'I spent',
  },

  sheet: {
    close: 'Close',
    /** A sheet that asks before a change, such as "Close this debt", so its two buttons don't both say Close. */
    goBack: 'Go back',
    stillBeingBuilt: 'This part is still being built.',
    back: 'Back',
    next: 'Next',
    done: 'Done',
    save: 'Save',
    stepOf: (step: number, of: number) => `Step ${step} of ${of}`,
    working: 'Working it out.',
    yes: 'Yes',
    no: 'No',
    chooseYesOrNo: 'Choose Yes or No first.',
  },

  /** Shared by the sheets' boxes. */
  form: {
    pound: '£',
    /** After the number in a percentage box (step 4o, D714). */
    percent: '%',
    amountError: 'Type an amount, for example 25.',
    dateError: 'Choose a date.',
    optional: (label: string) => `${label}, if any`,
  },

  /**
   * A pay-later purchase (step 5b-3, D843 to D849): the same boxes in
   * setup's Debts step, the Debts tab's Add a debt and Change its payments.
   * PrePenny counts the payments and adds them up, so nobody types what
   * they owe.
   */
  purchase: {
    nameHint: 'What you bought, for example Trainers.',
    nameError: 'Type what you bought, for example Trainers.',
    company: 'Which company?',
    /** For a card with a limit or a debt made before step 5b-3, which can have none (D856). */
    companyIfAny: 'Which company, if any?',
    companies: { Klarna: 'Klarna', Clearpay: 'Clearpay', PayPal: 'PayPal', another: 'Another' },
    companyError: 'Choose the company.',
    otherCompany: "The company's name",
    otherCompanyError: "Type the company's name, for example Zilch.",
    otherCompanyLong: 'Use 40 letters or fewer.',
    amount: 'Each payment',
    amountError: 'Type each payment, for example 39.00.',
    every: 'How often?',
    everyWords: { month: 'Every month', '2-weeks': 'Every 2 weeks', week: 'Every week' },
    everyError: "Choose how often it's paid.",
    next: 'Next payment',
    nextBeforeToday: "Pick today or a later date: the next one that's still to pay.",
    last: 'Last payment',
    lastHint: 'As your pay-later app shows it.',
    lastBeforeNext: 'Pick the next payment or a later date.',
    lastTooFar: (date: string) => `Pick a date up to ${date}.`,
    differentLast: 'The last payment is a different amount',
    lastAmount: 'Amount of the last payment',
    lastAmountError: 'Type the last payment, for example 35.85.',
    /** Worked out as the boxes are filled in (D843). */
    worksOut: (count: number, left: string, date: string) =>
      count === 1
        ? `1 payment: ${left} left, paid off on ${date}.`
        : `${count} payments: ${left} left, paid off on ${date}.`,
    /** What each payment is called on Coming up and the payday card (D849). */
    paymentName: (name: string, company: string) => `${name} (${company})`,
    /** A purchase added in setup, in its list. */
    added: (company: string, owed: string, date: string) =>
      `${company}. ${owed} left, paid off on ${date}.`,
  },

  /** Change its payments, on a pay-later debt (step 5b-3, D848). */
  purchaseSheet: {
    title: 'Change its payments',
    intro: "Type its payments as your pay-later app shows them. PrePenny works out what's left.",
    tickIntro: "Any you don't tick are taken off: the payments you type are all that's left.",
    save: 'Save its payments',
    changed: (name: string) => `${name}'s payments changed.`,
  },

  /** Update balance (brief 4.2, D33, D46, D87, D197). */
  updateBalance: {
    title: 'Update balance',
    intro: 'What your bank shows now, so everything ahead starts from it.',
    whichAccount: 'Which account',
    typeWhatBankShows: 'Type what your bank shows now',
    overdrawn: "It's overdrawn, below £0.00",
    amountError: 'Type what your bank shows, for example 237.54.',
    expected: (amount: string) => `The plan expected ${amount} by the end of today.`,
    bankShows: (amount: string) => `Your bank shows ${amount}.`,
    /**
     * Step 2's difference, only on a phone whose clock was fast, where the
     * last step can't compare (D688, PLAN.md item 105). Otherwise the last
     * step says it, as bankLess, bankMore or bankSame.
     */
    match: 'They match.',
    less: (amount: string) => `That's ${amount} less.`,
    more: (amount: string) => `That's ${amount} more.`,
    tickHeading: 'Tick anything from today or earlier that has gone out or come in',
    tickIntro: 'Anything you leave unticked is still to come off, or come in.',
    nothingToTick: 'Nothing from today or earlier is waiting to be ticked.',
    tickAll: 'Tick all',
    untickAll: 'Untick all',
    tickLabel: (date: string, name: string, amount: string) => `${date}, ${name}, ${amount}`,
    updated: 'Balance updated',
    updatedAt: (amount: string, date: string, time: string) => `${amount}, ${date}, ${time}`,
    ticked: (count: number) =>
      count === 1 ? '1 payment ticked as paid.' : `${count} payments ticked as paid.`,
    lowestPointAhead: 'Lowest point ahead',
    lowestOnAfter: (amount: string, date: string, name: string) =>
      `${amount} on ${date}, after ${name}`,
    lowestOn: (amount: string, date: string) => `${amount} on ${date}`,
    /**
     * Step 4n (Ideas 2, question 19, D681 to D686): what the bank shows
     * against what PrePenny expected since the balance before, once ticked
     * payments are counted as gone, and the offer to take it off spending money.
     */
    bankLess: (amount: string, since: string) =>
      `Your bank shows ${amount} less than PrePenny expected since ${since}.`,
    bankMore: (amount: string, since: string) =>
      `Your bank shows ${amount} more than PrePenny expected since ${since}.`,
    bankSame: (since: string) => `Your bank shows exactly what PrePenny expected since ${since}.`,
    /** "since 9:14am today", when the balance before was checked today. */
    sinceToday: (time: string) => `${time} today`,
    takeOff: (amount: string) => `Take ${amount} off your spending money?`,
    takeOffOnly: (amount: string) =>
      `Only ${amount} of spending money is planned from today, so that's all that can come off.`,
    takeOffYes: 'Yes, take it off',
    takeOffNo: 'No, leave it as it is',
    /** Each week it changes, before saving: "This week: £14.00 instead of £54.00." */
    weekInstead: (week: string, after: string, before: string) =>
      `${week}: ${after} instead of ${before}.`,
    thisWeek: 'This week',
    nextWeek: 'Next week',
    weekFrom: (date: string) => `Week from ${date}`,
    thisMonth: 'This month',
    nextMonth: 'Next month',
    monthFrom: (date: string) => `Month from ${date}`,
    untilDay: (date: string) => `Until ${date}`,
    fromTo: (from: string, to: string) => `${from} to ${to}`,
  },

  /** I spent (brief 4.5, D2, D115, D119, D198). */
  spent: {
    title: 'I spent',
    intro: "What you've spent from a budget, to see what's left.",
    noBudgets:
      "There's no budget to spend from yet. Add one, such as Travel at £25 a week, then write down what you spend from it.",
    addBudget: 'Add a budget',
    whichBudget: 'Which budget',
    amount: 'How much',
    day: 'When',
    dayError: 'Choose today or an earlier day.',
    thisWeek: (end: string) => `This week, to ${end}`,
    thisMonth: (end: string) => `This month, to ${end}`,
    spentSoFar: 'Spent',
    left: 'Left',
    withThis: (spent: string, left: string) => `With this: ${spent} spent, ${left} left.`,
    earlier: "This goes in an earlier week or month, so it doesn't change this one.",
    rolledOver: (base: string, rolled: string) => `${base} + ${rolled} from last time`,
  },

  /** Add a payment (brief 4.3, 4.4, D86, D150, D160, D199). */
  addPayment: {
    title: 'Add a payment',
    intro: "Add a payment that's coming up, once or every so often.",
    kind: 'What kind',
    out: 'Going out',
    in: 'Coming in',
    transfer: 'Between accounts',
    name: 'Name',
    nameError: 'Type a name, for example Car MOT.',
    amount: 'Amount',
    from: 'From',
    into: 'Into',
    to: 'To',
    sameAccount: 'Choose two different accounts.',
    nextPayment: 'Next payment',
    beforeToday: "Pick today or a later date. If it's already gone, update your balance instead.",
    howOften: 'How often',
    once: 'Once',
    weekly: 'Every week, or every few weeks',
    monthly: 'Every month, or every few months',
    dates: 'On chosen dates',
    weeksApart: 'How many weeks apart',
    weeksApartHint: '1 is every week, 2 is every 2 weeks.',
    weeksError: 'Type a number from 1 to 52.',
    everyWeeks: (every: number, weekday: string) =>
      every === 1 ? `Every ${weekday}.` : `Every ${every} weeks, on a ${weekday}.`,
    monthsApart: 'How many months apart',
    monthsApartHint: '1 is every month, 3 is every 3 months, 12 is once a year.',
    monthsError: 'Type a number from 1 to 12.',
    onWhichDay: 'On',
    onDay: (day: string) => `The ${day} of the month`,
    onLastDay: 'The last day of the month',
    onLastWorkingDay: 'The last working day of the month',
    onWeekday: (position: string, weekday: string) => `The ${position} ${weekday} of the month`,
    positions: ['first', 'second', 'third', 'fourth'],
    last: 'last',
    leaveOut: 'Leave out some months',
    leaveOutLegend: 'Months to leave out',
    leaveOutError: 'Leave at least one month in.',
    leaveOutNext: "Keep the next payment's month in.",
    chosenDates: 'The dates after that',
    addDate: 'Add a date',
    removeDate: (date: string) => `Remove ${date}`,
    laterDate: (number: number) => `Date ${number}`,
    datesError: 'Choose dates after the next payment, each one once.',
    ends: 'When it ends',
    never: "It doesn't end",
    after: 'After a number of payments',
    onDate: 'On a date',
    howMany: 'How many payments',
    howManyError: 'Type how many payments, for example 3.',
    lastDate: 'Last date',
    lastDateError: 'Choose a date on or after the next payment.',
    differentLast: 'The last payment is a different amount',
    lastAmount: 'Last amount',
    weekend: 'On a weekend or bank holiday',
    keep: 'Keep the date',
    before: 'Move to the working day before',
    afterDay: 'Move to the working day after',
    type: 'Type',
    linked: 'Paying off a debt, or saving towards a goal',
    nothing: 'Neither',
    debt: (name: string) => `Debt: ${name}`,
    goal: (name: string) => `Savings goal: ${name}`,
    isEstimate: 'This is an estimate',
    note: 'Note',
    save: 'Add payment',
  },

  undo: {
    undo: 'Undo',
    undone: 'Change undone.',
    notKept: "This phone couldn't save it, so it will go when PrePenny closes.",
    changedJustThisOne: (name: string) => `${name} changed for just this one.`,
    changedThisAndLater: (name: string) => `${name} changed for this and all later ones.`,
    markedPaid: (name: string) => `${name} marked as paid.`,
    markedNotPaid: (name: string) => `${name} marked as not paid.`,
    markedArrived: (name: string) => `${name} marked as arrived.`,
    markedNotArrived: (name: string) => `${name} marked as not arrived.`,
    moved: (name: string, date: string) => `${name} moved to ${date}.`,
    skipped: (name: string) => `${name} skipped.`,
    removedJustThisOne: (name: string) => `${name} removed for just this one.`,
    removedThisAndLater: (name: string) => `${name} removed for this and all later ones.`,
    balanceUpdated: (account: string) => `${account} balance updated.`,
    balanceUpdatedTicked: (account: string, count: number) =>
      count === 1
        ? `${account} balance updated, and 1 payment ticked.`
        : `${account} balance updated, and ${count} payments ticked.`,
    spent: (amount: string, budget: string) => `${amount} spent on ${budget}.`,
    spentWeek: (amount: string, budget: string, spent: string, left: string) =>
      `${amount} spent on ${budget}. This week: ${spent} spent, ${left} left.`,
    spentMonth: (amount: string, budget: string, spent: string, left: string) =>
      `${amount} spent on ${budget}. This month: ${spent} spent, ${left} left.`,
    added: (name: string) => `${name} added.`,
    /** Step 4n (D685). */
    tookOff: (amount: string) => `${amount} taken off your spending money.`,
    /**
     * Shorter words for very large text, so the bar and the navigation never
     * cover half the screen (D284). Each says what changed, without the rest.
     */
    short: {
      changed: (name: string) => `${name} changed.`,
      removed: (name: string) => `${name} removed.`,
      updated: (name: string) => `${name} updated.`,
      closed: (name: string) => `${name} closed.`,
      balanceUpdated: 'Balance updated.',
      tookOff: 'Spending money lowered.',
      kept: 'Kept in your plan.',
      notKept: 'Not saved on this phone.',
      cantUndo: "This can't be undone now.",
      /** When even the shorter words would cover half the screen (step 4o, D708). */
      made: 'Change made.',
    },
  },

  /** What the edit sheet says when the engine can't make a change (D87). Never the code itself. */
  refusals: {
    ticked: 'One of these payments is ticked as paid. Untick it first.',
    'already-ticked': 'This payment is already ticked as paid.',
    'not-ticked': "This payment isn't ticked as paid.",
    'already-removed': 'This payment is already removed.',
    'no-main-pay': "There's no main pay in the plan, so there's no next payday to move it to.",
    'no-next-payday':
      "There's no payday after this one in the plan, so it can't move to the next payday.",
    'date-before-earlier-payment': 'Choose a date after the payment before this one.',
    'date-after-later-payment': 'Choose a date before the next payment.',
    'date-not-in-schedule': 'Choose a date that fits how often it repeats.',
    'dates-dont-fit': 'Choose a date that fits how often it repeats.',
    'changed-since':
      "This can't be undone, because something it changed has been changed again since.",
    'budget-bills': 'This is a card bill from a budget. To change later bills, change the budget.',
    'shared-half': 'This half of a transfer has no name or note of its own.',
    'no-pattern': "This pay doesn't follow a pattern. Choose every payday from now.",
    'patterns-differ':
      'The pay pattern has changed part of the way along. Choose every payday from now.',
    'nothing-to-undo': "There's nothing to undo.",
    /** The server refused a change made once the trial had ended (step 5b, D762). */
    subscribe: "This change wasn't saved: changing your plan needs a subscription.",
    'not-last-change':
      'A newer change has been made since, so this one can no longer be undone here.',
    'not-ready': 'Your plan is still being worked out. Try again in a moment.',
    'payment-before-today':
      "Pick today or a later date. If it's already gone, update your balance instead.",
    'spend-after-today': 'Choose today or an earlier day.',
    'same-account': 'Choose two different accounts.',
    'needs-name': 'Type a name, for example Car MOT.',
    'payday-not-estimate': 'That payday already has its real pay typed in, so it stays as it is.',
    'no-payday': "There's no payday in the plan that pays for work on that day.",
    'no-pay-week':
      "PrePenny can't work out that payday's pay. Type what came in on payday instead.",
    'no-pay-profile':
      "PrePenny can't work out that payday's pay. Type what came in on payday instead.",
    'no-covered-to':
      "PrePenny can't work out which payday that work is paid on. Type what came in on payday instead.",
    'shifts-saved':
      'Overtime or a missed shift added before for a payday still to come would move to another payday, so this change can no longer be made.',
    'covered-to-not-for-frequency': "That last day doesn't fit how often this job is paid.",
    'bad-tax-code': 'Type the tax code as it is on your payslip, for example 1257L.',
    'bad-year-so-far':
      "The figures from your last payslip don't fit your next payday. Check the tax week you typed from that payslip.",
    'no-rate': 'Type the rate for these hours, for example 19.07.',
    'no-extras': 'That payday has no extras, such as a shift premium, to change.',
    'too-much-extras': "That's more than the extras on that payday. Type a smaller amount.",
    'same-time-balances': 'Wait a moment, then try again.',
    'account-has-money':
      "This account doesn't show £0.00 at the end of today yet. Move its money first.",
    'account-in-use':
      'Payments, a budget or a savings goal still use this account. Remove them, or move them to another account, first.',
    'account-closed': 'This account is closed, so nothing new can use it.',
    'debt-closed': 'This debt is closed, so nothing new can be linked to it.',
    'goal-closed': 'This goal is closed, so nothing new can be linked to it.',
    'budget-ended': 'This budget has ended, so it stays as it was.',
    'budget-zero': 'Type an amount above £0.00, for example 25.',
    'budget-has-history':
      'This budget already has spending or bills, so it can only change that way as a new budget. End this one and add another.',
    'bill-before-today': 'That would put a card bill on a day before today. Choose another day.',
    'starts-before-today': 'Pick today or a later date.',
    'ends-before-today': 'Pick today or a later date.',
    'ends-before-start': 'Pick a day on or after the day it starts.',
    'target-zero': 'Type a target above £0.00, for example 1200.',
    'target-date-before-today': 'Pick today or a later date, or leave it empty.',
    'bad-goal-link':
      "Its payments move money into another account, so it can't move. Change those payments first.",
    'needs-statement-day': 'Type the statement day, a number from 1 to 31. Interest needs it.',
    'statement-not-newer': 'Wait a moment, then try again.',
    'balance-after-today': 'Pick today or an earlier date.',
    'currency-not-in-hundredths': "That currency can't be used yet.",
    /** Card limits (step 4m, D669, D670). */
    'card-only': 'Only a card with a limit has a limit or a company. Leave them empty.',
    'bad-limit': 'Type a limit above £0.00, for example 1200.',
    'not-a-card':
      "A budget's spending is on this card, so it stays a card. Choose another card for that budget first.",
    'link-to-private': 'A budget you both see can only be on a card you both see.',
    /** Taking it off spending money (step 4n, D685), when the plan changed in between. */
    'not-spending-money': "That isn't spending money, so nothing was taken off.",
    'not-lower':
      'Your spending money has changed since, so nothing was taken off. Update your balance again to see it.',
    'week-ended': 'That week has ended, so its spending money stays as it was.',
    /** A day of a spread budget that has gone by the time it's saved (step 4q-2, D749). */
    'day-gone': 'That day has gone, so nothing was taken off. Update your balance again to see it.',
    'not-a-week':
      'That week has changed, so nothing was taken off. Update your balance again to see it.',
    other: "That change couldn't be made, so nothing was changed. Try again.",
  },

  /** The Coming up page (brief 4.8, D208 to D212). */
  comingUp: {
    heading: 'Coming up',
    /** What the page is for, in one plain sentence (D209, D213), short since step 4n-2 (D628). */
    purpose: "Every payment ahead, and what you'll have left after each.",
    howToRead: 'How to read this',
    /** Under the sheet's title: what the page is for, in full (D209). */
    howToReadIntro:
      "Your bank shows money that's gone. This shows money that's going to go, and what you'll have left each time.",
    /** The button beside the heading, in words, after a "?" mark (D212, D216). */
    howToReadButton: 'How to read this',
    /** The mark before the button's words. Screen readers skip it. */
    helpMark: '?',
    howToReadPay: [
      'This pay shows every payment from today until the day before your next payday.',
      'Each line under Next paydays is one later pay. Tap it to see its payments.',
    ],
    howToReadMonths: [
      'This month shows every payment from today until the end of the month.',
      'Each line under Next months is one later month. Tap it to see its payments.',
    ],
    howToReadAll: [
      'A minus (−£30.00) is money going out. A plus (+£500.00) is money coming in.',
      '"Left" is what will be in your account after that payment.',
      '"Tight" means under the amount you want to keep. "Short" means you\'d run out of money.',
      'Tap any payment to change it, move it or skip it.',
      'Try a change in practice opens What if: make changes, then keep them or throw them away.',
    ],
    gotIt: 'Got it',
    checkedToday: (amount: string) => `${amount}, checked today`,
    checked: (amount: string, date: string) => `${amount}, checked ${date}`,
    /** Sam's example, which never says "today" (D448): "£267.54, as on Sun 25 Oct 2026". */
    asOn: (amount: string, date: string) => `${amount}, as on ${date}`,
    switchAccount: 'Switch account',
    switchIntro: 'Choose which account to see.',
    showingNow: 'Showing now',
    /** The button that opens the View sheet (D277). */
    view: 'Change view',
    /** "By payday, showing everything". */
    showing: (group: string, what: string) => `${group}, ${what}`,
    byPayday: 'By payday',
    byMonth: 'By calendar month',
    showingEverything: 'showing everything',
    showingStillToPay: "showing only what's still to pay",
    showingMoneyIn: 'showing only money coming in',
    showingDebts: 'showing only debt payments',
    showingType: (type: string) => `showing only ${type}`,
    viewSheet: {
      title: 'View',
      intro: 'Choose how payments are grouped, and which ones to show.',
      group: 'Group payments',
      /** "Fri to Thu", beside By payday. */
      payWeek: (from: string, to: string) => `${from} to ${to}`,
      needsMainPay: 'By payday needs a main pay, so payments are grouped by calendar month.',
      show: 'Show',
      everything: 'Everything',
      stillToPay: 'Still to pay',
      moneyIn: 'Money coming in',
      debts: 'Debt payments',
      oneType: 'One type, such as Bills',
      whichType: 'Which type',
    },
    lowestOnAfter: (amount: string, date: string, name: string) =>
      `Lowest point: ${amount} on ${date}, after ${name}`,
    lowestOn: (amount: string, date: string) => `Lowest point: ${amount} on ${date}`,
    /** What tapping the lowest point does (D209, D213). */
    openBelow: (when: string) => `Open ${when} below`,
    seeInThisPay: 'See it below, in this pay',
    seeInThisMonth: 'See it below, in this month',
    showUpTo: (date: string) => `Show everything up to ${date}`,
    notTickedYet: 'Not ticked yet',
    thisPay: (end: string) => `This pay, until ${end}`,
    thisMonth: (end: string) => `This month, until ${end}`,
    nextPaydays: 'Next paydays',
    nextMonths: 'Next months',
    payIn: (amount: string) => `Pay ${amount} in`,
    moneyIn: (amount: string) => `${amount} coming in`,
    nothingIn: 'Nothing coming in',
    lowest: (amount: string) => `Lowest ${amount}`,
    leftAtEnd: 'Left at the end',
    nothingPlanned: 'Nothing planned.',
    nothingMatches: 'Nothing here matches what you chose to show.',
    showAnotherMonth: 'Show another month',
    showingMost: 'This is as far ahead as the plan goes: 24 months.',
    /** Opens What if (D277). */
    whatIf: 'Try a change in practice',
    loading: 'Working out your plan.',
  },

  edit: {
    /** What the sheet is for, in one plain sentence (D213). */
    intro: 'Change this payment, move it or skip it.',
    introSetAside: 'Mark this as paid once the money has moved.',
    introSetAsideIn: 'Mark this as arrived once the money has moved.',
    where: (date: string, account: string) => `${date}, ${account}`,
    whereTransfer: (date: string, from: string, to: string) => `${date}, ${from} to ${to}`,
    markAsPaid: 'Mark as paid',
    markAsNotPaid: 'Mark as not paid',
    /** On money coming in, so it never reads as paying your own pay (D278). */
    markAsArrived: 'Mark as arrived',
    markAsNotArrived: 'Mark as not arrived',
    moveToNextPayday: 'Move to next payday',
    movesItTo: (date: string) => `Moves it to ${date}`,
    skipThisOne: 'Skip this one',
    changeHeading: 'Change it',
    amount: 'Amount',
    pound: '£',
    date: 'Date',
    name: 'Name',
    note: 'Note',
    isEstimate: 'This is an estimate',
    moreThanEstimate: (amount: string) => `${amount} more than the estimate.`,
    lessThanEstimate: (amount: string) => `${amount} less than the estimate.`,
    change: 'Change',
    justThisOne: 'Just this one',
    thisAndLater: 'This and all later ones',
    whichPaydays: 'Which paydays get the new amount',
    everyPayday: 'Every payday from now',
    onlyThisWeek: 'Only this week of the pattern',
    /** For pay that isn't weekly (D280). */
    onlyThisPayday: 'Only this payday of the pattern',
    save: 'Save',
    nothingChanged: 'Change something first, then save.',
    remove: 'Remove',
    removeHeading: 'Remove it',
    removeJustThisOne: 'Remove just this one',
    removeThisAndLater: 'Remove this and all later ones',
    keep: "Don't remove it",
    billRow: 'This is a card bill from a budget. To change later bills, change the budget.',
    setAsideRow:
      'This is money set aside from pay. It moves with its pay, and you tick it as paid separately.',
    budgetRow: 'This is spending money from a budget. Change it on the Budgets screen, under More.',
    goToBudgets: 'Go to Budgets',
    changeOften: 'Change how often it repeats',
    changeOftenHint:
      'This changes it from this payment on, starting on the date above. If it was set to end on a date, it now ends after the same number of payments instead.',
    /**
     * Why the weekend and bank holiday rule moved it, under its date (step
     * 4c, D538): "Moved from Mon 8 May: bank holiday".
     */
    movedFrom: (date: string, because: string) => `Moved from ${date}: ${because}`,
    movedBecause: {
      weekend: 'weekend',
      'bank-holiday': 'bank holiday',
      'weekend-and-bank-holiday': 'weekend and bank holiday',
    },
    /** For this and all later ones (brief 4.3, D540), with the same answers as Add a payment. */
    weekendRule: 'On a weekend or bank holiday',
    keepDate: 'Keep the date',
    dayBefore: 'Move to the working day before',
    dayAfter: 'Move to the working day after',
    amountError: 'Type an amount, for example 25.',
    dateError: 'Choose a date.',
    nameError: 'Type a name, for example Rent.',
  },

  debts: {
    heading: 'Debts',
    purpose: 'What you owe, and when each debt is paid off.',
    loading: 'Working out your debts.',
    owedNow: 'Owed now',
    estimate: 'Estimate',
    count: (count: number) => (count === 1 ? '1 debt.' : `${count} debts.`),
    countedAt: (name: string, rate: string) => `${name} is counted at ${rate} to £1.`,
    eachDebt: 'Each debt',
    noDebts: 'No debts',
    noDebtsLine: 'Nothing to pay off. Add a debt to see the date it will be paid off.',
    add: 'Add a debt',
    about: (pounds: string) => `about ${pounds}`,
    paidOffOn: (date: string) => `Paid off on ${date}`,
    paidOff: 'Paid off',
    stillLeft: (amount: string, date: string) => `${amount} still left on ${date}`,
    /** A pay-later company's debts together (step 5b-3, D847). */
    leftInAll: (amount: string) => `${amount} left in all`,
    percentPaid: (percent: number) => `${percent}% paid`,
    closedHeading: 'Closed debts',
    closedLine: 'Closed. Not counted in Owed now.',
    /**
     * A card's limit (step 4m, questions 17 and 18, D669 to D672): what's
     * used of it, and words when the plan takes it over. Numbers only,
     * never advice (brief Part 3, principle 10).
     */
    used: (used: string, limit: string) => `${used} of ${limit} used`,
    overNow: (amount: string) => `${amount} over the limit now.`,
    overOn: (amount: string, date: string) => `${amount} over the limit on ${date}.`,
  },

  /** One debt (brief 4.6, the "One debt" sketch in ARCHITECTURE.md 4.6). */
  debt: {
    back: 'Back to Debts',
    purpose: "What's left on this debt, and each payment that pays it off.",
    notFound: "This debt isn't in your plan any more.",
    kind: (kind: string, currency: string) => `${kind}, in ${currency}`,
    currencyNames: { GBP: 'pounds', EUR: 'euros', USD: 'US dollars' },
    leftNow: 'Left now',
    aboutAt: (pounds: string, rate: string) => `About ${pounds} at ${rate} per £1`,
    interestIncluded: (amount: string) =>
      `Includes ${amount} of interest added since your last update, an estimate.`,
    interestNotIncluded: 'No interest added, because no rate is saved',
    paidOfStarted: (paid: string, started: string) => `${paid} paid of ${started}`,
    /** A card's limit (step 4m, D669 to D672). */
    limit: 'Limit',
    usedOwed: 'What you owe on it now.',
    usedSpent: (spent: string, budgets: string) =>
      `What you owe on it now, plus ${spent} spent on it from ${budgets} that its bill hasn't paid yet.`,
    card: 'Interest and minimum payment',
    rateAYear: (rate: string) => `${rate}% a year`,
    noRate: 'No interest rate. Add one with Change its details.',
    zeroUntil: (date: string) => `0% until ${date}`,
    statementDay: (day: string) => `Statement on the ${day} of each month`,
    minimumRule: (percent: string, atLeast: string) =>
      `Minimum: interest plus ${percent}% of what you owe, at least ${atLeast}`,
    minimumTyped: (amount: string) => `Minimum: ${amount}, from your statement`,
    nextStatement: (date: string, interest: string) =>
      `Next statement, ${date}: about ${interest} of interest, an estimate.`,
    nextMinimum: (amount: string) => `Its minimum: about ${amount}, an estimate.`,
    payments: 'Payments',
    paymentsIntro: 'What comes off the debt each time, and what is left after it.',
    noPayments: "No payments are planned for it yet. Add one to see the date it's paid off.",
    toChange: 'Tap a payment to change it, move it or skip it.',
    secondForeign: (date: string, amount: string) => `${date}, ${amount}`,
    interestRow: 'Interest, estimate',
    minimumRow: (amount: string) => `Minimum about ${amount}`,
    left: (amount: string) => `${amount} left`,
    moreThanLeft: (amount: string) => `${amount} more than what's left`,
    /** The payment that pays off a card or a loan, made what's left (step 5b-5, D862). */
    lastPayment: "Last payment: what's left",
    fix: (amount: string) => `Make it ${amount} and stop after it`,
    /** What else "stop after it" removes, said before the tap (step 2g). */
    alsoRemoves: (name: string, count: number, continues: boolean) => {
      if (continues)
        return `This also removes every later payment to ${name}. Undo puts them back.`;
      if (count === 0) return `No other payment to ${name} is planned, so nothing else changes.`;
      if (count === 1) return `This also removes 1 later payment to ${name}. Undo puts it back.`;
      return `This also removes ${count} later payments to ${name}. Undo puts them back.`;
    },
    fixed: (name: string, amount: string) =>
      `${name} made ${amount}, and later payments to it removed.`,
    actions: 'Change this debt',
    updateFromStatement: 'Update from statement',
    changeRate: 'Change the rate',
    addPayment: 'Add a payment',
    changeDetails: 'Change its details',
    /** A pay-later debt's payments, typed as a purchase's (step 5b-3, D848). */
    changePayments: 'Change its payments',
    /** A debt's kind, with its company (D847, D856): "Card with a limit from Klarna". */
    fromCompany: (kind: string, company: string) => `${kind} from ${company}`,
    close: 'Close this debt',
    closedNote: 'This debt is closed, so it is not counted in Owed now.',
  },

  /**
   * When a payment to a card or a loan ends (step 5b-5, D862 to D865): it
   * ends by itself when the debt is paid off, so the sheets say when, in
   * place of asking "When it ends". Numbers only, never advice.
   */
  debtEnd: {
    /** "4 payments, last on Fri 26 Mar." */
    payments: (count: number, date: string) =>
      count === 1 ? `1 payment, on ${date}.` : `${count} payments, last on ${date}.`,
    /** "4 payments, the last one £100.00 on Fri 26 Mar.": the last one is what's left. */
    paymentsLess: (count: number, amount: string, date: string) =>
      count === 1
        ? `1 payment, ${amount} on ${date}.`
        : `${count} payments, the last one ${amount} on ${date}.`,
    thenPaidOff: (name: string) => `Then ${name} is paid off.`,
    paidOffOn: (name: string, date: string) => `${name} is paid off on ${date}.`,
    leftAfter: (amount: string, name: string) => `Then ${amount} is left on ${name}.`,
    notNeeded: (name: string, date: string) =>
      `${name} is paid off on ${date}, before this payment, so it won't go out.`,
    alreadyPaidOff: (name: string) => `${name} is already paid off, so this payment won't go out.`,
    neverInterest: (name: string) =>
      `At this amount, ${name} is never paid off. The interest is as much as each payment, or more.`,
    neverTooLong: (name: string) => `At this amount, ${name} isn't paid off in the next 100 years.`,
    withInterest: "This includes interest, so it's an estimate.",
    estimate: 'This is an estimate.',
    /**
     * After it, for a card or a loan with no rate saved (D869): on the
     * payment sheet and in setup's Debts step, where there's no rate box.
     */
    noRate: 'No interest is counted. If it has interest, add its rate in the Debts tab.',
    /** The same, in the Debts tab's Add a debt, whose rate box is above it. */
    noRateAbove: 'No interest is counted. If it has interest, type its interest rate above.',
    /** In place of the debt's name, before it has one. */
    thisDebt: 'this debt',
    thisDebtStart: 'This debt',
  },

  /** The take-home pay calculator (brief 4.15, D120 to D128, step 2g): a public page only since step 5b-4 (D855). */
  pay: {
    heading: 'Pay calculator',
    publicHeading: 'Take-home pay calculator',
    publicPurpose:
      'Work out the pay that lands in your bank from your hours, after tax, National Insurance and anything else that comes off. It all happens on this phone: nothing you type is sent anywhere.',
    notAdvice: 'An estimate, not tax advice.',
    homeLink: 'PrePenny',
    payHeading: 'Pay',
    payIntro: 'Each kind of hours with its rate, and any fixed amounts.',
    line: (number: number) => `Line ${number}`,
    kind: 'Kind of hours',
    kinds: {
      basic: 'Basic',
      overtime: 'Overtime',
      nights: 'Nights',
      weekends: 'Weekends',
      holiday: 'Holiday',
    },
    hours: 'Hours',
    rate: 'Pay an hour',
    removeLine: 'Remove this line',
    addLine: 'Add another kind of hours',
    extraLegend: (number: number) => `Fixed amount ${number}`,
    deductionLegend: (number: number) => `Deduction ${number}`,
    extraName: "What it's for",
    extraAmount: 'Amount',
    removeExtra: 'Remove this amount',
    addExtra: 'Add a fixed amount, such as a shift premium',
    taxHeading: 'Tax and deductions',
    payday: 'Payday',
    inTaxWeek: (week: number, year: string) => `That's tax week ${week} of the ${year} tax year.`,
    inTaxMonth: (month: number, year: string) =>
      `That's tax month ${month} of the ${year} tax year.`,
    taxYearWords: (year: string) => year.replace('-', ' to 20'),
    often: "How often you're paid",
    frequencies: {
      weekly: 'Every week',
      'two-weekly': 'Every 2 weeks',
      'four-weekly': 'Every 4 weeks',
      monthly: 'Every month',
    },
    taxCode: 'Tax code',
    taxCodeHint: 'As it is on your payslip, for example 1257L.',
    basis: 'How your tax is worked out',
    cumulative: 'The usual way, with all your pay so far this tax year',
    weekOne: 'Each pay taxed on its own: week 1 or month 1, W1, M1 or X on a payslip',
    pension: 'I pay into a workplace pension',
    pensionPercent: 'Percentage that comes off',
    pensionLower: (period: string) => `Pension starts on pay over, each ${period}`,
    pensionUpper: (period: string) => `And stops at, each ${period}`,
    pensionBandHint:
      'Some pensions come off only part of your pay. Leave the next two boxes empty if it comes off all of it.',
    pensionWhen: 'When it comes off',
    beforeTax: 'Before tax',
    afterTax: 'After tax',
    periodWords: {
      weekly: 'week',
      'two-weekly': '2 weeks',
      'four-weekly': '4 weeks',
      monthly: 'month',
    },
    studentLoan: 'Student loan',
    noLoan: 'None',
    plans: { 'plan-1': 'Plan 1', 'plan-2': 'Plan 2', 'plan-4': 'Plan 4', 'plan-5': 'Plan 5' },
    postgraduate: 'And a Postgraduate loan',
    loanHint:
      "Your payslip shows which plan, if any. A Postgraduate loan is for a master's or doctoral degree.",
    deductionName: "What it's for",
    deductionAmount: 'Amount',
    removeDeduction: 'Remove this deduction',
    addDeduction: 'Add another deduction, such as union fees',
    soFarHeading: 'From your last payslip',
    soFarIntro:
      'For exact tax, type these from your last payslip. Leave them empty and the result is an estimate.',
    soFarWeek: 'The tax week on it',
    soFarMonth: 'The tax month on it',
    soFarWeekHint:
      'The tax year starts on 6 April, and its weeks are numbered from then. Your payslip shows the number, often as Tax week or Period.',
    soFarFiguresHint:
      'Your payslip may call them Gross for tax TD and Tax TD, or Taxable pay to date and Tax to date.',
    grossSoFar: 'Taxable pay so far this tax year',
    taxSoFar: 'Tax paid so far this tax year',
    workOut: 'Work out take-home pay',
    resultHeading: 'Take-home pay',
    gross: (amount: string) => `Gross pay ${amount}`,
    tax: (amount: string) => `Tax ${amount}`,
    refund: (amount: string) => `Tax refund ${amount}`,
    nationalInsurance: (amount: string) => `National Insurance ${amount}`,
    pensionAmount: (amount: string) => `Pension ${amount}`,
    studentLoanAmount: (amount: string) => `Student loan ${amount}`,
    postgraduateAmount: (amount: string) => `Postgraduate loan ${amount}`,
    otherAmount: (name: string, amount: string) => `${name} ${amount}`,
    estimateNoSoFar: 'Without the figures from your last payslip, this is an estimate.',
    estimateEarlier: (table: 'week' | 'month', payslip: number, from: number, to: number) => {
      const unit = table === 'week' ? 'week' : 'month';
      const between = from === to ? `${unit} ${from} is` : `${unit}s ${from} to ${to} are`;
      return `Your last payslip is from tax ${unit} ${payslip}, so ${between} counted as the same pay as this one. That makes it an estimate.`;
    },
    estimateLastYear: 'Your last payslip is from the tax year before, so this is an estimate.',
    heldBack: (amount: string) =>
      `Tax can't take more than half of one payday's pay, so ${amount} is taken later.`,
    changedSince: 'You changed something, so work it out again.',
    mistakes: {
      dateError: 'Choose a date.',
      noTaxYear: (from: string, to: string) =>
        `PrePenny has the tax figures from ${from} to ${to}. Choose a payday in that time.`,
      taxCodeError: 'Type the tax code as it is on your payslip, for example 1257L.',
      percentError: 'Type a percentage, for example 4.',
      amountError: 'Type an amount, for example 25.',
      bandError: 'Type an amount the same as the first one or more.',
      periodError: 'Type the tax week on that payslip, for example 25.',
      periodErrorMonth: 'Type the tax month on that payslip, for example 6.',
      periodAfter: (period: number) =>
        `Type a tax week before this payday's, which is week ${period}.`,
      periodAfterMonth: (period: number) =>
        `Type a tax month before this payday's, which is month ${period}.`,
      soFarBoth: 'Type both figures from your last payslip, or leave both empty.',
      linesError: 'Type the hours and pay an hour for at least one line, or a fixed amount.',
      hoursError: 'Type the hours, for example 34.5.',
      rateError: 'Type the pay an hour, for example 12.71.',
      nameError: "Type what it's for, for example Shift premium.",
      fixTheBoxes: 'Some boxes need a change first. Each one says what to do.',
    },
    refused: {
      'bad-year-so-far':
        "The figures from your last payslip don't fit this payday. Check the tax week you typed from that payslip.",
      'bad-student-loan': 'Choose one student loan plan, as on your payslip.',
      other: "That couldn't be worked out. Check the boxes and try again.",
    },
    check: 'Check my payslip',
    checkIntro:
      "Type the figures from a payslip with the pay lines and settings above. Leave out any it doesn't show.",
    checkBoxes: {
      gross: 'Gross pay',
      pension: 'Pension',
      tax: 'Tax',
      nationalInsurance: 'National Insurance',
      studentLoan: 'Student loan',
      postgraduateLoan: 'Postgraduate loan',
      takeHome: 'Take-home pay',
      grossForTaxSoFar: 'Gross for tax so far',
      taxPaidSoFar: 'Tax paid so far',
    },
    checkButton: 'Check these figures',
    checkNone: 'Type at least one figure from the payslip.',
    checkSame: 'Every figure you typed is what PrePenny worked out.',
    checkDiffer: 'These are different from what PrePenny worked out:',
    checkLine: (figure: string, onPayslip: string, expected: string) =>
      `${figure}: ${onPayslip} on your payslip, ${expected} worked out by PrePenny.`,
    checkMore: (amount: string) => `That's ${amount} more on your payslip.`,
    checkLess: (amount: string) => `That's ${amount} less on your payslip.`,
    askPayroll: 'Ask your payroll team.',
  },

  /**
   * More, Your pay (step 5b-2): everything about pay that setup no longer
   * asks, for anyone who wants their plan more exact.
   */
  yourPay: {
    heading: 'Your pay',
    purpose: 'What comes in, and the extra details that make your plan more exact.',
    back: 'Back to More',
    loading: 'Working out your pay.',
    none: 'No money coming in is planned yet. Add it below.',
    about: (amount: string, often: string) => `About ${amount}, ${often}`,
    exactly: (amount: string, often: string) => `${amount}, ${often}`,
    hasPattern: 'It changes in a pattern.',
    moreExact: 'Make your plan more exact',
    patternLine: 'For pay that goes round, such as a 4-week rota.',
    patternLineSet: 'Change the amounts in your pattern.',
    patternTitle: 'My pay changes in a pattern',
    patternIntro: (date: string) =>
      `Type what comes in each payday, from ${date}. Up to 8 paydays.`,
    patternHint: 'Then it goes round again.',
    patternSave: 'Save the pattern',
    patternSaved: (name: string) => `${name} changes in a pattern from now on.`,
    setAsideLine: 'Move some of each pay to another account, such as for tax.',
    setAsideNeedsAccount: 'Add a second account first, in More, Accounts.',
    setAsideNow: (percent: string, account: string) =>
      `${percent}% goes to ${account} each payday.`,
    setAsideTitle: 'Put part of it aside',
    setAsideIntro: (date: string) => `From the payday on ${date}.`,
    setAsideSave: 'Put it aside',
    setAsideStop: 'Stop putting it aside',
    setAsideSaved: (name: string) => `Part of ${name} goes aside from now on.`,
    setAsideStopped: (name: string) => `Nothing of ${name} goes aside from now on.`,
    addLine: 'Benefits, a second job or a student loan.',
    addTitle: 'Add another income',
    addIntro: 'Money that comes in besides your pay.',
    addSave: 'Add this income',
    added: (name: string) => `${name} added.`,
    mainLine: (name: string) => `${name} now. Your plan runs from one of its paydays to the next.`,
    mainIntro: 'Your plan runs from one main payday to the next.',
    mainSave: 'Save my main pay',
    mainSaved: (name: string) => `${name} is your main pay.`,
  },

  /** What if (brief 4.10, D135, step 2g): practice changes beside the real plan. */
  whatIf: {
    heading: 'What if',
    purpose: "Practice mode. Try changes here. Your real plan doesn't change unless you keep them.",
    backToMore: 'Back to More',
    backToComingUp: 'Back to Coming up',
    loading: 'Working out your practice plan.',
    yourChanges: 'Your practice changes',
    noChanges: 'No practice changes yet. Make one below.',
    takeBack: 'Take back the last change',
    takenBack: 'The last practice change is taken back.',
    keep: 'Keep these changes',
    keepHint: 'They go into your real plan as one change, and one Undo takes them all back.',
    throwAway: 'Throw them away',
    throwAwayHint: 'Your real plan stays exactly as it was.',
    /** Asked before throwing them away (step 2h). */
    throwAwayCheck: (count: number) =>
      `Throw away ${count === 1 ? '1 practice change' : `${count} practice changes`}? Your real plan stays exactly as it was.`,
    keepPractising: 'Keep practising',
    /**
     * Under the accounts side by side, when some aren't shown (step 2h). An
     * account not shown can still have other balances, as when no food
     * month starts on a payday skipped, so it says what's true of every one
     * (question 42, D750).
     */
    otherAccounts: "The lowest point in your other accounts doesn't change.",
    kept: (count: number) =>
      count === 1
        ? 'Your practice change is now in your plan.'
        : `Your ${count} practice changes are now in your plan.`,
    thrownAway: 'Practice changes thrown away. Your real plan is exactly as it was.',
    nothingToKeep:
      'Your practice changes cancel each other out, so there was nothing to keep. Your real plan is exactly as it was.',
    cantMakeAgain:
      "Your plan has changed since, so your practice changes couldn't be made again. They're thrown away.",
    sideBySide: 'Your real plan and practice, side by side',
    real: 'Your real plan',
    practice: 'Practice',
    lowestPoint: 'Lowest point ahead',
    onAfter: (date: string, name: string) => `${date}, after ${name}`,
    practiceShort: (amount: string, date: string) =>
      `In practice, you'd be ${amount} short on ${date}.`,
    realShort: (amount: string, date: string) => `Your real plan is ${amount} short on ${date}.`,
    couldMoveTo: (date: string) => `Moving one of these payments to ${date} would fix it.`,
    couldMove: 'Moving one of these payments would fix it.',
    noneFixes: "Moving one payment to the next payday wouldn't fix it on its own.",
    showAll: (count: number) => `Show all ${count}`,
    paidOffOn: 'Paid off on',
    paidOffIntro: 'Each debt, looking 24 months ahead.',
    leftOn: (amount: string, date: string) => `${amount} left on ${date}`,
    estimate: (words: string) => `${words}, an estimate`,
    goalsReached: 'Savings goals reached on',
    notReached: (amount: string, date: string) => `Not reached: ${amount} saved by ${date}`,
    makeChange: 'Make a practice change',
    makeChangeIntro: 'Tap a payment below to change it, move it or skip it, or use one of these.',
    payments: 'Payments, with your practice changes',
  },

  /** Compare ways to pay a credit card (brief 4.6, D102). Numbers only (brief Part 3, principle 10). */
  compare: {
    heading: 'Compare ways to pay',
    intro:
      'How many payments it takes to clear the card, and the interest on the way, for three ways to pay.',
    fixed: 'A fixed amount each month',
    fixedError: 'Type an amount, for example 25.',
    paysOn: 'Day of the month you pay',
    paysOnError: 'Type a day, a number from 1 to 31.',
    minimum: 'Paying the minimum each month',
    fixedEach: (amount: string) => `Paying ${amount} each month`,
    full: 'Paying all you owe each month',
    result: (payments: number, interest: string) =>
      payments === 1
        ? `1 payment, ${interest} interest`
        : `${payments} payments, ${interest} interest`,
    never: 'It never clears: the interest is more than the payment.',
    noMinimum: 'Not known: later minimums need a rule, such as interest plus 1% of what you owe.',
    estimates:
      "Estimates from the card's interest rate. PrePenny shows the numbers, not which to choose.",
    working: 'Working it out.',
  },

  /** Add or change a debt (brief 4.6, D98, D101, D106, D153). */
  debtSheet: {
    addTitle: 'Add a debt',
    addIntro: "Add something you're paying off, to see the date it's paid off.",
    changeTitle: 'Change this debt',
    changeIntro: "Change this debt's details. To change what you owe, use Update from statement.",
    currencyFixed: (currency: string) =>
      `It's in ${currency}. That stays as it is, so what's owed doesn't change.`,
    zeroUntil: '0% until, if it has an offer',
    zeroUntilHint: 'Leave it empty if it has no 0% offer.',
    /** A card's limit (step 4m, D669). Only on the Debts screen's sheets, never in setup. */
    limit: 'Limit, if it has one',
    limitHint:
      "The most the card lets you owe. Leave it empty if there's no limit or you don't know it.",
    limitError: 'Type the limit, for example 1200.',
    minimum: 'Minimum payment',
    minimumNone: "I don't know it",
    minimumTyped: 'As on my statement',
    minimumRule: 'A rule, such as interest plus 1%',
    minimumAmount: 'Minimum from the statement',
    minimumPercent: 'Interest plus this percentage of what you owe',
    minimumPercentHint: 'Most cards use 1.',
    minimumAtLeast: 'At least',
    minimumError: 'Type an amount, for example 25.',
    percentError: 'Type a percentage, for example 1.',
    statementDayNeeded: 'Type the statement day, a number from 1 to 31. A rule needs it.',
    save: 'Add this debt',
    saveChanges: 'Save',
    nothingChanged: 'Change something first, then save.',
    added: (name: string) => `${name} added.`,
    changed: (name: string) => `${name} changed.`,
  },

  /** Update from statement (brief 4.6, D62, D103). */
  statement: {
    title: 'Update from statement',
    intro: 'Type what your latest statement says you owe.',
    amount: 'What the statement shows now',
    amountError: 'Type what the statement shows, for example 420.99.',
    /**
     * For a card with a pay-later budget on it (step 4m, question 36, D679):
     * its spending counts on the card from the budget, so the balance typed
     * in leaves it out. `names` is "Food", or "Food and Treats".
     */
    budgetHint: (names: string, count: number) =>
      `Leave out what's spent from ${names}: PrePenny counts it from your ${count === 1 ? 'budget' : 'budgets'}.`,
    tickHeading: 'Tick any payment to it that has already gone',
    tickIntro: 'The statement shows these already, so they come off the debt once.',
    tickLabel: (date: string, name: string, amount: string) => `${date}, ${name}, ${amount}`,
    save: "Update what's owed",
    updated: (name: string) => `${name} updated from its statement.`,
    updatedTicked: (name: string, count: number) =>
      count === 1
        ? `${name} updated from its statement, and 1 payment ticked.`
        : `${name} updated from its statement, and ${count} payments ticked.`,
  },

  /** Change the rate of a debt in another currency (brief 4.6). */
  rate: {
    title: 'Change the rate',
    intro: (currency: string) =>
      `Set how many ${currency} make £1, so PrePenny can show this debt in pounds too.`,
    saved: (name: string) => `${name}'s rate changed.`,
  },

  /** Closing a debt, a goal or an account. */
  closing: {
    debtTitle: 'Close this debt',
    debtIntro: 'Closing it stops it counting in Owed now, on Debts.',
    /** Closing a debt can also remove its payments still to come (step 2g). */
    alsoRemove: (count: number, continues: boolean) => {
      if (continues) return 'Also remove every payment planned to it?';
      if (count === 1) return 'Also remove its planned payment?';
      return `Also remove its ${count} planned payments?`;
    },
    /** The answers say what they do (D279). */
    removeYes: (one: boolean) => (one ? 'Yes, remove it' : 'Yes, remove them'),
    removeNo: (one: boolean) => (one ? 'No, keep it' : 'No, keep them'),
    debtConfirm: 'Close this debt',
    goalTitle: 'Close this goal',
    goalIntro:
      'Closing it takes it off this list. Its payments stay in your plan until you remove them.',
    goalConfirm: 'Close this goal',
    keep: 'Keep it open',
    debtClosed: (name: string) => `${name} closed.`,
    debtClosedAndRemoved: (name: string) => `${name} closed, and its planned payments removed.`,
    goalClosed: (name: string) => `${name} closed.`,
  },

  /** Budgets (brief 4.5, D29, D30, D31, D32, D152, D161). */
  budgets: {
    heading: 'Budgets',
    back: 'Back to More',
    purpose: "Money for everyday things, with what's spent and left.",
    loading: 'Working out your budgets.',
    none: 'No budgets yet',
    noneLine: 'A budget, such as Travel at £25 a week, plans money for everyday spending.',
    add: 'Add a budget',
    aWeek: (amount: string, account: string) => `${amount} a week, from ${account}`,
    aMonth: (amount: string, account: string) => `${amount} a month, from ${account}`,
    atStart: 'Leaves at the start of each week or month.',
    spread: (amount: string) => `Spread across the days: ${amount} a day.`,
    spreadNoDay: 'Spread across the days.',
    payLater: (day: string) => `On a card, with the bill on the ${day} of each month.`,
    rollOverOn: "What's left moves to the next week or month.",
    thisWeek: (end: string) => `This week, to ${end}`,
    thisMonth: (end: string) => `This month, to ${end}`,
    startsOn: (date: string) => `Starts ${date}`,
    spent: 'Spent',
    left: 'Left',
    rolledOverWeek: (base: string, rolled: string) => `${base} + ${rolled} from last week`,
    rolledOverMonth: (base: string, rolled: string) => `${base} + ${rolled} from last month`,
    payLaterLeft: (amount: string, date: string) => `On the card: ${amount} left until ${date}.`,
    bill: (date: string, amount: string) => `Bill on ${date}: ${amount}.`,
    billEstimate: (date: string, amount: string) => `Bill on ${date}: ${amount}, an estimate.`,
    change: (name: string) => `Change ${name}`,
    /** A shared budget someone else added follows their paydays, on this phone too (D508). */
    onTheirPaydays: (name: string) => `Leaves on ${name}'s paydays.`,
    /** A shared budget of this person's: their partner sees it leave on their paydays (D512). */
    partnerSeesYourPaydays: (partner: string) => `${partner} sees this leave on your paydays.`,
    /** The person who added it left, so it was passed on to this person (D513). */
    passedOnPaydays:
      'The person who added this has left the plan, so it now leaves on your paydays.',
    passedOnMonths:
      'The person who added this has left the plan, so each month of it now starts on the 1st.',
    passedOnWeeks:
      'The person who added this has left the plan, so each week of it now starts on Monday.',
  },

  /** Add, change or end a budget (brief 4.5, D152, D161). */
  budgetSheet: {
    addTitle: 'Add a budget',
    addIntro: 'Plan money for everyday things, such as food or travel, each week or month.',
    changeTitle: 'Change this budget',
    changeIntro:
      'Change it from this week or month on. Weeks and months that have ended stay as they were.',
    staysPayLater: 'It stays on the card. To plan it another way, end it and add a new budget.',
    noPayLaterSwitch:
      'To move it to a card, end it and add a new monthly budget, because a card bill comes once a month and starts afresh.',
    amountFromWeek: 'From this week on.',
    amountFromMonth: 'From this month on.',
    /**
     * Before saving the budget's usual amount, when a week or month from this
     * one on was taken lower on its own: saving puts it back (the owner's
     * answer on D755, D757). Nothing is said when nothing was taken off.
     */
    putsBack: {
      one: (amount: string, whose: string, name: string) =>
        `${amount} was taken off ${whose} ${name}. Saving puts it back.`,
      oneLater: (amount: string, name: string, when: string) =>
        `${amount} was taken off ${name} for ${when}. Saving puts it back.`,
      many: (total: string, name: string, each: readonly string[]) =>
        `${total} was taken off ${name}: ${each.slice(0, -1).join(', ')} and ${each.at(-1)}. Saving puts it all back.`,
      each: (amount: string, when: string) => `${amount} ${when}`,
      thisWeeks: "this week's",
      nextWeeks: "next week's",
      thisMonths: "this month's",
      nextMonths: "next month's",
      thisWeek: 'this week',
      nextWeek: 'next week',
      thisMonth: 'this month',
      nextMonth: 'next month',
      weekFrom: (date: string) => `the week from ${date}`,
      monthFrom: (date: string) => `the month from ${date}`,
    },
    statementDay: "The card's statement day, if you know it",
    statementDayHint: 'Leave it empty and each bill covers spending up to the day before it.',
    statementDayError: 'Type a day, a number from 1 to 31, or leave it empty.',
    /**
     * Which card a pay-later budget is on (step 4m, D670): its spending counts
     * as used on that card until its bill is paid. Only cards that everyone
     * who sees the budget sees are offered (D673).
     */
    whichCard: 'Which card is it on?',
    whichCardLine: "What's spent counts as used on that card until its bill is paid.",
    noCard: 'None of these',
    starts: 'Starts',
    startsHint: 'Its first week or month is the one with this day in it.',
    rollOver: "Carry what's left over to the next week or month",
    save: 'Add budget',
    saveChanges: 'Save',
    nothingChanged: 'Change something first, then save.',
    added: (name: string) => `${name} added.`,
    changed: (name: string) => `${name} changed.`,
    endHeading: 'End this budget',
    endIntro: 'It stops after the week or month with this day in it.',
    /** Said before a budget that follows this person's paydays is shared (D512, D514). */
    partnerWillSee: (partner: string) => `${partner} will see this money leave on your paydays.`,
    endOn: 'Its last week or month has this day in it',
    endError: 'Pick today or a later date.',
    end: 'End this budget',
    ended: (name: string, date: string) => `${name} ends after the week or month with ${date}.`,
  },

  /** Savings goals (brief 4.7, D114, D139, D153). */
  goals: {
    heading: 'Savings goals',
    back: 'Back to More',
    purpose: "What you're saving for, and when you'll get there.",
    loading: 'Working out your savings goals.',
    none: 'No savings goals yet',
    noneLine: "Save towards something, such as a holiday, and see the date you'll get there.",
    add: 'Add a savings goal',
    savedOf: (saved: string, target: string) => `${saved} saved of ${target}`,
    percentSaved: (percent: number) => `${percent}% saved`,
    reached: 'Reached',
    reachedOn: (date: string) => `Reached on ${date}`,
    reachedOnEstimate: (date: string) => `Reached on ${date}, an estimate`,
    notReached: (amount: string, date: string) =>
      `Not reached in the next 24 months: ${amount} saved by ${date}.`,
    yourDate: (date: string) => `Your date: ${date}.`,
    beforeDate: "That's on time for your date.",
    afterDate: "That's after your date.",
    keptIn: (account: string) => `Kept in ${account}`,
    noMoves: 'No money is planned to move into it yet.',
    addMove: (name: string) => `Add a payment into ${name}`,
    change: (name: string) => `Change ${name}`,
    close: (name: string) => `Close ${name}`,
    closedHeading: 'Closed goals',
    closedLine: 'Closed.',
  },

  /** Add or change a savings goal (brief 4.7, D153). */
  goalSheet: {
    addTitle: 'Add a savings goal',
    addIntro: "Save towards something, and see the date you'll get there.",
    changeTitle: 'Change this goal',
    changeIntro: 'Change what you are saving for, the target or the date.',
    save: 'Add goal',
    saveChanges: 'Save',
    nothingChanged: 'Change something first, then save.',
    added: (name: string) => `${name} added.`,
    changed: (name: string) => `${name} changed.`,
    close: 'Close this goal',
  },

  /** Accounts (brief 4.2, D151, D158, D181). */
  accounts: {
    heading: 'Accounts',
    back: 'Back to More',
    purpose: 'Your accounts, with what the bank showed and when.',
    loading: 'Working out your accounts.',
    add: 'Add an account',
    kinds: { current: 'Current account', savings: 'Savings', joint: 'Joint account' },
    checkedToday: (amount: string) => `${amount}, checked today`,
    checked: (amount: string, date: string) => `${amount}, checked ${date}`,
    /** Sam's example, which never says "today" (D448): "£267.54, as on Sun 25 Oct 2026". */
    asOn: (amount: string, date: string) => `${amount}, as on ${date}`,
    noOverdraft: 'No overdraft',
    overdraft: (amount: string) => `Overdraft limit ${amount}`,
    warning: (amount: string) => `Tight under ${amount}`,
    change: (name: string) => `Change ${name}`,
    closedHeading: 'Closed accounts',
    closedLine: 'Closed. Kept for its history.',
    holidays: 'Bank holidays',
    holidaysLine: (nation: string) => `Payments that move on bank holidays follow ${nation}.`,
    changeNation: 'Change where you live',
  },

  /** Add or change an account, and close it (brief 4.2, D151, D158, D181). */
  accountSheet: {
    addTitle: 'Add an account',
    addIntro: 'Add an account with what its bank shows today, so PrePenny can plan for it.',
    changeTitle: 'Change this account',
    changeIntro: "Change its name, its overdraft limit or when it warns you it's getting low.",
    save: 'Add account',
    saveChanges: 'Save',
    nothingChanged: 'Change something first, then save.',
    added: (name: string) => `${name} added.`,
    changed: (name: string) => `${name} changed.`,
    closeHeading: 'Close this account',
    closeIntro: 'Closing it keeps its history, and nothing new can use it.',
    close: 'Close this account',
    closed: (name: string) => `${name} closed.`,
    moneyLeft: (amount: string) =>
      `It has ${amount} in it at the end of today, so that has to move first.`,
    overdrawn: (amount: string) =>
      `It's ${amount} overdrawn at the end of today, so that has to be paid in first.`,
    moveTo: 'Move it to',
    moveFrom: 'Move it from',
    moveOut: (amount: string) => `Move ${amount} to another account first`,
    moveIn: (amount: string) => `Move ${amount} into it from another account first`,
    moveHintTo: (account: string) =>
      `This adds a move to ${account} today, marked as done. Make the same move in your banking app.`,
    moveHintFrom: (account: string) =>
      `This adds a move from ${account} today, marked as done. Make the same move in your banking app.`,
    /** Said once the move is added, ticked (step 2g). */
    nowMove: (amount: string) => `Now move ${amount} in your banking app too.`,
    moveName: (from: string, to: string) => `From ${from} to ${to}`,
    moved: (amount: string, from: string, to: string) => `${amount} moved from ${from} to ${to}.`,
    noOther: "There's no other account to move it to. Add one first.",
    inUse:
      'Payments, a budget or a savings goal still use this account. Remove them, or move them to another account, first.',
  },

  /** Where you live, for bank holidays (brief 4.3, 5.7, D155). */
  nation: {
    title: 'Where you live',
    intro: 'Choose your part of the UK, for its bank holidays.',
    save: 'Save',
    saved: (nation: string) => `Bank holidays now follow ${nation}.`,
  },

  more: {
    heading: 'More',
    /** Short since step 4n-2 (D628). */
    purpose: 'The rest of your plan, and settings for this phone.',
    yourPlan: 'Your plan',
    accounts: 'Accounts',
    accountsLine: 'Balances, overdrafts and bank holidays',
    budgets: 'Budgets',
    budgetsLine: "What's spent and left",
    goals: 'Savings goals',
    goalsLine: "What you're saving for",
    whatIf: 'What if',
    whatIfLine: 'Try changes in practice',
    /** Since step 5b-2: what setup no longer asks about pay. */
    yourPay: 'Your pay',
    yourPayLine: 'Pay pattern and other income',
    colours: 'Colours',
    matchPhone: 'Match this phone',
    light: 'Light',
    dark: 'Dark',
    example: 'Example plan',
    exampleLine: 'Try things out. Your changes stay on this phone.',
    startAgain: 'Start again with the example',
    /** With the person's own plan showing (step 2e). */
    lookLine: 'A made-up plan to look around. Your own plan stays as it is.',
    lookAtExample: 'Look at the example plan',
    startAgainCheck: 'Your changes to the example will go, and it goes back to how it started.',
    startAgainConfirm: 'Start again',
    keepChanges: 'Keep my changes',
    startedAgain: 'The example is back to how it started.',
  },

  /**
   * The help centre (step 4g, brief 4.16, D587, D588): short articles from
   * content/help, in the app and on the website, searched on the phone.
   */
  help: {
    heading: 'Help',
    purpose:
      'Short answers about how PrePenny works, and where to get free help when money is tight.',
    backToMore: 'Back to More',
    backToHelp: 'Back to Help',
    search: 'Search help',
    searchHint: 'For example: balance, debt or sign in. What you search for stays on this phone.',
    clear: 'Clear search',
    all: 'Every article',
    /** The list's name while searching, for screen readers (step 4q). */
    results: 'Articles found',
    /** As the person types: how many articles have every word. */
    found: (count: number, words: string) =>
      count === 1 ? `1 article has "${words}".` : `${count} articles have "${words}".`,
    none: (words: string) =>
      `No article has "${words}". Try another word, such as balance or debt.`,
    /** Beside a link to another organisation's website, for screen readers. */
    opensSite: 'Opens their website',
    /** On the website's pages, above everything. */
    siteHome: 'PrePenny',
    openApp: 'Open PrePenny',
    /** The Help card on More. */
    moreHeading: 'Help',
    centre: 'Help centre',
    centreLine: 'Short answers about PrePenny',
    moneyTight: 'Help when money is tight',
    moneyTightLine: 'Free advice from debt charities',
  },

  /**
   * On Home when three pay periods in a row are short, from the one we're
   * in now or the next (step 4g, D584, D592, the owner's answers).
   */
  moneyHelp: {
    title: 'Free, confidential help is available.',
    see: 'See where to get help',
    notNow: 'Not now',
    /** In the card's place once "Not now" is tapped, until Home opens again. */
    inMore: 'Where to get help is in More, under Help, whenever you want it.',
  },

  /**
   * The "?" beside what can confuse (step 4h, brief 4.16, D596): each opens
   * a short sheet with the person's own figures and a link to its help
   * article. The button shows the mark and "Why" (D216); screen readers hear
   * the sheet's title.
   */
  why: {
    mark: '?',
    button: 'Why',
    /** Beside Owed now on Debts (step 4n-2, D628). */
    owed: {
      /** Starts with "Why", the button's own word, so it's what screen readers hear (WCAG 2.5.3). */
      title: (amount: string) => `Why Owed now is ${amount}`,
      intro: "It's what's left on each of your debts today, added up in pounds.",
      count: (count: number) =>
        count === 1 ? 'You have 1 debt still owed.' : `You have ${count} debts still owed.`,
      estimate: "It's an estimate, because a card's or a loan's interest is worked out in it.",
      chart:
        'The chart under it goes down by each planned payment, until the day the last debt is paid off.',
    },
    /** Before the link to the article, at the end of each sheet. */
    readMore: 'More in Help:',
    lowest: {
      title: (day: string) => `Why your lowest point is on ${day}`,
      intro: (account: string) =>
        `Your lowest point is the least you'll have in ${account} at the end of any day, looking 12 months ahead.`,
      on: (day: string, after: string, amount: string) =>
        `On ${day}, after ${after}, you'll have ${amount}. No other day in those 12 months ends lower.`,
      onNothingYet: (day: string, amount: string) =>
        `At the end of ${day}, you'll have ${amount}. No other day in those 12 months ends lower.`,
      payAfter: (day: string) => `Your next payday after that is ${day}.`,
      tight: (warning: string) =>
        `It says Tight because that's under ${warning}, the amount you chose in Warn me when it goes under.`,
      short: "It says Short because you'd run out of money: that's below £0.00.",
      shortOverdraft: (limit: string) =>
        `It says Short because you'd run out of money: that's past your ${limit} overdraft.`,
      raise:
        'To raise it, tap a payment on Coming up to move it, change it or skip it. What if, under More, lets you try a change first.',
    },
    notTicked: {
      title: 'Why payments not ticked yet still count',
      intro:
        "PrePenny can't see your bank, so a payment from before today stays here until you tick it, move it or skip it.",
      count: (account: string, count: number) =>
        count === 1
          ? `1 payment for ${account} isn't ticked yet.`
          : `${count} payments for ${account} aren't ticked yet.`,
      before: (day: string) =>
        `You last checked your balance on ${day}. If a payment from that day or before had already gone, your bank's figure already includes it. Until you tick it, PrePenny counts it twice.`,
      howToTick: 'To tick one, tap it, then Mark as paid, or Mark as arrived for money coming in.',
    },
    ticking: {
      title: "Why you tick what's already gone",
      intro: "Your bank's figure already has every payment that has gone.",
      typed: (amount: string, account: string) =>
        `You've typed ${amount}, what your bank shows now for ${account}.`,
      out: (name: string, amount: string) =>
        `If ${name}, ${amount}, has already gone out, tick it. Otherwise PrePenny takes it off again.`,
      in: (name: string, amount: string) =>
        `If ${name}, ${amount}, has already come in, tick it. Otherwise PrePenny adds it again.`,
    },
  },

  /**
   * The 60-second tour of Home (step 4h, D597, the owner's answer): offered
   * once after setup by a card under the lowest point, and any time from
   * More, under Help.
   */
  tour: {
    /** The owner's words for the card. */
    card: 'New to PrePenny? Take a 60-second tour.',
    showMe: 'Show me',
    noThanks: 'No thanks',
    /** In the card's place once it's gone for good, until Home opens again. */
    inMore: 'The tour is in More, under Help, whenever you want it.',
    /** The tour's name, for screen readers. */
    name: 'Tour of Home',
    step: (step: number, of: number) => `Step ${step} of ${of}`,
    back: 'Back',
    next: 'Next',
    /** The last step's Next, which finishes the tour. */
    done: 'Done',
    end: 'End tour',
    /** Under More, Help. */
    moreLabel: 'Take the tour',
    moreLine: '60 seconds around Home',
    balance: {
      title: 'Your account',
      text: (account: string) =>
        `This is ${account}. PrePenny starts from what your bank showed when you last checked, and works forward from there.`,
      leftToSpend:
        "Left to spend is the spending money you planned until the date beside it, less what you've written down with I spent.",
    },
    lowest: {
      title: 'Lowest point ahead',
      text: (amount: string, day: string) =>
        `The least you'll have at the end of any day in the next 12 months: ${amount} on ${day}. Tight or Short says when it's under the amount you want to keep, or when you'd run out.`,
      why: 'Why, beside it, says what takes it there.',
    },
    nextDue: {
      title: 'Next due',
      text: "The next three things due, with what you'll have left after each. Tap one to change it, move it or skip it.",
    },
    actions: {
      title: 'Update balance',
      text: 'When you check your bank, tap Update balance, so your plan starts from the right amount. The other buttons add a payment or write down what you spent.',
    },
    nav: {
      title: 'Everything else',
      text: "Coming up has every payment ahead, with what you'll have left after each. Debts shows when each one is paid off. More has your accounts, settings and Help, where you can take this tour again.",
    },
  },

  /**
   * Contact us, Something looks wrong and Suggest a feature (step 4i, brief
   * 4.16, D601 to D613). The consent message for a picture is the owner's
   * words (D602).
   */
  support: {
    /** The line at the end of every screen (D603). */
    help: 'Help',
    somethingWrong: 'Something looks wrong',
    /** Signed out: the address the reply goes to, proved with a code (D605). */
    emailLabel: 'Your email address',
    emailHint: "So we can answer you. We'll send a 6-digit code to check it's yours.",
    emailMissing: 'Type your email address, for example sam@example.com.',
    /** What the phone adds by itself (D610). */
    added: (version: string, phone: string) =>
      `PrePenny adds its version (${version}) and your phone type (${phone}), and nothing about your money.`,
    addedWithScreen: (version: string, phone: string) =>
      `PrePenny adds its version (${version}), your phone type (${phone}) and which screen you're on, and nothing about your money.`,
    tooLong: (count: string) => `Make it 2,000 characters or fewer. It's ${count} now.`,
    send: 'Send',
    sending: 'Sending your message.',
    sendingCode: 'Sending your code.',
    /** Signed out, after Send: the code step (D605). */
    codeSent: (email: string) =>
      `We've sent a 6-digit code to ${email}. Type it here to send your message. It lasts 10 minutes.`,
    codeLabel: 'Code from the email',
    codeMissing: 'Type the 6 numbers from the email, for example 123456.',
    codeWrong: "That code doesn't match. Check the 6 numbers in the email from PrePenny.",
    codeRanOut: 'This code has run out. Tap Send a new code.',
    sendWithCode: 'Send my message',
    newCode: 'Send a new code',
    otherEmail: 'Use another email address',
    /** Once it's sent. */
    sentTitle: 'Sent',
    sentAnswerBy: (day: string) =>
      `Thanks. We aim to answer within 1 working day, so by the end of ${day}.`,
    sentEmailed: (email: string) => `We've emailed ${email} to say so, and we'll reply there.`,
    sentReplyTo: (email: string) => `We'll reply to ${email}.`,
    sentIdea: 'Thanks. Your idea has been sent to PrePenny.',
    writeAnother: 'Write another message',
    /** Problems, each saying what to do. */
    offline: "You're offline. Your message is still here: send it once you're back online.",
    server:
      "PrePenny couldn't send it just now. Try again in a minute, or email hello@prepenny.co.uk.",
    off: "This version of PrePenny can't send messages. Email hello@prepenny.co.uk instead.",
    tooMany:
      "You've sent as many messages as PrePenny takes in a day. Try again tomorrow, or email hello@prepenny.co.uk.",
    tooManyCodes:
      "PrePenny can't send another code today. Try again tomorrow, or email hello@prepenny.co.uk.",
    busy: 'PrePenny support has had a lot of messages today. Try again tomorrow, or email hello@prepenny.co.uk.',
    emailOff: "Emails from PrePenny aren't switched on yet. Email hello@prepenny.co.uk instead.",
    notAllowed:
      "Your sign-in has ended, or isn't finished. Type your email address, and we'll send a code to check it's yours.",
    wait: (seconds: number) =>
      seconds === 1
        ? 'You can ask for a new code in 1 second.'
        : `You can ask for a new code in ${seconds} seconds.`,

    /** Contact us, under More and on the website at /contact/ (D601). */
    contact: {
      heading: 'Contact us',
      purpose: 'Write to PrePenny support. We aim to answer within 1 working day.',
      wordsLabel: 'Your message',
      wordsHint:
        "If you can't sign in, say which email address you signed up with. Never send a card number or a password.",
      wordsMissing: 'Type your message, for example what you were trying to do.',
      or: 'You can also email hello@prepenny.co.uk from any address.',
      moreLine: 'Write to PrePenny support',
      /** On the sign-in page and the website's help, for someone who can't sign in. */
      cantSignIn: "Can't sign in? Contact us",
    },

    /** Suggest a feature, under More (brief 4.16). */
    idea: {
      heading: 'Suggest a feature',
      purpose: "Tell PrePenny what you'd like it to do next.",
      wordsLabel: 'Your idea',
      wordsHint: 'For example: remind me the day before my phone bill goes out.',
      wordsMissing: "Type your idea, for example what you'd like PrePenny to do.",
      moreLine: 'Ideas for PrePenny',
    },

    /** Something looks wrong, a sheet from the end of every screen (D602, D603). */
    problem: {
      title: 'Something looks wrong',
      intro: "Tell PrePenny support what looks wrong on this screen, and we'll look into it.",
      wordsLabel: 'What looks wrong?',
      wordsHint: "For example: Rent shows £550.00, but it's £560.00 now.",
      wordsMissing: 'Type what looks wrong, for example what you expected to see.',
      attachLegend: 'Add a picture or your plan?',
      none: 'No, just my words',
      picture: 'A screenshot',
      pictureHint: 'A picture of your screen, from your photos',
      plan: 'A copy of my plan',
      planHint: 'The backup file from Download my data',
      /** The owner's words (D602). */
      pictureConsent:
        "This picture may show your balances and payments. Only PrePenny support sees it, and it's deleted after 30 days.",
      pictureHow:
        "Take a screenshot with your phone's buttons first, then choose it here. Before it's sent, PrePenny takes out its hidden details, such as where it was taken.",
      choosePicture: 'Choose a picture',
      chooseAnotherPicture: 'Choose another picture',
      pictureChosen: (width: number, height: number, size: string) =>
        `Picture chosen: ${width} by ${height}, ${size}. Its hidden details have been taken out.`,
      planConsent:
        "This file has your whole plan: every account, balance, payment and note. Only PrePenny support sees it, and it's deleted after 30 days.",
      planHow:
        'Download it first: in More, tap Download my data, then Download the backup. Then choose it here.',
      choosePlan: 'Choose the backup file',
      chooseAnotherPlan: 'Choose another file',
      planChosen: (size: string) => `Backup file chosen, ${size}.`,
      reading: 'Getting the picture ready.',
      notAPicture: 'Choose a JPEG or PNG picture, such as a screenshot.',
      unreadable: "PrePenny couldn't open that picture. Try another screenshot.",
      pictureTooBig:
        'That picture is too big to send, even made smaller. Try a screenshot instead.',
      notAPlan: "That isn't a PrePenny backup file. Choose the backup file from Download my data.",
      planTooBig: "That file is bigger than 5 MB, so it can't be sent. Send your words without it.",
      pictureMissing: 'Choose a picture, or choose No, just my words.',
      planMissing: 'Choose the backup file, or choose No, just my words.',
      fileRefused:
        "PrePenny couldn't send that file. Choose another, or send your words without it.",
      filesFull: "PrePenny can't take pictures or files right now. Send your words without it.",
    },
  },

  /**
   * Support's own account, signed in on PrePenny's app (step 4j, D640): it
   * never has a plan, so the app shows only this.
   */
  supportAccount: {
    heading: "This is PrePenny support's account.",
    line: 'Open the support dashboard instead.',
    signOut: 'Sign out',
    signingOut: 'Signing out.',
  },

  /**
   * An organisation's sign-in, used on PrePenny's app (step 5d, D877): it
   * never has a plan, so the app shows only this.
   */
  organisationAccount: {
    heading: "This is an organisation's sign-in.",
    line: "It's for looking after places, not for a plan. To use PrePenny yourself, sign out, then sign in with your own email address.",
    open: 'Open your places',
  },

  /**
   * "Let support see my plan", under More, Security (step 4j, question 13,
   * D618): for 7 days, read only, ended at any time.
   */
  supportAccess: {
    heading: 'Let support see my plan',
    purpose:
      "If you've written to PrePenny support, let them see your plan to help. They can look, never change, for 7 days at most.",
    moreLine: 'For when PrePenny support is helping you',
    back: 'Back to More',
    shared: (partner: string) =>
      `Support sees what you see: your own accounts and the shared ones, never ${partner}'s private ones. ${partner} is told in Activity.`,
    off: "PrePenny support can't see your plan now. Without this, they see only a screenshot or a copy of your plan that you send them.",
    give: 'Let support see it for 7 days',
    giving: 'Letting support see your plan.',
    on: (when: string) => `PrePenny support can see your plan until ${when}.`,
    lastLooked: (when: string) => `Support last looked at ${when}.`,
    notLooked: "Support hasn't looked yet.",
    end: 'Stop support seeing my plan',
    ending: 'Stopping it.',
    given: (when: string) => `Done. Support can see your plan until ${when}.`,
    ended: "Done. Support can't see your plan any more.",
    signedOut: 'Sign in first: support can only see a plan that is kept in your account.',
    signIn: 'Sign up or sign in',
    noPlan: "Your plan isn't kept in your account yet, so there's nothing for support to see.",
    loading: 'Checking.',
    offline: "You're offline. Connect to the internet to change this.",
    server: "PrePenny couldn't reach its server, so nothing changed. Try again in a minute.",
    tryAgain: 'Try again',
  },

  /**
   * The page the stop link opens (step 4j, D621), at /stop-two-step-off/#token,
   * from the email to the address an account signs in with when PrePenny
   * support starts the 7-day wait to turn off two-step sign-in.
   */
  stopTwoStepOff: {
    heading: 'Keep two-step sign-in on',
    purpose:
      "PrePenny support was asked to turn off two-step sign-in on your account. If it wasn't you, stop it here.",
    stop: 'Stop it',
    stopping: 'Stopping it.',
    stoppedHeading: "It's stopped",
    stopped: "Two-step sign-in stays on, and this link doesn't work any more.",
    notYou:
      "If you didn't ask PrePenny support for this, someone may know your email address. Write to hello@prepenny.co.uk.",
    notStopped:
      "This link has been used already, or the wait it was for has ended, so there's nothing to stop. If you think someone got into your account, write to hello@prepenny.co.uk.",
    noLink:
      'This page needs the whole link from the email. Open the link in the email from PrePenny again.',
    goToPrePenny: 'Go to PrePenny',
  },

  /**
   * Adding PrePenny to the home screen (step 4d, D546 to D551): the
   * suggestion on Home on the second day, before setup on an iPhone, and the
   * steps under More, in each phone's own button names.
   */
  homeScreen: {
    heading: 'Add to home screen',
    purpose: 'Open PrePenny like an app, even with no signal.',
    back: 'Back to More',
    /** Open from the home screen already. */
    usingApp: "PrePenny is on your home screen. You're using it from there now.",
    /** The browser's own install, where the phone offers one: one tap, then the phone's own confirm. */
    addNow: 'Add to home screen',
    addNowHint: 'Your phone then asks you to confirm.',
    added: 'PrePenny is on your home screen now. Open it from there.',
    notAdded: "PrePenny wasn't added. You can follow the steps below at any time.",
    /** Chrome's own words since Chrome 150, and before it (D548). */
    android: {
      heading: 'On an Android phone, in Chrome',
      steps: [
        'Open prepenny.co.uk/app in Chrome.',
        'Tap More, the three dots to the right of the address bar.',
        'Tap Install and create shortcut. On an older Chrome, it says Install app or Add to Home screen.',
        'Tap Install, then Install again.',
      ],
      notes: ['In another browser, such as Samsung Internet, look in its menu for Install.'],
    },
    /** Apple's own words, iOS 26 and later, and before (D548). */
    iphone: {
      heading: 'On an iPhone, in Safari',
      steps: [
        'Open prepenny.co.uk/app in Safari.',
        'Tap the three dots beside the address, then Share. If Share, the square with an arrow pointing up, is on the screen already, tap that instead.',
        "Scroll down and tap Add to Home Screen. If it isn't in the list, tap Edit Actions at the bottom, then Add to Home Screen.",
        "Make sure Open as Web App is on, then tap Add. On an older iPhone there's no Open as Web App: just tap Add.",
      ],
      notes: [
        'In Chrome on an iPhone, tap Share on the right of the address bar, then Add to Home Screen, then Add.',
        'On an iPhone, PrePenny on your Home Screen keeps its own copy of everything, separate from the browser you added it from. Sign in there, and your plan comes with you.',
      ],
      signUpFirst:
        'Your plan is only in Safari on this phone for now. Sign up first, so it comes with you to the Home Screen.',
      /** In Chrome or another browser on an iPhone (D554). */
      signUpFirstHere:
        'Your plan is only in this browser on this phone for now. Sign up first, so it comes with you to the Home Screen.',
      signUp: 'Sign up or sign in',
    },
    /** On Home, once, on the second day (D546). */
    suggest: {
      title: 'Add PrePenny to your home screen.',
      line: 'It then opens like an app, straight from your home screen, and works with no signal.',
      showMeHow: 'Show me how',
      notNow: 'Not now',
      /** In the suggestion's place once it's answered. */
      inMore: 'The steps are in More, under Home screen, whenever you want them.',
    },
    /** On an iPhone in Safari, before setup starts (D546, D549). */
    before: {
      title: 'Add PrePenny to your Home Screen first',
      intro:
        'On an iPhone, a plan made here in Safari stays in Safari. PrePenny on your Home Screen starts empty, unless you sign in.',
      showMeHow: 'Show me how',
      makeHere: 'Make my plan here in Safari',
    },
    /** The row on More (D548). */
    more: {
      heading: 'Home screen',
      link: 'Add to home screen',
      line: 'Open PrePenny like an app',
      lineAdded: "PrePenny is on this phone's home screen",
    },
  },

  /**
   * Reminders (step 4e, brief 4.11, D560 to D565): the screen under More,
   * and the words of each notification, worked out on the server when it's
   * due (lib/reminders.ts).
   */
  /**
   * Subscriptions (step 5b, brief 4.17, D760 to D772): the free trial, Solo
   * and Couple, paying on Stripe's own pages, the day of the month, and
   * cancelling in two taps. Prices always say what they are in weeks too,
   * and carry no VAT words while PrePenny isn't VAT-registered (D25, D753).
   */
  billing: {
    /** "1st", "2nd", "3rd", "4th", "21st", "22nd". */
    nth: (day: number) => {
      const last = day % 10;
      const teen = day % 100 >= 11 && day % 100 <= 13;
      const end = teen ? 'th' : last === 1 ? 'st' : last === 2 ? 'nd' : last === 3 ? 'rd' : 'th';
      return `${day}${end}`;
    },
    kinds: { solo: 'Solo', couple: 'Couple', founders: 'Founders' },
    /** "£2.99 a month, about 69p a week" (brief 4.17). */
    price: (money: string, every: 'month' | 'year', weekly: string) =>
      `${money} a ${every}, about ${weekly} a week`,
    /** A week's share under £1: "69p". */
    pence: (pence: number) => `${pence}p`,

    /** The card on More. */
    more: {
      heading: 'Subscription',
      link: 'Subscription',
      trialDays: (days: number) =>
        days <= 0
          ? 'Free trial: ends today'
          : `Free trial: ${days} ${days === 1 ? 'day' : 'days'} left`,
      trialEnded: 'Free trial ended',
      phoneTrialDays: (days: number) =>
        days <= 0
          ? 'Free trial on this phone: ends today'
          : `Free trial on this phone: ${days} ${days === 1 ? 'day' : 'days'} left`,
      own: (kind: string, money: string, every: 'month' | 'year') => `${kind}, ${money} a ${every}`,
      ends: (kind: string, date: string) => `${kind} ends on ${date}`,
      partner: (name: string) => `Covered by ${name}'s Couple subscription`,
      covered: (date: string) => `Covered until ${date}`,
      ended: 'Subscription ended',
      paymentFailed: "Last payment didn't go through",
      /** A place through an employer or housing association (step 5d, D880). */
      place: (organisation: string) => `Your place through ${organisation}`,
      placeEnds: (date: string) => `Your place ends on ${date}`,
      placeEnded: 'Your place has ended',
      cancel: 'Cancel my subscription',
      /** Refer a friend (step 5c, D822). */
      refer: 'Refer a friend',
      referLine: 'You both get a free month',
    },

    /** The Subscription screen, under More. */
    heading: 'Subscription',
    purpose: 'What you pay for PrePenny, and when.',
    back: 'Back to More',
    yours: 'Your subscription',
    trialLeft: (days: number, date: string) =>
      days <= 0
        ? `Your free trial ends today, ${date}.`
        : `Free trial: ${days} ${days === 1 ? 'day' : 'days'} left, until ${date}.`,
    trialLine: 'Everything works until then. No card needed.',
    phoneTrialLeft: (days: number, date: string) =>
      days <= 0
        ? `Your free trial on this phone ends today, ${date}.`
        : `Free trial on this phone: ${days} ${days === 1 ? 'day' : 'days'} left, until ${date}.`,
    trialEnded: (date: string) => `Your free trial ended on ${date}.`,
    trialEndedNoDate: 'Your free trial has ended.',
    phoneTrialEnded: 'Your free trial on this phone has ended.',
    subscriptionEnded: 'Your subscription has ended.',
    stillWorks:
      'Nothing has been deleted. You can still see your plan, update your balance, tick payments and see warnings.',
    toChange: 'To add or change payments, share your plan or use What if, subscribe.',
    ownLine: (kind: string, price: string) => `${kind}, ${price}.`,
    coversYouAnd: (name: string) => `It covers you and ${name}.`,
    coversTwo: 'It covers you and the person you share your plan with.',
    next: (money: string, date: string) => `Next payment: ${money} on ${date}.`,
    nextWithExtra: (money: string, date: string, price: string, extra: string) =>
      `Next payment: ${money} on ${date}: ${price}, and ${extra} for the days to your new payment day.`,
    firstFree: (date: string) => `No payment until ${date}, when your free trial has ended.`,
    firstFreePlace: (date: string) => `No payment until ${date}, when your place has ended.`,
    paidOn: (nth: string) => `Paid on the ${nth} of each month.`,
    paidYearly: 'Paid once a year.',
    endsOn: (kind: string, date: string) => `${kind} ends on ${date}. You won't pay again.`,
    untilThen: 'Until then, everything works.',
    keep: 'Keep my subscription',
    kept: (kind: string) => `${kind} carries on. Nothing else has changed.`,
    cancelled: (kind: string, date: string) => `Cancelled. ${kind} ends on ${date}.`,
    cancelledNow: (kind: string) => `Cancelled. ${kind} has stopped.`,
    paymentFailed:
      "Your last payment didn't go through. Stripe will try again. Update your card to keep your subscription.",
    updateCard: 'Update your card',
    partner: (name: string) => `${name}'s Couple subscription covers you.`,
    partnerEnds: (date: string) => `It ends on ${date}.`,
    grace: (date: string) => `A Couple subscription covers you until ${date}.`,
    graceAfter: 'After that, subscribe to keep adding and changing payments.',
    payingTwice: (name: string) =>
      `${name}'s Couple subscription covers you too, so you don't need your own. You can cancel yours.`,
    soloInShared: (name: string, price: string) =>
      `Your Solo covers you only. Couple covers you and ${name} for ${price}.`,
    changeInStripe: 'Change to Couple',
    changeDay: 'Change the day you pay',
    portal: 'Update your card or see receipts',
    subscribe: 'Subscribe',
    neverSeesCard: "Payments are on Stripe's own page. PrePenny never sees your card.",
    signInFirst: 'To subscribe, sign up or sign in first. Your plan comes with you.',
    signIn: 'Sign up or sign in',
    notSetUp: "Subscribing isn't switched on yet.",
    onExample: 'This is the example plan. Go back to your own plan to subscribe.',
    waiting: 'Waiting for Stripe to say your payment went through.',
    welcome: (kind: string) => `You've subscribed to ${kind}.`,
    notPaid: "You didn't subscribe. Nothing was paid.",
    stillWaiting:
      "Stripe hasn't said yet. If you paid, it will show here soon. Nothing is paid twice.",
    loading: 'Finding your subscription.',

    /**
     * A place through an employer or housing association, on the Subscription
     * screen (step 5d, D880): only ever on the person's own phone.
     */
    place: {
      covers: (organisation: string) =>
        `You have a place through ${organisation}. Everything works, and you pay nothing.`,
      until: (organisation: string, date: string) =>
        `It's paid for until ${date}. It carries on after that if ${organisation} renews it.`,
      ends: (date: string) =>
        `It ends on ${date}. Nothing in your plan is deleted, and you can subscribe if you want to carry on.`,
      /** With their own subscription, or a partner's Couple, as well. */
      too: (organisation: string) => `You have a place through ${organisation} too.`,
      tooUntil: (organisation: string, date: string) =>
        `You have a place through ${organisation} too, until ${date}.`,
      payingToo:
        "So you don't need to pay for your own. If you cancel it, you keep it until the end of what you've paid for.",
      coupleToo: (partner: string) =>
        `Your place covers you only. Your Couple subscription covers ${partner} too.`,
      coveredToo: (partner: string) =>
        `${partner}'s Couple subscription covers you already, so you could give your place back for someone else to use.`,
      onlyYou: (partner: string, price: string) =>
        `Your place covers you only. Couple covers you and ${partner} for ${price}.`,
      sees: (organisation: string) =>
        `${organisation} only sees how many places are in use, never who has one.`,
      ended: (organisation: string, date: string) =>
        `Your place through ${organisation} ended on ${date}.`,
      giveBack: 'Give my place back',
      giveBackTitle: 'Give your place back?',
      giveBackIntro: (organisation: string) =>
        `Someone else can use it then. ${organisation} isn't told who gave it back. Nothing in your plan is deleted.`,
      giveBackTrial: (date: string) => `Your free trial carries on until ${date}.`,
      giveBackThen:
        "After that, you'll need to subscribe to change your plan, or use the link again while a place is free.",
      giveBackYes: 'Yes, give it back',
      giveBackNo: 'Keep my place',
      givenBack: "You've given your place back.",
    },

    /** Founders' places and free months on the Subscription screen (step 5c, D818 to D824). */
    foundersLine:
      "You have one of the 500 founders' places. You keep this price while you stay subscribed.",
    fromAFriend:
      'A friend referred you. Once your first payment goes through, you both get a free month.',
    monthsWaiting: (count: number) =>
      count === 1
        ? 'You have a free month waiting. It starts when you subscribe.'
        : `You have ${count} free months waiting. They start when you subscribe.`,
    /** A free month given in the last 31 days: who gave it, then what it did. */
    givenWho: {
      friend: 'A friend referred you, so you have a free month',
      referrer: "A friend's first payment went through, so you have a free month",
      support: 'PrePenny has given you a free month',
    },
    givenMoved: (who: string, date: string) => `${who}. Your next payment is now on ${date}.`,
    givenMovedCouple: (who: string, date: string) =>
      `${who}. The next payment for Couple is now on ${date}.`,
    givenLetGo: (who: string) => `${who}. The payment that didn't go through won't be taken.`,
    givenAccess: (who: string, date: string) => `${who}. Everything works until ${date}.`,
    givenWaiting: (who: string) => `${who}. It's being added to your subscription.`,
    friendLimit:
      "A friend subscribed, but you've had 12 free months from friends this year, the most there can be.",

    /** "Can't afford it this month" (brief 4.17, D821): one tap, no questions. */
    afford: {
      button: "Can't afford it this month",
      move: (money: string, from: string, to: string) =>
        `If you can't afford it this month, your ${money} on ${from} can move to ${to}. Nothing extra to pay, and no questions.`,
      letGo: (money: string) =>
        `If you can't afford it this month, the ${money} that didn't go through can be let go. Nothing extra to pay, and no questions.`,
      left: (left: number, inAll: number) =>
        left >= inAll
          ? `You can do this ${inAll} times a year.`
          : `You can do this ${inAll} times a year. ${left} left.`,
      usedUp: (date: string) =>
        `You've used "Can't afford it this month" 3 times this year. It's there again from ${date}.`,
      askUs: 'If you need more time, write to us. We can help.',
      writeToUs: 'Write to us',
      working: 'Moving your payment',
      moved: (money: string, date: string) => `Done. Your next payment is ${money} on ${date}.`,
      letGone: (date: string) =>
        `Done. That payment won't be taken. Your next payment is on ${date}.`,
    },

    /** Subscribing: the sheet. */
    sheet: {
      title: 'Subscribe',
      intro: "Choose what suits you. You pay on Stripe's own page.",
      who: "Who's it for?",
      solo: 'Solo: just me',
      /** Solo at the founders' price, while places are left (D818). */
      founders: "Solo at the founders' price: just me",
      foundersHint: (left: number, inAll: number) =>
        `${left} of ${inAll} founders' places left. You keep this price while you stay subscribed.`,
      couple: 'Couple: two of us, one plan',
      coupleHint: 'One payment for a shared plan.',
      often: 'How often do you want to pay?',
      month: (price: string) => `Every month: ${price}`,
      year: (price: string) => `Every year: ${price}`,
      monthPrice: (money: string, weekly: string) => `${money}, about ${weekly} a week`,
      day: 'Which day of the month?',
      dayHint: "Choose a day just after you're paid.",
      dayOption: (nth: string) => `The ${nth}`,
      freeUntil: (date: string, money: string, nth: string) =>
        `No payment until ${date}. Then ${money} on the ${nth} of each month.`,
      freeUntilYear: (date: string, money: string) =>
        `No payment until ${date}. Then ${money} on that day each year.`,
      today: (money: string, nth: string) => `${money} today, then on the ${nth} of each month.`,
      todayYear: (money: string) => `${money} today, then on the same day each year.`,
      partNow: (date: string, money: string, nth: string) =>
        `Today, a part payment for the days until ${date}. Stripe shows it before you pay. Then ${money} on the ${nth} of each month.`,
      partNowYear: (date: string, money: string) =>
        `Today, a part payment for the days until ${date}. Stripe shows it before you pay. Then ${money} on that day each year.`,
      go: 'Continue to Stripe',
      going: 'Opening Stripe',
      stripeLine: 'Stripe is a payment company. PrePenny never sees your card.',
    },

    /** Cancelling: the second tap (brief 4.17, 8.7 test 8). */
    cancel: {
      title: 'Cancel your subscription?',
      intro: (kind: string, date: string) =>
        `${kind} stops on ${date}, and you won't pay again. Until then, everything works.`,
      /** After a payment that didn't go through: it stops now, and Stripe stops trying. */
      introNow: (kind: string) =>
        `${kind} stops now. Stripe stops trying to take the payment that didn't go through, and you won't pay again.`,
      nothingDeleted:
        'Nothing in your plan is deleted. After that, you can still see your plan, update your balance and tick payments.',
      /** A founder cancelling loses the price for good (brief 4.17, D819). */
      founders: (price: string) =>
        `You'll lose the founders' price. If you subscribe again, it's ${price}.`,
      yes: 'Yes, cancel it',
      no: 'Keep my subscription',
    },

    /** Changing the day of the month (D764). */
    day: {
      title: 'Change the day you pay',
      intro: "Choose a day just after you're paid.",
      moves: (from: string, to: string) => `Your next payment moves from ${from} to ${to}.`,
      movesFirst: (from: string, to: string) => `Your first payment moves from ${from} to ${to}.`,
      extra: (money: string, price: string, extra: string, days: number) =>
        `That payment is ${money}: ${price}, and ${extra} for the ${days} ${days === 1 ? 'day' : 'days'} in between.`,
      /** Changed a second time before paying: the days added before are in it too (D764). */
      extraAll: (money: string, price: string, extra: string) =>
        `That payment is ${money}: ${price}, and ${extra} for all the days in between.`,
      afterThat: (money: string, nth: string) => `Then ${money} on the ${nth} of each month.`,
      afterThatYear: (money: string) => `Then ${money} on that day each year.`,
      same: (nth: string) => `You already pay on the ${nth}.`,
      working: 'Working out what changes.',
      save: 'Save',
      saved: (nth: string) => `You'll pay on the ${nth} from now on.`,
    },

    /** Why a request to Stripe didn't work. */
    problems: {
      offline: "You're offline. Try again when you have a signal.",
      'not-set-up': "Subscribing isn't switched on yet.",
      already: 'You already have a subscription.',
      'no-subscription': "You don't have a subscription to change.",
      'no-customer': "There's nothing in Stripe for you yet. Subscribe first.",
      cancelled: 'Your subscription is cancelled, so there are no more payments to move.',
      'payment-failed': "Update your card first: your last payment didn't go through.",
      'update-needed': 'PrePenny is updating. Try again in a moment.',
      'founders-full': "The founders' places have all gone. Choose Solo instead.",
      'founders-gone': "The founders' price is for a first subscription only. Choose Solo instead.",
      'afford-used-up': 'You\'ve used "Can\'t afford it this month" 3 times this year.',
      'afford-not-now': '"Can\'t afford it this month" is there in the month before a payment.',
      'not-allowed': 'Sign in again, then try again.',
      other:
        "Stripe can't be reached right now. Nothing was paid or changed. Try again in a few minutes.",
    },

    /** Asked to subscribe, when a change needs a subscription (brief 4.17, 8.7 test 7). */
    ask: {
      titles: {
        change: 'Subscribe to change your plan',
        share: 'Subscribe to share your plan',
        'what-if': 'Subscribe to use What if',
        import: 'Subscribe to import a backup',
      },
      from: (price: string) => `Subscribe from ${price}.`,
      noPrice: 'Subscribe to carry on planning.',
      signUpFrom: (price: string) => `Sign up, then subscribe from ${price}.`,
      signUp: 'Sign up, then subscribe.',
      see: 'See how to subscribe',
      notNow: 'Not now',
    },

    /** On Home, under the lowest point, once the trial has ended. */
    home: {
      ended: 'Your free trial has ended.',
      subscriptionEnded: 'Your subscription has ended.',
      placeEnded: (organisation: string) => `Your place through ${organisation} has ended.`,
      line: 'You can still update your balance and tick payments. To change your plan, subscribe.',
      see: 'See how to subscribe',
    },

    /** In What if, and in a payment's sheet, once the trial has ended. */
    whatIfNeeds: 'What if needs a subscription.',
    changeNeeds: 'Changing payments needs a subscription. You can still mark it as paid.',
  },

  /**
   * For organisations (step 5d, brief 4.17, D875 to D902): the public page
   * where an employer or housing association chooses how many places to pay
   * for. Prices come from PrePenny's settings, never from here.
   */
  organisations: {
    heading: 'For organisations',
    purpose: 'Pay for PrePenny for the people who work for you, or who rent from you.',
    /** The link to this page, on the front page and the help centre. */
    link: 'For organisations',
    whatHeading: 'What PrePenny does',
    what: "It shows someone what will be left in their account after each payment coming up, and the lowest point before payday. They type in what their bank shows. PrePenny never connects to anyone's bank.",
    costHeading: 'What it costs',
    price: (month: string, year: string) =>
      `${month} a person a month, paid once a year: ${year} for each place.`,
    onePerson: 'One place is for one person.',
    placesLabel: 'How many places?',
    placesHint: (fewest: string, most: string) =>
      `From ${fewest} to ${most}. You can add more at any time.`,
    placesWrong: (fewest: string, most: string) =>
      `Type a number from ${fewest} to ${most}, for example 25.`,
    total: (places: string, money: string) => `${places} places: ${money} a year.`,
    go: 'Get these places',
    card: "You pay by card on Stripe's own page. Stripe is a payment company, and PrePenny never sees your card.",
    finding: 'Finding the price.',
    notSetUp: "Places aren't on sale yet.",
    couldNotLoad:
      "PrePenny couldn't reach its server, so the price can't be shown. Try again in a minute.",
    tryAgain: 'Try again',
    getHeading: 'What each person gets',
    get: [
      'Everything in PrePenny until the end of your year. They pay nothing.',
      'Their own sign-in and their own plan. It stays theirs when they leave you, or when your places end.',
    ],
    seeHeading: 'What you see, and what you never see',
    see: 'You see how many places are in use, such as 7\u00a0of\u00a010, counted once a day.',
    /** The number is PrePenny's setting (D891), so it comes with the price. */
    seeFewer: (from: string) =>
      `While fewer than ${from} are in use, you see only that it's fewer than ${from}. That helps protect the first people who join.`,
    /** Until the price has come, or when it can't. */
    seeFew:
      'While only a few are in use, you see that, and not the number. That helps protect the first people who join.',
    shareWithAll:
      'Once you see the number, it could still point to someone who was the only one given the link. So share it with everyone at once.',
    never:
      'You never see who has a place, their email address, when they use PrePenny, or anything about their money. We tell them so before they join.',
    howHeading: 'How it works',
    how: [
      'Choose how many places, and pay for a year by card.',
      'Share one link with everyone. Anyone who wants a place opens it and joins by themselves.',
      'Open your places at any time to find your link again, or to add or remove places.',
    ],
    yearHeading: 'Each year',
    year: [
      'Your places renew once a year, on the same date. We email you about a month before.',
      'Add places at any time. You pay only for what is left of your year.',
      'Remove places, or stop, at any time. That starts from your next renewal, and nothing is paid back for the year you have paid for.',
      "When places end, nothing in anyone's plan is deleted. Each person is asked to subscribe if they want to carry on.",
    ],
    alreadyHeading: 'Already have places?',
    open: 'Open your places',
  },

  /**
   * An organisation's own page (step 5d, D876 to D883): its places, its link
   * and its payments. It never says who has a place.
   */
  places: {
    heading: 'Your places',
    purpose: 'For the organisation that pays: your link, how many places are in use, and payments.',
    signInHeading: 'Sign in for your organisation',
    signInPurpose:
      "This sign-in is only for your organisation's places. It has nothing to do with anyone's plan. Closing this tab signs you out.",
    chose: (places: string, money: string) =>
      `You chose ${places} places, ${money} a year. Sign in first, then pay.`,
    emailLabel: "Your organisation's email address",
    emailHint:
      "We'll email a 6-digit code to it. Use one your organisation keeps, such as office@example.com. Your invoices go there too.",
    emailMissing: 'Type an email address, for example office@example.com.',
    codeHint:
      "It's in an email from PrePenny. If it isn't there, look in your junk or spam folder. The link in it works too.",
    linkPurpose: 'You opened the sign-in link from your email. Tap the button to sign in here.',
    aboutPlaces: 'What places are, and what they cost',
    tooManyEmails: 'Too many codes have been sent in the last hour. Try again in an hour.',
    tooManyTries: 'Too many tries from here. Wait 5 minutes, then try again.',
    loading: 'Finding your places.',

    /** An address that already has a plan of its own (D877). */
    usesPrepenny: {
      heading: 'This email address has a plan',
      line: "This email address is used for someone's own plan in PrePenny. Your organisation needs a sign-in of its own, kept apart from anyone's plan.",
      other: 'Use a different email address',
    },

    /** Before anything else: the name people see. */
    name: {
      heading: 'Name your organisation',
      label: "Your organisation's name",
      hint: 'People see it when they open your link, for example Harbour Housing.',
      missing: "Type your organisation's name, up to 80 letters.",
      save: 'Save',
      saving: 'Saving.',
    },

    /** Getting places, the first time or after they've ended. */
    get: {
      heading: 'Get places',
      total: (places: string, money: string) =>
        `${places} places: ${money} today, then once a year on the same date until you stop.`,
      go: 'Continue to Stripe',
      going: 'Opening Stripe',
    },

    /** Back from Stripe's page. */
    back: {
      waiting: 'Waiting for Stripe to say your payment went through.',
      paid: (places: string) => `Paid. You have ${places} places. Share your link below.`,
      notPaid: 'Nothing was paid.',
      stillWaiting:
        "Stripe hasn't said yet. If you paid, your places will show here soon. Nothing is paid twice.",
    },

    use: {
      heading: 'Places in use',
      inUse: (used: string, places: string) => `${used} of ${places} places in use`,
      /** Until then, the database doesn't say how many (D891). */
      fewer: (from: string, places: string) => `Fewer than ${from} of ${places} places in use`,
      counted: (date: string) => `Counted once a day, at 6am. Last counted on ${date}.`,
      never: (from: string) =>
        `PrePenny never tells you who has a place, when they joined or when they use it. That's why the number changes once a day, and why you see it only once ${from} or more are in use.`,
    },

    link: {
      heading: 'Your link',
      line: "Anyone who opens this link can take a place, until they're all in use.",
      tip: 'Share it with everyone at once, such as in an email to all staff, so nobody has to ask you for it.',
      label: 'The link to share',
      copy: 'Copy link',
      copied: 'Link copied.',
      copyFailed: "Couldn't copy it. Press and hold the link to copy it.",
      replace: 'Replace the link',
      replaceTitle: 'Replace your link?',
      replaceIntro:
        'The old link stops working straight away. Everyone who has joined keeps their place. Share the new link with anyone still to join.',
      replaceYes: 'Yes, replace it',
      replaceNo: 'Keep this link',
      replaced: 'Done. This is your new link, and the old one has stopped working.',
    },

    change: {
      heading: 'Add or remove places',
      label: 'How many places do you want?',
      hint: (places: string) => `You have ${places} places now.`,
      hintNext: (places: string, next: string, date: string) =>
        `You have ${places} places now, and ${next} from ${date}.`,
      /** More places, paid for the days left in the year (D881). */
      more: (add: string, one: boolean, money: string, days: number, of: number) =>
        `${add} more ${one ? 'place' : 'places'}: ${money} today, for the ${days} ${days === 1 ? 'day' : 'days'} left of your ${of}-day year.`,
      moreFree: (add: string, one: boolean) =>
        `${add} more ${one ? 'place' : 'places'}, with nothing to pay today: ${one ? 'its' : 'their'} share of this year is under 30p.`,
      moreAfter: (date: string, places: string, money: string) =>
        `From ${date}, ${places} places are ${money} a year.`,
      moreEnds: (date: string) => `They end on ${date}, with the rest of your places.`,
      /** Fewer places, from the next renewal (D882). */
      fewer: (places: string, date: string) => `You keep all ${places} places until ${date}.`,
      fewerAfter: (date: string, places: string, money: string) =>
        `From ${date}, you have ${places} places, for ${money} a year. Nothing is paid back for this year.`,
      fewerPeople: (used: string, places: string, date: string) =>
        `${used} places were in use when we last counted. The ${places} people who joined first keep theirs. The other places end on ${date}, and we email those people a few days before.`,
      keep: (places: string) => `You keep your ${places} places next year too.`,
      same: (places: string) =>
        `You have ${places} places already. Type a different number to change it.`,
      sameNext: (places: string, date: string) =>
        `You already have ${places} places from ${date}. Type a different number to change it.`,
      go: 'Change places',
      moreGo: 'Continue to Stripe',
      freeGo: 'Add them now',
      fewerGo: (places: string) => `Change to ${places} places`,
      keepGo: (places: string) => `Keep ${places} places`,
      saidMore: (places: string) => `Done. You now have ${places} places.`,
      saidFewer: (date: string, places: string) => `Done. From ${date}, you have ${places} places.`,
      saidKeep: (places: string) => `Done. You keep your ${places} places.`,
      stopped: (date: string) =>
        `Your places end on ${date}, so there are none to remove. To have fewer next year, keep renewing first.`,
      failed: 'You can add or remove places once your payment has gone through.',
      renewing: 'Your places renew within the hour. You can add or remove some after that.',
    },

    pay: {
      heading: 'Payments',
      renews: (money: string, date: string, places: string) =>
        `Next payment: ${money} on ${date}, for ${places} places for another year.`,
      email: 'We email you about a month before, so you can change it or stop.',
      ends: (date: string) => `Your places end on ${date}. Nothing more is taken.`,
      failed: (money: string) =>
        `Stripe couldn't take ${money} for this year. It will try again over the next few days. Update your card to keep your places.`,
      failedPeople: 'Everyone who has joined keeps their place while Stripe is still trying.',
      updateCard: 'Update your card',
      portal: 'Update your card or see invoices',
      stop: 'Stop renewing',
      stopTitle: 'Stop renewing your places?',
      stopIntro: (date: string) =>
        `Your places end on ${date}, and nothing more is taken. Until then, everyone keeps their place.`,
      stopThen:
        "When they end, each person is asked to subscribe if they want to carry on. Nothing in anyone's plan is deleted.",
      stopYes: 'Yes, stop renewing',
      stopNo: 'Keep renewing',
      stopped: (date: string) => `Done. Your places end on ${date}.`,
      /** After a payment that didn't go through: they end at once. */
      endNow: 'End your places now',
      endNowTitle: 'End your places now?',
      endNowIntro:
        "Everyone's place ends straight away, and Stripe stops trying to take the payment that didn't go through.",
      endNowYes: 'Yes, end them now',
      endNowNo: 'Keep my places',
      endedNow: 'Done. Your places have ended.',
      keep: 'Keep renewing',
      kept: (date: string) => `Done. Your places renew on ${date}.`,
      card: "Payments are on Stripe's own page. PrePenny never sees your card.",
    },

    ended: {
      heading: 'Your places have ended',
      line: (date: string) => `They ended on ${date}. Your link has stopped working.`,
      people:
        "Each person who had one was asked to subscribe if they want to carry on. Nothing in anyone's plan was deleted.",
      again: 'If you get places again, the same link starts working again.',
    },

    about: {
      heading: 'Your organisation',
      change: 'Change the name',
      changeTitle: 'Change the name',
      changeIntro: 'People see this name when they open your link.',
      invoices:
        'To change the name on your invoices, go to Update your card or see invoices instead.',
      changed: 'Name changed.',
      signOut: 'Sign out',
      signingOut: 'Signing out.',
      deleteLater: 'You can delete this sign-in once your places have ended.',
      delete: 'Delete this sign-in',
      deleteTitle: 'Delete this sign-in?',
      deleteIntro:
        "Your organisation's name, email address and link are deleted from PrePenny. This can't be undone.",
      deleteYes: 'Yes, delete it',
      deleteNo: 'Keep it',
      deleted: 'Deleted. PrePenny keeps nothing about your organisation.',
    },

    problems: {
      offline: "You're offline. Connect to the internet, then try again.",
      'not-set-up': "Places aren't on sale yet.",
      'not-allowed': 'Sign in again, then try again.',
      'update-needed': 'PrePenny is updating. Load this page again in a moment.',
      already: 'Your organisation has places already. Load this page again to see them.',
      'no-places': "Your organisation doesn't have any places to change.",
      'no-customer': "There's nothing in Stripe for your organisation yet. Get places first.",
      'price-changed': 'The amount has changed since this page opened. Check it, then try again.',
      'page-open':
        'Your last payment is still going through at Stripe. Try again in a few minutes.',
      'payment-failed': "Update your card first: your last payment didn't go through.",
      'places-going': 'You have places now. You can delete this sign-in once they have ended.',
      stopped: 'Your places are set to end. Keep renewing first, then change them.',
      renewing: 'Your places renew within the hour. Try again after that.',
      other:
        "Stripe can't be reached right now. Nothing was paid or changed. Try again in a few minutes.",
      server: "PrePenny couldn't reach its server. Try again in a minute.",
    },
  },

  /** The page an organisation's link opens (step 5d, D878, D880). */
  place: {
    heading: 'Your place on PrePenny',
    purpose: 'Your employer or housing association has paid for people to use PrePenny.',
    loading: 'Looking at your link.',
    couldNotLoad: "PrePenny couldn't reach its server. Try again in a minute.",
    tryAgain: 'Try again',
    off: "Signing in isn't switched on here, so places can't be used.",
    noLink: "There's no link here. Open the link you were given again.",
    notFound:
      'This link has stopped working. It may have been replaced by a new one, or the places may have ended.',
    full: (organisation: string) =>
      `All the places ${organisation} has paid for are in use. Try this link again later, in case one comes free.`,
    fullTrial: 'You can still try PrePenny free for 30 days, with no card.',
    paidFor: (organisation: string) => `${organisation} has paid for places on PrePenny.`,
    free: (date: string) =>
      `One can be yours until ${date}, longer if they renew it. You get everything, pay nothing and need no card.`,
    /** When the organisation has stopped, or has fewer places from its next renewal. */
    freeEnds: (date: string) =>
      `One can be yours until ${date}. You get everything, pay nothing and need no card.`,
    /** While the date isn't known, as when a yearly payment is being tried again. */
    freeNoDate: 'One can be yours. You get everything, pay nothing and need no card.',
    what: "PrePenny shows what you'll have left after each payment coming up, so you know before you're short.",

    seesHeading: (organisation: string) => `What ${organisation} can see`,
    sees: "Only how many places are in use, such as 7\u00a0of\u00a010. We count once a day, so the number doesn't change the moment you join.",
    seesFewer: (from: string) =>
      `While fewer than ${from} are in use, they see only that it's fewer than ${from}.`,
    /** The ways a count can still point to someone, said plainly (D876, D891). */
    workOutHeading: 'What they could still work out',
    workOut: (from: string) => [
      `Once ${from} or more are in use, they see the number change from day to day. If they gave the link only to you, or know who the others are, that could tell them you joined.`,
      "The link says when every place is in use. If there's one for each of you, they'd know everyone has joined.",
      'If they take places too, with addresses of their own, they could count how many other people have one, but never see who.',
    ],
    neverHeading: 'What they never see',
    never: [
      'Your name, or who has a place',
      'Your email address',
      'Anything about your money or your plan',
      'When you use PrePenny',
    ],
    yours:
      'Your plan is yours. If you leave them, your place carries on until it ends, and your plan stays.',
    ownEmail: "Use your own email address, not one from work. It's how you'll get back in later.",
    signIn: 'Sign up or sign in',
    signInLine: 'Sign up or sign in first, then take your place.',
    use: 'Use my place',
    using: 'Getting your place.',
    notNow: 'Not now',

    /** Someone who already has PrePenny another way (D880). Said to them alone. */
    paysSolo:
      "You pay for Solo now, and you don't need both. Nothing is cancelled for you. Once you have your place, you can cancel Solo under More, Subscription, and keep it until the end of what you've paid for.",
    paysFounders:
      "You pay the founders' price now, and you don't need both. If you cancel it, you lose the founders' price for good. If you'd rather keep it, leave this place for someone else.",
    paysCouple:
      'You pay for Couple now. This place covers you only, so if you cancel Couple, your partner loses theirs.',
    covered:
      "Your partner's Couple subscription covers you already, so you don't need this place now. If you take it, your partner isn't told.",
    another: (organisation: string) =>
      `You have a place through ${organisation} already, and you can have one at a time.`,
    swap: (organisation: string) => `Use this place, and give back ${organisation}'s`,
    mine: (organisation: string) => `You have your place through ${organisation}.`,
    mineUntil: (date: string) => `Everything works until ${date}, and longer if they renew it.`,
    mineEnds: (date: string) => `Everything works until ${date}.`,
    minePays: 'You still pay for your own subscription too. You can cancel it under Subscription.',
    openSubscription: 'Open Subscription',
    openPlan: 'Open PrePenny',
    organisationAccount:
      "You're signed in with an organisation's sign-in. To take a place, sign out and use your own email address.",
  },

  /** Refer a friend, under More (step 5c, brief 4.17, D822, D823). */
  refer: {
    heading: 'Refer a friend',
    purpose: 'Share PrePenny with a friend, and you both get a free month.',
    back: 'Back to More',
    signIn: 'To refer a friend, sign up or sign in first.',
    signInLink: 'Sign up or sign in',
    yours: 'Your link',
    loading: 'Getting your link.',
    tryAgain: 'Try again',
    code: (code: string) => `Your code: ${code}`,
    copy: 'Copy link',
    copied: 'Link copied.',
    copyFailed: "Couldn't copy it. Press and hold the link to copy it.",
    share: 'Share link',
    shareText: 'With my link, we both get a free month of PrePenny.',
    how: 'How it works',
    howLines: [
      'Your friend signs up with your link and gets the free trial as usual.',
      'Once their first payment goes through, you both get a free month.',
      'Up to 12 free months a year from friends.',
    ],
    friendsWaiting: (count: number) =>
      count === 1
        ? '1 friend is waiting for their first payment.'
        : `${count} friends are waiting for their first payment.`,
    used: (count: number, inAll: number) =>
      `Free months from friends this year: ${count} of ${inAll}.`,
    friendHeading: "A friend's code",
    friendLabel: "Your friend's code",
    friendHint: '8 letters and numbers, for example 7K3QX9PA.',
    friendUse: 'Use this code',
    friendSaved:
      'Saved. Once your first payment goes through, you and your friend both get a free month.',
    fromAFriend: {
      waiting:
        'A friend referred you. Once your first payment goes through, you both get a free month.',
      given: 'A friend referred you, and you both got a free month.',
      refused: "A friend referred you, but it couldn't give free months this time.",
    },
    problems: {
      empty: "Type your friend's code, for example 7K3QX9PA.",
      'friend-code-unknown': "That code isn't anyone's. Check it and try again.",
      'friend-code-own': "That's your own code. Send it to a friend instead.",
      'friend-code-already': "You've already used a friend's code.",
      'friend-code-too-late': "A friend's code is for someone who hasn't subscribed before.",
      offline: "You're offline. Try again when you have a signal.",
      other: "That didn't work. Try again in a few minutes.",
    },
  },

  reminders: {
    heading: 'Reminders',
    purpose: 'Notifications on this phone, so you know before it happens.',
    back: 'Back to More',
    /** The row on More. */
    more: {
      heading: 'Reminders',
      link: 'Reminders',
      line: 'Payday, money going out, and short days',
    },
    /** Each reminder, with what it does and when. Every one is off until it's turned on (D560). */
    choose: 'Which reminders do you want?',
    payday: 'Payday',
    paydayLine: 'At 9am on payday: "Payday: update your balance."',
    evening: 'The evening before money goes out',
    eveningLine:
      'At 7pm, naming the biggest payment, with what you\'ll have left until payday: "Rent goes out tomorrow. You\'ll have £4.53 left until Friday."',
    shortfall: "When you'd be short",
    shortfallLine:
      'When a shortfall first appears, and again at 9am the day before, one a day at most: "You\'ll be £40.00 short on Sun 1 Nov."',
    weekly: 'Weekly summary',
    weeklyLine:
      'On Sundays at 6pm: "This week: 5 payments going out, £1,336.07 in all. Lowest point ahead: £4.53 on Sun 1 Nov."',
    /** Before a card's statement day (step 4m, question 18, D674). */
    card: "Before a card's statement",
    cardLine:
      'At 9am, 3 days before the statement day of each credit card that has one: "Credit card statement on Sun 15 Nov. £420.99 of £1,200.00 used."',
    /**
     * In a shared plan (step 4f, brief 4.14, D575): the partner's changes,
     * off until it's turned on, and shortfalls in shared accounts with the
     * shortfall reminder. `who` is "Tom" or "your partner", `Who` the same
     * at the start of a sentence.
     */
    purposeShared: (who: string) =>
      `Notifications on this phone, so you know before it happens, and when ${who} changes something you both see.`,
    partner: (who: string) => `When ${who} changes something`,
    // "\u2060" keeps the minus sign with its amount, and "\u00a0" a date's parts together, at any width (D168).
    partnerLine: (who: string, Who: string) =>
      `A few minutes after ${who} changes something you both see, with changes made close together as one: "${Who} added Car MOT, −\u2060£54.85 on Fri\u00a013\u00a0Nov." or "${Who} made 3 changes, including Car MOT, −\u2060£54.85." Never about your own changes, or anything only one of you sees.`,
    shortfallLineShared: (who: string) =>
      `When a shortfall first appears, in your own accounts or the ones you share with ${who}, and again at 9am the day before, one a day at most: "Joint account will be £30.00 short on Sun 1 Nov." A shared account's warning goes to each of you who has this on.`,
    hideAmounts: 'Hide amounts in notifications',
    hideAmountsLine:
      'Notifications can show on a locked phone, where someone else could see them. With this on, they leave out every amount: "Rent goes out tomorrow."',
    quiet:
      'Nothing comes between 9pm and 8am: anything due then waits until 8am. Times are UK time, all year round.',
    /** Saving a choice. */
    saving: 'Saving.',
    saved: 'Saved.',
    /** This phone's own part: settings are the person's, notifications go to each phone they turn them on for. */
    thisPhone: 'This phone',
    phoneOn: 'This phone gets your reminders.',
    phoneOff: "This phone doesn't get your reminders yet.",
    getOnThisPhone: 'Get reminders on this phone',
    phoneAllOff: 'Turn on a reminder above, and this phone gets it.',
    /** What's needed first (D562). */
    signedOut:
      "Reminders need an account, so PrePenny's server can send them to your phone, even when PrePenny is closed.",
    signIn: 'Sign up or sign in',
    signInOff:
      "Reminders need an account, and signing in isn't switched on in this version of PrePenny.",
    iphone:
      'On an iPhone, reminders only work in PrePenny opened from your Home Screen. Add PrePenny to your Home Screen, open it from there, sign in, then turn reminders on there.',
    iphoneSteps: 'Show me how',
    cantHere:
      "This browser can't show notifications from PrePenny. Try PrePenny in Chrome, or added to your home screen.",
    blocked:
      "Notifications from PrePenny are blocked on this phone. To allow them, open your phone's Settings, find this browser or PrePenny, then Notifications, and allow them. Then come back here.",
    askedNo: "Your phone didn't allow notifications, so nothing was turned on.",
    offline: "You're offline. Reminders can be changed once you're back online.",
    server: "PrePenny couldn't reach its server, so nothing was changed. Try again in a moment.",
    tryAgain: 'Try again',
    loading: 'Looking at your reminders.',
    /** The words of each notification (D560, D561, D565). */
    notification: {
      title: 'PrePenny',
      payday: 'Payday: update your balance.',
      goesOut: (name: string) => `${name} goes out tomorrow.`,
      goOut: (name: string, more: number) => `${name} and ${more} more go out tomorrow.`,
      /** In the account the main pay comes into: Home's. */
      leftUntil: (amount: string, until: string) => `You'll have ${amount} left until ${until}.`,
      left: (amount: string) => `You'll have ${amount} left.`,
      /** In another account. */
      accountLeftUntil: (account: string, amount: string, until: string) =>
        `${account} will have ${amount} left until ${until}.`,
      accountLeft: (account: string, amount: string) => `${account} will have ${amount} left.`,
      short: (amount: string, date: string) => `You'll be ${amount} short on ${date}.`,
      shortHidden: (date: string) => `You'll be short on ${date}.`,
      accountShort: (account: string, amount: string, date: string) =>
        `${account} will be ${amount} short on ${date}.`,
      accountShortHidden: (account: string, date: string) => `${account} will be short on ${date}.`,
      week: (count: number, total: string) =>
        count === 0
          ? 'This week: nothing going out.'
          : `This week: ${count} ${count === 1 ? 'payment' : 'payments'} going out, ${total} in all.`,
      weekHidden: (count: number) =>
        count === 0
          ? 'This week: nothing going out.'
          : `This week: ${count} ${count === 1 ? 'payment' : 'payments'} going out.`,
      lowest: (amount: string, date: string) => `Lowest point ahead: ${amount} on ${date}.`,
      lowestHidden: (date: string) => `Lowest point ahead: ${date}.`,
      /**
       * A card's statement in 3 days (step 4m, D674): "Credit card statement
       * on Sun 15 Nov. £420.99 of £1,200.00 used." With amounts hidden, the
       * first sentence only. Numbers only, never advice.
       */
      cardStatement: (name: string, date: string) => `${name} statement on ${date}.`,
      cardUsed: (used: string, limit: string) => `${used} of ${limit} used.`,
      cardUsedNoLimit: (used: string) => `${used} used.`,
      /**
       * A partner's changes (step 4f, D579): one change is Activity's own
       * sentence, "Tom added Car MOT, −£54.85 on Fri 13 Nov."; changes made
       * close together come as one.
       */
      madeChanges: (who: string, count: number) => `${who} made ${count} changes.`,
      madeChangesIncluding: (who: string, count: number, thing: string) =>
        `${who} made ${count} changes, including ${thing}.`,
      /** "Car MOT, −£54.85". */
      thing: (name: string, money: string) => `${name}, ${money}`,
      /** More than one person, for when plans have more than two: "Tom and Sam". */
      people: (names: readonly string[]) =>
        names.length <= 1
          ? (names[0] ?? '')
          : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`,
    },
  },

  /**
   * The same thing changed on two phones, or a change the account couldn't
   * take (step 3d, D59, PLAN.md item 32). One at a time, oldest first.
   */
  clash: {
    title: 'Changed on two phones',
    purpose:
      "The same thing was changed on two phones. PrePenny keeps the newest change, and tells you when yours wasn't kept.",
    refusedTitle: "A change wasn't saved",
    refusedPurpose:
      "Your account couldn't take a change made on this phone, so it was taken off. Changes made after it are still sent.",
    /** Who made the other change. */
    otherPhone: 'Your other phone',
    partner: 'Your partner',
    /** "Tom's", "Your other phone's". */
    whose: (who: string) => `${who}'s`,
    /** What the other change did, with what it was about. */
    theirs: {
      amount: (name: string, on: string | null, amount: string) =>
        on === null ? `changed ${name} to ${amount}` : `changed ${name} on ${on} to ${amount}`,
      moved: (name: string, on: string | null, to: string) =>
        on === null ? `moved ${name} to ${to}` : `moved ${name} on ${on} to ${to}`,
      removed: (name: string, on: string | null) =>
        on === null ? `removed ${name}` : `removed ${name} on ${on}`,
      paid: (name: string, on: string | null) =>
        on === null ? `marked ${name} as paid` : `marked ${name} on ${on} as paid`,
      notPaid: (name: string, on: string | null) =>
        on === null ? `marked ${name} as not paid` : `marked ${name} on ${on} as not paid`,
      changed: (name: string, on: string | null) =>
        on === null ? `changed ${name}` : `changed ${name} on ${on}`,
    },
    /** What this person's change did. */
    ours: {
      amount: (amount: string) => `changed it to ${amount}`,
      moved: (to: string) => `moved it to ${to}`,
      removed: 'removed it',
      paid: 'marked it as paid',
      notPaid: 'marked it as not paid',
      changed: 'changed it',
    },
    /** "Tom changed Rent on Tue 1 Dec to £650 after you changed it to £640." */
    sentence: (who: string, theirs: string, ours: string, here: boolean) =>
      `${who} ${theirs} after you ${ours}${here ? ' on this phone' : ''}.`,
    kept: (whose: string) => `${whose} change is kept.`,
    cant: "Yours can't be made on the plan as it is now, so it wasn't saved.",
    /**
     * The other phone removed the payment: it can't be changed, whichever came
     * first (D365). The owner's words (step 4l, question 15): "Jess removed
     * Rent on Tue 1 Dec after you changed it to £640. Jess can bring it back
     * from Activity." On the person's own two phones: "Your other phone
     * removed Rent on Tue 1 Dec after this one changed it to £640. You can
     * bring it back from Activity." "before" when the removal came first.
     */
    cantRemoved: (who: string, what: string, ours: string, first: boolean, here: boolean) =>
      `${who} removed ${what} ${first ? 'before' : 'after'} ${here ? 'this one' : 'you'} ${ours}.`,
    /** Who can undo the removal from Activity: "Jess", or "You" on the person's own phones. */
    bringBack: (who: string) => `${who} can bring it back from Activity.`,
    you: 'You',
    /**
     * A change made on another of the person's devices, told on this one once
     * that device has signed out (step 3e, PLAN.md item 39): "Tom changed Rent
     * on Tue 1 Dec after you changed it on Chrome on an Android phone."
     */
    elsewhere: (who: string, what: string, device: string) =>
      `${who} changed ${what} after you changed it on ${device}.`,
    anotherDevice: 'another phone or computer',
    /** When a record has no name of its own. */
    unnamed: 'your plan',
    putBack: 'Put mine back',
    /** "Keep Tom's change", "Keep your other phone's change". */
    keepTheirs: (whose: string) => `Keep ${whose} change`,
    gotIt: 'Got it',
    putBackDone: 'Your change is back.',
    putBackFailed:
      "Your change can't be put back on the plan as it is now. Make it again if you still want it.",
    refused: (what: string) =>
      `Your change to ${what} wasn't saved in your account, so it has been taken off this phone.`,
    refusedOn: (name: string, on: string) => `${name} on ${on}`,
    /** Why, when the server's code says. */
    notAllowed: 'You can look at this plan but not change it.',
    makeAgain: 'Make it again if you still want it.',
  },

  /** "Your account" on More, and signing out (brief 4.13, step 3b). */
  account: {
    heading: 'Your account',
    checking: "Checking whether you're signed in.",
    signedOutLine: 'Sign up so your plan is yours. No password needed.',
    signUp: 'Sign up or sign in',
    signedInAs: (email: string) => `Signed in as ${email}`,
    /** Under "Signed in as" (step 3c): where the plan is kept. */
    savedInAccount: 'Your plan is saved in your account.',
    notSavedYet:
      "Your plan hasn't been saved in your account yet. It's on this phone, and will be sent when PrePenny can reach its server.",
    /** How many changes are waiting to be sent (step 3d). */
    unsent: (count: number) =>
      count === 1
        ? "1 change is waiting to be sent to your account. It's saved on this phone, and goes when there's a signal."
        : `${count} changes are waiting to be sent to your account. They're saved on this phone, and go when there's a signal.`,
    off: "Signing in isn't switched on yet. Your plan stays on this phone.",
    signOut: 'Sign out',
    signOutIntro:
      "Signing out removes your plan from this phone only. It's saved in your account, and comes back when you sign in again.",
    /** Before signing out, when something on this phone hasn't been sent yet (step 3c). */
    signOutUnsent: (count: number) =>
      count === 1
        ? "1 change hasn't been sent to your account yet. If you sign out now, it will be lost."
        : `${count} changes haven't been sent to your account yet. If you sign out now, they'll be lost.`,
    signOutNotSaved:
      "Your plan hasn't been saved in your account yet. If you sign out now, it will be lost.",
    /** `one` when it's one change, or the plan itself; otherwise there are several changes. */
    signOutWhenSent: (one: boolean) =>
      one ? 'Sign out once it has been sent' : 'Sign out once they have been sent',
    signOutWhenSentHint: (one: boolean) =>
      one
        ? "You stay signed in until then, and it's sent as soon as there's a signal."
        : "You stay signed in until then, and they're sent as soon as there's a signal.",
    signOutAnyway: (one: boolean) =>
      one ? 'Sign out now and lose it' : 'Sign out now and lose them',
    waitingToSend: "Sending to your account. You'll be signed out once everything has gone.",
    waitingForSignal:
      "Waiting for a signal to send to your account. You'll be signed out once everything has gone.",
    signOutConfirm: 'Sign out',
    staySignedIn: 'Stay signed in',
    signingOut: 'Signing out.',
    /** On the welcome, after signing out. */
    signedOut: "You're signed out. Nothing of yours is left on this phone.",
    /** When a sign-in ended by itself, as after "Sign out of all other devices" on another phone (step 3c, PLAN.md item 29). */
    signInEnded:
      "Your sign-in has ended, so your plan was removed from this phone. It's saved in your account: sign in to bring it back.",
    /** Signed out by another phone, with a change here not sent yet (D348, step 3e). */
    endedUnsent: (count: number) =>
      count === 1
        ? "Your sign-in has ended. 1 change on this phone hasn't been sent to your account yet: sign in again to send it."
        : `Your sign-in has ended. ${count} changes on this phone haven't been sent to your account yet: sign in again to send them.`,
    /** On the welcome. */
    haveAccount: 'Already have an account?',
    signIn: 'Sign in',
    signedInWelcome: (email: string) => `Signed in as ${email}.`,
  },

  /** Signing up and signing in (brief 4.13, D20, step 3b). */
  signIn: {
    /**
     * The page's title, which is both, as the page is (step 4o, D710): its
     * heading says which, "Sign in" or "Sign up".
     */
    pageTitle: 'Sign up or sign in',
    signInHeading: 'Sign in',
    signUpHeading: 'Sign up',
    signInPurpose: 'Sign in with your email address or Google. No password needed.',
    signUpPurpose:
      'Make an account with your email address or Google. No password needed. If you already have one, this signs you in.',
    planBecomesYours:
      'The plan you made on this phone becomes yours, and is saved in your account.',
    saving: 'Saving your plan in your account.',
    /** A plan on this phone and another in the account: which to keep (step 3c, D324). */
    chooseHeading: 'Choose which plan to keep',
    choosePurpose:
      'Your account already has a saved plan, and this phone has a plan of its own. You can keep one of them.',
    chooseLegend: 'Which plan do you want to keep?',
    savedPlan: (changed: string) => `Your saved plan, last changed ${changed}`,
    savedPlanHint: 'The one in your account, as you last left it.',
    phonePlan: (started: string) => `The plan on this phone, started ${started}`,
    phonePlanHint: 'The one on this phone now, as you left it.',
    /** The plan on this phone is still part-way through setup (D351). */
    phonePlanUnfinishedHint: "The one on this phone now. It isn't finished yet.",
    /** "started today", "last changed today". */
    today: 'today',
    keepThisPlan: 'Keep this plan',
    chooseFirst: 'Choose a plan to keep.',
    /**
     * The account's plan is shared, so this phone's plan can come into it
     * (step 4l, PLAN.md item 57, D656). `partner` is the other person's name,
     * or '' when they gave none.
     */
    shared: {
      heading: "Bring this phone's plan in",
      purpose: (partner: string) =>
        `Your account is in a plan you share with ${partner === '' ? 'your partner' : partner}, and this phone has a plan of its own. You can bring this phone's plan into the shared plan, or keep the shared plan only.`,
      legend: "What do you want to do with this phone's plan?",
      bring: 'Bring it into the shared plan',
      bringHint: (partner: string) =>
        `Its accounts and everything on them move in, private to you. ${partner === '' ? 'Your partner' : partner} sees none of it until you choose to share an account.`,
      keepShared: (changed: string) => `Keep the shared plan only, last changed ${changed}`,
      keepSharedHint: 'The plan on this phone will be removed.',
      chooseFirst: "Choose what to do with this phone's plan.",
      bringIn: 'Bring it in',
      keepSharedButton: 'Keep the shared plan',
      /** The button before either is chosen. */
      carryOn: 'Continue',
      title: "Bring this phone's plan in?",
      intro:
        "Its accounts and everything on them move into the shared plan, private to you, and nothing has to be typed again. It won't be a plan of its own on this phone any more.",
      /** When the two plans use different bank holidays: "England and Wales", "Scotland" or "Northern Ireland". */
      holidays: (shared: string, phone: string) =>
        `Bank holidays: the shared plan uses ${shared}, and this phone's plan uses ${phone}. Once it's in, a payment set to move for a bank holiday follows ${shared}, so it may move to a different day.`,
      yes: 'Yes, bring it in',
      bringing: "Bringing this phone's plan in.",
      nationChanged:
        "The shared plan's bank holidays have just changed. Read what they are now, then bring your plan in.",
      couldNotMove:
        "This phone's plan couldn't be brought in, so nothing has changed. Write to hello@prepenny.co.uk and we'll look into it.",
      /** Bringing it in adds to the shared plan, so after the free trial it needs a subscription (D778). */
      needsSubscription:
        "Bringing this phone's plan in adds to your shared plan, so it needs a subscription. Nothing has changed. To keep this phone's plan for now, sign out: it stays on this phone.",
    },
    keepSavedTitle: 'Keep your saved plan',
    keepSavedIntro: "The plan on this phone will be removed. This can't be undone.",
    keepPhoneTitle: 'Keep the plan on this phone',
    keepPhoneIntro: "Your saved plan will be removed from your account. This can't be undone.",
    removeIt: 'Yes, remove it',
    goBack: 'No, go back',
    keeping: 'Keeping the plan you chose.',
    couldNotKeep:
      "PrePenny couldn't reach its server, so nothing was removed. Try again in a minute.",
    backToMore: 'Back to More',
    emailLabel: 'Email address',
    emailHint: "We'll email you a 6-digit code.",
    sendCode: 'Send me a code',
    sending: 'Sending your code.',
    or: 'Or',
    google: 'Continue with Google',
    googleHint: 'Opens Google to choose your account, then comes back here.',
    openingGoogle: 'Opening Google.',
    codeHeading: 'Type your code',
    sentTo: (email: string) => `We've sent a 6-digit code to ${email}. It lasts 10 minutes.`,
    newCodeSentTo: (email: string) => `We've sent a new code to ${email}. It lasts 10 minutes.`,
    codeLabel: '6-digit code',
    codeHint:
      "It's in an email from PrePenny. If it isn't there, look in your junk or spam folder.",
    linkHint: 'Or tap the link in the email, on this phone.',
    finishSignIn: 'Sign in',
    finishSignUp: 'Sign up',
    checking: 'Signing you in.',
    sendNewCode: 'Send a new code',
    otherEmail: 'Use a different email address',
    checkingLink: 'Checking your link.',
    /** The email's link opens this first, so a service checking links can't use it up (D312). */
    linkHeading: 'Finish signing in',
    linkPurpose:
      'You opened the sign-in link from your email. Tap the button to sign in on this phone.',
    finishLink: 'Finish signing in',
    anotherWay: 'Sign in another way',
    googleOff: "Google sign-in isn't switched on yet. Use your email address instead.",
    emailMissing: 'Type your email address, for example sam@example.com.',
    codeMissing: 'Type the 6 numbers from the email, for example 123456.',
    codeWrong:
      "That code doesn't match. Check the 6 numbers in the email from PrePenny, or tap Send a new code.",
    codeRanOut: "This code has run out. Tap Send a new code and we'll email you another.",
    linkRanOut:
      'This link has run out or has been used already. Type your email address to get a new code.',
    wait: (seconds: number) =>
      seconds === 1
        ? 'You can ask for a new code in 1 second.'
        : `You can ask for a new code in ${seconds} seconds.`,
    tooManyEmails:
      'Too many codes have been sent in the last hour. Try again in an hour, or continue with Google.',
    tooManyTries: 'Too many tries from this phone. Wait 5 minutes, then try again.',
    emailRefused:
      "That email address can't get emails from PrePenny. Check it, or use another one.",
    offline: "You're offline. Connect to the internet, then try again.",
    server: "PrePenny couldn't reach its server. Try again in a minute.",
    off: "Signing in isn't switched on yet. Your plan stays on this phone.",
    googleCancelled: "Google sign-in didn't finish. Try again, or use your email address instead.",
    someoneElsesPlan:
      'This phone has a plan from another account. To sign in with yours, remove that plan from this phone first.',
    removeOther: "Remove the other account's plan",
    removeOtherTitle: "Remove the other account's plan",
    removeOtherSaved:
      "It's removed from this phone only. It's saved in that account, so nothing of it is lost.",
    removeOtherNotSaved:
      "It's removed from this phone. Some of it hasn't been saved in that account, and that part will be lost.",
  },

  /** Keeping the account safe, on More (brief 4.13, step 3e). */
  security: {
    heading: 'Security',
    /** The first line of the card (D213). */
    lock: 'App lock',
    lockOn: 'On. PrePenny asks for your PIN when it opens.',
    lockOff: 'A PIN when PrePenny opens',
    devices: 'Signed-in devices',
    devicesLine: "See where you're signed in, and sign out of any of them",
    twoStep: 'Two-step sign-in',
    twoStepOn: 'On. Signing in needs a code from your authenticator app.',
    twoStepOff: 'Ask for a code from an authenticator app when you sign in',
    emails: 'Email addresses',
    emailsLine: 'Change the address you sign in with, or add a backup',
    backToMore: 'Back to More',
    /** A code from the authenticator app, asked for before something that needs the second step just now. */
    appCodeLabel: 'Code from your authenticator app',
    appCodeHint: 'Open your authenticator app and type the 6-digit code it shows for PrePenny.',
    appCodeMissing: 'Type the 6 numbers from your authenticator app, for example 123456.',
    appCodeWrong:
      "That code doesn't match. The code changes every 30 seconds: type the one your authenticator app shows now.",
    emailCodeMissing: 'Type the 6 numbers from the email, for example 123456.',
    emailCodeWrong: "That code doesn't match. Check the 6 numbers in the email from PrePenny.",
    emailCodeRanOut: 'This code has run out. Start again to get a new one.',
    offline: "You're offline. Connect to the internet, then try again.",
    server: "PrePenny couldn't reach its server. Try again in a minute.",
    tooMany: 'Too many codes have been sent. Wait an hour, then try again.',
    wait: (seconds: number) =>
      seconds === 1
        ? 'You can ask for a new code in 1 second.'
        : `You can ask for a new code in ${seconds} seconds.`,
    emailOff: "Emails from PrePenny aren't switched on yet, so this can't be done for now.",
  },

  /** The list of signed-in devices (brief 4.13, D21, step 3e). */
  devices: {
    heading: 'Signed-in devices',
    purpose: "Everywhere you're signed in. Sign out of any you don't know.",
    loading: 'Finding your signed-in devices.',
    browsers: {
      chrome: 'Chrome',
      safari: 'Safari',
      firefox: 'Firefox',
      edge: 'Edge',
      samsung: 'Samsung Internet',
      opera: 'Opera',
    } as Record<string, string>,
    kinds: {
      iphone: 'an iPhone',
      ipad: 'an iPad',
      'android-phone': 'an Android phone',
      'android-tablet': 'an Android tablet',
      chromebook: 'a Chromebook',
      windows: 'a Windows computer',
      mac: 'a Mac',
      linux: 'a Linux computer',
    } as Record<string, string>,
    someDevice: 'a phone or computer',
    /** "Chrome on an Android phone". */
    browserOn: (browser: string, kind: string) => `${browser} on ${kind}`,
    thisDevice: 'This device',
    lastUsedToday: 'Last used today',
    lastUsedYesterday: 'Last used yesterday',
    lastUsedOn: (day: string) => `Last used ${day}`,
    signOutOfIt: 'Sign out of this device',
    /** For screen readers: which device the button signs out (WCAG 2.5.3: the words on it first). */
    signOutOfItLabel: (name: string) => `Sign out of this device: ${name}`,
    endTitle: (name: string) => `Sign out of ${name}`,
    endIntro:
      "It gets nothing more from your account straight away, and removes your plan within a minute. It's saved in your account, so nothing is lost.",
    endYes: 'Yes, sign it out',
    endNo: 'No, keep it signed in',
    ended: (name: string) => `${name} is signed out.`,
    /** "Sign out of all other devices" (step 3e hardening): this one stays signed in. */
    others: 'Sign out of all other devices',
    othersLine:
      'Signs out every phone and computer but this one, and each removes your plan within a minute. This one stays signed in.',
    othersTitle: 'Sign out of all other devices',
    othersIntro:
      'Every other phone and computer signed in to your account is signed out, and each removes your plan within a minute. This one stays signed in. Your plan is saved in your account, so nothing is lost.',
    othersCodeIntro:
      'Every other phone and computer signed in to your account is signed out. This one stays signed in. Type the code from your authenticator app first.',
    othersYes: 'Sign them out',
    othersNo: 'Keep them signed in',
    othersDone: (count: number) =>
      count === 0
        ? 'No other phone or computer was signed in.'
        : count === 1
          ? '1 other phone or computer is signed out.'
          : `${count} other phones and computers are signed out.`,
    none: 'No devices are signed in.',
    couldNotLoad:
      "PrePenny couldn't reach its server, so the list can't be shown. Try again in a minute.",
    tryAgain: 'Try again',
  },

  /**
   * "Share with my partner" (brief 4.14, step 3f): who's in the plan, which
   * accounts are shared, and the invite, by link or by email.
   */
  share: {
    moreLink: 'Share with my partner',
    moreLine: 'Plan together on two phones',
    heading: 'Share with my partner',
    purpose: "Plan together, each on your own phone. Accounts you don't share stay private.",
    backToMore: 'Back to More',
    signInFirst: 'Sign in first, so your plan is kept in your account. Then you can share it.',
    signIn: 'Sign up or sign in',
    onExample: "This is the example plan, which can't be shared. Go back to your own plan first.",
    loading: "Finding who's in your plan.",
    couldNotLoad:
      "PrePenny couldn't reach its server, so this can't be shown. Try again in a minute.",
    tryAgain: 'Try again',
    whoHeading: "Who's in this plan",
    /** "You (Tom)" for this person. */
    you: (name: string) => (name === '' ? 'You' : `You (${name})`),
    someone: 'Your partner',
    roles: {
      owner: 'Made this plan',
      editor: 'Can edit',
      viewer: 'Can view only',
    } as Record<string, string>,
    accountsHeading: 'Shared accounts',
    accountsNone: 'No accounts are shared yet, so your partner sees nothing of your money.',
    accountsShared: (names: string) => `Shared: ${names}.`,
    accountsPrivate: (names: string) => `Only you see: ${names}.`,
    chooseAccounts: 'Choose shared accounts',
    inviteHeading: 'Invite your partner',
    full: 'Two people are in this plan, so nobody else can join.',
    notOwner: (name: string) => `Only ${name} can invite someone, as they made this plan.`,
    nameLabel: 'Your name, as your partner will see it',
    nameHint: 'A first name or nickname is enough.',
    nameError: 'Type a name, for example Jess.',
    nameTooLong: 'Keep it to 30 letters or fewer.',
    roleLegend: 'What can your partner do?',
    canEdit: 'Can edit',
    canEditHint: 'See and change everything shared, and tick payments.',
    canView: 'Can view only',
    canViewHint:
      'See everything shared, but change nothing. They can still keep their own pay up to date.',
    howLegend: 'How do you want to send it?',
    byLink: 'A link I send myself',
    byLinkHint: 'Send it in a message, on WhatsApp or by text.',
    byEmail: 'An email from PrePenny',
    emailLabel: "Your partner's email address",
    emailError: 'Type an email address, for example jess@example.com.',
    makeLink: 'Make the invite link',
    sendEmail: 'Send the invite',
    making: 'Making the invite.',
    linkHeading: 'Your invite link',
    linkLine: 'Send this link to your partner. It lasts 7 days and works once.',
    linkLabel: 'Invite link',
    copy: 'Copy the link',
    copied: 'Link copied.',
    shareLink: 'Share the link',
    shareText: 'Join my plan in PrePenny',
    emailSent: (address: string) => `Invite sent to ${address}. It lasts 7 days and works once.`,
    /** The invite made earlier, still open: "Can edit, until 3:14pm on Tue 17 Nov." */
    openInvite: (role: string, until: string) => `Invite open: ${role}, until ${until}.`,
    openInviteTo: (address: string, role: string, until: string) =>
      `Invite sent to ${address}: ${role}, until ${until}.`,
    afterAsk:
      'When someone opens it and asks to join, PrePenny asks you to allow it first. Nobody joins without you.',
    cancel: 'Cancel this invite',
    cancelled: 'The invite is cancelled. Nobody can use it now.',
    tooManyEmails:
      'PrePenny has sent 3 invite emails for your plan today. Make an invite link instead, or try again tomorrow.',
    problem: "PrePenny couldn't reach its server, so nothing was made. Try again in a minute.",
    offline: "You're offline. Connect to the internet to invite your partner.",
    /** Someone asked to join (step 3f): what the owner sees, on any screen and here. */
    requestTitle: (name: string) => `${name} wants to join your plan`,
    requestIntro:
      "Someone opened your invite and asked to join. Only allow it if you know it's your partner.",
    requestEmail: (email: string) => `Signed in as ${email}`,
    requestAsked: (when: string) => `Asked at ${when}`,
    requestCanEdit:
      'If you allow it, they can see and change everything shared, and tick payments.',
    requestCanView: 'If you allow it, they can see everything shared, but not change it.',
    allow: 'Allow',
    dontAllow: "Don't allow",
    answering: 'Saving your answer.',
    allowed: (name: string) => `${name} has joined your plan.`,
    /** Allowed someone with a plan of their own, which their phone brings in (D426). */
    allowedBringing: (name: string) =>
      `${name} can join now. It finishes on ${name}'s phone, as soon as PrePenny is open there.`,
    notAllowed: (name: string) => `${name} wasn't let in. The invite can't be used again.`,
    answerRanOut: 'This invite has run out, so nobody can join with it. Make a new one.',
    answerHasAPlan: (name: string) =>
      `${name} is in another shared plan now, so they can't join yours.`,
    answerGone: 'This has been answered already.',
    gotIt: 'Got it',
    /** "Choose shared accounts" (PLAN.md items 26 and 34). */
    accountsTitle: 'Choose shared accounts',
    accountsPurpose:
      "Your partner sees each account you share: its balance and every payment in it. The ones you don't share stay private.",
    backToShare: 'Back to Share with my partner',
    accountsLegend: 'Which accounts do you want to share?',
    alreadyShared: 'Already shared',
    noPrivate: 'You have no private accounts left to share.',
    shareThese: 'Share these accounts',
    chooseOne: 'Tick at least one account to share.',
    confirmTitle: (names: string) => `Share ${names}?`,
    confirmIntro: (partner: string) =>
      `${partner} will see the balance and every payment in each one. Your savings goals, debts and job details stay private. You can make a shared account private again later.`,
    partnerFallback: 'Your partner',
    confirmYes: 'Yes, share',
    confirmNo: 'No, go back',
    /** Budgets on the accounts being shared that follow this person's paydays (D512, D514). */
    budgetsOnYourPaydays: (partner: string, names: string) =>
      `${partner} will also see ${names} leave on your paydays.`,
    /** Shared budgets that follow this person's paydays, said before an invite (D514). */
    inviteYourPaydays: (names: string) => `Whoever joins will see ${names} leave on your paydays.`,
    sharing: 'Sharing.',
    sharedDone: (names: string) => `Shared: ${names}.`,
    shareTogether: (names: string) =>
      `Money moves between these and ${names}, which you're keeping private. Tick ${names} too, or leave them all private.`,
    /**
     * Money kept as the person's own in a shared account, which sharing their
     * account makes one move (step 4l, PLAN.md item 52, D654): said before
     * they share.
     */
    oneMove: (name: string, from: string, to: string, half: string, partner: string) =>
      `${name} becomes one move from ${from} to ${to}, in place of ${half}. ${partner} will see its name and note.`,
    manyMoves: (names: string, halves: string, partner: string) =>
      `${names} each become one move between your account and the shared one, in place of ${halves}. ${partner} will see their names and notes.`,
    shareHalves: (names: string) =>
      `${names} is kept as money from you in a shared account. Remove it first, share this account, then add it again.`,
    viewOnly: "You can view this plan only, so you can't share accounts in it.",
    waitingToSend:
      "Some changes on this phone haven't been sent to your account yet. Try again once they have.",
    /** The shared half of money between a private account and a shared one (D16, D52). */
    fromPerson: (name: string) => `From ${name}`,
    toPerson: (name: string) => `To ${name}`,
    /** In "From your partner" when this person hasn't given a name yet. */
    yourPartner: 'your partner',
    /** On a payment locked to someone else, such as "From Jess". */
    lockedTo: (name: string) =>
      `Only ${name} can change this. It's money between ${name}'s own account and this one.`,
    /** Shared pay someone else added (D418). */
    paidBy: (name: string) => `${name} added this as their pay.`,
    claim: 'This is my pay',
    claimLine: 'Then you can change it.',
    claimed: "It's your pay now.",
    claimHasDetails: (name: string) =>
      `${name} added overtime or job details to this pay before, so it stays ${name}'s.`,
  },

  /** The page an invite link opens (brief 4.14, step 3f). */
  join: {
    heading: 'Join a shared plan',
    purpose:
      'Someone has invited you to share their plan in PrePenny, so you can plan money together, each on your own phone.',
    signInFirst: 'Sign in or sign up to see the invite and ask to join.',
    signIn: 'Sign up or sign in',
    off: "Signing in isn't switched on here, so invites can't be used.",
    noLink: "There's no invite here. Open the link from your invite again.",
    loading: 'Looking at the invite.',
    couldNotLoad:
      "PrePenny couldn't reach its server, so the invite can't be shown. Try again in a minute.",
    tryAgain: 'Try again',
    invitedBy: (name: string) => `${name} has invited you to share their plan.`,
    canEdit: "You'll be able to see and change everything they share, and tick payments.",
    canView:
      "You'll be able to see everything they share, but not change it. You can still keep your own pay up to date.",
    privateLine: 'Accounts you add yourself stay private unless you choose to share them.',
    nameLabel: (name: string) => `Your name, as ${name} will see it`,
    seesEmail: (name: string) =>
      `${name} will see this name and the email address you signed in with, then choose whether to let you in.`,
    ask: 'Ask to join',
    asking: 'Asking.',
    waiting: (name: string) =>
      `Waiting for ${name} to allow it. Keep this page open, or come back later: the plan comes to this phone as soon as ${name} allows it.`,
    joined: (name: string) => `${name} let you in. Bringing the plan to this phone.`,
    goToPlan: 'Go to the plan',
    notAllowed: (name: string) =>
      `${name} didn't let you in, so you haven't joined. Ask ${name} for a new invite if this was a mistake.`,
    used: 'This invite has been used already. Each invite works once. Ask the person who sent it for a new one.',
    ranOut:
      'This invite has run out. Invites last 7 days. Ask the person who sent it for a new one.',
    cancelled: 'This invite was cancelled. Ask the person who sent it for a new one.',
    notFound: "This invite link doesn't work. Check you have the whole link, or ask for a new one.",
    yours: 'This is your own invite. Send it to your partner, so they can ask to join.',
    member: "You're already in this plan.",
    hasAPlan: (name: string) =>
      `You're already in a shared plan in PrePenny, so you can't join ${name}'s plan as well. PrePenny keeps one plan for each person.`,
    /** Joining with a plan of one's own (step 3f-2, D426). */
    bringsLine: (name: string) =>
      `You have a plan of your own, and it comes with you: your accounts and everything on them move into ${name}'s plan, private to you.`,
    bringsPrivate: (name: string) =>
      `${name} sees none of it until you choose to share an account. Nothing has to be typed again, and you'll have one plan: ${name}'s, with yours in it.`,
    /** When the two plans use different bank holidays: "England and Wales", "Scotland" or "Northern Ireland". */
    nationDiffers: (name: string, theirs: string, yours: string) =>
      `Bank holidays: ${name}'s plan uses ${theirs}, and yours uses ${yours}. Once you join, a payment set to move for a bank holiday follows ${theirs}, so it may move to a different day.`,
    notSavedYet:
      "Your plan on this phone hasn't been saved in your account yet. Stay online, then try again: it comes with you once it's saved.",
    saving: 'Saving your plan in your account first.',
    bringing: (name: string) => `${name} let you in. Bringing your plan into ${name}'s plan.`,
    letYouIn: (name: string) => `${name} let you in.`,
    bringAndJoin: 'Bring my plan and join',
    couldNotMove:
      "Your plan couldn't be moved, so nothing has changed: you're still in your own plan. Write to hello@prepenny.co.uk and we'll look into it.",
    notSentYet:
      "Some changes on this phone haven't been sent to your account yet. Stay online, then try again: your plan comes with you once they have.",
    someone: 'Your partner',
    full: (name: string) => `${name}'s plan already has two people in it, so nobody else can join.`,
    goHome: 'Go to my plan',
  },

  /** Two-step sign-in with an authenticator app (brief 4.13, step 3e). */
  twoStep: {
    heading: 'Two-step sign-in',
    purpose:
      "Signing in also needs a code from an app on your phone, so your email alone isn't enough.",
    isOff: 'Two-step sign-in is off.',
    isOn: 'Two-step sign-in is on.',
    checking: 'Checking whether two-step sign-in is on.',
    turnOn: 'Turn on two-step sign-in',
    getApp:
      "1. Get an authenticator app from your phone's app store, if you haven't one already, such as Google Authenticator or Microsoft Authenticator.",
    addToApp: '2. Add PrePenny to it.',
    openApp: 'Add PrePenny to my authenticator app',
    openAppHint: 'Opens the authenticator app on this phone, with PrePenny ready to add.',
    orScan: 'Or, with the app on another phone, scan this picture with it:',
    qrAlt: 'A picture for an authenticator app to scan',
    orType: 'Or type this key into the app:',
    typeCode: '3. Type the 6-digit code the app now shows for PrePenny.',
    otherDevices:
      'Turning it on signs you out of your other phones and computers. Each needs a code from the app to sign in again.',
    finish: 'Turn on',
    starting: 'Getting PrePenny ready for your authenticator app.',
    turningOn: 'Turning on two-step sign-in.',
    turnedOn:
      'Two-step sign-in is on. From now on, signing in needs a code from your authenticator app.',
    turnOff: 'Turn off two-step sign-in',
    turnOffTitle: 'Turn off two-step sign-in',
    turnOffIntro:
      'Signing in will need only the code by email again. Type the code from your authenticator app to turn it off.',
    turnOffConfirm: 'Turn it off',
    turnOffKeep: 'Keep it on',
    turnedOff: 'Two-step sign-in is off.',
    lostApp:
      "If you lose the phone with your authenticator app, you can't sign in. Keep the key somewhere safe, or turn two-step sign-in off before you change phones.",
  },

  /** The email address you sign in with, and a backup (brief 4.13, step 3e). */
  emails: {
    heading: 'Email addresses',
    purpose: 'Your sign-in address, and a backup to get back in.',
    signInHeading: 'Sign-in email',
    signInIs: (email: string) => `You sign in with ${email}.`,
    google: 'If you sign in with Google, this is the address PrePenny has for you.',
    change: 'Change email address',
    newLabel: 'New email address',
    newHint: 'We email a code to it, and another to the address you sign in with now.',
    newMissing: 'Type the new email address, for example sam@example.com.',
    sameAsNow: "That's the address you sign in with now. Type a different one.",
    sendCodes: 'Send the codes',
    sending: 'Sending the codes.',
    codesSent: (now: string, next: string) =>
      `We've sent a 6-digit code to ${now} and another to ${next}. Each lasts 10 minutes. Type both to change your address.`,
    currentCodeLabel: (email: string) => `Code sent to ${email}`,
    newCodeLabel: (email: string) => `Code sent to ${email}`,
    finishChange: 'Change email address',
    changing: 'Changing your email address.',
    changed: (email: string) => `Your sign-in email is now ${email}.`,
    cancel: 'Keep my address',
    inUse: 'That address is already used for another PrePenny account. Use a different one.',
    backupHeading: 'Backup email',
    backupNone:
      "You haven't added a backup email. It lets you get back in if you can't get into the address you sign in with.",
    backupIs: (email: string) => `Your backup email is ${email}.`,
    backupAdd: 'Add a backup email',
    backupChange: 'Change backup email',
    backupLabel: 'Backup email address',
    backupHint: "Use one only you can get into, that isn't the address you sign in with.",
    backupMissing: 'Type the backup email address, for example sam@example.com.',
    backupSameAsSignIn: "That's the address you sign in with. Use a different one for your backup.",
    backupSend: 'Send me a code',
    backupSending: 'Sending your code.',
    backupSent: (email: string) => `We've sent a 6-digit code to ${email}. It lasts 10 minutes.`,
    backupCodeLabel: '6-digit code',
    backupFinish: 'Add backup email',
    backupAdding: 'Adding your backup email.',
    backupAdded: (email: string) => `${email} is your backup email.`,
    backupInUse:
      "That address is already used for another PrePenny account, so it can't be your backup. Use a different one.",
    backupRemove: 'Remove backup email',
    backupRemoveTitle: 'Remove backup email',
    backupRemoveIntro:
      "You won't be able to use it to get back in. You can add another at any time.",
    backupRemoveCodeIntro:
      "You won't be able to use it to get back in. Type the code from your authenticator app to remove it.",
    backupRemoveYes: 'Yes, remove it',
    backupRemoveNo: 'No, keep it',
    backupRemoved: 'Your backup email is removed.',
    couldNotLoad:
      "PrePenny couldn't reach its server, so your addresses can't be shown. Try again in a minute.",
  },

  /**
   * Getting back in with the backup email, signed out (brief 4.13, step 3e),
   * with a 24-hour wait and a way to stop it (step 3e hardening).
   */
  getBackIn: {
    heading: 'Get back in with your backup email',
    purpose:
      "If you can't get into the email address you sign in with, use the backup email you added in PrePenny.",
    link: "Can't get into your email? Use your backup email",
    emailLabel: 'Backup email address',
    emailHint:
      "We'll email it a 6-digit code, if it's the backup for a PrePenny account. We can send 3 codes a day to one address.",
    emailMissing: 'Type your backup email address, for example sam@example.com.',
    send: 'Send me a code',
    sending: 'Sending your code.',
    sent: (email: string) =>
      `If ${email} is the backup for a PrePenny account, we've sent it a 6-digit code. It lasts 10 minutes.`,
    codeLabel: '6-digit code',
    codeHint:
      "It's in an email from PrePenny. If it isn't there, look in your junk or spam folder.",
    whatHappens:
      'For your safety, getting back in takes 24 hours. Your first code starts the wait, and we tell the address you sign in with now. After 24 hours, a new code finishes it.',
    /** Under the code box, once the 24 hours have passed. */
    finishWhatHappens:
      'Once you type it, your backup email becomes the address you sign in with. Every phone and computer signed in to your account is signed out, and any Google sign-in is removed.',
    useCode: 'Use this code',
    checking: 'Checking your code.',
    codeWrong:
      "That code doesn't match. Check the 6 numbers in the email from PrePenny, or tap Send a new code.",
    codeRanOut: "This code has run out. Tap Send a new code and we'll email you another.",
    newCodeNeeded:
      "It's been 24 hours, so you can finish now, with a new code. Tap Send a new code and we'll email you one to finish.",
    inUse:
      "That address now signs in to another PrePenny account, so it can't become yours. Write to hello@prepenny.co.uk and we'll help.",
    sendNew: 'Send a new code',
    otherEmail: 'Use a different email address',
    /** The wait, after the first code (step 3e hardening). */
    waitingHeading: "You've asked to get back in",
    waitingPurpose: 'For your safety, nothing changes on your account for 24 hours.',
    finishFrom: (when: string) => `You can finish from ${when}.`,
    finishNow: 'You can finish now.',
    thenWhat: (email: string) =>
      `Then come back to this page, and we'll send a new code to ${email} to finish. From then on, you sign in with ${email}.`,
    told: "We've told the address you sign in with now. If it wasn't you who asked, it can be stopped from there, or on any phone or computer signed in to your account.",
    sendFinishCode: 'Send me a code to finish',
    /** "2:05pm on Tue 10 Nov". */
    when: (time: string, day: string) => `${time} on ${day}`,
    signInNow:
      'Your backup email is now the address you sign in with. We sent a sign-in code to it. For your safety, any Google sign-in was removed: to use Google again, choose Continue with Google with a Google account that has this address.',
    noBackup:
      'No backup email? Write to hello@prepenny.co.uk from any address, and say which address you signed up with.',
    backToSignIn: 'Back to signing in',
    /** A link PrePenny support sent to the backup email (step 4j, D622). */
    linkPurpose: 'PrePenny support sent you this link to get back into your account.',
    linkWhat:
      "If it's the link to ask, nothing changes for 24 hours, and we tell the address you sign in with now. If it's the link to finish, your backup email becomes the address you sign in with, and every phone and computer signed in to your account is signed out.",
    useLink: 'Use the link from PrePenny support',
    usingLink: 'Using the link.',
    linkUsed:
      'This link has been used already, or it has run out. Write to hello@prepenny.co.uk for a new one.',
    linkThenWhat: (email: string) =>
      `When the 24 hours are up, we'll email ${email} a new link to finish. From then on, you sign in with ${email}.`,
    linkReady: (email: string) =>
      `We email ${email} the link to finish within 15 minutes of the 24 hours being up. Open it to finish.`,
  },

  /**
   * The notice on every signed-in device while someone is getting back in
   * with the backup email (step 3e hardening).
   */
  /** "Finish joining" on any screen, for someone let in whose plan is still to come (step 3f-2, D426). */
  joining: {
    heading: (name: string) => `${name} has let you into their plan`,
    line: 'Finish joining to bring your plan into it. It moves in one go, private to you.',
    finish: 'Finish joining',
  },

  /** The live app's old address, for a phone holding something not saved in an account yet (D428). */
  oldAddress: {
    line: "PrePenny's address is now prepenny.co.uk. This phone has a plan or changes that aren't saved in an account yet, so they stay here for now. Sign in from More and stay online until they're sent, then open prepenny.co.uk.",
  },

  getBackInNotice: {
    heading: 'Someone asked to get into your account',
    waiting: (when: string) =>
      `They used your backup email. Unless it's stopped, from ${when} they can sign in with it, and every phone and computer will be signed out.`,
    ready:
      "They used your backup email. Unless it's stopped, they can now sign in with it, and every phone and computer will be signed out.",
    whatToDo: "If it wasn't you, stop it now. If it was you, you don't need to do anything.",
    stop: 'Stop it',
    stopping: 'Stopping it.',
    stopped:
      "It's stopped. Nothing on your account changed, and we've told your backup email. If you don't know who has your backup email, change it: More, then Email addresses.",
    notStopped:
      "There was nothing to stop: it had already ended, or was just finishing. If you're signed out in the next minute, write to hello@prepenny.co.uk.",
    gotIt: 'Got it',
  },

  /**
   * The notice on every signed-in device while PrePenny support's 7-day wait
   * to turn off two-step sign-in runs (step 4j, D638).
   */
  twoStepOffNotice: {
    heading: 'PrePenny support is turning off two-step sign-in',
    waiting: (when: string) =>
      `Unless it's stopped, at ${when} two-step sign-in on your account is turned off, and anyone who can get into your email can sign in.`,
    whatToDo:
      "If you didn't ask PrePenny support for this, stop it now. If you did, you don't need to do anything.",
    stop: 'Stop it',
    stopping: 'Stopping it.',
    stopped: "It's stopped. Two-step sign-in stays on.",
    notStopped: 'There was nothing to stop: it had already ended.',
    gotIt: 'Got it',
  },

  /** The page the stop link in the email opens (step 3e hardening). */
  stopGetBackIn: {
    heading: 'Stop someone getting into your account',
    purpose:
      "Someone asked to get into your PrePenny account with your backup email. If it wasn't you, stop it here.",
    stop: 'Stop it',
    stopping: 'Stopping it.',
    stoppedHeading: "It's stopped",
    stopped:
      "Nobody can use that request to get in, and this link doesn't work any more. We've told your backup email.",
    changeBackup:
      "If you don't know who has your backup email, sign in and change it: More, then Email addresses.",
    notStopped:
      "This link has been used already, or the request it was for has ended, so there's nothing to stop. If you think someone got into your account, write to hello@prepenny.co.uk.",
    noLink:
      'This page needs the whole link from the email. Open the link in the email from PrePenny again.',
    goToPrePenny: 'Go to PrePenny',
  },

  /** Signing in with two-step sign-in on (step 3e). */
  secondStep: {
    heading: 'Type the code from your authenticator app',
    purpose:
      'Two-step sign-in is on for this account. Open your authenticator app and type the 6-digit code it shows for PrePenny.',
    finish: 'Sign in',
    checking: 'Checking your code.',
  },

  /** The optional app lock: "Open with your PIN" (brief 4.13, D35, step 3e). */
  lock: {
    heading: 'App lock',
    purpose: 'A PIN each time PrePenny opens, and after 5 minutes away.',
    isOff: 'App lock is off.',
    isOn: 'App lock is on. PrePenny asks for your PIN when it opens, and after 5 minutes away.',
    turnOn: 'Turn on Open with your PIN',
    pinLabel: 'Choose a PIN',
    pinHint: '4 to 8 numbers. Only this phone keeps it, scrambled.',
    againLabel: 'Type it again',
    pinMissing: 'Type 4 to 8 numbers, for example 2580.',
    pinsDiffer: "The two PINs don't match. Type the same numbers in both.",
    finishOn: 'Turn on',
    turnedOn: 'App lock is on.',
    turnOff: 'Turn off app lock',
    turnOffTitle: 'Turn off app lock',
    turnOffIntro: 'Type your PIN to turn it off.',
    turnOffConfirm: 'Turn it off',
    turnedOff: 'App lock is off.',
    changePin: 'Change PIN',
    changeTitle: 'Change PIN',
    changeIntro: 'Type your PIN now, then the new one.',
    currentLabel: 'Your PIN now',
    newLabel: 'New PIN',
    finishChange: 'Change PIN',
    changed: 'Your PIN is changed.',
    preview:
      'When you switch apps, PrePenny covers your plan, but your phone may still show an older picture of it. Phone apps from the app stores will hide it fully.',
    /**
     * The name a password manager keeps the PIN under, in a box nobody sees
     * (step 4o, D709). Never the person's own details.
     */
    savedAs: 'PrePenny app lock',
    /** The lock screen (D35: "Open with your PIN", never "unlock"). */
    screenHeading: 'Open with your PIN',
    screenPurpose: 'Type your PIN to see your plan.',
    screenLabel: 'PIN',
    open: 'Open',
    wrong: "That PIN doesn't match. Try again.",
    waitTries: (seconds: number) => `Too many tries. Wait ${seconds} seconds, then try again.`,
    forgot: 'Forgot your PIN?',
    forgotSignedIn:
      'Sign out to remove PrePenny from this phone, then sign in again. Your plan comes back from your account, and the lock is off.',
    forgotLocal:
      "Your plan is only on this phone, so removing PrePenny from this phone removes your plan too. If you have the PIN, it's kept as it is.",
    removeEverything: 'Remove everything from this phone',
    removeTitle: 'Remove everything from this phone',
    removeIntro:
      "Your plan, and everything else PrePenny keeps on this phone, goes for good. This can't be undone.",
    removeYes: 'Yes, remove everything',
    removeNo: 'No, go back',
    covered: 'PrePenny is hidden while you are away.',
  },

  /** Living together (step 3g): "Changed by Tom", Activity, roles, and who sees what. */
  together: {
    /** On a payment (brief 4.14): "Changed by Tom, 2 hours ago". */
    /** Inside a sentence, someone whose account has been deleted (D482). */
    someoneWhoLeft: 'someone who has left',
    changedBy: (who: string, when: string) => `Changed by ${who}, ${when}`,
    addedBy: (who: string, when: string) => `Added by ${who}, ${when}`,
    sharedBy: (who: string, when: string) => `Shared by ${who}, ${when}`,
    you: 'you',
    yourPartner: 'your partner',
    justNow: 'just now',
    minutesAgo: (count: number) => (count === 1 ? '1 minute ago' : `${count} minutes ago`),
    hoursAgo: (count: number) => (count === 1 ? '1 hour ago' : `${count} hours ago`),
    yesterday: 'yesterday',

    /** Activity, under More (brief 4.12, 4.14). */
    activityLink: 'Activity',
    activityLine: 'Every change, with undo',
    heading: 'Activity',
    purpose: 'Every change to your plan, newest first. You can undo your own.',
    purposeShared: (partner: string) =>
      `Every change you and ${partner} made, newest first. You can undo your own changes, but not ${partner}'s.`,
    back: 'Back to More',
    signInFirst:
      'Activity shows the changes saved in your account. Sign in first, so your plan is kept there.',
    signIn: 'Sign up or sign in',
    onExample: 'This is the example plan, which has no Activity. Go back to your own plan first.',
    loading: 'Finding the changes.',
    couldNotLoad:
      "PrePenny couldn't reach its server, so the changes can't be shown. Try again in a minute.",
    offline: "You're offline. Connect to the internet to see Activity.",
    tryAgain: 'Try again',
    empty: 'No changes yet.',
    today: 'Today',
    yesterdayHeading: 'Yesterday',
    /** One change: "Tom changed Rent on Tue 1 Dec to £560.", with the time under it. */
    sentence: (who: string, what: string) => `${who} ${what}.`,
    You: 'You',
    YourPartner: 'Your partner',
    /** Someone whose account has been deleted (D482): their changes stay, with no name. */
    SomeoneWhoLeft: 'Someone who has left',
    /** "Someone left the plan.", for someone who left and then deleted their account (D482). */
    someoneLeft: 'Someone left the plan.',
    at: (time: string) => `At ${time}`,
    undone: 'Undone',
    undo: 'Undo this change',
    undoing: 'Undoing the change.',
    undoneDone: 'Change undone.',
    undoChangedSince:
      "This can't be undone, because something it changed has been changed again since.",
    undoViewOnly: "You can look at this plan but not change it, so this can't be undone.",
    undoProblem:
      "PrePenny couldn't reach its server, so nothing was undone. Try again in a minute.",
    undoWaiting:
      "Some changes on this phone haven't been sent to your account yet. Try again once they have.",
    showOlder: 'Show older changes',
    showingOlder: 'Finding older changes.',

    /** What a change did, after who made it. */
    what: {
      markedPaid: (name: string, date: string) => `marked ${name} on ${date} as paid`,
      markedArrived: (name: string, date: string) => `marked ${name} on ${date} as arrived`,
      markedNotPaid: (name: string, date: string) => `marked ${name} on ${date} as not paid`,
      markedNotArrived: (name: string, date: string) => `marked ${name} on ${date} as not arrived`,
      ticked: (count: number) => (count === 1 ? 'ticked 1 payment' : `ticked ${count} payments`),
      changedOneTo: (name: string, date: string, amount: string) =>
        `changed ${name} on ${date} to ${amount}`,
      changedOneFromTo: (name: string, date: string, from: string, to: string) =>
        `changed ${name} on ${date} from ${from} to ${to}`,
      changedOne: (name: string, date: string) => `changed ${name} on ${date}`,
      movedOne: (name: string, date: string, to: string) => `moved ${name} on ${date} to ${to}`,
      removedOne: (name: string, date: string) => `removed ${name} on ${date}`,
      changedLaterTo: (name: string, amount: string, from: string) =>
        `changed ${name} to ${amount} from ${from}`,
      changedLater: (name: string, from: string) => `changed ${name} from ${from}`,
      changedAllTo: (name: string, amount: string) => `changed ${name} to ${amount}`,
      changedLaterFromTo: (name: string, from: string, to: string, date: string) =>
        `changed ${name} from ${from} to ${to}, starting ${date}`,
      changedAllFromTo: (name: string, from: string, to: string) =>
        `changed ${name} from ${from} to ${to}`,
      removedLater: (name: string) => `removed ${name} for this and all later ones`,
      addedOnce: (name: string, amount: string, date: string) =>
        `added ${name}, ${amount} on ${date}`,
      addedFrom: (name: string, amount: string, date: string) =>
        `added ${name}, ${amount} from ${date}`,
      /** With "Hide amounts in notifications" on (step 4f, D561): the same, with no amount. */
      addedOnceHidden: (name: string, date: string) => `added ${name} on ${date}`,
      addedFromHidden: (name: string, date: string) => `added ${name} from ${date}`,
      removed: (name: string) => `removed ${name}`,
      balance: (account: string, amount: string) => `updated the ${account} balance to ${amount}`,
      balanceTicked: (account: string, amount: string, count: number) =>
        count === 1
          ? `updated the ${account} balance to ${amount}, and ticked 1 payment`
          : `updated the ${account} balance to ${amount}, and ticked ${count} payments`,
      balanceHidden: (account: string) => `updated the ${account} balance`,
      balanceTickedHidden: (account: string, count: number) =>
        count === 1
          ? `updated the ${account} balance, and ticked 1 payment`
          : `updated the ${account} balance, and ticked ${count} payments`,
      spent: (amount: string, budget: string) => `spent ${amount} on ${budget}`,
      changedSpend: (budget: string, amount: string) => `changed a spend on ${budget} to ${amount}`,
      changedSpendFromTo: (budget: string, from: string, to: string) =>
        `changed a spend on ${budget} from ${from} to ${to}`,
      budgetFromTo: (name: string, from: string, to: string) =>
        `changed the budget ${name} from ${from} to ${to}`,
      /** "Take £40.00 off your spending money?" (step 4n, D686). */
      tookOff: (amount: string, names: string) => `took ${amount} off ${names}`,
      tookOffHidden: (names: string) => `took money off ${names}`,
      removedSpend: (amount: string, budget: string) => `removed a spend of ${amount} on ${budget}`,
      spentHidden: (budget: string) => `added a spend on ${budget}`,
      changedSpendHidden: (budget: string) => `changed a spend on ${budget}`,
      removedSpendHidden: (budget: string) => `removed a spend on ${budget}`,
      added: (thing: string) => `added ${thing}`,
      changed: (thing: string) => `changed ${thing}`,
      closed: (thing: string) => `closed ${thing}`,
      ended: (thing: string) => `ended ${thing}`,
      account: (name: string) => `the account ${name}`,
      debt: (name: string) => `the debt ${name}`,
      goal: (name: string) => `the savings goal ${name}`,
      budget: (name: string) => `the budget ${name}`,
      statement: (name: string) => `updated ${name} from its statement`,
      overtime: (date: string) => `added overtime worked on ${date}`,
      missedShift: (date: string) => `added a missed shift on ${date}`,
      removedShift: 'removed overtime or a missed shift',
      theirPay: 'changed their pay for overtime or a missed shift',
      nation: (where: string) => `changed the bank holidays to ${where}`,
      job: 'changed job details',
      mainPay: 'chose which pay is the main pay',
      sharedAccounts: (names: string) => `shared ${names}`,
      sharedRecord: (thing: string) => `shared ${thing}`,
      madePrivate: (thing: string) => `made ${thing} private`,
      madeSomethingPrivate: (kind: string) =>
        `made a shared ${kind} private, so you no longer see it`,
      claimedMine: (name: string) => `said ${name} is your pay`,
      claimedTheirs: (name: string) => `said ${name} is their pay`,
      role: (whose: string, role: string) => `changed what ${whose} can do to ${role}`,
      undid: (names: string) => `undid a change to ${names}`,
      undidSomething: 'undid a change',
      changedNames: (names: string) => `changed ${names}`,
      madeAChange: 'made a change',
      /** Leaving (D468): in the plan left, and in the leaver's new plan. */
      left: 'left the plan',
      leftOwn: 'left the shared plan',
      leftOwnCopy: 'left the shared plan, and took a copy of the shared accounts',
      /** Support access (step 4j, D618). */
      supportAccess: (day: string) => `let PrePenny support see the plan until ${day}`,
      supportAccessEnded: 'stopped PrePenny support seeing the plan',
      kinds: { account: 'account', debt: 'debt', goal: 'savings goal' } as Record<string, string>,
    },

    /** Roles (brief 4.14, D461), on Share with my partner. */
    youCanEdit: 'You can see and change everything shared.',
    youCanView: (owner: string) =>
      `You can see everything shared, but change nothing. Only ${owner} can change that.`,
    changeRole: (name: string) => `Change what ${name} can do`,
    roleTitle: (name: string) => `Change what ${name} can do`,
    roleIntro: (name: string) =>
      `${name}'s phone follows the change straight away. Either of you can still keep your own pay up to date.`,
    roleLegend: (name: string) => `What can ${name} do?`,
    saveRole: 'Save',
    savingRole: 'Saving.',
    roleSavedEdit: (name: string) => `${name} can edit now.`,
    roleSavedView: (name: string) => `${name} can view only now.`,
    roleProblem: "PrePenny couldn't reach its server, so nothing changed. Try again in a minute.",
    roleOffline: "You're offline. Connect to the internet to change this.",
    close: 'Close',

    /** Making a shared account private again (D462), on Choose shared accounts. */
    sharedHeading: 'Shared accounts',
    sharedLine: (partner: string) => `${partner} sees these, and everything in them.`,
    makePrivate: (name: string) => `Make ${name} private again`,
    onlyTheyCan: (name: string) => `Only ${name} can make this private again, as they shared it.`,
    privateTitle: (name: string) => `Make ${name} private?`,
    privateIntro: (name: string, partner: string) =>
      `${partner} will no longer see ${name} or anything in it, and its changes leave ${partner}'s Activity. You can share it again later.`,
    privateYes: 'Yes, make it private',
    privateNo: 'No, keep it shared',
    makingPrivate: 'Making it private.',
    privateDone: (name: string) => `${name} is private now. Only you see it.`,
    partnerThings: (partner: string, account: string, names: string) =>
      `${partner} has payments of their own in ${account}: ${names}. While they're there, it stays shared. ${partner} can remove them or move them to an account of their own.`,
    partnerThingsUnnamed: (partner: string, account: string) =>
      `${partner} has things of their own in ${account}, so it stays shared for now.`,
    goalHere: (names: string, account: string) =>
      `${names} is a shared savings goal kept in ${account}. Make the goal private first, or keep ${account} shared.`,
    moveTogether: (account: string, names: string) =>
      `Money moves between ${account} and ${names}, which stays shared. Remove those payments first, or keep ${account} shared.`,
    hasHalves: (names: string, account: string) =>
      `${names} is money from your own account into ${account}. Remove it first, make ${account} private, then add it again.`,
    notYours: (owner: string, name: string) =>
      `Only ${owner} can make ${name} private, as they shared it.`,
    privacyProblem:
      "PrePenny couldn't reach its server, so nothing changed. Try again in a minute.",

    /** Debts and savings goals, shared or one person's (D65, D463). */
    whoSeesHeading: 'Who sees it',
    sharedWith: (partner: string) => `Shared with ${partner}`,
    sharedByThem: (owner: string) => `Shared by ${owner}. Only ${owner} can make it private.`,
    onlyYou: 'Only you see this',
    shareDebt: (partner: string) => `Share this debt with ${partner}`,
    shareGoal: (partner: string) => `Share this goal with ${partner}`,
    makeItPrivate: 'Make it private',
    goalStaysPrivate: (account: string) =>
      `It's kept in ${account}, which only you see, so it stays private.`,
    shareDebtTitle: (name: string, partner: string) => `Share ${name} with ${partner}?`,
    shareDebtIntro: (name: string, partner: string) =>
      `${partner} will see ${name}, what's left on it and when it's paid off. You can make it private again later.`,
    shareGoalTitle: (name: string, partner: string) => `Share ${name} with ${partner}?`,
    shareGoalIntro: (name: string, partner: string) =>
      `${partner} will see ${name}, what's saved and when it's reached, and can put money into it. You can make it private again later.`,
    shareYes: 'Yes, share it',
    shareNo: 'No, keep it private',
    recordPrivateTitle: (name: string) => `Make ${name} private?`,
    debtPrivateIntro: (name: string, partner: string) =>
      `${partner} will no longer see ${name} or what's left on it. Payments to it from shared accounts still show, without the debt.`,
    goalPrivateIntro: (name: string, partner: string) =>
      `${partner} will no longer see ${name} or what's saved. Money into it from shared accounts still shows, without the goal.`,
    sharing: 'Sharing.',
    sharedDone: (name: string) => `${name} is shared now.`,
    recordPartnerThings: (partner: string, name: string) =>
      `${partner} puts money towards ${name}, so it stays shared. ${partner} can remove those payments first.`,
    /** A card the other person has a budget of their own on (step 4m, D673). */
    recordPartnerBudget: (partner: string, name: string) =>
      `${partner} has a budget on ${name}, so it stays shared. ${partner} can choose another card for it first.`,
    viewOnlyShare: "You can view this plan only, so you can't share anything in it.",
    goalInPrivateAccount: (account: string) =>
      `It's kept in ${account}, which only you see. Share ${account} first, or keep the goal private.`,

    /** What each person has put into a shared goal (brief 4.14, D114, D465). */
    putInHeading: 'What each of you has put in',
    putInLine: 'Saved so far, by where the money came from.',
    putInYou: 'You',
    putInFrom: (account: string) => `From ${account}`,
    putInStart: 'Already saved when it was made',
    putInOther: 'Other money in',
    putInOut: 'Taken out',

    /** A payment's history, in its edit sheet (D469): "Tom changed it from £550.00 to £560.00, Tue 10 Nov, 2:05pm". */
    history: {
      heading: 'History',
      intro: 'Every change to this payment, newest first, and who made it.',
      show: 'Show its history',
      hide: 'Hide its history',
      loading: 'Finding its history.',
      empty: 'No changes to this payment yet.',
      problem:
        "PrePenny couldn't reach its server, so the history can't be shown. Try again in a minute.",
      offline: "You're offline. Connect to the internet to see its history.",
      line: (who: string, what: string, day: string, time: string) =>
        `${who} ${what}, ${day}, ${time}`,
      undone: 'Undone since',
      added: 'added it',
      changedFromTo: (from: string, to: string) => `changed it from ${from} to ${to}`,
      changedTo: (to: string) => `changed it to ${to}`,
      moved: (date: string) => `moved it to ${date}`,
      removed: 'removed it',
      putBack: 'put it back',
      renamed: (name: string) => `renamed it ${name}`,
      note: 'changed its note',
      changed: 'changed it',
      markedPaid: 'marked it as paid',
      markedArrived: 'marked it as arrived',
      markedNotPaid: 'marked it as not paid',
      markedNotArrived: 'marked it as not arrived',
      laterFromTo: (from: string, to: string) =>
        `changed this one and all later ones from ${from} to ${to}`,
      laterChanged: 'changed this one and all later ones',
      laterRemoved: 'removed this one and all later ones',
      undid: 'undid a change to it',
    },

    /** Leaving a shared plan (brief 4.14, D468), from Share with my partner. */
    leave: {
      link: 'Leave this plan',
      linkLine: (partner: string) =>
        `Stop sharing with ${partner}, and take your own things with you`,
      heading: 'Leave this plan',
      purpose: (partner: string) =>
        `Stop sharing a plan with ${partner}. Your own things come with you into a plan of your own. Nobody has to agree.`,
      back: 'Back to Share with my partner',
      comesHeading: 'What comes with you',
      comes:
        'Everything only you see: your own accounts, payments, debts, savings goals and job details, with their history.',
      staysHeading: (partner: string) => `What stays with ${partner}`,
      staysShared: 'Every shared account, with everything in it, as it is now.',
      staysChanges: (partner: string) =>
        `Your changes to shared things stay in ${partner}'s Activity, with your name.`,
      staysMoney: (partner: string) =>
        `Money you put into a shared account, and your pay into one, stay there as amounts ${partner} can change.`,
      ownerPasses: (partner: string) => `${partner} will own the plan once you've left.`,
      copyLegend: 'Take a copy of the shared accounts?',
      copyYes: 'Yes, take a copy',
      copyYesHint: (partner: string) =>
        `Each shared account as it is today, with its payments, just for you. It won't change when ${partner} changes something.`,
      copyNo: 'No, just my own things',
      copyError: 'Choose whether to take a copy of the shared accounts.',
      goalComes: (goal: string, account: string) =>
        `${goal} saves into ${account}, so a copy of ${account} comes with you either way.`,
      leave: 'Leave this plan',
      stay: 'Stay in the plan',
      confirmTitle: 'Leave this plan?',
      confirmIntro: (partner: string) =>
        `You'll stop seeing the shared accounts, and ${partner} will stop seeing anything of yours. This can't be undone, but ${partner} can invite you again.`,
      confirmYes: 'Yes, leave',
      confirmNo: 'No, stay',
      leaving: 'Leaving the plan.',
      done: 'Your own things are in a plan of your own now.',
      doneCopy:
        'Your own things are in a plan of your own now, with a copy of the shared accounts as they were today.',
      doneNoCopy:
        "Your own things are in a plan of your own now. The copy of the shared accounts couldn't be made, so it didn't come with you.",
      doneNote: (words: string) => `You've left the plan. ${words}`,
      gotIt: 'Got it',
      offline: "You're offline. Connect to the internet to leave the plan.",
      problem:
        "PrePenny couldn't reach its server, so you're still in the plan. Try again in a minute.",
      alone: "Nobody else is in this plan now, so there's nothing to leave.",
      waiting:
        "Some changes on this phone haven't been sent to your account yet. Try again once they have.",
    },
  },

  /**
   * Download my data, import a backup and delete my account (brief 4.12,
   * 4.13, 7.2, step 3h).
   */
  yourData: {
    /** The card on More. */
    heading: 'Your data',
    download: 'Download my data',
    downloadLine: 'A spreadsheet and a backup file',
    import: 'Import a backup',
    importLine: 'Replace your plan with a backup',
    delete: 'Delete my account and all my data',
    deleteLine: 'Everything, for good',
    deleteLineHere: 'Everything on this phone',
    backToMore: 'Back to More',

    /** Download my data. */
    downloadPurpose: 'A copy of everything PrePenny keeps for you.',
    spreadsheetHeading: 'A spreadsheet file (CSV)',
    spreadsheetLine:
      'Opens in Excel, Numbers or Google Sheets: everything in your plan, the next 12 months and your history.',
    downloadSpreadsheet: 'Download the spreadsheet',
    backupHeading: 'A backup file (JSON)',
    backupLine:
      'Everything in your plan, in a file PrePenny can read back with Import a backup on any phone.',
    downloadBackup: 'Download the backup',
    whatsInHeading: "What's in the files",
    whatsInPlan:
      'Your plan: every account, payment, debt, budget, spend and savings goal, and your job details.',
    whatsInAccount:
      'Your account: the email addresses you sign in with and get back in with, your signed-in devices, and every change in Activity.',
    whatsInShared: (name: string) =>
      `Everything shared with ${name}, and everything of your own. Nothing that only ${name} sees.`,
    whatsInHere: "You're not signed in, so the files have the plan on this phone.",
    keepSafe:
      "The files aren't locked. Keep them somewhere only you can open, as you would a bank statement.",
    noPlan: "You haven't made a plan of your own yet, so there's nothing to download.",
    preparing: 'Getting your data ready.',
    saved: (file: string) => `Saved as ${file}. Look in your phone's downloads.`,
    planOnly:
      "Your account and its history couldn't be fetched, so the file has your plan only. Try again with a signal to download everything.",
    /** The first line of the spreadsheet. */
    csvTitle: (when: string) => `PrePenny: your data, downloaded at ${when}`,
    /** The sentence at the top of the backup file, for anyone who opens it. */
    backupAbout:
      'A backup of a PrePenny plan. To use it, open PrePenny, then More, then Import a backup.',

    /** The spreadsheet's parts and columns. */
    csv: {
      account: 'Your account',
      email: 'Email address',
      signedUp: 'Signed up',
      name: 'Name your partner sees',
      backupEmail: 'Backup email',
      twoStep: 'Two-step sign-in',
      google: 'Continue with Google',
      devices: 'Signed-in devices',
      device: 'Device',
      signedIn: 'Signed in',
      lastUsed: 'Last used',
      thisDevice: 'This device',
      people: "Who's in the plan",
      person: 'Name',
      role: 'Can',
      roles: { owner: 'Owner', editor: 'Can edit', viewer: 'Can view only' } as Record<
        string,
        string
      >,
      you: 'You',
      accounts: 'Accounts',
      accountName: 'Account',
      kind: 'Kind',
      bankShowed: 'Your bank showed (£)',
      checkedOn: 'Checked on',
      overdraft: 'Overdraft limit (£)',
      warnUnder: 'Warn me under (£)',
      closed: 'Closed',
      payments: 'Payments',
      paymentName: 'Name',
      inOrOut: 'Coming in or going out',
      directions: {
        in: 'Coming in',
        out: 'Going out',
        transfer: 'Moving between accounts',
      } as Record<string, string>,
      toAccount: 'To account',
      amount: 'Amount (£)',
      pattern: 'Pay pattern (£)',
      howOften: 'How often',
      first: 'First payment',
      ends: 'Ends',
      endsNever: 'Never',
      endsAfter: (count: number) => (count === 1 ? 'After 1 payment' : `After ${count} payments`),
      endsOn: (date: string) => `On ${date}`,
      lastAmount: 'Last payment (£)',
      type: 'Type',
      estimate: 'Estimate',
      debt: 'Debt',
      goal: 'Savings goal',
      note: 'Note',
      comingUp: 'Coming up in the next 12 months',
      date: 'Date',
      leftAfter: 'Left after this (£)',
      ticked: 'Ticked',
      notTickedYet: 'Not ticked yet',
      changes: 'Changes to one payment',
      originalDate: 'Its date before',
      newDate: 'Moved to',
      newAmount: 'New amount (£)',
      takenOff: 'Taken off that day (£)',
      newName: 'New name',
      skipped: 'Skipped',
      ticks: 'Ticked payments',
      paidOn: 'Paid on',
      tickedAt: 'Ticked at',
      balances: 'Balance updates',
      balance: 'Your bank showed (£)',
      checkedAt: 'Updated at',
      debts: 'Debts',
      debtName: 'Debt',
      company: 'Company',
      currency: 'Currency',
      rate: 'Rate (per £1)',
      owed: 'Owed',
      owedOn: 'On',
      startedAt: 'Started at',
      interest: 'Interest rate (%)',
      limit: 'Limit',
      budgets: 'Budgets',
      budgetName: 'Budget',
      every: 'Every',
      everyWords: { week: 'Week', month: 'Month' } as Record<string, string>,
      leaves: 'Leaves the account',
      leavesWords: {
        'at-start': 'All at the start',
        spread: 'Spread across the days',
        'pay-later': 'As a pay-later bill',
      } as Record<string, string>,
      startsOn: 'Starts',
      endsOnHeading: 'Ends',
      spends: 'What you spent',
      spentOn: 'Spent on',
      goals: 'Savings goals',
      goalName: 'Goal',
      target: 'Target (£)',
      targetDate: 'By',
      startingAmount: 'Already saved when made (£)',
      jobs: 'Your job',
      jobName: 'Job',
      frequency: 'Paid',
      frequencies: {
        weekly: 'Weekly',
        'two-weekly': 'Every 2 weeks',
        'four-weekly': 'Every 4 weeks',
        monthly: 'Monthly',
      } as Record<string, string>,
      taxCode: 'Tax code',
      overtimeRate: 'Overtime rate (£)',
      shifts: 'Overtime and missed shifts',
      shiftKind: 'What happened',
      shiftKinds: { overtime: 'Overtime', 'missed-shift': 'Missed shift' } as Record<
        string,
        string
      >,
      workedOn: 'Worked on',
      hours: 'Hours',
      change: 'Change to pay (£)',
      history: 'History',
      when: 'When',
      whatHappened: 'What happened',
      undone: 'Undone',
      yes: 'Yes',
      no: 'No',
    },

    /** Import a backup. */
    importPurpose: 'Replace your plan with a backup from Download my data.',
    whatHappensHeading: 'What happens',
    replacesPlan:
      'The plan in the backup takes the place of your plan now, on this phone and in your account. Its Activity starts again.',
    replacesPlanHere: 'The plan in the backup takes the place of your plan on this phone.',
    becomesPlan: 'The plan in the backup becomes your plan.',
    downloadFirst: 'Download your data first if you want to keep your plan as it is now.',
    sharedNoImport: (name: string) =>
      `You share a plan with ${name}, so a backup can't go in. A backup only ever goes into a plan of your own, so nothing in it can reach ${name}. To use it, leave the shared plan first.`,
    goToShare: 'Go to Share with my partner',
    chooseFile: 'Choose a backup file',
    chooseFileHint: 'The file from Download my data, ending in .json.',
    checking: 'Checking the file.',
    confirmTitle: 'Import this backup?',
    madeOn: (date: string) => `It was made on ${date}.`,
    holds: (accounts: number, payments: number, debts: number, goals: number) =>
      `It has ${count(accounts, 'account', 'accounts')}, ${count(payments, 'payment', 'payments')}, ${count(debts, 'debt', 'debts')} and ${count(goals, 'savings goal', 'savings goals')}.`,
    replaceWarning: "Your plan now will be replaced. It can't be brought back.",
    confirmReplace: 'Yes, replace my plan',
    confirmImport: 'Yes, import it',
    keepPlan: 'No, keep my plan',
    importing: 'Importing the backup.',
    imported: 'Your backup is in. Your plan is now the one from the backup.',
    goHome: 'Go to Home',
    problems: {
      'too-big':
        'This file is too big to be a PrePenny backup. Choose the file from Download my data.',
      empty: 'This file is empty. Choose the backup file from Download my data.',
      'not-json':
        "This isn't a PrePenny backup. Choose the file ending in .json from Download my data.",
      'not-a-backup':
        "This isn't a PrePenny backup. Choose the file ending in .json from Download my data.",
      newer: 'This backup is from a newer version of PrePenny. Update PrePenny, then try again.',
      'too-many': 'This backup has more in it than PrePenny can take, so nothing was imported.',
      'bad-record':
        "Part of this backup isn't as PrePenny wrote it, so nothing was imported. Choose a backup that hasn't been changed.",
      'broken-link':
        "Part of this backup isn't as PrePenny wrote it, so nothing was imported. Choose a backup that hasn't been changed.",
      'cant-work-out': "PrePenny can't work out a plan from this backup, so nothing was imported.",
      unreadable: "PrePenny couldn't read this file. Choose it again.",
      offline: "You're offline. Connect to the internet to import a backup into your account.",
      'has-a-plan':
        "Your account has a saved plan this phone hasn't brought down yet. Open Home, then try again.",
      server: "PrePenny couldn't import the backup. Nothing has changed. Try again in a minute.",
    } as Record<string, string>,

    /** Delete my account. */
    deleteHeading: 'Delete my account',
    deletePurpose: 'Delete your account and everything in it, for good.',
    whatGoesHeading: "What's deleted",
    whatGoesPlan:
      'Your plan, with every account, payment, debt, budget and savings goal, and its history.',
    whatGoesAccount:
      'Your signed-in devices, your backup email, your two-step sign-in and your sign-in itself.',
    cantUndo: "It can't be undone. Download your data first if you want a copy.",
    whenGoneHeading: "When it's gone",
    whenGone:
      "It's deleted from PrePenny straight away. Copies in PrePenny's backups, and in the records of the services that run it, are gone within 30 days.",
    sharedHeading: 'Your shared plan',
    sharedWhat: (name: string) =>
      `You share a plan with ${name}. Deleting your account takes you out of it first, as Leave this plan does: every shared account stays with ${name} as it is, and everything only you see is deleted.`,
    sharedHistory: (name: string) =>
      `Your changes stay in ${name}'s Activity and History, as made by "Someone who has left". Your name, email address and account go.`,
    checkHeading: "Check it's you",
    checkLine: (email: string) =>
      `To delete your account, sign in again first. PrePenny sends a 6-digit code to ${email}.`,
    sendCode: 'Send me a code',
    sendingCode: 'Sending the code.',
    codeSent: (email: string) => `We've sent a 6-digit code to ${email}. It lasts 10 minutes.`,
    emailCodeLabel: 'Code from the email',
    confirmLabel: 'Type delete to confirm',
    confirmHint: "This can't be undone.",
    confirmMissing: 'Type delete to confirm, or go back to keep your account.',
    deleteButton: 'Delete my account and all my data',
    keepAccount: 'Keep my account',
    deleting: 'Deleting your account.',
    signInAgain: 'The check has run out. Send a new code, then try again.',
    notSignedIn: "You're not signed in, so your plan is kept only on this phone.",
    removeHere: 'Remove everything from this phone',
    removeTitle: 'Remove everything from this phone?',
    removeIntro:
      "Your plan and everything else PrePenny keeps on this phone go for good. It can't be undone.",
    removeConfirm: 'Yes, remove everything',
    removeKeep: 'No, keep it',
    haveAccount: 'Have an account? Sign in first to delete it.',
    signIn: 'Sign in',
    /** On the welcome, afterwards. */
    deleted:
      'Your account and all your data have been deleted, and nothing of yours is left on this phone. An email is on its way to say so.',
    deletedElsewhere: 'This account has been deleted, so nothing of it is left on this phone.',
    removed: 'Everything PrePenny kept on this phone has been removed.',
  },

  parts: {
    heading: 'Parts',
    intro: 'Every part of the app, filled in with the example plan, for checking the look.',
    whenShort: (amount: string, date: string) =>
      `The same plan with ${amount} less pay on ${date}, as What if will show it:`,
    loading: 'While the plan is worked out:',
    messages: 'Messages that can appear on any screen:',
    openSheet: 'Open a sheet',
    sheetTitle: 'Rent',
    undoMessage: 'Rent changed for this and all later ones.',
  },

  /**
   * The speed check (step 4p, D724): a page linked from nowhere, at
   * /speed/, that times PrePenny on the phone it's opened on, with the
   * example plan only, and sends nothing anywhere.
   */
  speedCheck: {
    heading: 'Speed check',
    /** What it's for, in one plain sentence (D213). */
    purpose:
      'Times how fast PrePenny is on this phone, using the example plan. Nothing is sent anywhere.',
    start: 'Start the speed check',
    startHint: 'Takes about 30 seconds. Keep this screen open until it finishes.',
    again: 'Check again',
    step: (step: number, of: number, what: string) => `Step ${step} of ${of}: ${what}`,
    steps: {
      phone: "this phone's speed",
      engine: 'the engine',
      home: 'Home opening',
      charts: 'the charts',
      change: 'a change',
    },
    /** Over the example plan while the check draws it. */
    drawing: 'The example plan, as the check draws it',
    resultsHeading: 'Results',
    /** The phone's own score on the speed test Chrome uses to match phones (D717). */
    phoneScore: (score: string) => `This phone's speed score: ${score}.`,
    phoneCompared: 'A £150 to £250 phone, such as a Galaxy A15, scores about 900.',
    timesFaster: (times: string) =>
      `So this phone is about ${times} times as fast, and on that phone each time below would be about ${times} times longer.`,
    timesSlower: (times: string) =>
      `So this phone is about ${times} times slower, and on that phone each time below would be shorter.`,
    aboutTheSame:
      'So this phone is about as fast, and on that phone each time below would be about the same.',
    engine: (time: string) => `The engine, 24 months of 100 payments: ${time}.`,
    homeFirst: (time: string) => `Home opening, charts included, the first time: ${time}.`,
    homeAgain: (time: string) => `Home opening again: ${time}.`,
    charts: (time: string) => `The three charts drawn: ${time}.`,
    change: (time: string) => `A change, Mark as paid, until the new figures show: ${time}.`,
    aim: (time: string) => `Aim: under ${time}.`,
    within: 'Within the aim.',
    slower: 'Slower than the aim.',
    middle: 'Each time is the middle of several tries.',
    milliseconds: (count: string) => `${count} milliseconds`,
    seconds: (count: string) => (count === '1' ? '1 second' : `${count} seconds`),
    about: (version: string, phone: string) => `PrePenny ${version}, ${phone}.`,
    copy: 'Copy the results',
    copied: 'Copied.',
    cantCopy: "Couldn't copy. Press and hold the results to copy them.",
    failed:
      "The check couldn't finish. Close this page, open it again and tap Start the speed check.",
  },
  notFound: {
    heading: "This page isn't here",
    /** What it's for, in one plain sentence (D213, step 2h). */
    purpose: 'The address may be mistyped, or the page has moved. Your plan is safe on this phone.',
    goHome: 'Go to Home',
  },
} as const;
