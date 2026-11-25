import type { Metadata } from 'next';
import Link from 'next/link';
import { SupportFooter } from '../components/SomethingWrong.tsx';
import { HELP_ROUTES } from '../lib/help-routes.ts';
import { strings } from '../strings/en-GB.ts';
import styles from './welcome.module.css';

// Its own title, as every page has (WCAG 2.4.2, step 4o, D710).
export const metadata: Metadata = {
  title: strings.notFound.heading,
};

export default function NotFound() {
  return (
    <main className={styles.page}>
      <h1 className={styles.tagline}>{strings.notFound.heading}</h1>
      <p className={styles.description}>{strings.notFound.purpose}</p>
      <Link className={styles.button} href="/app/">
        {strings.notFound.goHome}
      </Link>
      {/* Help in the same place as on every screen (WCAG 3.2.6, D603, D711). */}
      <SupportFooter helpHref={HELP_ROUTES.site.index} screen="not-found" />
    </main>
  );
}
