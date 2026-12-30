// The help centre on the website (step 4g, D587): for anyone, signed in or
// not, such as someone who can't sign in. PrePenny's name at the top, which
// goes to the website's first page, and "Open PrePenny"; then the same
// help as in the app, in the same column.

import type { ReactNode } from 'react';
import { HELP_ROUTES } from '../lib/help-routes.ts';
import { strings } from '../strings/en-GB.ts';
import styles from './Help.module.css';
import { SupportFooter } from './SomethingWrong.tsx';
import { StatusLink } from './StatusLink.tsx';
import supportStyles from './Support.module.css';

export function HelpSite({
  children,
  contact = true,
}: {
  readonly children: ReactNode;
  /**
   * "Can't sign in? Contact us" and, since step 4k, PrePenny's status at the
   * end (D601, D643), but not on Contact us itself, which has the status
   * page above its form.
   */
  readonly contact?: boolean;
}) {
  return (
    <div className={styles.site}>
      <header className={styles.siteTop}>
        {/* Plain links, so nothing is fetched ahead of a tap. */}
        <a className={styles.wordmark} href="/">
          {strings.help.siteHome}
        </a>
        <a className={styles.openApp} href="/app/">
          {strings.help.openApp}
        </a>
      </header>
      <main className={styles.main}>{children}</main>
      {/* A plain block, not a footer: the line under it is the page's one footer (D711). */}
      {contact ? (
        <div className={supportStyles.footer} data-testid="site-contact">
          <a className={supportStyles.footerLink} href="/contact/">
            {strings.support.contact.cantSignIn}
          </a>
          {/* For an employer or housing association (step 5d, D875). */}
          <a className={supportStyles.footerLink} href="/organisations/">
            {strings.organisations.link}
          </a>
          {/* PrePenny's status page, at UptimeRobot (step 4k, D643). */}
          <StatusLink className={supportStyles.footerLink} />
        </div>
      ) : null}
      {/* Help in the same place as on every screen (WCAG 3.2.6, D603, D711). */}
      <SupportFooter helpHref={HELP_ROUTES.site.index} />
    </div>
  );
}
