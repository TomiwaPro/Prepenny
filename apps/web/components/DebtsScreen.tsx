'use client';

// The Debts tab (brief 4.6, the Debts sketch in ARCHITECTURE.md 4.6): what
// it's for in one plain sentence (D213), Owed now across every open debt
// (D99), then each debt in the order it's paid off, with what's left now,
// "Paid off on" or what's still left at the end, looking 24 months ahead
// (D43), its progress and "Estimate" where it depends on one (D100). A card
// with a limit says what's used of it, and when the plan takes it over the
// limit, in words (step 4m, D675). Each opens its own page. With no debts,
// it says so, with "Add a debt". A pay-later company's debts are together
// under its name, with what's left on them in all, each still saying when
// it's paid off (step 5b-3, D847).

import Link from 'next/link';
import { useState } from 'react';
import { hasPartner, partnerOf } from '../data/shared-plan.ts';
import { formatDay } from '../lib/dates.ts';
import {
  type DebtsEntry,
  type DebtsView,
  type DebtView,
  debtsByCompany,
  type LimitView,
} from '../lib/debts-view.ts';
import { formatIn, formatMoney } from '../lib/money.ts';
import { recordAddress } from '../lib/record-id.ts';
import { owedWhy, owingCount } from '../lib/why.ts';
import { strings } from '../strings/en-GB.ts';
import { useShared } from './ChangedBy.tsx';
import { DebtFreeChart } from './DebtFreeChart.tsx';
import { DebtSheet } from './DebtSheet.tsx';
import formStyles from './Form.module.css';
import { EstimateTag, ProgressBar, ScreenHeader } from './ScreenParts.tsx';
import styles from './Screens.module.css';
import { useScreenView } from './useScreenView.ts';
import { WhyButton, WhySheet } from './Why.tsx';

const t = strings.debts;

/** "Paid off on Thu 29 Oct", "Paid off", or "£225.25 still left on Wed 25 Oct 2028". */
export function paidOffWords(debt: DebtView, view: { today: string; to: string }): string {
  const day = (date: string) => formatDay(date, view.today);
  if (debt.paidOffNow) return t.paidOff;
  if (debt.paidOffOn !== null) return t.paidOffOn(day(debt.paidOffOn));
  return t.stillLeft(formatIn(debt.leftAtEnd ?? debt.leftNow, debt.currency), day(view.to));
}

/**
 * One warning at a time (VOICE.md): "£12.00 over the limit now." or, when
 * it isn't over now, "£12.00 over the limit on Fri 20 Nov." Null when the
 * plan never takes it over. Numbers only, never advice (brief Part 3, principle 10).
 */
export function overLimitWords(limit: LimitView, currency: string, today: string): string | null {
  if (limit.overNow !== null) return t.overNow(formatIn(limit.overNow, currency));
  if (limit.overOn === null) return null;
  return t.overOn(formatIn(limit.overOn.amount, currency), formatDay(limit.overOn.date, today));
}

/** "£420.99 of £1,200.00 used" (step 4m, question 17). */
export function usedWords(limit: LimitView, currency: string): string {
  return t.used(formatIn(limit.used, currency), formatIn(limit.limit, currency));
}

function LimitLines({ debt, today }: { readonly debt: DebtView; readonly today: string }) {
  const limit = debt.limit;
  if (limit === null || debt.closed) return null;
  const over = overLimitWords(limit, debt.currency, today);
  return (
    <>
      <span className={`${styles.second} num`} data-testid="card-used">
        {usedWords(limit, debt.currency)}
      </span>
      {over === null ? null : (
        <span className={`${styles.overLimit} num`} data-testid="over-limit">
          {over}
        </span>
      )}
    </>
  );
}

function DebtItem({ debt, view }: { readonly debt: DebtView; readonly view: DebtsView }) {
  const shared = useShared();
  return (
    <li data-testid="debt" data-debt={debt.name}>
      <Link className={styles.rowLink} href={recordAddress('/app/debt/', debt.id)}>
        <span className={styles.rowBody}>
          <span className={styles.rowTop}>
            <span className={styles.rowName}>{debt.name}</span>
            <span className={`${styles.rowAmount} num`}>
              {formatIn(debt.leftNow, debt.currency)}
            </span>
          </span>
          {debt.currency === 'GBP' ? null : (
            <span className={`${styles.second} num`}>
              {t.about(formatMoney(debt.leftNowInPounds))}
            </span>
          )}
          <span className={styles.line}>
            {debt.closed ? t.closedLine : paidOffWords(debt, view)}
          </span>
          <LimitLines debt={debt} today={view.today} />
          {shared === null || !hasPartner(shared) ? null : (
            <span className={styles.second} data-testid="debt-who-sees">
              {shared.sharedDebts.has(debt.id)
                ? strings.together.sharedWith(partnerOf(shared)?.name ?? strings.share.someone)
                : strings.together.onlyYou}
            </span>
          )}
          {debt.isEstimate && !debt.closed ? (
            <span>
              <EstimateTag />
            </span>
          ) : null}
          <ProgressBar percent={debt.percentPaid} words={t.percentPaid(debt.percentPaid)} />
        </span>
        <span className={styles.arrow} aria-hidden="true" />
      </Link>
    </li>
  );
}

/** A pay-later company: its name, what's left on its debts in all, then each one (D847). */
function CompanyGroup({
  entry,
  view,
}: {
  readonly entry: Extract<DebtsEntry, { kind: 'company' }>;
  readonly view: DebtsView;
}) {
  return (
    <li data-testid="company" data-company={entry.company}>
      <div className={styles.companyHead}>
        <h3 className={styles.companyName}>{entry.company}</h3>
        <p className={`${styles.companyLeft} num`}>{t.leftInAll(formatMoney(entry.left))}</p>
      </div>
      <ul className={`${styles.list} ${styles.companyList}`} aria-label={entry.company}>
        {entry.debts.map((debt) => (
          <DebtItem key={debt.id} debt={debt} view={view} />
        ))}
      </ul>
    </li>
  );
}

/**
 * Owed now, with "? Why" for how it adds up (D628), and the debt-free chart
 * under it (D626): the figure, how many debts, then the chart.
 */
function OwedNow({ view }: { readonly view: DebtsView }) {
  const [why, setWhy] = useState(false);
  const sheet = owedWhy(view);
  return (
    <section className={styles.card} data-testid="owed-now">
      <div className={styles.cardHead}>
        <span className={styles.labelRow}>
          <h2 className={styles.label}>{t.owedNow}</h2>
          <WhyButton title={sheet.title} testId="owed-why" onOpen={() => setWhy(true)} />
        </span>
        {view.owedNowIsEstimate ? <EstimateTag /> : null}
      </div>
      <p className={`${styles.figure} num`}>{formatMoney(view.owedNow)}</p>
      {/* The debts in the figure above: still owed, as its "? Why" counts them (step 4q). */}
      <p className={styles.second}>{t.count(owingCount(view))}</p>
      {view.freeChart === null ? null : <DebtFreeChart chart={view.freeChart} />}
      <WhySheet open={why} {...sheet} onClose={() => setWhy(false)} />
    </section>
  );
}

export function DebtsScreen() {
  const { view, failed } = useScreenView('debts');
  const [adding, setAdding] = useState(false);
  return (
    <>
      <ScreenHeader heading={t.heading} purpose={t.purpose} />
      {view === null ? (
        <p className={styles.card} role={failed ? 'alert' : undefined}>
          {failed ? strings.errors.plan : t.loading}
        </p>
      ) : view.debts.length === 0 && view.closed.length === 0 ? (
        <section className={styles.card} data-testid="no-debts">
          <h2 className={styles.cardTitle}>{t.noDebts}</h2>
          <p className={styles.line}>{t.noDebtsLine}</p>
        </section>
      ) : (
        <>
          <OwedNow view={view} />
          {view.debts.length === 0 ? null : (
            <section className={styles.card} aria-labelledby="each-debt">
              <h2 id="each-debt" className={styles.cardTitle}>
                {t.eachDebt}
              </h2>
              <ul className={styles.list} data-testid="debts">
                {debtsByCompany(view.debts).map((entry) =>
                  entry.kind === 'debt' ? (
                    <DebtItem key={entry.debt.id} debt={entry.debt} view={view} />
                  ) : (
                    <CompanyGroup key={`company ${entry.company}`} entry={entry} view={view} />
                  ),
                )}
              </ul>
            </section>
          )}
        </>
      )}
      <button
        type="button"
        className={formStyles.main}
        aria-haspopup="dialog"
        onClick={() => setAdding(true)}
      >
        {t.add}
      </button>
      {view !== null && view.closed.length > 0 ? (
        <section className={styles.card} aria-labelledby="closed-debts">
          <h2 id="closed-debts" className={styles.cardTitle}>
            {t.closedHeading}
          </h2>
          <ul className={styles.list}>
            {view.closed.map((debt) => (
              <DebtItem key={debt.id} debt={debt} view={view} />
            ))}
          </ul>
        </section>
      ) : null}
      <DebtSheet open={adding} debt={null} onClose={() => setAdding(false)} />
    </>
  );
}
