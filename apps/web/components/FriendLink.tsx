'use client';

// A friend's link (step 5c, D793): https://prepenny.co.uk/app/#friend=7K3QX9PA.
// The phone that opens it keeps the code and takes it out of the address, so
// going back or opening PrePenny again doesn't bring it back. Once someone is
// signed in on this phone, the code is handed to their account once. Shows
// nothing: the Subscription and Refer a friend screens say where it's got to.

import { useEffect } from 'react';
import { lookAgainNow } from '../data/sync.ts';
import { useAccount } from '../lib/account.ts';
import {
  codeFromHash,
  finalProblem,
  forgetFriendCode,
  keepFriendCode,
  keptFriendCode,
  saveFriendCode,
} from '../lib/referral.ts';

let sending = false;

export function FriendLink() {
  const account = useAccount();
  const signedIn = account.status === 'signed-in';

  useEffect(() => {
    const fromAddress = () => {
      const code = codeFromHash(window.location.hash);
      if (code === null) return;
      keepFriendCode(code);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      window.dispatchEvent(new Event('prepenny-friend-code'));
    };
    fromAddress();
    window.addEventListener('hashchange', fromAddress);
    return () => window.removeEventListener('hashchange', fromAddress);
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    const send = async () => {
      const code = keptFriendCode();
      if (code === null || sending) return;
      sending = true;
      try {
        const done = await saveFriendCode(code);
        // Saved, or refused for good (their own code, or they've subscribed
        // before): let it go. No signal: it's tried again next time.
        if (done.ok || finalProblem(done.problem)) forgetFriendCode();
        if (done.ok) await lookAgainNow();
      } finally {
        sending = false;
      }
    };
    void send();
    window.addEventListener('prepenny-friend-code', send);
    window.addEventListener('online', send);
    return () => {
      window.removeEventListener('prepenny-friend-code', send);
      window.removeEventListener('online', send);
    };
  }, [signedIn]);

  return null;
}
