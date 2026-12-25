'use client';

// The boxes for a debt (brief 4.6, D98, D101, D106), on the Debts screen's
// add and change sheets: its name and which of the three kinds it is, by how
// it's paid back (step 5b-4, D856), then what's owed now and what it started
// at. A card with a limit can say its limit (step 4m, D669) and its company,
// so a Klarna Card sits with Klarna's other debts (D847, D856); a credit
// card asks its interest rate, "0% until", statement day and minimum. A loan
// or something else can be in euros or dollars, with a rate, and asks its
// interest rate too since step 5b-5 (D868). Adding one,
// "Pay later" asks only the purchase's boxes, which the sheet shows under
// these (D843).

import { isCard } from '@prepenny/engine';
import { engineKindOf, type KindChoice, type KindWas, kindOptions } from '../lib/debt-kinds.ts';
import { COMPANIES, type CompanyChoice } from '../lib/purchase-form.ts';
import {
  DEBT_CURRENCIES,
  type DebtCurrency,
  type DebtErrors,
  type DebtForm,
  hasLoanRate,
} from '../lib/setup-forms.ts';
import { strings } from '../strings/en-GB.ts';
import { ChoiceList } from './ChoiceList.tsx';
import { DateField, describedBy, Field, MoneyInput, PercentInput } from './Fields.tsx';
import styles from './Form.module.css';

const t = strings.setup.debts;
const sheet = strings.debtSheet;

/** The words for a mistake in one of the debt's boxes. */
export function debtMistakeWords(
  field: keyof DebtErrors,
  mistake: DebtErrors[keyof DebtErrors],
): string | undefined {
  if (mistake === undefined) return undefined;
  if (field === 'name') return t.nameError;
  if (field === 'otherCompany') {
    return mistake === 'otherCompanyLong'
      ? strings.purchase.otherCompanyLong
      : strings.purchase.otherCompanyError;
  }
  if (field === 'rate') return t.rateError;
  if (field === 'limit') return sheet.limitError;
  switch (mistake) {
    case 'statementDayNeeded':
      return sheet.statementDayNeeded;
    case 'zeroUntilError':
      return strings.form.dateError;
    case 'minimumError':
      return sheet.minimumError;
    case 'percentError':
      return sheet.percentError;
    default:
      return mistake in t ? (t as unknown as Record<string, string>)[mistake] : undefined;
  }
}

/** The boxes in the order they show, so focus can go to the first mistake. */
export const DEBT_FIELD_ORDER = [
  'name',
  'kind',
  'otherCompany',
  'rate',
  'owed',
  'started',
  'limit',
  'interest',
  'zeroUntil',
  'statementDay',
  'minimumAmount',
  'minimumPercent',
  'minimumAtLeast',
] as const;

type Minimum = DebtForm['minimum'];

const COMPANY_CHOICES: readonly CompanyChoice[] = [...COMPANIES, 'another'];

export function DebtFields({
  base,
  form,
  set,
  errors,
  today,
  showOwed,
  currencyFixed = false,
  showLimit = false,
  kind,
}: {
  /** The start of every box's id. */
  readonly base: string;
  readonly form: DebtForm;
  readonly set: (change: Partial<DebtForm>) => void;
  readonly errors: DebtErrors;
  readonly today: string;
  /** "What you owe now": only when it's added. After that it changes with Update from statement. */
  readonly showOwed: boolean;
  /**
   * Changing a debt: its currency stays as it is, because what's owed is
   * kept in that currency, and another one would change how much is owed
   * (D246).
   */
  readonly currencyFixed?: boolean;
  /** A card's limit (step 4m): on the Debts screen's sheets. */
  readonly showLimit?: boolean;
  /**
   * Which of the three kinds it is (D856): null while adding one, until
   * one is chosen (D265); the choices offered; and, changing one, the kind
   * it is now, which it keeps while it's still that choice. Adding one,
   * "Pay later" is a purchase, whose boxes the sheet shows under these.
   */
  readonly kind: {
    readonly chosen: KindChoice | null;
    readonly offered: readonly KindChoice[];
    readonly choose: (choice: KindChoice) => void;
    readonly was?: KindWas;
  };
}) {
  const error = (field: keyof DebtErrors) => debtMistakeWords(field, errors[field]);
  const buying = kind.was === undefined && kind.chosen === 'pay-later';
  const choose = (choice: KindChoice) => {
    kind.choose(choice);
    set({
      kind: engineKindOf(choice, kind.was),
      // Only a loan or something else is offered in another currency.
      ...(choice === 'loan' || currencyFixed ? {} : { currency: 'GBP' as const }),
    });
  };
  const nameError =
    buying && errors.name !== undefined ? strings.purchase.nameError : error('name');
  const kindError = error('kind');

  return (
    <>
      <Field
        id={`${base}-name`}
        label={t.name}
        error={nameError}
        hint={buying ? strings.purchase.nameHint : null}
      >
        <input
          id={`${base}-name`}
          className={styles.input}
          type="text"
          autoComplete="off"
          value={form.name}
          aria-invalid={nameError !== undefined}
          aria-describedby={describedBy(`${base}-name`, nameError, [
            buying ? `${base}-name-hint` : null,
          ])}
          onChange={(event) => set({ name: event.target.value })}
        />
      </Field>
      <div id={`${base}-kind`}>
        <ChoiceList<KindChoice>
          legend={t.kind}
          name={`${base}-kind`}
          value={kind.chosen}
          options={kindOptions(kind.offered)}
          onChange={choose}
          hintsUnder
          describedBy={kindError === undefined ? undefined : `${base}-kind-error`}
          invalid={kindError !== undefined}
        />
        {kindError === undefined ? null : (
          <p id={`${base}-kind-error`} className={styles.error}>
            {kindError}
          </p>
        )}
      </div>
      {buying || kind.chosen === null ? null : (
        <DebtDetails
          base={base}
          form={form}
          set={set}
          errors={errors}
          today={today}
          choice={kind.chosen}
          showOwed={showOwed}
          currencyFixed={currencyFixed}
          showLimit={showLimit}
        />
      )}
    </>
  );
}

/** Everything after the name and kind, for any debt that isn't a purchase being added. */
function DebtDetails({
  base,
  form,
  set,
  errors,
  today,
  choice,
  showOwed,
  currencyFixed,
  showLimit,
}: {
  readonly base: string;
  readonly form: DebtForm;
  readonly set: (change: Partial<DebtForm>) => void;
  readonly errors: DebtErrors;
  readonly today: string;
  readonly choice: KindChoice;
  readonly showOwed: boolean;
  readonly currencyFixed: boolean;
  readonly showLimit: boolean;
}) {
  const error = (field: keyof DebtErrors) => debtMistakeWords(field, errors[field]);
  const sign = (t.signs as Readonly<Record<DebtCurrency, string>>)[form.currency];
  const text = (
    field: 'rate' | 'statementDay',
    label: string,
    hint: string | null,
    inputMode: 'decimal' | 'numeric',
  ) => (
    <Field id={`${base}-${field}`} label={label} error={error(field)} hint={hint}>
      <input
        id={`${base}-${field}`}
        className={`${styles.input} num`}
        type="text"
        inputMode={inputMode}
        autoComplete="off"
        value={form[field]}
        aria-invalid={error(field) !== undefined}
        aria-describedby={describedBy(`${base}-${field}`, error(field), [
          hint === null ? null : `${base}-${field}-hint`,
        ])}
        onChange={(event) => set({ [field]: event.target.value })}
      />
    </Field>
  );
  // A percentage, with "%" inside its box (step 4o, D714).
  const percent = (field: 'interest' | 'minimumPercent', label: string, hint: string | null) => (
    <Field id={`${base}-${field}`} label={label} error={error(field)} hint={hint}>
      <PercentInput
        id={`${base}-${field}`}
        value={form[field]}
        onChange={(value) => set({ [field]: value })}
        invalid={error(field) !== undefined}
        describedBy={describedBy(`${base}-${field}`, error(field), [
          hint === null ? null : `${base}-${field}-hint`,
        ])}
      />
    </Field>
  );
  const money = (
    field: 'owed' | 'started' | 'minimumAmount' | 'minimumAtLeast' | 'limit',
    label: string,
    hint: string | null,
  ) => (
    <Field id={`${base}-${field}`} label={label} error={error(field)} hint={hint}>
      <MoneyInput
        id={`${base}-${field}`}
        symbol={sign}
        value={form[field]}
        onChange={(value) => set({ [field]: value })}
        invalid={error(field) !== undefined}
        describedBy={describedBy(`${base}-${field}`, error(field), [
          hint === null ? null : `${base}-${field}-hint`,
        ])}
      />
    </Field>
  );

  return (
    <>
      {isCard(form.kind) ? (
        <>
          <ChoiceList<CompanyChoice>
            legend={strings.purchase.companyIfAny}
            name={`${base}-company`}
            value={form.company}
            options={COMPANY_CHOICES.map((value) => ({
              value,
              label: strings.purchase.companies[value],
            }))}
            onChange={(company) => set({ company })}
          />
          {form.company === 'another' ? (
            <Field
              id={`${base}-otherCompany`}
              label={strings.purchase.otherCompany}
              error={error('otherCompany')}
            >
              <input
                id={`${base}-otherCompany`}
                className={styles.input}
                type="text"
                autoComplete="off"
                value={form.otherCompany}
                aria-invalid={error('otherCompany') !== undefined}
                aria-describedby={describedBy(`${base}-otherCompany`, error('otherCompany'))}
                onChange={(event) => set({ otherCompany: event.target.value })}
              />
            </Field>
          ) : null}
        </>
      ) : null}
      {currencyFixed ? (
        form.currency === 'GBP' ? null : (
          <p className={styles.hint}>
            {sheet.currencyFixed(strings.debt.currencyNames[form.currency])}
          </p>
        )
      ) : choice === 'loan' ? (
        <ChoiceList<DebtCurrency>
          legend={t.currency}
          name={`${base}-currency`}
          value={form.currency}
          options={DEBT_CURRENCIES.map((value) => ({ value, label: t.currencies[value] }))}
          onChange={(currency) => set({ currency })}
        />
      ) : null}
      {form.currency === 'GBP' ? null : text('rate', t.rate(form.currency), t.rateHint, 'decimal')}
      {showOwed ? money('owed', t.owed, null) : null}
      {money('started', t.started, t.startedHint)}
      {showLimit && choice === 'card' ? money('limit', sheet.limit, sheet.limitHint) : null}
      {/* A loan or something else's rate, if any, since step 5b-5 (D868). */}
      {choice === 'loan' && hasLoanRate(form.kind)
        ? percent('interest', t.interest, t.loanInterestHint)
        : null}
      {form.kind === 'credit-card' ? (
        <>
          {percent('interest', t.interest, t.interestHint)}
          <DateField
            id={`${base}-zeroUntil`}
            label={sheet.zeroUntil}
            value={form.zeroUntil}
            today={today}
            onChange={(zeroUntil) => set({ zeroUntil })}
            error={error('zeroUntil')}
            extraHint={{ id: `${base}-zeroUntil-hint`, text: sheet.zeroUntilHint }}
          />
          {text('statementDay', t.statementDay, t.statementDayHint, 'numeric')}
          <ChoiceList<Minimum>
            legend={sheet.minimum}
            name={`${base}-minimum`}
            value={form.minimum}
            options={[
              { value: 'none', label: sheet.minimumNone },
              { value: 'typed', label: sheet.minimumTyped },
              { value: 'rule', label: sheet.minimumRule },
            ]}
            onChange={(minimum) => set({ minimum })}
          />
          {form.minimum === 'typed' ? money('minimumAmount', sheet.minimumAmount, null) : null}
          {form.minimum === 'rule' ? (
            <>
              {percent('minimumPercent', sheet.minimumPercent, sheet.minimumPercentHint)}
              {money('minimumAtLeast', sheet.minimumAtLeast, null)}
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
}
