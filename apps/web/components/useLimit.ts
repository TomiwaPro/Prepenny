'use client';

// Whether changes other than ticks, balance updates and spends ask to
// subscribe on this phone now (step 5b, D762): from what the account last
// said, or the free trial on a phone with no account, looked at again each
// minute so a trial ending while PrePenny is open is seen.

import { useEffect, useState } from 'react';
import { useAccount } from '../lib/account.ts';
import { type Limit, limitOf, phoneTrialEndsAt, useBilling } from '../lib/billing.ts';
import { usePlanActions } from './PlanProvider.tsx';

export function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const every = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(every);
  }, []);
  return now;
}

export function useLimit(): Limit | null {
  const billing = useBilling();
  const account = useAccount();
  const { loaded } = usePlanActions();
  const now = useNow();
  if (loaded === null || now === null) return null;
  return limitOf({
    billing,
    signedIn: account.status === 'signed-in' || account.status === 'checking',
    isExample: loaded.plan.isExample,
    now,
    phoneEndsAt: phoneTrialEndsAt(),
  });
}
