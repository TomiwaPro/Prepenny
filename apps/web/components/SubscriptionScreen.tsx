'use client';

// The Subscription screen, under More (steps 5b to 5d, brief 4.17, D760 to
// D772, D818 to D824, D880): where the person is, what they pay and when, and what
// they can do: in the free trial or after it, Subscribe, at the founders'
// price while places are left; once subscribed, "Can't afford it this
// month" in the month before a payment (one tap, no questions), change the
// day of the month they pay, update their card or see receipts on Stripe's
// own portal, and cancel in two taps; once cancelled, keep it after all.
// Free months from friends and support say what they did. A place through an
// employer or housing association says until when, and can be given back
// (step 5d, D880). Prices always say what they are in weeks too. Payments happen on Stripe's own pages; no
// Stripe script runs here.
//
// Coming back from Stripe's page (?back=paid), it looks at the account until
// Stripe's message has arrived, so "You've subscribed to Solo." is true when
// it shows.

import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { weeklyPence } from '../../../supabase/functions/billing/rules.ts';
import { lookAgainNow } from '../data/sync.ts';
import { useAccount } from '../lib/account.ts';
import {
  affordNow,
  askBilling,
  type Billing,
  daysLeft,
  dayWords,
  type Every,
  firstPaymentWords,
  foundersOffered,
  freeUntil,
  type GivenMonth,
  goTo,
  type Kind,
  type Problem,
  phoneTrialEndsAt,
  priceWords,
  problemWords,
  useBilling,
} from '../lib/billing.ts';
import { formatMoney } from '../lib/money.ts';
import { strings } from '../strings/en-GB.ts';
import { ChoiceList } from './ChoiceList.tsx';
import formStyles from './Form.module.css';
import { GiveBackSheet } from './GiveBackSheet.tsx';
import { usePlan, usePlanActions } from './PlanProvider.tsx';
import { ScreenHeader } from './ScreenParts.tsx';
import styles from './Screens.module.css';
import { Sheet } from './Sheet.tsx';
import {
  CancelSheet,
  DayChoice,
  DaySheet,
  kindName,
  partnerInside,
  usePartnerName,
} from './SubscriptionParts.tsx';
import { useLimit, useNow } from './useLimit.ts';

const t = strings.billing;

type Back = 'paid' | 'not-paid' | 'portal' | null;

/** What a free month from a friend or support did, in words (D820). */
function givenWords(last: GivenMonth, covered: boolean): string | null {
  if (last.why === 'afford') return null;
  const who = t.givenWho[last.why];
  if (last.accessUntil !== null) return t.givenAccess(who, dayWords(last.accessUntil));
  if (last.how === 'let-go') return t.givenLetGo(who);
  // A partner's Couple pays for them: the month moves that payment (D826).
  if (last.movedTo !== null)
    return (covered ? t.givenMovedCouple : t.givenMoved)(who, dayWords(last.movedTo));
  return t.givenWaiting(who);
}

/** The day after the next payday, so the payment lands just after pay (brief 4.17); the 1st otherwise. */
function suggestedDay(until: string | null): number {
  if (until === null) return 1;
  const next = Number(until.slice(8, 10)) + 1;
  return next >= 1 && next <= 28 ? next : 1;
}

export function SubscriptionScreen() {
  const account = useAccount();
  const billing = useBilling();
  const limit = useLimit();
  const partner = usePartnerName();
  const now = useNow();
  const { loaded } = usePlanActions();
  const plan = usePlan();
  const [back, setBack] = useState<Back>(null);
  const [subscribing, setSubscribing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [changingDay, setChangingDay] = useState(false);
  const [givingBack, setGivingBack] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [waitedLong, setWaitedLong] = useState(false);
  const saidRef = useRef<HTMLParagraphElement>(null);

  // Where the person came from: Stripe's page, or an ask to subscribe.
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search);
    const from = asked.get('back');
    if (from === 'paid' || from === 'not-paid' || from === 'portal') setBack(from);
    if (asked.has('subscribe')) setSubscribing(true);
    if (window.location.search !== '')
      window.history.replaceState(null, '', window.location.pathname);
  }, []);

  // The account, looked at straight away here, and again every 2 seconds
  // for a minute after paying, until Stripe's message has arrived.
  const look = useCallback(() => lookAgainNow(), []);
  useEffect(() => {
    void look();
  }, [look]);
  const paidAndHeard = billing?.access === 'own' && billing.own !== null;
  useEffect(() => {
    if (back !== 'paid' || paidAndHeard) return;
    let tries = 0;
    const every = setInterval(() => {
      tries += 1;
      if (tries >= 30) {
        clearInterval(every);
        setWaitedLong(true);
        return;
      }
      void look();
    }, 2000);
    return () => clearInterval(every);
  }, [back, paidAndHeard, look]);

  useEffect(() => {
    if (said !== null) saidRef.current?.focus();
  }, [said]);

  const header = (
    <ScreenHeader
      heading={t.heading}
      purpose={t.purpose}
      back={{ label: t.back, href: '/app/more/' }}
    />
  );

  if (loaded?.plan.isExample) {
    return (
      <>
        {header}
        <section className={styles.card}>
          <p className={styles.line}>{t.onExample}</p>
        </section>
      </>
    );
  }

  const signedIn = account.status === 'signed-in';
  const until =
    plan.status === 'ready' && plan.home.leftToSpend !== null ? plan.home.leftToSpend.until : null;

  // What the person has now, in words.
  const lines: string[] = [];
  const own = billing?.own ?? null;
  const place = billing?.place ?? null;
  const going = billing?.access === 'own' && own !== null;
  if (now !== null) {
    if (!signedIn) {
      const ends = phoneTrialEndsAt();
      if (limit?.why === 'phone-trial-ended') {
        lines.push(t.phoneTrialEnded, t.stillWorks);
      } else if (ends !== null) {
        lines.push(t.phoneTrialLeft(daysLeft(ends, now), dayWords(ends)), t.trialLine);
      }
    } else if (billing !== null) {
      if (limit !== null) {
        lines.push(
          limit.why === 'place-ended' && place !== null && place.until !== null
            ? t.place.ended(place.organisation, dayWords(place.until))
            : limit.why === 'ended'
              ? t.subscriptionEnded
              : billing.trialEndsAt === null
                ? t.trialEndedNoDate
                : t.trialEnded(dayWords(billing.trialEndsAt)),
          t.stillWorks,
          t.toChange,
        );
      } else if (going && own !== null) {
        const kind = kindName(own.kind);
        if (own.pence !== null && own.every !== null) {
          lines.push(
            t.ownLine(
              kind,
              priceWords({ kind: own.kind ?? 'solo', every: own.every, pence: own.pence }),
            ),
          );
        }
        if (own.kind === 'founders') lines.push(t.foundersLine);
        if (own.kind === 'couple')
          lines.push(partner === null ? t.coversTwo : t.coversYouAnd(partnerInside(partner)));
        if (own.status === 'past_due') {
          lines.push(t.paymentFailed);
        } else if (own.endsAt !== null) {
          lines.push(t.endsOn(kind, dayWords(own.endsAt)), t.untilThen);
        } else if (own.status === 'trialing' && own.trialEnd !== null && own.extraPence === 0) {
          // In the free trial, the first payment waits for it (D814), and for a
          // place that's known to end (D880). After those, Stripe's free days
          // are a free month's (D820) or a new day's (D764), so it's the next
          // payment, not the first.
          const free = freeUntil(billing, own.kind ?? 'solo');
          const waiting = free !== null && Date.parse(free) > now;
          lines.push(
            own.pence !== null && !waiting
              ? t.next(formatMoney(own.pence), dayWords(own.trialEnd))
              : waiting && free !== billing.trialEndsAt
                ? t.firstFreePlace(dayWords(own.trialEnd))
                : t.firstFree(dayWords(own.trialEnd)),
          );
          if (own.every === 'month' && own.chargeDay !== null)
            lines.push(t.paidOn(t.nth(own.chargeDay)));
        } else if (own.periodEnd !== null && own.pence !== null) {
          lines.push(
            own.extraPence > 0
              ? t.nextWithExtra(
                  formatMoney(own.pence + own.extraPence),
                  dayWords(own.periodEnd),
                  formatMoney(own.pence),
                  formatMoney(own.extraPence),
                )
              : t.next(formatMoney(own.pence), dayWords(own.periodEnd)),
          );
          lines.push(
            own.every === 'month' && own.chargeDay !== null
              ? t.paidOn(t.nth(own.chargeDay))
              : t.paidYearly,
          );
        }
        if (billing.payingTwice && partner !== null) lines.push(t.payingTwice(partner));
        if (own.kind === 'solo' && partner !== null) {
          const couple = billing.prices.find(
            (one) => one.kind === 'couple' && one.every === own.every,
          );
          if (couple !== undefined)
            lines.push(t.soloInShared(partnerInside(partner), priceWords(couple)));
        }
      } else if (billing.access === 'partner') {
        lines.push(t.partner(partner ?? strings.together.YourPartner));
        if (billing.endsAt !== null) lines.push(t.partnerEnds(dayWords(billing.endsAt)));
      } else if (billing.access === 'place' && place !== null) {
        lines.push(t.place.covers(place.organisation));
        if (place.until !== null) {
          lines.push(
            place.ends
              ? t.place.ends(dayWords(place.until))
              : t.place.until(place.organisation, dayWords(place.until)),
          );
        }
        // A place is for one person: a partner still needs Couple (D880).
        const couple = billing.prices.find((one) => one.kind === 'couple' && one.every === 'month');
        if (partner !== null && couple !== undefined)
          lines.push(t.place.onlyYou(partnerInside(partner), priceWords(couple)));
        lines.push(t.place.sees(place.organisation));
      } else if (billing.access === 'grace' && billing.endsAt !== null) {
        lines.push(t.grace(dayWords(billing.endsAt)), t.graceAfter);
      } else if (billing.access === 'trial' && billing.endsAt !== null) {
        lines.push(
          t.trialLeft(daysLeft(billing.endsAt, now), dayWords(billing.endsAt)),
          t.trialLine,
        );
      }
      // A place as well as something else, or one that has ended (D880).
      if (place !== null && billing.access !== 'place' && limit?.why !== 'place-ended') {
        const { organisation, until: lasts } = place;
        if (place.ended) {
          if (lasts !== null) lines.push(t.place.ended(organisation, dayWords(lasts)));
        } else {
          lines.push(
            lasts === null
              ? t.place.too(organisation)
              : t.place.tooUntil(organisation, dayWords(lasts)),
          );
          if (going && own?.kind === 'couple') {
            if (partner !== null) lines.push(t.place.coupleToo(partnerInside(partner)));
          } else if (going) {
            lines.push(t.place.payingToo);
          } else if (billing.access === 'partner') {
            lines.push(t.place.coveredToo(partner ?? strings.together.YourPartner));
          }
        }
      }
      // Free months (D820 to D824): what one did, what's waiting, and a friend's code.
      const months = billing.freeMonths;
      const given =
        months.last === null ? null : givenWords(months.last, billing.access === 'partner');
      if (given !== null) lines.push(given);
      if (months.waiting > 0 && !going) lines.push(t.monthsWaiting(months.waiting));
      if (months.fromAFriend === 'waiting') lines.push(t.fromAFriend);
      if (months.limitAt !== null) lines.push(t.friendLimit);
    }
  }
  const afford = billing !== null && going && now !== null ? affordNow(billing, now) : null;

  const backWords =
    back === 'not-paid'
      ? t.notPaid
      : back === 'paid'
        ? paidAndHeard && own !== null
          ? t.welcome(kindName(own.kind))
          : waitedLong
            ? t.stillWaiting
            : t.waiting
        : null;

  const portal = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const done = await askBilling<{ url: string }>({ ask: 'portal' });
    setBusy(false);
    if (done.ok) goTo(done.value.url);
    else setProblem(done.problem);
  };

  // With a place, there's nothing to subscribe to until it's known to end,
  // except Couple, for a partner it doesn't cover (D880).
  const needsNothing =
    billing?.access === 'place' && place !== null && !place.ends && partner === null;
  const canSubscribe =
    signedIn && billing !== null && !going && billing.access !== 'partner' && !needsNothing;
  return (
    <>
      {header}
      {backWords === null ? null : (
        <section className={styles.card}>
          <p className={styles.line} role="status" data-testid="subscription-back">
            {backWords}
          </p>
        </section>
      )}
      <section
        className={styles.card}
        aria-labelledby="your-subscription"
        data-testid="subscription"
      >
        <h2 id="your-subscription" className={styles.cardTitle}>
          {t.yours}
        </h2>
        {account.status === 'checking' || (signedIn && billing === null) ? (
          <p className={styles.line}>{t.loading}</p>
        ) : null}
        {lines.map((line) => (
          <p key={line} className={styles.line}>
            {line}
          </p>
        ))}
        {said === null ? null : (
          <p ref={saidRef} className={styles.line} tabIndex={-1} role="status">
            {said}
          </p>
        )}
        {problem === null ? null : (
          <p className={formStyles.error} role="alert">
            {problemWords(problem)}
          </p>
        )}
        <div className={styles.actions}>
          {!signedIn ? (
            <>
              <p className={styles.line}>{t.signInFirst}</p>
              <Link className={formStyles.main} href="/sign-in/">
                {t.signIn}
              </Link>
            </>
          ) : null}
          {canSubscribe ? (
            billing.prices.length === 0 ? (
              <p className={styles.line}>{t.notSetUp}</p>
            ) : (
              <button
                type="button"
                className={formStyles.main}
                onClick={() => setSubscribing(true)}
              >
                {t.subscribe}
              </button>
            )
          ) : null}
          {going && own !== null && own.endsAt !== null ? (
            <button
              type="button"
              className={formStyles.main}
              aria-disabled={busy}
              onClick={async () => {
                if (busy) return;
                setBusy(true);
                setProblem(null);
                const done = await askBilling<{ done: boolean }>({ ask: 'keep' });
                if (done.ok) await lookAgainNow();
                setBusy(false);
                if (done.ok) setSaid(t.kept(kindName(own.kind)));
                else setProblem(done.problem);
              }}
            >
              {t.keep}
            </button>
          ) : null}
          {going && own !== null && own.status === 'past_due' ? (
            <button type="button" className={formStyles.main} aria-disabled={busy} onClick={portal}>
              {t.updateCard}
            </button>
          ) : null}
          {going && own !== null && own.endsAt === null && own.status !== 'past_due' ? (
            <button
              type="button"
              className={formStyles.outlined}
              onClick={() => {
                setSaid(null);
                setChangingDay(true);
              }}
            >
              {t.changeDay}
            </button>
          ) : null}
          {going && own !== null && own.kind === 'solo' && partner !== null ? (
            <button
              type="button"
              className={formStyles.outlined}
              aria-disabled={busy}
              onClick={portal}
            >
              {t.changeInStripe}
            </button>
          ) : null}
          {/* After a failed payment, "Update your card" above opens the same page. */}
          {going && own?.status !== 'past_due' ? (
            <button
              type="button"
              className={formStyles.outlined}
              aria-disabled={busy}
              onClick={portal}
            >
              {t.portal}
            </button>
          ) : null}
          {going && own !== null && own.endsAt === null ? (
            <button
              type="button"
              className={formStyles.outlined}
              onClick={() => {
                setSaid(null);
                setCancelling(true);
              }}
            >
              {strings.billing.more.cancel}
            </button>
          ) : null}
          {place !== null && !place.ended ? (
            <button
              type="button"
              className={formStyles.outlined}
              onClick={() => {
                setSaid(null);
                setGivingBack(true);
              }}
            >
              {t.place.giveBack}
            </button>
          ) : null}
        </div>
        {/* Someone whose place carries on has nothing to pay. */}
        {needsNothing ? null : <p className={styles.second}>{t.neverSeesCard}</p>}
      </section>
      {afford === null || own === null || billing === null ? null : (
        <AffordCard
          afford={afford}
          billing={billing}
          busy={busy}
          onAsk={async () => {
            if (busy || !afford.ok) return;
            setBusy(true);
            setProblem(null);
            setSaid(null);
            const done = await askBilling<{ how: 'move' | 'let-go'; to: number }>({
              ask: 'afford',
            });
            if (done.ok) await lookAgainNow();
            setBusy(false);
            if (!done.ok) {
              setProblem(done.problem);
              return;
            }
            const money = formatMoney((own.pence ?? 0) + own.extraPence);
            setSaid(
              done.value.how === 'let-go'
                ? t.afford.letGone(dayWords(done.value.to))
                : t.afford.moved(money, dayWords(done.value.to)),
            );
          }}
        />
      )}
      {billing !== null && canSubscribe ? (
        <SubscribeSheet
          open={subscribing}
          billing={billing}
          day={suggestedDay(until)}
          onClose={() => setSubscribing(false)}
        />
      ) : null}
      {billing !== null && place !== null && !place.ended ? (
        <GiveBackSheet
          open={givingBack}
          billing={billing}
          now={now}
          onClose={(words) => {
            setGivingBack(false);
            if (words !== null) setSaid(words);
          }}
        />
      ) : null}
      {billing !== null && going ? (
        <>
          <CancelSheet
            open={cancelling}
            billing={billing}
            onClose={(words) => {
              setCancelling(false);
              if (words !== null) setSaid(words);
            }}
          />
          <DaySheet
            open={changingDay}
            billing={billing}
            onClose={(words) => {
              setChangingDay(false);
              if (words !== null) setSaid(words);
            }}
          />
        </>
      ) : null}
    </>
  );
}

/**
 * "Can't afford it this month" (brief 4.17, D821): one tap, no questions,
 * 3 in any 12 months, in the month before a payment. What it does is said
 * before the tap, with the exact money and dates.
 */
function AffordCard({
  afford,
  billing,
  busy,
  onAsk,
}: {
  readonly afford: ReturnType<typeof affordNow>;
  readonly billing: Billing;
  readonly busy: boolean;
  readonly onAsk: () => void;
}) {
  const own = billing.own;
  if (own === null) return null;
  if (!afford.ok && afford.why === 'not-now') return null;
  const months = billing.freeMonths;
  return (
    <section className={styles.card} aria-labelledby="afford-heading" data-testid="afford">
      <h2 id="afford-heading" className={styles.cardTitle}>
        {t.afford.button}
      </h2>
      {afford.ok ? (
        <>
          <p className={styles.line}>
            {afford.month.how === 'let-go'
              ? t.afford.letGo(formatMoney(own.pence ?? 0))
              : t.afford.move(
                  formatMoney((own.pence ?? 0) + own.extraPence),
                  dayWords(afford.month.from),
                  dayWords(afford.month.to),
                )}
          </p>
          <p className={styles.second}>{t.afford.left(afford.left, months.affordInAll)}</p>
          <div className={styles.actions}>
            <button
              type="button"
              className={formStyles.outlined}
              aria-disabled={busy}
              onClick={onAsk}
            >
              {busy ? t.afford.working : t.afford.button}
            </button>
          </div>
        </>
      ) : (
        <>
          {months.affordNextAt === null ? null : (
            <p className={styles.line}>{t.afford.usedUp(dayWords(months.affordNextAt))}</p>
          )}
          <p className={styles.line}>{t.afford.askUs}</p>
          <div className={styles.actions}>
            <Link className={formStyles.outlined} href="/app/contact/">
              {t.afford.writeToUs}
            </Link>
          </div>
        </>
      )}
    </section>
  );
}

/** Subscribing: Solo or Couple, monthly or yearly, and the day of the month (D764). */
function SubscribeSheet({
  open,
  billing,
  day: suggested,
  onClose,
}: {
  readonly open: boolean;
  readonly billing: Billing;
  readonly day: number;
  readonly onClose: () => void;
}) {
  const base = useId();
  const now = useNow();
  // Solo at the founders' price takes Solo's place while places are left (D818).
  const founders = foundersOffered(billing);
  const single: Kind = founders ? 'founders' : 'solo';
  // A place that carries on covers the person already: only Couple adds anything (D880).
  const coupleOnly = billing.access === 'place' && billing.place?.ends === false;
  const [kind, setKind] = useState<Kind>(coupleOnly ? 'couple' : single);
  const [every, setEvery] = useState<Every>('month');
  const [day, setDay] = useState(suggested);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  useEffect(() => {
    if (open) {
      setDay(suggested);
      setProblem(null);
    }
  }, [open, suggested]);
  // The places ran out while the sheet was open: Solo instead.
  useEffect(() => {
    if (coupleOnly) setKind('couple');
    else if (kind !== 'couple' && kind !== single) setKind(single);
  }, [kind, single, coupleOnly]);

  const priceOf = (k: Kind, e: Every) =>
    billing.prices.find((one) => one.kind === k && one.every === e) ?? null;
  const chosen = priceOf(kind, every);
  const optionPrice = (e: Every) => {
    const price = priceOf(kind, e);
    if (price === null) return '';
    const week = weeklyPence(price.pence, e);
    return t.sheet.monthPrice(
      formatMoney(price.pence),
      week < 100 ? t.pence(week) : formatMoney(week),
    );
  };
  const summary =
    chosen === null || now === null
      ? null
      : firstPaymentWords(chosen, day, freeUntil(billing, chosen.kind), now);

  return (
    <Sheet open={open} title={t.sheet.title} intro={t.sheet.intro} onClose={onClose}>
      <div className={formStyles.form} data-testid="subscribe-sheet">
        <ChoiceList<Kind>
          legend={t.sheet.who}
          name={`${base}-kind`}
          value={kind}
          options={[
            ...(coupleOnly
              ? []
              : founders
                ? [
                    {
                      value: 'founders' as const,
                      label: t.sheet.founders,
                      hint: t.sheet.foundersHint(
                        Math.max(1, billing.founders.left),
                        billing.founders.inAll,
                      ),
                    },
                  ]
                : [{ value: 'solo' as const, label: t.sheet.solo }]),
            { value: 'couple', label: t.sheet.couple, hint: t.sheet.coupleHint },
          ]}
          onChange={setKind}
          hintsUnder
        />
        <ChoiceList<Every>
          legend={t.sheet.often}
          name={`${base}-every`}
          value={every}
          options={[
            { value: 'month', label: t.sheet.month(optionPrice('month')) },
            { value: 'year', label: t.sheet.year(optionPrice('year')) },
          ]}
          onChange={setEvery}
        />
        <DayChoice value={day} onChange={setDay} hint={t.sheet.dayHint} />
        {summary === null ? null : (
          <p className={formStyles.note} data-testid="first-payment" aria-live="polite">
            {summary}
          </p>
        )}
        <div className={formStyles.actions}>
          <button
            type="button"
            className={formStyles.main}
            aria-disabled={busy || chosen === null}
            onClick={async () => {
              if (busy || chosen === null) return;
              setBusy(true);
              setProblem(null);
              const done = await askBilling<{ url: string }>({ ask: 'checkout', kind, every, day });
              if (done.ok) {
                goTo(done.value.url);
                return;
              }
              setBusy(false);
              setProblem(done.problem);
            }}
          >
            {busy ? t.sheet.going : t.sheet.go}
          </button>
          {problem === null ? null : (
            <p className={formStyles.error} role="alert">
              {problemWords(problem)}
            </p>
          )}
          <p className={formStyles.hint}>{t.sheet.stripeLine}</p>
        </div>
      </div>
    </Sheet>
  );
}
