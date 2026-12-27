'use client';

// For organisations (step 5d, brief 4.17, D875), at /organisations/: a
// public page where an employer or housing association reads what places are,
// what they cost and what it can and can't see, chooses how many, and goes
// on to its own page (/organisations/places/) to sign in and pay. Nobody has
// to be spoken to or written to, on either side.
//
// The price comes from PrePenny's settings (lib/place-price.ts). Nothing
// typed here is kept or sent: only the number of places goes on, in the
// next page's address.

import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import { formatMoney } from '../lib/money.ts';
import { PLACES_PAGE } from '../lib/organisation-client.ts';
import {
  countWords,
  type FoundPrice,
  findPlacePrice,
  placesTyped,
  yearWords,
} from '../lib/place-price.ts';
import { useStarted } from '../lib/started.ts';
import { strings } from '../strings/en-GB.ts';
import formStyles from './Form.module.css';
import { OrganisationFrame } from './OrganisationFrame.tsx';
import styles from './Organisations.module.css';
import { PlacesBox, placesWrong } from './PlacesBox.tsx';
import screenStyles from './Screens.module.css';
import signInStyles from './SignInScreen.module.css';

const t = strings.organisations;

function Price({
  found,
  onAgain,
}: {
  readonly found: FoundPrice | null;
  readonly onAgain: () => void;
}) {
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const box = useRef<HTMLInputElement>(null);

  if (found === null) return <p className={screenStyles.line}>{t.finding}</p>;
  if (found.kind === 'not-on-sale') return <p className={screenStyles.line}>{t.notSetUp}</p>;
  if (found.kind === 'failed') {
    return (
      <>
        <p className={screenStyles.line} role="alert">
          {found.offline ? strings.signIn.offline : t.couldNotLoad}
        </p>
        <div className={screenStyles.actions}>
          <button type="button" className={formStyles.outlined} onClick={onAgain}>
            {t.tryAgain}
          </button>
        </div>
      </>
    );
  }
  const { price } = found;
  const value = typed ?? String(price.fewest);
  const places = placesTyped(value, price.fewest, price.most);
  const go = (event: FormEvent) => {
    event.preventDefault();
    if (places === null) {
      setError(placesWrong(price.fewest, price.most));
      box.current?.focus();
      return;
    }
    window.location.assign(`${PLACES_PAGE}?places=${places}`);
  };
  return (
    <form className={formStyles.form} onSubmit={go} noValidate data-testid="choose-places">
      <div className={formStyles.stack}>
        <p className={screenStyles.line} data-testid="place-price">
          {t.price(formatMoney(price.monthPence), formatMoney(price.yearPence))}
        </p>
        <p className={screenStyles.line}>{t.onePerson}</p>
      </div>
      <PlacesBox
        id={`${id}-places`}
        label={t.placesLabel}
        hint={t.placesHint(countWords(price.fewest), countWords(price.most))}
        value={value}
        error={error}
        inputRef={box}
        onChange={(next) => {
          setTyped(next);
          setError(undefined);
        }}
      />
      <p className={styles.total} role="status" data-testid="places-total">
        {places === null ? '' : t.total(countWords(places), yearWords(places, price.yearPence))}
      </p>
      <button type="submit" className={formStyles.main}>
        {t.go}
      </button>
      <p className={screenStyles.second}>{t.card}</p>
    </form>
  );
}

export function OrganisationsScreen() {
  const id = useId();
  // Its form only once its code has started (lib/started.ts).
  const started = useStarted();
  const [found, setFound] = useState<FoundPrice | null>(null);
  const find = useCallback(async () => {
    setFound(null);
    setFound(await findPlacePrice());
  }, []);
  useEffect(() => {
    void find();
  }, [find]);
  return (
    <OrganisationFrame heading={t.heading} purpose={t.purpose}>
      <section className={screenStyles.card} aria-labelledby={`${id}-what`}>
        <h2 id={`${id}-what`} className={screenStyles.cardTitle}>
          {t.whatHeading}
        </h2>
        <p className={screenStyles.line}>{t.what}</p>
      </section>

      <section className={screenStyles.card} aria-labelledby={`${id}-cost`}>
        <h2 id={`${id}-cost`} className={screenStyles.cardTitle}>
          {t.costHeading}
        </h2>
        {started ? (
          <Price found={found} onAgain={() => void find()} />
        ) : (
          <p className={screenStyles.line}>{t.finding}</p>
        )}
      </section>

      <section className={screenStyles.card} aria-labelledby={`${id}-get`}>
        <h2 id={`${id}-get`} className={screenStyles.cardTitle}>
          {t.getHeading}
        </h2>
        <ul className={styles.points}>
          {t.get.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>

      <section
        className={screenStyles.card}
        aria-labelledby={`${id}-see`}
        data-testid="what-you-see"
      >
        <h2 id={`${id}-see`} className={screenStyles.cardTitle}>
          {t.seeHeading}
        </h2>
        <p className={screenStyles.line}>{t.see}</p>
        {found?.kind === 'found' ? (
          <>
            <p className={screenStyles.line}>{t.seeFewer(countWords(found.price.shownFrom))}</p>
            <p className={screenStyles.line}>{t.shareWithAll}</p>
          </>
        ) : null}
        <p className={screenStyles.line}>{t.never}</p>
      </section>

      <section className={screenStyles.card} aria-labelledby={`${id}-how`}>
        <h2 id={`${id}-how`} className={screenStyles.cardTitle}>
          {t.howHeading}
        </h2>
        <ol className={styles.steps}>
          {t.how.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </section>

      <section className={screenStyles.card} aria-labelledby={`${id}-year`}>
        <h2 id={`${id}-year`} className={screenStyles.cardTitle}>
          {t.yearHeading}
        </h2>
        <ul className={styles.points}>
          {t.year.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>

      <section className={screenStyles.card} aria-labelledby={`${id}-already`}>
        <h2 id={`${id}-already`} className={screenStyles.cardTitle}>
          {t.alreadyHeading}
        </h2>
        <div className={screenStyles.actions}>
          {/* A plain link, so nothing is fetched ahead of a tap. */}
          <a className={`${formStyles.outlined} ${signInStyles.linkButton}`} href={PLACES_PAGE}>
            {t.open}
          </a>
        </div>
      </section>
    </OrganisationFrame>
  );
}
