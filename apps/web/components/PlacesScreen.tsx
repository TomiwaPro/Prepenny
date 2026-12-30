'use client';

// An organisation's own page (step 5d, brief 4.17, D875 to D884), at
// /organisations/places/: its own sign-in, its name, getting places, then
// how many are in use, the link to share, adding and removing places, and
// payments. It says how many, never who: the database has no way to ask
// (D876). It never reads or changes the plan on this device, and an address
// with a plan of its own is asked to use another one (D877).
//
// Coming back from Stripe's page (?back=paid), it asks until Stripe has
// said the payment went through, so "You have 10 places" is true when it
// shows.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  askPlaces,
  checkOrganisationSignIn,
  type Dashboard,
  type OrganisationProblem,
  organisationWords,
  PLACES_PAGE,
  readDashboard,
  signOutOfOrganisation,
  useOrganisationSignIn,
} from '../lib/organisation-client.ts';
import { countWords, findPlacePrice, placesTyped, yearWords } from '../lib/place-price.ts';
import { strings } from '../strings/en-GB.ts';
import formStyles from './Form.module.css';
import { OrganisationFrame } from './OrganisationFrame.tsx';
import { OrganisationSignIn } from './OrganisationSignIn.tsx';
import {
  AboutCard,
  ChangeCard,
  EndedCard,
  GetCard,
  LinkCard,
  NameCard,
  PayCard,
  SignOutButton,
  UseCard,
} from './PlacesParts.tsx';
import screenStyles from './Screens.module.css';

const t = strings.places;

/** The email's one-time key, from "#token_hash=…&type=email", or null. */
function linkKeyOf(hash: string): string | null {
  const found = /^#token_hash=([A-Za-z0-9_-]{8,200})&type=email$/.exec(hash);
  return found?.[1] ?? null;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What a card did, said at the top of the page, with the page as it is now. */
export type Did = (words: string | null, dashboard?: Dashboard) => void;

export function PlacesScreen() {
  const who = useOrganisationSignIn();
  const [link, setLink] = useState<string | null>(null);
  /** How many places were chosen on For organisations, to start from. */
  const [chosen, setChosen] = useState<string | null>(null);
  const [chose, setChose] = useState<string | null>(null);
  const [back, setBack] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [failed, setFailed] = useState<OrganisationProblem | null>(null);
  /** What has just happened, said at the top. `move` moves the keyboard and screen reader to it. */
  const [said, setSaid] = useState<{ readonly words: string; readonly move: boolean } | null>(null);
  const [deleted, setDeleted] = useState(false);
  const message = useRef<HTMLParagraphElement>(null);
  const addressRead = useRef(false);

  useEffect(() => {
    if (addressRead.current) return;
    addressRead.current = true;
    const search = new URLSearchParams(window.location.search);
    const key = linkKeyOf(window.location.hash);
    if (key !== null) setLink(key);
    const asked = search.get('back');
    if (asked === 'paid' || asked === 'not-paid' || asked === 'portal') setBack(asked);
    // The one-time key leaves the address at once, so it's never in the
    // history. The number chosen stays, so loading the page again keeps it.
    const places = search.get('places');
    const keep = places !== null && /^\d{1,7}$/.test(places) ? places : null;
    if (window.location.hash !== '' || asked !== null) {
      window.history.replaceState(null, '', PLACES_PAGE + (keep ? `?places=${keep}` : ''));
    }
    if (keep !== null) {
      setChosen(keep);
      void findPlacePrice().then((found) => {
        if (found.kind !== 'found') return;
        const { price } = found;
        const number = placesTyped(keep, price.fewest, price.most);
        if (number !== null) {
          setChose(t.chose(countWords(number), yearWords(number, price.yearPence)));
        }
      });
    }
    void checkOrganisationSignIn();
  }, []);

  const read = useCallback(async (): Promise<Dashboard | null> => {
    const answer = await readDashboard();
    if (answer.ok) {
      setDashboard(answer.value);
      setFailed(null);
      return answer.value;
    }
    setFailed(answer.problem);
    return null;
  }, []);

  const person = who.status === 'signed-in' ? who.id : null;
  useEffect(() => {
    setDashboard(null);
    setFailed(null);
    if (person !== null) {
      setLink(null);
      setDeleted(false);
      void read();
    }
  }, [person, read]);

  // Back from Stripe's page: Stripe is asked how it ended, until its answer
  // is in PrePenny too, for a minute at most.
  useEffect(() => {
    if (person === null || back === null) return;
    if (back !== 'paid') {
      if (back === 'not-paid') setSaid({ words: t.back.notPaid, move: false });
      return;
    }
    let current = true;
    setSaid({ words: t.back.waiting, move: false });
    void (async () => {
      for (let tries = 0; tries < 30 && current; tries += 1) {
        const look = await askPlaces({ ask: 'places-look' });
        const state = look.ok ? look.value.state : undefined;
        if (!current) return;
        if (state === 'closed') {
          setSaid({ words: t.back.notPaid, move: false });
          return;
        }
        if (state === 'paid' || state === 'none') {
          const now = await read();
          if (now?.kind === 'organisation' && now.organisation.state === 'going') {
            setSaid({ words: t.back.paid(countWords(now.organisation.places)), move: false });
            return;
          }
        }
        await wait(2000);
      }
      if (current) setSaid({ words: t.back.stillWaiting, move: false });
    })();
    return () => {
      current = false;
    };
  }, [person, back, read]);

  const did: Did = useCallback((words, next) => {
    if (next !== undefined) setDashboard(next);
    setBack(null);
    setSaid(words === null ? null : { words, move: true });
  }, []);

  // Once the sheet it was asked in has closed: nothing behind an open one can be moved to.
  useEffect(() => {
    if (said?.move !== true) return;
    let frame = 0;
    const move = () => {
      if (document.querySelector('dialog[open]') === null) message.current?.focus();
      else frame = requestAnimationFrame(move);
    };
    move();
    return () => cancelAnimationFrame(frame);
  }, [said]);

  if (who.status === 'off') {
    return (
      <OrganisationFrame heading={t.heading} purpose={t.purpose}>
        <section className={screenStyles.card}>
          <p className={screenStyles.line}>{t.problems['not-set-up']}</p>
        </section>
      </OrganisationFrame>
    );
  }
  if (who.status === 'signed-out' && !deleted) {
    return <OrganisationSignIn link={link} onLinkGone={() => setLink(null)} chose={chose} />;
  }

  const saidLine =
    said === null ? null : (
      <p
        ref={message}
        tabIndex={-1}
        className={formStyles.note}
        role="status"
        data-testid="places-said"
      >
        {said.words}
      </p>
    );

  if (deleted) {
    return (
      <OrganisationFrame heading={t.heading} purpose={t.purpose}>
        {saidLine}
      </OrganisationFrame>
    );
  }

  if (failed !== null && dashboard === null) {
    return (
      <OrganisationFrame heading={t.heading} purpose={t.purpose}>
        <section className={screenStyles.card}>
          <p className={screenStyles.line} role="alert">
            {organisationWords(failed)}
          </p>
          <div className={screenStyles.actions}>
            <button type="button" className={formStyles.outlined} onClick={() => void read()}>
              {strings.organisations.tryAgain}
            </button>
            <SignOutButton />
          </div>
        </section>
      </OrganisationFrame>
    );
  }

  if (who.status === 'checking' || dashboard === null) {
    return (
      <OrganisationFrame heading={t.heading} purpose={t.purpose}>
        <section className={screenStyles.card}>
          <p className={screenStyles.line} role="status">
            {t.loading}
          </p>
        </section>
      </OrganisationFrame>
    );
  }

  if (dashboard.kind === 'uses-prepenny') {
    return (
      <OrganisationFrame heading={t.usesPrepenny.heading} purpose={t.usesPrepenny.line}>
        <section className={screenStyles.card} data-testid="uses-prepenny">
          <div className={screenStyles.actions}>
            <button
              type="button"
              className={formStyles.main}
              onClick={() => void signOutOfOrganisation()}
            >
              {t.usesPrepenny.other}
            </button>
          </div>
        </section>
      </OrganisationFrame>
    );
  }

  if (dashboard.kind === 'none') {
    return (
      <OrganisationFrame heading={t.heading} purpose={t.purpose}>
        {saidLine}
        <NameCard onDone={did} />
        <section className={screenStyles.card}>
          <SignOutButton />
        </section>
      </OrganisationFrame>
    );
  }

  const { organisation } = dashboard;
  const { state } = organisation;
  const going = state === 'going' || state === 'payment-failed';
  const again = async () => {
    await read();
  };
  return (
    <OrganisationFrame heading={organisation.name} purpose={t.purpose}>
      {saidLine}
      {state === 'ended' ? <EndedCard organisation={organisation} /> : null}
      {going ? (
        <>
          {/* A payment that didn't go through comes first: it's what needs doing. */}
          {state === 'payment-failed' ? (
            <PayCard organisation={organisation} onDone={did} onAgain={again} />
          ) : null}
          <UseCard organisation={organisation} />
          <LinkCard organisation={organisation} onDone={did} />
          <ChangeCard
            key={`${organisation.places}-${organisation.nextPlaces}`}
            organisation={organisation}
            onDone={did}
            onAgain={again}
          />
          {state === 'payment-failed' ? null : (
            <PayCard organisation={organisation} onDone={did} onAgain={again} />
          )}
        </>
      ) : back === 'paid' ? null : (
        <GetCard organisation={organisation} chosen={chosen} onAgain={again} />
      )}
      <AboutCard
        organisation={organisation}
        onDone={did}
        onDeleted={() => {
          setDeleted(true);
          setSaid({ words: t.about.deleted, move: true });
          void signOutOfOrganisation();
        }}
      />
    </OrganisationFrame>
  );
}
