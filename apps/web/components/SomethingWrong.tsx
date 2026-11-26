'use client';

// "Something looks wrong" (step 4i, brief 4.16, D602, D603): at the end of
// every screen, after everything else, beside "Help", in the same place on
// every screen (WCAG 3.2.6), so it never pushes Home's lowest point down
// (D442). It opens a sheet where the person says what looks wrong and can
// add a screenshot or a copy of their plan, only after the consent message
// (SomethingWrongSheet.tsx), fetched the first time it's opened (step 4p,
// D720).

import { type ComponentProps, useState } from 'react';
import { strings } from '../strings/en-GB.ts';
import { later } from './Later.tsx';
import type { SomethingWrongSheet as SheetNow } from './SomethingWrongSheet.tsx';
import styles from './Support.module.css';

/** Fetched the first time it's opened, or once Home's figures show (components/LaterSheets.tsx). */
export const SomethingWrongSheet = later<ComponentProps<typeof SheetNow>>(
  () => import('./SomethingWrongSheet.tsx').then((part) => part.SomethingWrongSheet),
  (props) => props.open,
);

/**
 * The line at the end of every screen: "Help" and "Something looks wrong",
 * with its sheet. `helpHref` is the app's help centre, or the website's
 * where the app's isn't reached (setup). `screen` names the screen when its
 * address doesn't say enough, as on setup's steps.
 */
export function SupportFooter({
  helpHref,
  screen,
}: {
  readonly helpHref: string;
  readonly screen?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <footer className={styles.footer} data-support-footer>
      {/* A plain link, so nothing is fetched ahead of a tap (D588). */}
      <a className={styles.footerLink} href={helpHref}>
        {strings.support.help}
      </a>
      <button
        type="button"
        className={styles.footerLink}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {strings.support.somethingWrong}
      </button>
      {/* The form is made the first time it opens, then kept while PrePenny is open. */}
      <SomethingWrongSheet
        open={open}
        {...(screen === undefined ? {} : { screen })}
        onClose={() => setOpen(false)}
      />
    </footer>
  );
}
