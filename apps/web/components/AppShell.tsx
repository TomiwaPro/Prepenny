'use client';

// Every screen of the app: the example plan banner (on Home, under the
// lowest point instead, D451), the offline note and,
// while someone is getting back in with the backup email, its notice at the
// top (step 3e hardening), and "Finish joining" for someone let into a plan
// whose own plan is still to come (step 3f-2), the screen in a centred column, the undo bar after a change, and
// the bottom navigation.

import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { measureBottomNotes, useBottomNotesHeight } from '../lib/bottom-notes.ts';
import { HELP_ROUTES } from '../lib/help-routes.ts';
import { refusalMessage } from '../lib/refusals.ts';
import { useUpdateNoteShowing } from '../lib/update.ts';
import { strings } from '../strings/en-GB.ts';
import { AppLock } from './AppLock.tsx';
import styles from './AppShell.module.css';
import { BottomNav } from './BottomNav.tsx';
import { ChangedByProvider } from './ChangedBy.tsx';
import { ClashSheet } from './ClashSheet.tsx';
import { ExampleNote, useOnHome } from './ExampleNote.tsx';
import { FinishJoining } from './FinishJoining.tsx';
import { FriendLink } from './FriendLink.tsx';
import { GetBackInNotice } from './GetBackInNotice.tsx';
import { JoinRequestSheet } from './JoinRequest.tsx';
import { KeepInStep } from './KeepInStep.tsx';
import { LeftNote } from './LeftNote.tsx';
import { OfflineNote } from './Notes.tsx';
import { PlanProvider, usePlanActions } from './PlanProvider.tsx';
import { SupportFooter } from './SomethingWrong.tsx';
import { SubscribeAsk } from './SubscribeAsk.tsx';
import { TwoStepOffNotice } from './TwoStepOffNotice.tsx';
import { UndoBar } from './UndoBar.tsx';
import { UpdateNote } from './UpdateNote.tsx';

function Notes() {
  // On Home the example banner sits under the lowest point instead (D451).
  const onHome = useOnHome();
  return (
    <div className={styles.notes}>
      {onHome ? null : <ExampleNote />}
      <OfflineNote />
      <GetBackInNotice />
      <TwoStepOffNotice />
      <FinishJoining />
      <LeftNote />
    </div>
  );
}

/** Goes to setup when the person's own plan isn't set up yet (brief 4.1, step 2e). */
function ToSetup() {
  const { needsSetup } = usePlanActions();
  const router = useRouter();
  useEffect(() => {
    if (needsSetup) router.replace('/setup/');
  }, [needsSetup, router]);
  return null;
}

/**
 * The undo bar (brief Part 3, principle 4; ARCHITECTURE.md 4.5): it stays
 * until the next change or until the person goes to another screen, with no
 * time limit (WCAG 2.2.1, D186).
 */
function ChangeBar() {
  const { lastChange, undoLastChange, dismissLastChange } = usePlanActions();
  const [refused, setRefused] = useState<{ readonly full: string; readonly short: string } | null>(
    null,
  );
  const path = usePathname();
  const firstPath = useRef(path);

  useEffect(() => {
    if (path === firstPath.current) return;
    firstPath.current = path;
    setRefused(null);
    dismissLastChange();
  }, [path, dismissLastChange]);

  useEffect(() => {
    if (lastChange !== null) setRefused(null);
  }, [lastChange]);

  // After Undo its button goes, so focus moves to the bar's words rather
  // than being lost (WCAG 2.4.3).
  const undoing = useRef(false);
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!undoing.current) return;
    undoing.current = false;
    holder.current?.querySelector<HTMLElement>('[data-undo-message]')?.focus();
  });

  // The room under the page follows the bar as soon as it's drawn (D708).
  useLayoutEffect(measureBottomNotes);

  const message = refused?.full ?? lastChange?.message ?? null;
  const short = refused?.short ?? lastChange?.short ?? message ?? '';
  const canUndo = refused === null && lastChange?.edit !== null && lastChange?.edit !== undefined;
  // The live region is always on the page, and each message is drawn afresh
  // inside it, so screen readers hear every one, even the same words twice.
  return (
    <div role="status" ref={holder}>
      {message === null || lastChange === null ? null : (
        <UndoBar
          key={refused === null ? lastChange.id : `${lastChange.id} refused`}
          announce={false}
          placement="inline"
          message={message}
          short={short}
          {...(canUndo
            ? {
                onUndo: async () => {
                  if (undoing.current) return;
                  undoing.current = true;
                  const outcome = await undoLastChange(lastChange.id);
                  if (!outcome.ok)
                    setRefused({
                      full: refusalMessage(outcome.code),
                      short: strings.undo.short.cantUndo,
                    });
                },
              }
            : {})}
        />
      )}
    </div>
  );
}

function Column({ children }: { readonly children: ReactNode }) {
  const { lastChange } = usePlanActions();
  const updated = useUpdateNoteShowing();
  return (
    <div className={`${styles.column} ${lastChange === null && !updated ? '' : styles.withBar}`}>
      {/* The notes are the first part of the screen's main part, so screen readers find them there (step 4o, D711). */}
      <main className={styles.main}>
        <Notes />
        {children}
      </main>
      {/* At the end of every screen, after everything else, in the same place on every screen (D603). */}
      <SupportFooter helpHref={HELP_ROUTES.app.index} />
    </div>
  );
}

/** The app lock over every screen, when it's on (step 3e). */
function Lock() {
  const { ownPlan } = usePlanActions();
  return <AppLock ownPlan={ownPlan} />;
}

export function AppShell({ children }: { readonly children: ReactNode }) {
  const bottomNotes = useBottomNotesHeight();
  return (
    <PlanProvider>
      {/* Before the move to set-up, so a friend's link is kept on a new phone (D793). */}
      <FriendLink />
      <Lock />
      <ToSetup />
      <KeepInStep />
      <ClashSheet />
      <JoinRequestSheet />
      <SubscribeAsk />
      <ChangedByProvider>
        <Column>{children}</Column>
      </ChangedByProvider>
      {/* Above the navigation: the update note, then the undo bar (D186, D202). */}
      <div ref={bottomNotes} className={styles.bottom} data-bottom-notes>
        <UpdateNote />
        <ChangeBar />
      </div>
      <BottomNav />
    </PlanProvider>
  );
}
