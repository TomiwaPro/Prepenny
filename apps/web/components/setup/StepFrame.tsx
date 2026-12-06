'use client';

// One screen of setup (brief 4.1, D163, D213, D356): "Part 2 of 3: Money
// out" with a three-part bar, Skip this step (except on the first screen),
// the screen's title with one plain sentence saying what it's for, the
// screen itself, then Next and Back, and who's signed in with "Sign out"
// (D353). The title takes focus when the screen opens, so a screen reader
// starts there.

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { HELP_ROUTES } from '../../lib/help-routes.ts';
import { partOf, SETUP_PARTS, type SetupStep } from '../../lib/setup-progress.ts';
import { strings } from '../../strings/en-GB.ts';
import { Problem } from '../Fields.tsx';
import formStyles from '../Form.module.css';
import { focusLater } from '../focusLater.ts';
import { SignedInLine } from '../SignedInLine.tsx';
import { SupportFooter } from '../SomethingWrong.tsx';
import styles from './Setup.module.css';

const t = strings.setup;

export function StepFrame({
  step,
  title,
  intro,
  onSkip,
  onNext,
  onBack,
  nextLabel = t.next,
  showNext = true,
  busy = false,
  problem = null,
  children,
  outside = null,
}: {
  readonly step: SetupStep;
  readonly title: string;
  readonly intro: string;
  /** Left out where a step can't be skipped (D163). */
  readonly onSkip?: () => void;
  readonly onNext: () => void;
  readonly onBack: () => void;
  readonly nextLabel?: string;
  /** False while a screen's own buttons answer it, such as Debts' Yes and No (D798). */
  readonly showNext?: boolean;
  readonly busy?: boolean;
  readonly problem?: string | null;
  readonly children: ReactNode;
  /** What goes after the screen's form, such as a sheet, which has a form of its own. */
  readonly outside?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const where = partOf(step);
  return (
    <main className={styles.page} data-step={step}>
      <div className={styles.top}>
        <p className={styles.count}>
          {t.partOf(where.part, SETUP_PARTS.length, t.parts[where.key])}
        </p>
        {onSkip === undefined ? null : (
          <button type="button" className={styles.skip} onClick={onSkip}>
            {t.skip}
          </button>
        )}
      </div>
      {/* The bar is only a picture: the words above say the same (brief Part 6). */}
      <div className={styles.parts} aria-hidden="true" data-testid="setup-parts">
        {where.filled.map((filled, at) => (
          <span key={SETUP_PARTS[at]?.key} className={styles.part}>
            <span className={styles.partFill} style={{ width: `${Math.round(filled * 100)}%` }} />
          </span>
        ))}
      </div>
      <header className={styles.header}>
        <h1 ref={heading} tabIndex={-1} className={styles.heading}>
          {title}
        </h1>
        <p className={styles.intro}>{intro}</p>
      </header>
      <form
        className={styles.body}
        noValidate
        aria-label={title}
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) onNext();
        }}
      >
        {children}
        <Problem text={problem} />
        <div className={styles.buttons}>
          {showNext ? (
            <button type="submit" className={formStyles.main} aria-disabled={busy}>
              {nextLabel}
            </button>
          ) : null}
          <button type="button" className={formStyles.outlined} onClick={onBack}>
            {t.back}
          </button>
        </div>
      </form>
      {outside}
      {/* Who's signed in, with "Sign out", since setup can't reach More (D353). */}
      <SignedInLine />
      {/* Setup can't reach the app's help, so the website's (D603). */}
      <SupportFooter helpHref={HELP_ROUTES.site.index} screen={`setup-${step}`} />
    </main>
  );
}

/**
 * Focus for when a form or row has gone: the step's "Add another" button,
 * or its title if it has none, so keyboard users aren't left on nothing
 * (WCAG 2.4.3).
 */
export function focusAddAnother() {
  focusLater(
    () =>
      document.querySelector<HTMLElement>('main [data-add-another]') ??
      document.querySelector<HTMLElement>('main h1'),
  );
}

/** What a step has added so far, one row each with Remove (step 2e). */
export function AddedList({
  items,
}: {
  readonly items: readonly {
    readonly id: string;
    readonly name: string;
    readonly line: string;
    readonly label?: string | null;
    readonly onRemove: () => void;
    readonly problem?: string | null;
  }[];
}) {
  const list = useRef<HTMLUListElement>(null);
  // Where focus goes once a row has gone: the row that took its place, the
  // one before it, or "Add another" when none are left.
  const [focusAt, setFocusAt] = useState<{ at: number; count: number } | null>(null);
  useEffect(() => {
    if (focusAt === null || items.length >= focusAt.count) return;
    setFocusAt(null);
    const removes = list.current?.querySelectorAll<HTMLElement>('[data-remove]') ?? [];
    const next = removes[Math.min(focusAt.at, removes.length - 1)];
    if (next === undefined) focusAddAnother();
    else next.focus();
  }, [items.length, focusAt]);
  if (items.length === 0) return null;
  return (
    <section aria-label={t.added}>
      <ul ref={list} className={styles.added} data-testid="added">
        {items.map((item, at) => (
          <li key={item.id}>
            <div className={styles.item}>
              <div className={styles.itemWords}>
                <span className={styles.itemName}>{item.name}</span>
                <span className={`${styles.itemLine} num`}>{item.line}</span>
                {item.label === undefined || item.label === null ? null : (
                  <span className={styles.label}>{item.label}</span>
                )}
              </div>
              <button
                type="button"
                className={formStyles.quiet}
                aria-label={t.removeNamed(item.name)}
                data-remove
                onClick={() => {
                  setFocusAt({ at, count: items.length });
                  item.onRemove();
                }}
              >
                {t.remove}
              </button>
            </div>
            {item.problem === undefined || item.problem === null ? null : (
              <p className={formStyles.error} role="alert">
                {item.problem}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A card holding one form or group of choices. With a heading, it's a group
 * named by it, drawn inside the card rather than on its edge.
 */
export function SetupCard({
  heading,
  testId,
  children,
}: {
  readonly heading?: string | null;
  readonly testId?: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  const named = heading !== undefined && heading !== null;
  return (
    <div
      className={styles.card}
      {...(named ? { role: 'group', 'aria-labelledby': id } : {})}
      {...(testId === undefined ? {} : { 'data-testid': testId })}
    >
      {named ? (
        <h2 id={id} className={styles.cardHeading}>
          {heading}
        </h2>
      ) : null}
      {children}
    </div>
  );
}
