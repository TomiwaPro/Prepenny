'use client';

// How many places (step 5d): one number box, used to choose places on the
// For organisations page, to get them, and to add or remove some. A number
// that can't be had is explained under the box, in words, on asking.

import type { Ref } from 'react';
import { countWords } from '../lib/place-price.ts';
import { strings } from '../strings/en-GB.ts';
import { describedBy, Field } from './Fields.tsx';
import formStyles from './Form.module.css';
import styles from './Organisations.module.css';

export const placesWrong = (fewest: number, most: number) =>
  strings.organisations.placesWrong(countWords(fewest), countWords(most));

export function PlacesBox({
  id,
  label,
  hint,
  value,
  error,
  onChange,
  inputRef,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly value: string;
  readonly error: string | undefined;
  readonly onChange: (value: string) => void;
  readonly inputRef?: Ref<HTMLInputElement>;
}) {
  return (
    <Field id={id} label={label} error={error} hint={hint}>
      <input
        ref={inputRef}
        id={id}
        className={`${formStyles.input} ${styles.places} num`}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={7}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error !== undefined}
        aria-describedby={describedBy(id, error, [`${id}-hint`])}
      />
    </Field>
  );
}
