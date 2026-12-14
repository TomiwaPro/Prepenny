// @prepenny/engine: PrePenny's money engine. Pure TypeScript with no screens,
// no network, no storage and no clock: "today" and the bank holiday list are
// passed in (brief Part 5, ARCHITECTURE.md section 2).
//
// Step 1a: money, dates, bank holidays and repeating payments.
// Step 1b: the balance rule, lowest point, warnings, shortfalls and periods.
// Step 1c: editing, moving, skipping, ticking and undo.
// Step 1d: debts, currencies and credit cards, and "Only this week of the pattern".
// Step 1e: budgets, spends, Left to spend, savings goals and "Set aside".
// Step 1f: the take-home pay calculator, "I did overtime" and "I missed a shift".
// Step 1g: What if, the last day of work a payday covers, and speed.
// Step 2a: commands for adding and changing records, and the owner's answers to step 1g.
// Step 4n: "Your bank shows less than PrePenny expected", and taking it off spending money.
// Step 4p: the speed check's plan, shared by the engine's speed test and the app's speed page.

export { type Payday, type PaydayPay, workOutPayday } from './balance/payday.ts';
export { balanceAtEndOf, workOutPlan } from './balance/plan.ts';
export { paidDate } from './balance/ticks.ts';
export {
  ACCOUNT_KINDS,
  type Account,
  type AccountKind,
  type AccountPlan,
  type BalanceStatus,
  type BalanceUpdate,
  type DayBalance,
  type Flow,
  type LeftToSpend,
  type MainPayKind,
  type PayLaterLeft,
  type Plan,
  type PlanInput,
  type PlanRow,
  type PlanSettings,
  type RowKind,
  type Shortfall,
  type ShortOnDay,
  type Tick,
} from './balance/types.ts';
export {
  BUDGET_EVERY,
  BUDGET_LEAVES,
  type Budget,
  type BudgetAmountBefore,
  type BudgetBill,
  type BudgetEvery,
  type BudgetLeaves,
  type BudgetPeriod,
  type BudgetPlan,
  type OtherPaydays,
  type PaydaySchedule,
  type Spend,
} from './budgets/types.ts';
export {
  type BankHolidayCopy,
  bankHolidayVersion,
  checkBankHolidayCopy,
  isNewerBankHolidayVersion,
  sameBankHolidayList,
} from './dates/bank-holiday-copy.ts';
export {
  type BankHoliday,
  easterSunday,
  NATIONS,
  type Nation,
  usualBankHolidays,
} from './dates/bank-holiday-rules.ts';
export {
  BANK_HOLIDAY_LIMITS,
  BankHolidayCalendar,
  type BankHolidaySource,
  bankHolidayCalendar,
  type OfficialBankHolidays,
  type OfficialNationList,
  parseBankHolidayList,
} from './dates/bank-holidays.ts';
export {
  addDays,
  addMonths,
  type DateParts,
  type Day,
  dayFromParts,
  dayOfMonthOrLast,
  daysInMonth,
  FIRST_YEAR,
  FRIDAY,
  formatDate,
  isLeapYear,
  LAST_YEAR,
  lastDayOfMonth,
  MONDAY,
  monthFromNumber,
  monthNumber,
  monthNumberOfDay,
  parseDate,
  partsOfDay,
  SATURDAY,
  SUNDAY,
  THURSDAY,
  TUESDAY,
  WEDNESDAY,
  type Weekday,
  type WeekdayPosition,
  weekday,
  weekdayOfMonth,
} from './dates/day.ts';
export { type Moment, parseTime } from './dates/time.ts';
export {
  type BankHolidayLookup,
  isWeekend,
  isWorkingDay,
  LONGEST_RUN_WITHOUT_A_WORKING_DAY,
  lastWorkingDayOfMonth,
  workingDayOnOrAfter,
  workingDayOnOrBefore,
} from './dates/working-days.ts';
export { CARD_KINDS, COMPANY_LONGEST, isCard } from './debts/check.ts';
export { compareCardPayments } from './debts/compare.ts';
export {
  DEBTS_MONTHS_AHEAD,
  debtsLookAhead,
  workOutDebts,
} from './debts/debts.ts';
export {
  DEBT_END_YEARS,
  type DebtEnd,
  type DebtEndInput,
  type DebtEndLast,
  debtEnd,
} from './debts/end.ts';
export { endsByItself, isPayLaterCard, type KindRecords } from './debts/ends.ts';
export {
  PAY_LATER_EVERY,
  PAY_LATER_YEARS_AHEAD,
  type PayLaterEvery,
  type PayLaterInput,
  type PayLaterPayment,
  type PayLaterPlan,
  payLaterLatest,
  payLaterPlan,
  payLaterSchedule,
} from './debts/pay-later.ts';
export {
  type CardComparison,
  type CardComparisonInput,
  type CardUse,
  DEBT_KINDS,
  type Debt,
  type DebtKind,
  type DebtPaymentRow,
  type DebtPlan,
  type DebtRow,
  type DebtStatementRow,
  type DebtsInput,
  type DebtsPlan,
  type MinimumRule,
  type OverLimit,
  type PayingOff,
} from './debts/types.ts';
export { editPlan } from './edit/edit.ts';
export {
  addPurchase,
  type ChangedPurchase,
  changePurchase,
  type NewPurchase,
  type PurchasePayments,
} from './edit/purchase.ts';
export { applyWrites, sameValue } from './edit/records.ts';
export type {
  AccountEdits,
  BudgetEdits,
  DebtEdits,
  Edit,
  EditCommand,
  EditInput,
  GoalEdits,
  JustThisOneEdits,
  NewBudget,
  NewGoal,
  NewOtherHalf,
  NewSeries,
  PaymentRef,
  PayProfileEdits,
  PayWeekEdits,
  PlanRecords,
  RecordWrite,
  SpendingCut,
  ThisAndLaterEdits,
  TickInUpdate,
} from './edit/types.ts';
export { EngineInputError } from './errors.ts';
export { workOutGoals } from './goals/goals.ts';
export type { Goal, GoalPlan, GoalRow, GoalsInput, GoalsPlan } from './goals/types.ts';
export { fromOtherCurrency, type MinorUnits, toOtherCurrency } from './money/currency.ts';
export {
  type Decimal,
  divideRounded,
  multiplyDecimals,
  parseDecimal,
  roundDecimal,
} from './money/decimal.ts';
export {
  checkPence,
  checkPenceNotNegative,
  formatPounds,
  isPence,
  multiplyPence,
  multiplyToPence,
  type Pence,
  parsePounds,
  poundsToPence,
  sumPence,
} from './money/pence.ts';
export {
  payAdjustmentForOne,
  type TaxForPeriod,
  type TaxTable,
  taxForPeriod,
} from './pay/income-tax.ts';
export { employeeNationalInsurance, niRound } from './pay/national-insurance.ts';
export {
  checkPayslip,
  PAYSLIP_FIGURES,
  type Payslip,
  type PayslipCheck,
  type PayslipDifference,
  type PayslipFigure,
  takeHomeAsEstimate,
} from './pay/payslip.ts';
export {
  coveredToFromDates,
  lastDayCovered,
  type PayChange,
  workOutPayChange,
} from './pay/shifts.ts';
export {
  checkStudentLoans,
  studentLoanDeduction,
  studentLoanThreshold,
} from './pay/student-loans.ts';
export {
  checkSettings,
  type PayPeriod,
  payPeriodOf,
  pensionOn,
  workOutTakeHome,
} from './pay/take-home.ts';
export { parseTaxCode, type TaxCode } from './pay/tax-code.ts';
export {
  checkTaxYear,
  checkTaxYearFiles,
  PAY_FREQUENCIES,
  type PayFrequency,
  type SourcedFigure,
  STUDENT_LOAN_PLANS,
  type StudentLoanPlan,
  TAX_REGIMES,
  TAX_YEAR_FILES,
  type TaxBand,
  type TaxRegime,
  type TaxYear,
  type TaxYearCheck,
  type TaxYearFile,
  taxYearFor,
  taxYearName,
  taxYearsOf,
} from './pay/tax-year.ts';
export {
  type CoveredTo,
  type EstimateReason,
  type FixedPay,
  hasShiftDetails,
  type OtherDeduction,
  PAY_LINE_KINDS,
  type PayAdjustment,
  type PayAdjustmentWithDetails,
  type PayLine,
  type PayLineKind,
  type PayProfile,
  type PaySettings,
  type PayWeek,
  type Pension,
  type TakeHome,
  type TakeHomeInput,
  type WorkedPayLine,
  type YearSoFar,
} from './pay/types.ts';
export {
  type AccountPeriods,
  groupIntoPeriods,
  type PeriodGrouping,
  type PlanPeriod,
  type PlanPeriods,
} from './periods/periods.ts';
export {
  type FromToday,
  type FromTodayRequest,
  type PaymentDays,
  startFromToday,
} from './schedule/from-today.ts';
export {
  type HolidayMove,
  type HolidayMovesRequest,
  movedByNewBankHolidays,
  type RuleMove,
  type RuleMoveReason,
  type RuleMoveRequest,
  ruleMoveOf,
} from './schedule/holiday-moves.ts';
export {
  applyHolidayRule,
  type PaymentNumberOfRequest,
  type PaymentNumberRequest,
  type PaymentsRequest,
  paymentByNumber,
  paymentNumberOf,
  workOutPayments,
} from './schedule/payments.ts';
export {
  type Direction,
  type EndRule,
  type HolidayRule,
  type MonthlyDay,
  PAYMENT_TYPES,
  type Payment,
  type PaymentChange,
  type PaymentType,
  type Schedule,
  type Series,
  type SetAside,
} from './schedule/types.ts';
export {
  SPEED_CHECK_MONTHS,
  SPEED_CHECK_SERIES,
  SPEED_CHECK_TODAY,
  speedCheckPlan,
} from './speed/speed-check-plan.ts';
export { type BalanceDifference, balanceDifference } from './spending/difference.ts';
export {
  isSpendingMoney,
  type SpendingOffer,
  type SpendingUnit,
  type SpendingWeek,
  spendingMoneyOffer,
} from './spending/take-off.ts';
export {
  type AccountOutcome,
  type DebtOutcome,
  type GoalOutcome,
  type WhatIf,
  type WhatIfInput,
  type WhatIfSide,
  whatIf,
} from './whatif/whatif.ts';
