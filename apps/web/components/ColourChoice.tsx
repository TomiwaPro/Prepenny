'use client';

// Light or dark colours on this phone (ARCHITECTURE.md 3.8): match the
// phone, or always light, or always dark. Kept in this phone's browser only.

import { useEffect, useId, useState } from 'react';
import {
  type ColourChoice as Choice,
  COLOURS_EVENT,
  chooseColours,
  followOtherTab,
  showingColours,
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
    // What's showing, so it's right even when the browser won't keep the choice (D703).
    const update = () => setChoice(showingColours());
    const otherTab = (event: StorageEvent) => {
      followOtherTab(event);
      update();
    };
    update();
    // The switch on Home changes it too (step 4n-2, D627), and so can another tab.
    window.addEventListener(COLOURS_EVENT, update);
    window.addEventListener('storage', otherTab);
    return () => {
      window.removeEventListener(COLOURS_EVENT, update);
      window.removeEventListener('storage', otherTab);
    };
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
