'use client';

// Signing in for an organisation (step 5d, D877): an email address, then the
// 6-digit code from it, or the email's link once "Finish signing in" is
// tapped, as some email services open links by themselves (D312). It's the
// organisation's own sign-in, never the app's (lib/organisation-client.ts),
// and lasts until the tab closes.

import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import {
  checkOrganisationCode,
  checkOrganisationLink,
  sendOrganisationCode,
} from '../lib/organisation-client.ts';
import type { SignInProblem } from '../lib/tab-sign-in.ts';
import { strings } from '../strings/en-GB.ts';
import { CodeBox, sixDigits } from './CodeBox.tsx';
import { describedBy, Field, Problem } from './Fields.tsx';
import formStyles from './Form.module.css';
import { OrganisationFrame } from './OrganisationFrame.tsx';
import styles from './Organisations.module.css';
import screenStyles from './Screens.module.css';

const t = strings.places;
const s = strings.signIn;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function wordsFor(problem: SignInProblem): string {
  switch (problem.kind) {
    case 'offline':
      return s.offline;
    case 'off':
      return t.problems['not-set-up'];
    case 'wait':
      return s.wait(problem.seconds);
    case 'too-many-emails':
      return t.tooManyEmails;
    case 'too-many-tries':
      return t.tooManyTries;
    case 'code-refused':
      return s.codeWrong;
    case 'email-refused':
      return s.emailRefused;
    default:
      return s.server;
  }
}

export function OrganisationSignIn({
  link,
  onLinkGone,
  chose,
}: {
  /** The email link's one-time key, when the page was opened with it. */
  readonly link: string | null;
  readonly onLinkGone: () => void;
  /** "You chose 12 places, £216.00 a year…", coming from For organisations. */
  readonly chose: string | null;
}) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [code, setCode] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [codeError, setCodeError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const emailBox = useRef<HTMLInputElement>(null);
  const codeBox = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const step = link !== null ? 'link' : sentTo === null ? 'email' : 'code';

  // A new step is announced by moving to its heading (WCAG 2.4.3).
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    heading.current?.focus();
  }, [step]);

  async function send(typed: string, again: boolean) {
    if (busy !== null) return;
    setProblem(null);
    setCodeError(undefined);
    if (!EMAIL.test(typed)) {
      setEmailError(t.emailMissing);
      emailBox.current?.focus();
      return;
    }
    setEmailError(undefined);
    setBusy(s.sending);
    const sent = await sendOrganisationCode(typed);
    setBusy(null);
    if (!sent.ok) {
      if (sent.problem.kind === 'email-refused' && !again) {
        setEmailError(wordsFor(sent.problem));
        emailBox.current?.focus();
      } else {
        setProblem(wordsFor(sent.problem));
      }
      return;
    }
    setResent(again);
    setSentTo(typed);
    setCode('');
    if (again) codeBox.current?.focus();
  }

  async function check(event: FormEvent) {
    event.preventDefault();
    if (busy !== null || sentTo === null) return;
    setProblem(null);
    const typed = sixDigits(code);
    if (typed === null) {
      setCodeError(s.codeMissing);
      codeBox.current?.focus();
      return;
    }
    setCodeError(undefined);
    setBusy(s.checking);
    const done = await checkOrganisationCode(sentTo, typed);
    setBusy(null);
    if (done.ok) return;
    if (done.problem.kind === 'code-refused') {
      setCodeError(s.codeWrong);
      codeBox.current?.focus();
    } else {
      setProblem(wordsFor(done.problem));
    }
  }

  async function finish(key: string) {
    if (busy !== null) return;
    setProblem(null);
    setBusy(s.checkingLink);
    const done = await checkOrganisationLink(key);
    setBusy(null);
    if (done.ok) return;
    onLinkGone();
    setProblem(done.problem.kind === 'code-refused' ? s.linkRanOut : wordsFor(done.problem));
  }

  const said = (
    <>
      <p className={`${screenStyles.line} ${styles.busy}`} role="status">
        {busy ?? ''}
      </p>
      <Problem text={problem} />
    </>
  );

  if (step === 'link' && link !== null) {
    return (
      <OrganisationFrame heading={s.linkHeading} purpose={t.linkPurpose} headingRef={heading}>
        <section className={screenStyles.card}>
          <div className={screenStyles.actions}>
            <button
              type="button"
              className={formStyles.main}
              aria-disabled={busy !== null}
              onClick={() => void finish(link)}
            >
              {s.finishLink}
            </button>
            <button type="button" className={formStyles.outlined} onClick={onLinkGone}>
              {s.anotherWay}
            </button>
          </div>
        </section>
        {said}
      </OrganisationFrame>
    );
  }

  if (step === 'code' && sentTo !== null) {
    return (
      <OrganisationFrame
        heading={s.codeHeading}
        purpose={resent ? s.newCodeSentTo(sentTo) : s.sentTo(sentTo)}
        headingRef={heading}
      >
        <form className={screenStyles.card} onSubmit={check} noValidate>
          <CodeBox
            id={`${id}-code`}
            label={s.codeLabel}
            hint={t.codeHint}
            error={codeError}
            value={code}
            onChange={setCode}
            inputRef={codeBox}
          />
          <div className={screenStyles.actions}>
            <button type="submit" className={formStyles.main} aria-disabled={busy !== null}>
              {s.finishSignIn}
            </button>
            <button
              type="button"
              className={formStyles.outlined}
              aria-disabled={busy !== null}
              onClick={() => void send(sentTo, true)}
            >
              {s.sendNewCode}
            </button>
            <button
              type="button"
              className={formStyles.quiet}
              onClick={() => {
                setSentTo(null);
                setProblem(null);
                setCodeError(undefined);
              }}
            >
              {s.otherEmail}
            </button>
          </div>
        </form>
        {said}
      </OrganisationFrame>
    );
  }

  return (
    <OrganisationFrame
      heading={t.signInHeading}
      purpose={t.signInPurpose}
      headingRef={heading}
      back={{ href: '/organisations/', label: t.aboutPlaces }}
    >
      {chose === null ? null : (
        <p className={formStyles.note} data-testid="places-chosen">
          {chose}
        </p>
      )}
      <form
        className={screenStyles.card}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void send(email.trim(), false);
        }}
      >
        <Field id={`${id}-email`} label={t.emailLabel} error={emailError} hint={t.emailHint}>
          <input
            ref={emailBox}
            id={`${id}-email`}
            className={formStyles.input}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={emailError !== undefined}
            aria-describedby={describedBy(`${id}-email`, emailError, [`${id}-email-hint`])}
          />
        </Field>
        <div className={screenStyles.actions}>
          <button type="submit" className={formStyles.main} aria-disabled={busy !== null}>
            {s.sendCode}
          </button>
        </div>
      </form>
      {said}
    </OrganisationFrame>
  );
}
