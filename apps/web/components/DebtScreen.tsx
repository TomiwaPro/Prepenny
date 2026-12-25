'use client';

// One debt (brief 4.6, the "One debt" sketch in ARCHITECTURE.md 4.6), at
// /app/debt/#id=… (ARCHITECTURE.md 5, step 3c): what's left now, in both currencies
// for a debt in another one (D99), "Paid off on" and its progress, a credit
// card's interest and minimum as estimates (D101, D104, D106), every linked
// payment with what's left after it, and the actions: Update from statement
// (D62, D103), Change the rate, Add a payment, Change its details and
// Close. A card's or a loan's payments end by themselves once it's paid
// off, the last one saying it's what's left (step 5b-5, D862). A pay-later
// purchase's payment bigger than what's left says by how much, with the
// one-tap fix "Make it £20.99 and stop after it" (D63). A credit card with a
// statement day can compare ways to pay, as numbers only (D102). A card with
// a limit says what's used of it, and when the plan takes it over, in words
// (step 4m, D675). A pay-later debt that isn't a card has Change its
// payments, typed as the pay-later app shows them (step 5b-3, D848); with
// its company, that's how it's kept up to date, in place of Update from
// statement, and its kind says the company: "Pay later from Klarna" (D856).
//
// From the owner's answers to step 2f: tapping a payment opens the same edit
// sheet as on Coming up; the fix says first which later payments it also
// removes; and closing the debt asks whether to remove its planned payments.

import { useEffect, useState } from 'react';
import { hasPartner } from '../data/shared-plan.ts';
import { dateTile, formatDay } from '../lib/dates.ts';
import type { DebtPaymentView, DebtRowView, DebtsView, DebtView } from '../lib/debts-view.ts';
import { formatIn, formatMoney, perPoundWords } from '../lib/money.ts';
import { namesWords } from '../lib/names.ts';
import { useRecordId } from '../lib/record-id.ts';
import { refusalMessage } from '../lib/refusals.ts';
import type { RowView } from '../lib/rows.ts';
import { strings } from '../strings/en-GB.ts';
import { AddPaymentSheet } from './AddPaymentSheet.tsx';
import { useShared } from './ChangedBy.tsx';
import { CompareCard } from './CompareCard.tsx';
import { ConfirmSheet } from './ConfirmSheet.tsx';
import { DebtSheet } from './DebtSheet.tsx';
import { overLimitWords, paidOffWords, usedWords } from './DebtsScreen.tsx';
import { Problem } from './Fields.tsx';
import formStyles from './Form.module.css';
import { focusUndoBar } from './focusUndo.ts';
import { useWarmUp } from './Later.tsx';
// Fetched the first time a payment is opened, or once the screen shows (step 4p, D720).
import { EditSheet, SCREEN_SHEETS } from './LaterSheets.tsx';
import { PaymentRow } from './PaymentRow.tsx';
import { usePlanActions } from './PlanProvider.tsx';
import { PurchaseSheet } from './PurchaseSheet.tsx';
import { RateSheet } from './RateSheet.tsx';
import { EstimateTag, ProgressBar, ScreenHeader } from './ScreenParts.tsx';
import styles from './Screens.module.css';
import { StatementSheet } from './StatementSheet.tsx';
import { useEditSheet } from './useEditSheet.ts';
import { useScreenView } from './useScreenView.ts';
import { WhoSees } from './WhoSees.tsx';

const t = strings.debt;

type Open = 'statement' | 'payments' | 'rate' | 'payment' | 'details' | 'close' | null;

/** The one-tap fix under a payment that's more than what's left (D63). */
function Fix({ row, debtName }: { readonly row: DebtPaymentView; readonly debtName: string }) {
  const { makeChanges } = usePlanActions();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const fix = row.fix;
  if (fix === null) return null;
  const amount = formatMoney(fix.amount);
  return (
    <div className={formStyles.withHint} data-testid="fix">
      <button
        type="button"
        className={formStyles.outlined}
        aria-disabled={busy}
        aria-describedby={`fix-${row.key.replace(/\W/g, '-')}`}
        onClick={async () => {
          if (busy) return;
          setBusy(true);
          setProblem(null);
          const message = t.fixed(row.name, amount);
          const outcome = await makeChanges(fix.commands, {
            full: message,
            short: strings.undo.short.changed(row.name),
          });
          setBusy(false);
          if (outcome.ok) focusUndoBar(message);
          else setProblem(refusalMessage(outcome.code));
        }}
      >
        {t.fix(amount)}
      </button>
      <p id={`fix-${row.key.replace(/\W/g, '-')}`} className={formStyles.hint}>
        {t.alsoRemoves(debtName, fix.alsoRemoves.count, fix.alsoRemoves.continues)}
      </p>
      <Problem text={problem} />
    </div>
  );
}

function Row({
  row,
  debt,
  today,
  onOpen,
}: {
  readonly row: DebtRowView;
  readonly debt: DebtView;
  readonly today: string;
  readonly onOpen: (row: RowView) => void;
}) {
  const day = formatDay(row.date, today);
  const left = (amount: number, paidOff: boolean) =>
    paidOff ? strings.debts.paidOff : t.left(formatIn(amount, debt.currency));
  if (row.kind === 'statement') {
    return (
      <PaymentRow
        testId="debt-row"
        tile={dateTile(row.date)}
        name={t.interestRow}
        second={day}
        third={row.minimum === null ? null : t.minimumRow(formatIn(row.minimum, debt.currency))}
        amount={`+${formatIn(row.interest, debt.currency)}`}
        moneyIn={false}
        left={left(row.leftAfter, false)}
        status={null}
      />
    );
  }
  const when = row.ticked
    ? strings.rows.paid(day)
    : row.isEstimate
      ? strings.rows.estimate(day)
      : day;
  return (
    <PaymentRow
      testId="debt-row"
      tile={dateTile(row.date)}
      name={row.name}
      second={
        debt.currency === 'GBP' ? when : t.secondForeign(when, formatIn(row.inDebt, debt.currency))
      }
      third={
        row.cutFrom !== null
          ? t.lastPayment
          : row.moreThanLeft === null
            ? null
            : t.moreThanLeft(formatIn(row.moreThanLeft, debt.currency))
      }
      amount={formatMoney(-row.amount)}
      moneyIn={false}
      left={left(row.leftAfter, row.paidOff)}
      status={null}
      extra={<Fix row={row} debtName={debt.name} />}
      {...(row.edit === null
        ? {}
        : { rowKey: row.edit.key, onOpen: () => row.edit !== null && onOpen(row.edit) })}
    />
  );
}

function CardDetails({ debt, today }: { readonly debt: DebtView; readonly today: string }) {
  const card = debt.card;
  if (card === null) return null;
  const money = (amount: number) => formatIn(amount, debt.currency);
  const lines: string[] = [];
  lines.push(card.interestRate === null ? t.noRate : t.rateAYear(card.interestRate));
  if (card.zeroInterestUntil !== null) {
    lines.push(t.zeroUntil(formatDay(card.zeroInterestUntil, today)));
  }
  if (card.statementDay !== null) {
    lines.push(t.statementDay(strings.dates.ordinal(card.statementDay)));
  }
  const rule = card.minimumRule;
  if (rule?.kind === 'rule') lines.push(t.minimumRule(rule.percent, money(rule.atLeast)));
  if (rule?.kind === 'typed') lines.push(t.minimumTyped(money(rule.amount)));
  return (
    <section className={styles.card} aria-labelledby="card-details" data-testid="card-details">
      <h2 id="card-details" className={styles.cardTitle}>
        {t.card}
      </h2>
      {lines.map((line) => (
        <p key={line} className={styles.line}>
          {line}
        </p>
      ))}
      {card.nextStatement === null ? null : (
        <>
          <p className={styles.second}>
            {t.nextStatement(
              formatDay(card.nextStatement.date, today),
              money(card.nextStatement.interest),
            )}
          </p>
          {card.nextStatement.minimum === null ? null : (
            <p className={styles.second}>{t.nextMinimum(money(card.nextStatement.minimum))}</p>
          )}
        </>
      )}
    </section>
  );
}

/**
 * A card's limit (step 4m, D669 to D672): "£420.99 of £1,200.00 used", what
 * that is, and one warning at a time when the plan takes it over. Nothing
 * for a card with no limit typed in, so it looks as it did.
 */
function LimitCard({ debt, today }: { readonly debt: DebtView; readonly today: string }) {
  const limit = debt.limit;
  if (limit === null || debt.closed) return null;
  const over = overLimitWords(limit, debt.currency, today);
  return (
    <section className={styles.card} aria-labelledby="card-limit" data-testid="card-limit">
      <h2 id="card-limit" className={styles.cardTitle}>
        {t.limit}
      </h2>
      <p className={`${styles.line} num`}>{usedWords(limit, debt.currency)}</p>
      <p className={`${styles.second} num`}>
        {limit.spent > 0 && limit.budgets.length > 0
          ? t.usedSpent(formatIn(limit.spent, debt.currency), namesWords(limit.budgets))
          : t.usedOwed}
      </p>
      {over === null ? null : (
        <p className={`${styles.overLimit} num`} data-testid="over-limit">
          {over}
        </p>
      )}
    </section>
  );
}

/** Who sees the debt, in a shared plan (D65, D463): nothing in a plan of one's own. */
function WhoSeesCard({ debt }: { readonly debt: DebtView }) {
  const shared = useShared();
  if (shared === null || !hasPartner(shared) || debt.closed) return null;
  return (
    <section className={styles.card} aria-labelledby="who-sees-debt">
      <h2 id="who-sees-debt" className={styles.cardTitle}>
        {strings.together.whoSeesHeading}
      </h2>
      <WhoSees what="debt" id={debt.id} name={debt.name} />
    </section>
  );
}

function OneDebt({
  debt,
  view,
  version,
}: {
  readonly debt: DebtView;
  readonly view: DebtsView;
  readonly version: number | null;
}) {
  const { makeChange, makeChanges } = usePlanActions();
  const sheet = useEditSheet(version);
  const planned = debt.planned;
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const money = (amount: number) => formatIn(amount, debt.currency);
  // Which of the three kinds it is (D856), with its company if it has one.
  const company = debt.debt.company;
  const kind = strings.setup.debts.kinds[debt.choice].label;
  const kindWords = company === undefined ? kind : t.fromCompany(kind, company);
  const names: Readonly<Record<string, string>> = t.currencyNames;
  // A purchase with its company is kept up to date by its payments, as the
  // pay-later app shows them, not a statement (D848). One made before step
  // 5b-3 keeps Update from statement, and changes into the new form here,
  // and so does a card: one with a payment that never ends (D851).
  const byPayments = debt.byPayments;
  return (
    <>
      <p className={styles.second}>
        {debt.currency === 'GBP'
          ? kindWords
          : t.kind(kindWords, names[debt.currency] ?? debt.currency)}
      </p>
      <section className={styles.card} data-testid="left-now">
        <div className={styles.cardHead}>
          <h2 className={styles.label}>{t.leftNow}</h2>
          {debt.leftNowIsEstimate ? <EstimateTag /> : null}
        </div>
        <p className={`${styles.figure} num`}>{money(debt.leftNow)}</p>
        {debt.rate === null ? null : (
          <p className={`${styles.second} num`}>
            {t.aboutAt(formatMoney(debt.leftNowInPounds), perPoundWords(debt.rate, debt.currency))}
          </p>
        )}
        {debt.interestNotIncluded ? <p className={styles.second}>{t.interestNotIncluded}</p> : null}
        {debt.interestSinceUpdate > 0 ? (
          <p className={styles.second}>{t.interestIncluded(money(debt.interestSinceUpdate))}</p>
        ) : null}
        <hr className={styles.rule} />
        <p className={styles.line}>{debt.closed ? t.closedNote : paidOffWords(debt, view)}</p>
        {debt.isEstimate && !debt.closed ? (
          <p>
            <EstimateTag />
          </p>
        ) : null}
        <ProgressBar
          percent={debt.percentPaid}
          words={strings.debts.percentPaid(debt.percentPaid)}
        />
        <p className={`${styles.second} num`}>
          {t.paidOfStarted(money(debt.paidSoFar), money(debt.startingBalance))}
        </p>
      </section>

      <LimitCard debt={debt} today={view.today} />

      <WhoSeesCard debt={debt} />

      <CardDetails debt={debt} today={view.today} />

      <section className={styles.card} aria-labelledby="debt-payments">
        <h2 id="debt-payments" className={styles.cardTitle}>
          {t.payments}
        </h2>
        {debt.rows.length === 0 ? (
          <p className={styles.line}>{t.noPayments}</p>
        ) : (
          <>
            <p className={styles.second}>{t.paymentsIntro}</p>
            <ul className={styles.list} data-testid="debt-rows">
              {debt.rows.map((row) => (
                <Row key={row.key} row={row} debt={debt} today={view.today} onOpen={sheet.open} />
              ))}
            </ul>
            <p className={styles.second}>{t.toChange}</p>
          </>
        )}
      </section>

      {debt.closed ? null : (
        <section className={styles.actions} aria-label={t.actions}>
          {byPayments ? null : (
            <button
              type="button"
              className={formStyles.main}
              aria-haspopup="dialog"
              onClick={() => setOpen('statement')}
            >
              {t.updateFromStatement}
            </button>
          )}
          {debt.purchase ? (
            <button
              type="button"
              className={byPayments ? formStyles.main : formStyles.outlined}
              aria-haspopup="dialog"
              onClick={() => setOpen('payments')}
            >
              {t.changePayments}
            </button>
          ) : null}
          {debt.rate === null ? null : (
            <button
              type="button"
              className={formStyles.outlined}
              aria-haspopup="dialog"
              onClick={() => setOpen('rate')}
            >
              {t.changeRate}
            </button>
          )}
          <button
            type="button"
            className={formStyles.outlined}
            aria-haspopup="dialog"
            onClick={() => setOpen('payment')}
          >
            {t.addPayment}
          </button>
          <button
            type="button"
            className={formStyles.outlined}
            aria-haspopup="dialog"
            onClick={() => setOpen('details')}
          >
            {t.changeDetails}
          </button>
          <button
            type="button"
            className={formStyles.quiet}
            aria-haspopup="dialog"
            onClick={() => setOpen('close')}
          >
            {t.close}
          </button>
        </section>
      )}

      {debt.card?.compare === null || debt.card === null || debt.closed ? null : (
        <CompareCard debtId={debt.id} currency={debt.currency} start={debt.card.compare} />
      )}

      <StatementSheet open={open === 'statement'} debt={debt} today={view.today} onClose={close} />
      {debt.purchase ? (
        <PurchaseSheet open={open === 'payments'} debt={debt} today={view.today} onClose={close} />
      ) : null}
      {debt.rate === null ? null : <RateSheet open={open === 'rate'} debt={debt} onClose={close} />}
      <AddPaymentSheet
        open={open === 'payment'}
        onClose={close}
        preset={{ direction: 'out', name: debt.name, type: 'debt', link: `debt:${debt.id}` }}
      />
      <DebtSheet open={open === 'details'} debt={debt.debt} onClose={close} />
      <ConfirmSheet
        open={open === 'close'}
        title={strings.closing.debtTitle}
        intro={strings.closing.debtIntro}
        confirm={strings.closing.debtConfirm}
        keep={strings.closing.keep}
        question={
          planned === null
            ? null
            : strings.closing.alsoRemove(planned.removing.count, planned.removing.continues)
        }
        answers={
          planned === null
            ? null
            : (() => {
                const one = !planned.removing.continues && planned.removing.count === 1;
                return { yes: strings.closing.removeYes(one), no: strings.closing.removeNo(one) };
              })()
        }
        onConfirm={(yes) =>
          yes && planned !== null
            ? makeChanges([...planned.commands, { kind: 'close-debt', debtId: debt.id }], {
                full: strings.closing.debtClosedAndRemoved(debt.name),
                short: strings.undo.short.closed(debt.name),
              })
            : makeChange(
                { kind: 'close-debt', debtId: debt.id },
                strings.closing.debtClosed(debt.name),
              )
        }
        onClose={(changed, yes) => {
          close();
          if (changed) {
            focusUndoBar(
              yes
                ? strings.closing.debtClosedAndRemoved(debt.name)
                : strings.closing.debtClosed(debt.name),
            );
          }
        }}
      />
      <EditSheet row={sheet.editing} today={view.today} onClose={sheet.close} />
    </>
  );
}

export function DebtScreen() {
  const id = useRecordId();
  const { view, version, failed } = useScreenView('debts');
  useWarmUp(view !== null, SCREEN_SHEETS);
  const debt =
    view === null ? null : ([...view.debts, ...view.closed].find((one) => one.id === id) ?? null);
  const back = { label: t.back, href: '/app/debts/' };
  const name = debt?.name ?? null;
  // The page's title names the debt, as its heading does (WCAG 2.4.2, step 2h).
  useEffect(() => {
    document.title = strings.app.title(name ?? strings.debts.heading);
  }, [name]);
  if (view === null) {
    return (
      <>
        <ScreenHeader heading={strings.debts.heading} purpose={t.purpose} back={back} />
        {failed ? (
          <p key="failed" className={styles.card} role="alert">
            {strings.errors.plan}
          </p>
        ) : (
          <p key="loading" className={styles.card}>
            {strings.debts.loading}
          </p>
        )}
      </>
    );
  }
  if (debt === null) {
    return (
      <>
        <ScreenHeader heading={strings.debts.heading} purpose={t.purpose} back={back} />
        <p className={styles.card}>{t.notFound}</p>
      </>
    );
  }
  return (
    <>
      <ScreenHeader heading={debt.name} purpose={t.purpose} back={back} />
      <OneDebt debt={debt} view={view} version={version} />
    </>
  );
}
