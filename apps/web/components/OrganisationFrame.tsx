'use client';

// The frame round every page about organisations (step 5d): PrePenny's name
// at the top, the page in the same column as the sign-in page, and Help and
// Something looks wrong at the end, in the same place as on every screen
// (WCAG 3.2.6, D603, D711).

import type { ReactNode, Ref } from 'react';
import { HELP_ROUTES } from '../lib/help-routes.ts';
import { strings } from '../strings/en-GB.ts';
import screenStyles from './Screens.module.css';
import styles from './SignInScreen.module.css';
import { SupportFooter } from './SomethingWrong.tsx';

export function OrganisationFrame({
  heading,
  purpose,
  headingRef,
  back = null,
  children,
}: {
  readonly heading: string;
  readonly purpose: string;
  readonly headingRef?: Ref<HTMLHeadingElement>;
  readonly back?: { readonly href: string; readonly label: string } | null;
  readonly children: ReactNode;
}) {
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        {/* A plain link, so nothing is fetched ahead of a tap. */}
        <a className={styles.wordmark} href="/">
          {strings.app.name}
        </a>
      </header>
      <main className={styles.main}>
        <header className={screenStyles.header}>
          {back === null ? null : (
            <a className={screenStyles.back} href={back.href}>
              {back.label}
            </a>
          )}
          <h1 ref={headingRef} tabIndex={-1} className={screenStyles.heading}>
            {heading}
          </h1>
          <p className={screenStyles.purpose}>{purpose}</p>
        </header>
        {children}
      </main>
      <SupportFooter helpHref={HELP_ROUTES.site.index} />
    </div>
  );
}
