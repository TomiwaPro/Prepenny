// Our own line icons (ARCHITECTURE.md 1.1, DESIGN.md): 1.7 stroke, round
// ends, for the bottom navigation, the arrow on a payday that opens and
// closes (D211), the sun and moon of the colour switch, and since step 4n-2 a
// small one for each type of payment (D628). All drawn for PrePenny, from no
// icon set or font, and loaded from nowhere else. They sit beside words that
// say the same, so screen readers skip them.

import type { PaymentType } from '@prepenny/engine';
import styles from './icons.module.css';

const paths = {
  home: ['M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4z'],
  comingUp: ['M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01'],
  debts: ['M12 3a9 9 0 1 0 9 9h-9z', 'M15 3.6A8 8 0 0 1 20.4 9H15z'],
  more: ['M4 7h16M4 12h16M4 17h16'],
  chevron: ['M9 6l6 6-6 6'],
  sun: [
    'M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z',
    'M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1',
  ],
  moon: ['M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z'],
} as const;

/** A small picture for each type of payment, beside its name (step 4n-2, D628). */
const typePaths: Record<PaymentType, readonly string[]> = {
  // A banknote.
  pay: [
    'M5 7h14a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 19 17H5a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 5 7z',
    'M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z',
    'M6.5 12h.01M17.5 12h.01',
  ],
  // A public building, with columns.
  benefits: ['M3.5 9.5 12 4.5l8.5 5', 'M5.5 11v6M10 11v6M14 11v6M18.5 11v6', 'M3.5 19.5h17'],
  // A door key.
  rent: [
    'M8.5 11a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z',
    'M11 12 19.5 3.5',
    'M16.5 6.5l2 2M14 9l1.5 1.5',
  ],
  // A receipt.
  bills: [
    'M6.5 3.5h11v17l-1.8-1.2-1.9 1.2-1.8-1.2-1.8 1.2-1.9-1.2-1.8 1.2z',
    'M9.5 8h5M9.5 11.5h5M9.5 15h3',
  ],
  // A payment card.
  debt: [
    'M5 5.5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z',
    'M3 9.5h18',
    'M6.5 14.5h4',
  ],
  // A shopping bag.
  'spending-money': ['M5.5 8.5h13l-1 11.5h-11z', 'M9 8.5V7a3 3 0 0 1 6 0v1.5'],
  // A jar for saving.
  savings: [
    'M9 6.5h6a3 3 0 0 1 3 3v8.5a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 6 18V9.5a3 3 0 0 1 3-3z',
    'M8.5 3.5h7',
    'M10 3.5v3M14 3.5v3',
    'M10.5 13h3',
  ],
  // A tag.
  other: ['M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3-8.7 8.7z', 'M8 8h.01'],
};

export type IconName = keyof typeof paths;

function Svg({
  list,
  className,
}: {
  readonly list: readonly string[];
  readonly className: string | undefined;
}) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {list.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export function Icon({
  name,
  className,
}: {
  readonly name: IconName;
  readonly className?: string | undefined;
}) {
  return (
    <Svg
      list={paths[name]}
      className={className === undefined ? styles.icon : `${styles.icon} ${className}`}
    />
  );
}

/** The small picture for a type of payment, in the muted ink, beside its name. */
export function TypeIcon({
  type,
  className,
}: {
  readonly type: PaymentType;
  readonly className?: string | undefined;
}) {
  return (
    <Svg
      list={typePaths[type]}
      className={
        className === undefined
          ? `${styles.icon} ${styles.type}`
          : `${styles.icon} ${styles.type} ${className}`
      }
    />
  );
}
