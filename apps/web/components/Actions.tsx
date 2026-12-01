'use client';

// The four actions on Home (brief 4.9, DESIGN.md): a 2 by 2 grid, one navy
// main button (Update balance) and the others outlined. Each opens its own
// bottom sheet (brief 4.2, 4.3, 4.5): every change saves at once, updates
// the plan and shows the undo bar. Closing a sheet puts focus back on its
// button. A long press of PrePenny's icon on Android opens Update balance
// or I spent straight away, through the address (step 4d, D551). Once the
// trial has ended, Add a payment and Overtime ask to subscribe; Update
// balance and I spent still work (step 5b, brief 8.7 test 7).

import { useEffect, useState } from 'react';
import { useLockState } from '../lib/app-lock.ts';
import { askToSubscribe } from '../lib/billing.ts';
import { shortcutFor } from '../lib/shortcuts.ts';
import { strings } from '../strings/en-GB.ts';
import styles from './Actions.module.css';
// Each fetched the first time it's opened, or once Home's figures show (step 4p, D720).
import {
  AddPaymentSheet,
  BudgetSheet,
  OvertimeSheet,
  SpentSheet,
  UpdateBalanceSheet,
} from './LaterSheets.tsx';
import { usePlan } from './PlanProvider.tsx';
import { useLimit } from './useLimit.ts';

/** The two that change the plan, which ask to subscribe once the trial has ended (step 5b, D762). */
const PLANNING: ReadonlySet<string> = new Set(['add-payment', 'overtime']);

const actions = [
  { id: 'update-balance', label: strings.actions.updateBalance, main: true },
  { id: 'add-payment', label: strings.actions.addPayment, main: false },
  { id: 'spent', label: strings.actions.spent, main: false },
  { id: 'overtime', label: strings.actions.overtime, main: false },
] as const;

type ActionId = (typeof actions)[number]['id'] | 'add-budget';

export function Actions() {
  const [open, setOpen] = useState<ActionId | null>(null);
  const ready = usePlan().status === 'ready';
  const limit = useLimit();
  // With the app lock on, only once the PIN is typed: a sheet opened before
  // would sit over the lock screen and show the plan (step 3e, D385).
  const unlocked = useLockState() === 'open';
  // "#update-balance" or "#i-spent" from the icon's shortcuts: that sheet,
  // once the plan is ready. The address then loses it, so going back or
  // opening PrePenny again doesn't open it a second time.
  useEffect(() => {
    if (!ready || !unlocked) return;
    const fromAddress = () => {
      const sheet = shortcutFor(window.location.hash);
      if (sheet === null) return;
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      setOpen(sheet);
    };
    fromAddress();
    window.addEventListener('hashchange', fromAddress);
    return () => window.removeEventListener('hashchange', fromAddress);
  }, [ready, unlocked]);
  // Each sheet closes only itself: a sheet that closes because another one
  // opened in its place mustn't close the new one too.
  const closeIf = (id: ActionId) => () => setOpen((now) => (now === id ? null : now));
  return (
    <section className={styles.actions} aria-label={strings.actions.label} data-tour="actions">
      <div className={styles.grid}>
        {actions.map((one) => (
          <button
            key={one.id}
            type="button"
            className={`${styles.button} ${one.main ? styles.main : styles.outlined}`}
            aria-haspopup="dialog"
            onClick={() => {
              if (limit !== null && PLANNING.has(one.id)) askToSubscribe('change');
              else setOpen(one.id);
            }}
          >
            {one.label}
          </button>
        ))}
      </div>
      <UpdateBalanceSheet open={open === 'update-balance'} onClose={closeIf('update-balance')} />
      <AddPaymentSheet open={open === 'add-payment'} onClose={closeIf('add-payment')} />
      <SpentSheet
        open={open === 'spent'}
        onClose={closeIf('spent')}
        onAddBudget={() => setOpen('add-budget')}
      />
      {/* "Add a budget" from I spent: once it's added, back to I spent to write down the spend (D207). */}
      <BudgetSheet
        open={open === 'add-budget'}
        budget={null}
        onClose={(added) =>
          setOpen((now) => (now === 'add-budget' ? (added ? 'spent' : null) : now))
        }
      />
      <OvertimeSheet open={open === 'overtime'} onClose={closeIf('overtime')} />
    </section>
  );
}
