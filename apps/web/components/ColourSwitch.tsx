'use client';

// The light and dark control at the top right of Home (step 4n-2, D627; its
// look the owner's, D727): "Light" with a sun and "Dark" with a moon, side by
// side, the icon of the colours showing in a filled circle. A tap on either
// side changes to it. It follows the phone until it's tapped; then it keeps
// Light or Dark on this phone, as the choice on More does, and "Match this
// phone" on More goes back to following the phone.
//
// Two of the browser's own round buttons in a group named "Colours", so
// screen readers hear "Light, radio button, selected" and the keyboard
// reaches it with Tab and changes it with the arrow keys. The filled circle
// follows the same rules as the colours (styles/tokens.css), so it's right
// before PrePenny's code runs and never jumps.

import { useEffect, useId, useState } from 'react';
import { COLOURS_EVENT, chooseColours, followOtherTab, showingDark } from '../lib/theme.ts';
import { strings } from '../strings/en-GB.ts';
import styles from './ColourSwitch.module.css';
import { Icon } from './icons.tsx';

const t = strings.home;

export function ColourSwitch() {
  const [dark, setDark] = useState(false);
  const name = useId();
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setDark(showingDark());
    const otherTab = (event: StorageEvent) => {
      followOtherTab(event);
      update();
    };
    update();
    media.addEventListener('change', update);
    window.addEventListener(COLOURS_EVENT, update);
    window.addEventListener('storage', otherTab);
    return () => {
      media.removeEventListener('change', update);
      window.removeEventListener(COLOURS_EVENT, update);
      window.removeEventListener('storage', otherTab);
    };
  }, []);
  return (
    <div
      role="radiogroup"
      aria-label={t.colourChoice}
      className={styles.group}
      data-testid="colour-switch"
    >
      {(['light', 'dark'] as const).map((mode) => (
        <label key={mode} className={`${styles.choice} ${styles[mode]}`}>
          <input
            type="radio"
            name={name}
            value={mode}
            className={styles.input}
            checked={dark === (mode === 'dark')}
            onChange={() => chooseColours(mode)}
          />
          <span className={styles.icon} aria-hidden="true">
            <Icon name={mode === 'light' ? 'sun' : 'moon'} className={styles.picture} />
          </span>
          <span className={styles.words}>{mode === 'light' ? t.lightSwitch : t.darkSwitch}</span>
        </label>
      ))}
    </div>
  );
}
