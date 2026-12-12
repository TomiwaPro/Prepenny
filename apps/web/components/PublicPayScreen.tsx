'use client';

// The public take-home pay calculator (brief 4.15, 4.17: "Free for
// everyone", a public page that works without signing in), at
// /pay-calculator/. It works with nothing saved on the phone, and sends
// nothing anywhere: every sum is worked out on the phone (step 2g). It no
// longer offers to fill in anything in the app: pay there is what came in,
// typed on payday (step 5b-4, D855).

import { useEffect, useState } from 'react';
import { HELP_ROUTES } from '../lib/help-routes.ts';
import { blankCalculator } from '../lib/pay-calculator.ts';
import { testSetting } from '../lib/test-setting.ts';
import { localToday } from '../lib/today.ts';
import { strings } from '../strings/en-GB.ts';
import styles from './PayCalculator.module.css';
import { PayCalculator } from './PayCalculator.tsx';
import screenStyles from './Screens.module.css';
import { SupportFooter } from './SomethingWrong.tsx';

const t = strings.pay;

export function PublicPayScreen() {
  // Today is this phone's own date, known only once the page is on it.
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(testSetting()?.today ?? localToday()), []);
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        {/* A plain link, so nothing is fetched ahead of a tap. */}
        <a className={styles.wordmark} href="/">
          {t.homeLink}
        </a>
      </header>
      <main className={styles.calculator}>
        <header className={screenStyles.header}>
          <h1 className={screenStyles.heading}>{t.publicHeading}</h1>
          <p className={screenStyles.purpose}>{t.publicPurpose}</p>
        </header>
        {today === null ? null : <PayCalculator initial={blankCalculator(today)} today={today} />}
      </main>
      {/* Help in the same place as on every screen (WCAG 3.2.6, D603, D711). */}
      <SupportFooter helpHref={HELP_ROUTES.site.index} />
    </div>
  );
}
