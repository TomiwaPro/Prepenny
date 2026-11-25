'use client';

// Light or dark colours on this phone (ARCHITECTURE.md 3.8): match the
// phone, or always light, or always dark. Kept in this phone's browser only.

import { useEffect, useId, useState } from 'react';
import {
  type ColourChoice as Choice,
  COLOURS_EVENT,
  chooseColours,
  storedColours,
} from '../lib/theme.ts';
import { strings } from '../strings/en-GB.ts';
import styles from './ColourChoice.module.css';

const choices: readonly { readonly value: Choice; readonly label: string }[] = [
  { value: 'phone', label: strings.more.matchPhone },
  { value: 'light', label: strings.more.light },
  { value: 'dark', label: strings.more.dark },
];

export function ColourChoice() {
  const [choice, setChoice] = useState<Choice>('phone');
  const name = useId();
  useEffect(() => {
    const update = () => setChoice(storedColours());
    update();
    // The switch on Home changes it too (step 4n-2, D627).
    window.addEventListener(COLOURS_EVENT, update);
    return () => window.removeEventListener(COLOURS_EVENT, update);
  }, []);
  return (
    <fieldset className={styles.card}>
      <legend className={styles.legend}>{strings.more.colours}</legend>
      {choices.map((one) => (
        <label key={one.value} className={styles.option}>
          <input
            type="radio"
            name={name}
            value={one.value}
            checked={choice === one.value}
            onChange={() => {
              setChoice(one.value);
              chooseColours(one.value);
            }}
          />
          <span>{one.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
