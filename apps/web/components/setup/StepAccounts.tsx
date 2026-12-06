'use client';

// Screen 1, your balance (brief 4.1 and 4.2, D47, D163, step 5b-2): only
// what the bank shows today, with "It's overdrawn" and, once that's ticked,
// the overdraft limit. The account is a current account called Current
// account, warned under £20.00, in England and Wales for bank holidays: each
// can be changed in More, Accounts, where more accounts are added too. This
// screen can't be skipped: every plan starts from a balance.

import { useId, useState } from 'react';
import { newId, timeInOrder } from '../../lib/ids.ts';
import { formatMoney } from '../../lib/money.ts';
import {
  type AccountErrors,
  type AccountForm,
  accountTyped,
  blankAccount,
  buildAccount,
} from '../../lib/setup-forms.ts';
import { strings } from '../../strings/en-GB.ts';
import { CheckOption, describedBy, Field, MoneyInput } from '../Fields.tsx';
import formStyles from '../Form.module.css';
import { focusFirst } from './focus.ts';
import { AddedList, SetupCard, StepFrame } from './StepFrame.tsx';
import { useStep } from './useStep.ts';

const t = strings.setup.account;

interface Draft {
  readonly key: string;
  readonly form: AccountForm;
}

export function StepAccounts() {
  const step = useStep(1);
  const id = useId();
  const saved = step.items('account');
  const [drafts, setDrafts] = useState<readonly Draft[]>(() =>
    step.accounts.length === 0 ? [{ key: newId(), form: blankAccount(true, t.firstName) }] : [],
  );
  const [errors, setErrors] = useState<Readonly<Record<string, AccountErrors>>>({});

  const setForm = (key: string, change: Partial<AccountForm>) =>
    setDrafts((now) =>
      now.map((draft) =>
        draft.key === key ? { ...draft, form: { ...draft.form, ...change } } : draft,
      ),
    );
  const fieldId = (key: string, field: keyof AccountForm) => `${id}-${key}-${field}`;

  /** Checks every form with something typed, or the first when there's no account yet. */
  function check() {
    const found: Record<string, AccountErrors> = {};
    const built: {
      key: string;
      command: Parameters<typeof step.save>[0]['commands'][number];
      accountId: string;
    }[] = [];
    drafts.forEach((draft, index) => {
      const needed = accountTyped(draft.form) || (index === 0 && step.accounts.length === 0);
      if (!needed) return;
      const accountId = newId();
      const result = buildAccount(
        draft.form,
        step.today,
        { accountId, balanceId: newId() },
        timeInOrder(),
      );
      if (result.ok) built.push({ key: draft.key, command: result.command, accountId });
      else found[draft.key] = result.errors;
    });
    return { found, built };
  }

  async function next() {
    step.setProblem(null);
    const { found, built } = check();
    setErrors(found);
    if (Object.keys(found).length > 0) {
      focusFirst(
        drafts.flatMap((draft) =>
          (['name', 'balance', 'overdraft', 'warning'] as const)
            .filter((field) => found[draft.key]?.[field] !== undefined)
            .map((field) => fieldId(draft.key, field)),
        ),
      );
      return;
    }
    step.setBusy(true);
    for (const one of built) {
      const outcome = await step.save({
        commands: [one.command],
        item: { kind: 'account', id: one.accountId },
      });
      if (!outcome.ok) {
        step.setBusy(false);
        step.setProblem(strings.setup.problem);
        return;
      }
      setDrafts((now) => now.filter((draft) => draft.key !== one.key));
    }
    // England and Wales for bank holidays, as setup chose before step 5b-2
    // when nothing else was picked. More, Accounts changes it.
    const outcome = await step.save({
      commands:
        step.records.settings?.nation === undefined
          ? [{ kind: 'set-nation', nation: 'england-and-wales' }]
          : [],
      step: 2,
    });
    step.setBusy(false);
    if (!outcome.ok) step.setProblem(strings.setup.problem);
  }

  const balanceOf = (accountId: string) => {
    const updates = step.records.balanceUpdates.filter((one) => one.accountId === accountId);
    return updates.at(-1)?.balance ?? 0;
  };

  return (
    <StepFrame
      step={1}
      title={t.title}
      intro={t.intro}
      onNext={next}
      onBack={() => step.go(0)}
      busy={step.busy}
      problem={step.problem}
    >
      <AddedList
        items={saved.flatMap((item) => {
          const account = step.records.accounts.find((one) => one.id === item.id);
          if (account === undefined) return [];
          const balance = formatMoney(balanceOf(account.id));
          const warning = formatMoney(account.warningLevel, { wholePounds: true });
          return [
            {
              id: item.id,
              name: account.name ?? '',
              line:
                account.overdraftLimit > 0
                  ? t.cardOverdraft(
                      balance,
                      formatMoney(account.overdraftLimit, { wholePounds: true }),
                      warning,
                    )
                  : t.card(balance, warning),
              onRemove: () => step.removeItem(item.id),
              problem: step.removeProblem(item.id),
            },
          ];
        })}
      />

      {drafts.map((draft) => {
        const form = draft.form;
        const error = (field: keyof AccountForm) => {
          const mistake = errors[draft.key]?.[field];
          return mistake === undefined ? undefined : t[mistake];
        };
        return (
          <SetupCard key={draft.key} heading={null} testId="account-form">
            <Field id={fieldId(draft.key, 'balance')} label={t.balance} error={error('balance')}>
              <MoneyInput
                id={fieldId(draft.key, 'balance')}
                value={form.balance}
                onChange={(balance) => setForm(draft.key, { balance })}
                invalid={error('balance') !== undefined}
                describedBy={describedBy(fieldId(draft.key, 'balance'), error('balance'))}
              />
            </Field>
            <CheckOption
              checked={form.overdrawn}
              onChange={(overdrawn) =>
                // No overdraft limit is kept once it's not overdrawn: it's in More, Accounts.
                setForm(draft.key, overdrawn ? { overdrawn } : { overdrawn, overdraft: '' })
              }
            >
              {t.overdrawn}
            </CheckOption>
            {form.overdrawn || error('overdraft') !== undefined ? (
              <Field
                id={fieldId(draft.key, 'overdraft')}
                label={t.overdraft}
                error={error('overdraft')}
                hint={t.overdraftHint}
              >
                <MoneyInput
                  id={fieldId(draft.key, 'overdraft')}
                  value={form.overdraft}
                  onChange={(overdraft) => setForm(draft.key, { overdraft })}
                  invalid={error('overdraft') !== undefined}
                  describedBy={describedBy(fieldId(draft.key, 'overdraft'), error('overdraft'), [
                    `${fieldId(draft.key, 'overdraft')}-hint`,
                  ])}
                />
              </Field>
            ) : null}
          </SetupCard>
        );
      })}
      <p className={formStyles.hint}>{t.moreLater}</p>
    </StepFrame>
  );
}
