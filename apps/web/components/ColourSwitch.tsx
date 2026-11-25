'use client';

// The light and dark switch at the top right of Home (step 4n-2, D627). It
// follows the phone until it's tapped; then it keeps Light or Dark on this
// phone, as the choice on More does, and "Match this phone" on More goes
// back to following the phone. Its knob moves by the same rules as the
// colours, so it's right before PrePenny's code runs and never jumps. A
// switch with its word, "Dark", which screen readers hear as on or off.

import { useEffect, useState } from 'react';
import { COLOURS_EVENT, chooseColours, followOtherTab, showingDark } from '../lib/theme.ts';
import { strings } from '../strings/en-GB.ts';
import styles from './ColourSwitch.module.css';
import { Icon } from './icons.tsx';

export function ColourSwitch() {
  const [dark, setDark] = useState(false);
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
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      className={styles.button}
      data-testid="colour-switch"
      onClick={() => chooseColours(showingDark() ? 'light' : 'dark')}
    >
      <span className={styles.words}>{strings.home.darkSwitch}</span>
      <span className={styles.track} aria-hidden="true">
        <span className={styles.knob}>
          <Icon name="sun" className={styles.sun} />
          <Icon name="moon" className={styles.moon} />
        </span>
      </span>
    </button>
  );
}
