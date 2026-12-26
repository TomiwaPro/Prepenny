'use client';

// "Give my place back" (step 5d, D880): someone with a place through their
// employer or housing association lets someone else have it. What happens to
// their plan is said before the second tap, and the organisation is never
// told who gave a place back.

import { lookAgainNow } from '../data/sync.ts';
import { type Billing, dayWords } from '../lib/billing.ts';
import { givePlaceBack } from '../lib/place-link.ts';
import { strings } from '../strings/en-GB.ts';
import { AskSheet } from './AskSheet.tsx';

const t = strings.billing.place;

export function GiveBackSheet({
  open,
  billing,
  now,
  onClose,
}: {
  readonly open: boolean;
  readonly billing: Billing;
  readonly now: number | null;
  readonly onClose: (said: string | null) => void;
}) {
  const { place, trialEndsAt } = billing;
  if (place === null) return null;
  const inTrial = trialEndsAt !== null && now !== null && Date.parse(trialEndsAt) > now;
  return (
    <AskSheet
      open={open}
      title={t.giveBackTitle}
      intro={t.giveBackIntro(place.organisation)}
      // Only when the place is what lets them change their plan now.
      note={
        billing.access !== 'place'
          ? null
          : inTrial
            ? t.giveBackTrial(dayWords(trialEndsAt))
            : t.giveBackThen
      }
      yes={t.giveBackYes}
      no={t.giveBackNo}
      testId="give-back-sheet"
      onYes={async () => {
        const done = await givePlaceBack();
        if (!done.ok)
          return done.problem === 'offline' ? strings.signIn.offline : strings.signIn.server;
        await lookAgainNow();
        return null;
      }}
      onClose={(done) => onClose(done ? t.givenBack : null)}
    />
  );
}
