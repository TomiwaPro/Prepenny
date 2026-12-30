'use client';

// The cards of an organisation's own page (step 5d, D876 to D884): naming
// it, getting places, how many are in use, the link, adding and removing
// places, payments, and its sign-in. Every amount shown before a payment is
// worked out by the same rules as the billing function's, which refuses if
// the two ever differ, so nobody pays anything but what they read here.

import { type FormEvent, useId, useRef, useState } from 'react';
import { morePlaces, NOT_ADDED_WITHIN } from '../../../supabase/functions/billing/rules.ts';
import { dayWords, goTo } from '../lib/billing.ts';
import { formatMoney } from '../lib/money.ts';
import {
  askPlaces,
  type Dashboard,
  deleteOrganisation,
  nameOrganisation,
  type Organisation,
  organisationWords,
  type PlacesAsk,
  readDashboard,
  replaceLink,
  signOutOfOrganisation,
} from '../lib/organisation-client.ts';
import { placeLink } from '../lib/place-link.ts';
import { countWords, placesTyped, yearWords } from '../lib/place-price.ts';
import { strings } from '../strings/en-GB.ts';
import { AskSheet } from './AskSheet.tsx';
import { describedBy, Field, Problem } from './Fields.tsx';
import formStyles from './Form.module.css';
import styles from './Organisations.module.css';
import { PlacesBox, placesWrong } from './PlacesBox.tsx';
import screenStyles from './Screens.module.css';

const t = strings.places;

type Did = (words: string | null, dashboard?: Dashboard) => void;
type Again = () => Promise<void>;

const seconds = (moment: string | null) =>
  moment === null ? null : Math.floor(Date.parse(moment) / 1000);

/** Asks the billing function, then goes to Stripe's page or reads the organisation again. */
async function askThen(
  body: PlacesAsk,
  onAgain: Again,
): Promise<
  | { readonly went: true }
  | { readonly went: false; readonly problem: string | null; readonly dashboard?: Dashboard }
> {
  const answer = await askPlaces(body);
  if (!answer.ok) {
    // The page was behind: it's read again, so what it says now is right.
    if (
      answer.problem === 'price-changed' ||
      answer.problem === 'already' ||
      answer.problem === 'no-places' ||
      answer.problem === 'stopped' ||
      answer.problem === 'payment-failed'
    ) {
      await onAgain();
    }
    return { went: false, problem: organisationWords(answer.problem) };
  }
  if (typeof answer.value.url === 'string') {
    goTo(answer.value.url);
    return { went: true };
  }
  const now = await readDashboard();
  return { went: false, problem: null, ...(now.ok ? { dashboard: now.value } : {}) };
}

export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={formStyles.outlined}
      aria-disabled={busy}
      onClick={() => {
        if (busy) return;
        setBusy(true);
        void signOutOfOrganisation();
      }}
    >
      {busy ? t.about.signingOut : t.about.signOut}
    </button>
  );
}

/** The box for the organisation's name, on its own card first, then in a sheet to change it. */
function NameBox({
  id,
  value,
  error,
  onChange,
}: {
  readonly id: string;
  readonly value: string;
  readonly error: string | undefined;
  readonly onChange: (value: string) => void;
}) {
  return (
    <Field id={id} label={t.name.label} hint={t.name.hint} error={error}>
      <input
        id={id}
        className={formStyles.input}
        type="text"
        autoComplete="organization"
        maxLength={80}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error !== undefined}
        aria-describedby={describedBy(id, error, [`${id}-hint`])}
      />
    </Field>
  );
}

/** Naming the organisation: the first thing after signing in for the first time. */
export function NameCard({ onDone }: { readonly onDone: Did }) {
  const id = useId();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    if (name.trim() === '') {
      setError(t.name.missing);
      document.getElementById(`${id}-name`)?.focus();
      return;
    }
    setBusy(true);
    const saved = await nameOrganisation(name);
    setBusy(false);
    if (saved.ok) onDone(null, saved.value);
    else if (saved.problem === 'bad-name') {
      setError(t.name.missing);
      document.getElementById(`${id}-name`)?.focus();
    } else setProblem(organisationWords(saved.problem));
  }
  return (
    <form
      className={screenStyles.card}
      aria-labelledby={`${id}-heading`}
      onSubmit={save}
      noValidate
      data-testid="name-organisation"
    >
      <h2 id={`${id}-heading`} className={screenStyles.cardTitle}>
        {t.name.heading}
      </h2>
      <NameBox
        id={`${id}-name`}
        value={name}
        error={error}
        onChange={(next) => {
          setName(next);
          setError(undefined);
        }}
      />
      <div className={screenStyles.actions}>
        <button type="submit" className={formStyles.main} aria-disabled={busy}>
          {busy ? t.name.saving : t.name.save}
        </button>
      </div>
      <Problem text={problem} />
    </form>
  );
}

/** Getting places: the first time, or after they've ended. */
export function GetCard({
  organisation,
  chosen,
  onAgain,
}: {
  readonly organisation: Organisation;
  readonly chosen: string | null;
  readonly onAgain: Again;
}) {
  const id = useId();
  const { price } = organisation;
  const [typed, setTyped] = useState<string | null>(chosen);
  const [error, setError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const value = typed ?? String(price?.fewest ?? '');
  const places = price === null ? null : placesTyped(value, price.fewest, price.most);
  return (
    <section
      className={screenStyles.card}
      aria-labelledby={`${id}-heading`}
      data-testid="get-places"
    >
      <h2 id={`${id}-heading`} className={screenStyles.cardTitle}>
        {t.get.heading}
      </h2>
      {price === null ? (
        <p className={screenStyles.line}>{t.problems['not-set-up']}</p>
      ) : (
        <form
          className={formStyles.form}
          noValidate
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            setProblem(null);
            if (places === null) {
              setError(placesWrong(price.fewest, price.most));
              box.current?.focus();
              return;
            }
            setBusy(true);
            const asked = await askThen(
              { ask: 'places-checkout', places, pence: places * price.yearPence },
              onAgain,
            );
            if (asked.went) return;
            setBusy(false);
            setProblem(asked.problem);
          }}
        >
          <p className={screenStyles.line}>
            {strings.organisations.price(
              formatMoney(price.monthPence),
              formatMoney(price.yearPence),
            )}
          </p>
          <PlacesBox
            id={`${id}-places`}
            label={strings.organisations.placesLabel}
            hint={strings.organisations.placesHint(
              countWords(price.fewest),
              countWords(price.most),
            )}
            value={value}
            error={error}
            inputRef={box}
            onChange={(next) => {
              setTyped(next);
              setError(undefined);
            }}
          />
          <p className={styles.total} role="status" data-testid="places-total">
            {places === null
              ? ''
              : t.get.total(countWords(places), yearWords(places, price.yearPence))}
          </p>
          <div className={formStyles.actions}>
            <button type="submit" className={formStyles.main} aria-disabled={busy}>
              {busy ? t.get.going : t.get.go}
            </button>
            <Problem text={problem} />
            <p className={formStyles.hint}>{strings.organisations.card}</p>
          </div>
        </form>
      )}
    </section>
  );
}

/** "7 of 10 places in use", as counted at 6am (D876), or "Fewer than 5 of 10" (D891). */
export function UseCard({ organisation }: { readonly organisation: Organisation }) {
  const id = useId();
  const { inUse, shownFrom, countedAt } = organisation;
  const places = countWords(organisation.places);
  const from = countWords(shownFrom);
  return (
    <section
      className={screenStyles.card}
      aria-labelledby={`${id}-heading`}
      data-testid="places-in-use"
    >
      <h2 id={`${id}-heading`} className={screenStyles.cardTitle}>
        {t.use.heading}
      </h2>
      <p className={`${styles.inUse} num`}>
        {inUse === null ? t.use.fewer(from, places) : t.use.inUse(countWords(inUse), places)}
      </p>
      {countedAt === null ? null : (
        <p className={screenStyles.second}>{t.use.counted(dayWords(countedAt))}</p>
      )}
      <p className={screenStyles.second}>{t.use.never(from)}</p>
    </section>
  );
}

/** The link to share, with Copy, and Replace for one that's got out (D878). */
export function LinkCard({
  organisation,
  onDone,
}: {
  readonly organisation: Organisation;
  readonly onDone: Did;
}) {
  const id = useId();
  const [said, setSaid] = useState('');
  const [replacing, setReplacing] = useState(false);
  const link = placeLink(organisation.code);
  return (
    <section
      className={screenStyles.card}
      aria-labelledby={`${id}-heading`}
      data-testid="places-link"
    >
      <h2 id={`${id}-heading`} className={screenStyles.cardTitle}>
        {t.link.heading}
      </h2>
      <p className={screenStyles.line}>{t.link.line}</p>
      <p className={screenStyles.line}>{t.link.tip}</p>
      <Field id={`${id}-link`} label={t.link.label}>
        <input
          id={`${id}-link`}
          className={formStyles.input}
          readOnly
          value={link}
          data-testid="place-link-text"
          onFocus={(event) => event.currentTarget.select()}
        />
      </Field>
      <div className={screenStyles.actions}>
        <button
          type="button"
          className={formStyles.main}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setSaid(t.link.copied);
            } catch {
              setSaid(t.link.copyFailed);
              document.getElementById(`${id}-link`)?.focus();
            }
          }}
        >
          {t.link.copy}
        </button>
        <button
          type="button"
          className={formStyles.outlined}
          onClick={() => {
            setSaid('');
            setReplacing(true);
          }}
        >
          {t.link.replace}
        </button>
      </div>
      <p className={`${screenStyles.line} ${styles.busy}`} role="status">
        {said}
      </p>
      <AskSheet
        open={replacing}
        title={t.link.replaceTitle}
        intro={t.link.replaceIntro}
        yes={t.link.replaceYes}
        no={t.link.replaceNo}
        testId="replace-link-sheet"
        onYes={async () => {
          const done = await replaceLink();
          if (!done.ok) return organisationWords(done.problem);
          onDone(t.link.replaced, done.value);
          return null;
        }}
        onClose={() => setReplacing(false)}
      />
    </section>
  );
}

/** Adding places now, for the days left in the year (D881), or having fewer next year (D882). */
export function ChangeCard({
  organisation,
  onDone,
  onAgain,
}: {
  readonly organisation: Organisation;
  readonly onDone: Did;
  readonly onAgain: Again;
}) {
  const id = useId();
  const { places, nextPlaces, pence, inUse, endsAt, now, price } = organisation;
  const [typed, setTyped] = useState(String(nextPlaces));
  const [error, setError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const start = seconds(organisation.periodStart);
  const end = seconds(organisation.periodEnd);
  const fewest = Math.min(price?.fewest ?? places, places);
  const most = Math.max(price?.most ?? places, places);
  const wanted = placesTyped(typed, fewest, most);

  if (start === null || end === null) return null;
  const year = { pence, start, end };
  const ends = dayWords(end);
  const kind =
    wanted === null
      ? 'wrong'
      : wanted > places
        ? 'more'
        : endsAt !== null && wanted < places
          ? 'stopped'
          : endsAt !== null || wanted === nextPlaces
            ? 'same'
            : wanted === places
              ? 'keep'
              : 'fewer';
  const add = wanted === null ? 0 : wanted - places;
  const cost = kind === 'more' ? morePlaces(add, year, now) : null;

  // What the number typed does, before anything is paid or changed.
  const lines: string[] = [];
  if (wanted !== null) {
    if (cost !== null) {
      const words = countWords(add);
      lines.push(
        cost.pence === 0
          ? t.change.moreFree(words, add === 1)
          : t.change.more(words, add === 1, formatMoney(cost.pence), cost.days, cost.of),
        endsAt !== null
          ? t.change.moreEnds(dayWords(endsAt))
          : t.change.moreAfter(ends, countWords(wanted), yearWords(wanted, pence)),
      );
    } else if (kind === 'keep') {
      lines.push(t.change.keep(countWords(places)));
    } else if (kind === 'fewer') {
      lines.push(
        t.change.fewer(countWords(places), ends),
        t.change.fewerAfter(ends, countWords(wanted), yearWords(wanted, pence)),
      );
      // Never while it's fewer than PrePenny says: that's always fewer than
      // the fewest places there can be, so nobody loses theirs (D891).
      if (inUse !== null && inUse > wanted) {
        lines.push(t.change.fewerPeople(countWords(inUse), countWords(wanted), ends));
      }
    } else if (kind === 'stopped' && endsAt !== null) {
      lines.push(t.change.stopped(dayWords(endsAt)));
    }
  }
  const button =
    kind === 'more'
      ? cost?.pence === 0
        ? t.change.freeGo
        : t.change.moreGo
      : wanted !== null && kind === 'fewer'
        ? t.change.fewerGo(countWords(wanted))
        : wanted !== null && kind === 'keep'
          ? t.change.keepGo(countWords(wanted))
          : t.change.go;

  async function change(event: FormEvent) {
    event.preventDefault();
    if (busy || kind === 'stopped') return;
    setProblem(null);
    if (wanted === null || kind === 'same') {
      setError(
        wanted === null
          ? placesWrong(fewest, most)
          : nextPlaces === places || endsAt !== null
            ? t.change.same(countWords(places))
            : t.change.sameNext(countWords(nextPlaces), ends),
      );
      box.current?.focus();
      return;
    }
    setBusy(true);
    const asked = await askThen(
      kind === 'more'
        ? { ask: 'places-add', places: wanted, pence: cost?.pence ?? 0 }
        : { ask: 'places-fewer', places: wanted },
      onAgain,
    );
    if (asked.went) return;
    setBusy(false);
    if (asked.problem !== null) {
      setProblem(asked.problem);
      return;
    }
    onDone(
      kind === 'more'
        ? t.change.saidMore(countWords(wanted))
        : kind === 'keep'
          ? t.change.saidKeep(countWords(wanted))
          : t.change.saidFewer(ends, countWords(wanted)),
      asked.dashboard,
    );
  }

  const heading = (
    <h2 id={`${id}-heading`} className={screenStyles.cardTitle}>
      {t.change.heading}
    </h2>
  );
  if (organisation.state === 'payment-failed' || end - now < NOT_ADDED_WITHIN) {
    return (
      <section
        className={screenStyles.card}
        aria-labelledby={`${id}-heading`}
        data-testid="change-places"
      >
        {heading}
        <p className={screenStyles.line}>
          {organisation.state === 'payment-failed' ? t.change.failed : t.change.renewing}
        </p>
      </section>
    );
  }
  return (
    <form
      className={screenStyles.card}
      aria-labelledby={`${id}-heading`}
      onSubmit={change}
      noValidate
      data-testid="change-places"
    >
      {heading}
      <PlacesBox
        id={`${id}-places`}
        label={t.change.label}
        hint={
          nextPlaces === places || endsAt !== null
            ? t.change.hint(countWords(places))
            : t.change.hintNext(countWords(places), countWords(nextPlaces), ends)
        }
        value={typed}
        error={error}
        inputRef={box}
        onChange={(next) => {
          setTyped(next);
          setError(undefined);
          setProblem(null);
        }}
      />
      <div
        aria-live="polite"
        data-testid="change-preview"
        className={lines.length === 0 ? undefined : `${formStyles.note} ${formStyles.noteLines}`}
      >
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      <div className={screenStyles.actions}>
        <button
          type="submit"
          className={formStyles.main}
          aria-disabled={busy || kind === 'stopped'}
        >
          {busy && kind === 'more' && cost?.pence !== 0 ? t.get.going : button}
        </button>
        <Problem text={problem} />
      </div>
    </form>
  );
}

/** Payments: what's next, the card and invoices at Stripe, and stopping or keeping (D883, D884). */
export function PayCard({
  organisation,
  onDone,
  onAgain,
}: {
  readonly organisation: Organisation;
  readonly onDone: Did;
  readonly onAgain: Again;
}) {
  const id = useId();
  const { state, nextPlaces, pence, periodEnd, endsAt } = organisation;
  const [stopping, setStopping] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const failed = state === 'payment-failed';
  const money = yearWords(nextPlaces, pence);
  const ends = periodEnd === null ? '' : dayWords(periodEnd);

  async function ask(body: PlacesAsk, words: string) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const asked = await askThen(body, onAgain);
    if (asked.went) return;
    setBusy(false);
    if (asked.problem === null) onDone(words, asked.dashboard);
    else setProblem(asked.problem);
  }

  const portal = (words: string, main: boolean) => (
    <button
      type="button"
      className={main ? formStyles.main : formStyles.outlined}
      aria-disabled={busy}
      onClick={() => void ask({ ask: 'places-portal' }, '')}
    >
      {words}
    </button>
  );
  return (
    <section
      className={screenStyles.card}
      aria-labelledby={`${id}-heading`}
      data-testid="places-payments"
    >
      <h2 id={`${id}-heading`} className={screenStyles.cardTitle}>
        {t.pay.heading}
      </h2>
      {failed ? (
        <>
          <p className={styles.failed}>{t.pay.failed(money)}</p>
          <p className={screenStyles.line}>{t.pay.failedPeople}</p>
        </>
      ) : endsAt !== null ? (
        <p className={screenStyles.line}>{t.pay.ends(dayWords(endsAt))}</p>
      ) : (
        <>
          <p className={screenStyles.line} data-testid="places-next-payment">
            {t.pay.renews(money, ends, countWords(nextPlaces))}
          </p>
          <p className={screenStyles.second}>{t.pay.email}</p>
        </>
      )}
      <div className={screenStyles.actions}>
        {!failed && endsAt !== null ? (
          <button
            type="button"
            className={formStyles.main}
            aria-disabled={busy}
            onClick={() => void ask({ ask: 'places-keep' }, t.pay.kept(ends))}
          >
            {t.pay.keep}
          </button>
        ) : null}
        {portal(failed ? t.pay.updateCard : t.pay.portal, failed)}
        {failed || endsAt === null ? (
          <button type="button" className={formStyles.outlined} onClick={() => setStopping(true)}>
            {failed ? t.pay.endNow : t.pay.stop}
          </button>
        ) : null}
        <Problem text={problem} />
      </div>
      <p className={screenStyles.second}>{t.pay.card}</p>
      <AskSheet
        open={stopping}
        title={failed ? t.pay.endNowTitle : t.pay.stopTitle}
        intro={failed ? t.pay.endNowIntro : t.pay.stopIntro(ends)}
        note={t.pay.stopThen}
        yes={failed ? t.pay.endNowYes : t.pay.stopYes}
        no={failed ? t.pay.endNowNo : t.pay.stopNo}
        testId="stop-places-sheet"
        onYes={async () => {
          const asked = await askThen({ ask: 'places-stop' }, onAgain);
          if (asked.went) return null;
          if (asked.problem === null)
            onDone(failed ? t.pay.endedNow : t.pay.stopped(ends), asked.dashboard);
          return asked.problem;
        }}
        onClose={() => setStopping(false)}
      />
    </section>
  );
}

export function EndedCard({ organisation }: { readonly organisation: Organisation }) {
  const id = useId();
  return (
    <section
      className={screenStyles.card}
      aria-labelledby={`${id}-heading`}
      data-testid="places-ended"
    >
      <h2 id={`${id}-heading`} className={screenStyles.cardTitle}>
        {t.ended.heading}
      </h2>
      {organisation.endedAt === null ? null : (
        <p className={screenStyles.line}>{t.ended.line(dayWords(organisation.endedAt))}</p>
      )}
      <p className={screenStyles.line}>{t.ended.people}</p>
      <p className={screenStyles.line}>{t.ended.again}</p>
    </section>
  );
}

/** Its name, signing out, invoices once places have ended, and deleting the sign-in. */
export function AboutCard({
  organisation,
  onDone,
  onDeleted,
}: {
  readonly organisation: Organisation;
  readonly onDone: Did;
  readonly onDeleted: () => void;
}) {
  const id = useId();
  const { state, hasCustomer } = organisation;
  const going = state === 'going' || state === 'payment-failed';
  const [naming, setNaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [name, setName] = useState(organisation.name);
  const [error, setError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <section
      className={screenStyles.card}
      aria-labelledby={`${id}-heading`}
      data-testid="about-organisation"
    >
      <h2 id={`${id}-heading`} className={screenStyles.cardTitle}>
        {t.about.heading}
      </h2>
      <p className={screenStyles.line}>{organisation.name}</p>
      <div className={screenStyles.actions}>
        <button
          type="button"
          className={formStyles.outlined}
          onClick={() => {
            setName(organisation.name);
            setError(undefined);
            setNaming(true);
          }}
        >
          {t.about.change}
        </button>
        {!going && hasCustomer ? (
          <button
            type="button"
            className={formStyles.outlined}
            onClick={async () => {
              setProblem(null);
              const asked = await askPlaces({ ask: 'places-portal' });
              if (asked.ok && typeof asked.value.url === 'string') goTo(asked.value.url);
              else setProblem(organisationWords(asked.ok ? 'other' : asked.problem));
            }}
          >
            {t.pay.portal}
          </button>
        ) : null}
        <SignOutButton />
        {going ? null : (
          <button type="button" className={formStyles.quiet} onClick={() => setDeleting(true)}>
            {t.about.delete}
          </button>
        )}
        <Problem text={problem} />
      </div>
      {going ? <p className={screenStyles.second}>{t.about.deleteLater}</p> : null}
      <AskSheet
        open={naming}
        title={t.about.changeTitle}
        intro={t.about.changeIntro}
        note={hasCustomer ? t.about.invoices : null}
        yes={t.name.save}
        no={strings.sheet.goBack}
        testId="name-sheet"
        onYes={async () => {
          const saved = name.trim() === '' ? null : await nameOrganisation(name);
          if (saved === null || (!saved.ok && saved.problem === 'bad-name')) {
            setError(t.name.missing);
            document.getElementById(`${id}-name`)?.focus();
            return '';
          }
          if (!saved.ok) return organisationWords(saved.problem);
          onDone(t.about.changed, saved.value);
          return null;
        }}
        onClose={() => setNaming(false)}
      >
        <NameBox
          id={`${id}-name`}
          value={name}
          error={error}
          onChange={(next) => {
            setName(next);
            setError(undefined);
          }}
        />
      </AskSheet>
      <AskSheet
        open={deleting}
        title={t.about.deleteTitle}
        intro={t.about.deleteIntro}
        yes={t.about.deleteYes}
        no={t.about.deleteNo}
        testId="delete-organisation-sheet"
        onYes={async () => {
          const done = await deleteOrganisation();
          if (!done.ok) return organisationWords(done.problem);
          if (done.value === 'deleted') {
            onDeleted();
            return null;
          }
          // Stripe's page had just been paid: the places are there, and so is the sign-in.
          const now = await readDashboard();
          if (!now.ok || now.value.kind !== 'organisation') return t.problems.already;
          onDone(t.back.paid(countWords(now.value.organisation.places)), now.value);
          return null;
        }}
        onClose={() => setDeleting(false)}
      />
    </section>
  );
}
