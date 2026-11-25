// A payment row (DESIGN.md): a date tile (day number over month), the name
// with its date below, then the amount with "£X left" below, on the right.
// "Left after this" carries a Tight or Short pill when it's under (D85).
//
// With `onOpen`, the whole row is a button that opens the edit sheet (brief
// 4.4): the row is the "first tap" of brief Part 3, principle 4.

import type { PaymentType } from '@prepenny/engine';
import type { ReactNode } from 'react';
import { TypeIcon } from './icons.tsx';
import styles from './PaymentRow.module.css';
import { type Status, StatusPill } from './StatusPill.tsx';

export interface PaymentRowProps {
  readonly tile: { readonly day: string; readonly month: string };
  readonly name: string;
  /** The type's small picture, at the start of the line under the name (step 4n-2, D628), or none. */
  readonly type?: PaymentType | null;
  /** "Sun 25 Oct", and "estimate" or "paid" when it is one. */
  readonly second: string;
  /** A third line under the name, such as "Lowest point ahead". */
  readonly third?: string | null;
  /** Who changed it last, when it was the other person in a shared plan: "Changed by Tom, 2 hours ago" (step 3g). */
  readonly changedBy?: string | null;
  readonly amount: string;
  /** Money coming in: its amount is green (brief Part 6), and the plus sign says so too. */
  readonly moneyIn: boolean;
  readonly left: string;
  readonly status: Status | null;
  /** Opens the edit sheet for this row. */
  readonly onOpen?: () => void;
  /** Finds the row again after the plan changes, to put focus back on it. */
  readonly rowKey?: string;
  /** Anything under the row in the same list item, such as a one-tap fix. */
  readonly extra?: ReactNode;
  readonly testId?: string;
}

export function PaymentRow({
  tile,
  name,
  type = null,
  second,
  third = null,
  changedBy = null,
  amount,
  moneyIn,
  left,
  status,
  onOpen,
  rowKey,
  extra = null,
  testId,
}: PaymentRowProps) {
  const inside = (
    <>
      <span className={styles.tile} aria-hidden="true">
        <span className={`${styles.day} num`}>{tile.day}</span>
        <span className={styles.month}>{tile.month}</span>
      </span>
      <span className={styles.middle}>
        <span className={styles.name}>{name}</span>
        {type === null ? (
          <span className={styles.second}>{second}</span>
        ) : (
          <span className={`${styles.second} ${styles.secondLine}`}>
            <TypeIcon type={type} className={styles.typeIcon} />
            {second}
          </span>
        )}
        {third === null ? null : <span className={styles.third}>{third}</span>}
        {changedBy === null ? null : (
          <span className={styles.second} data-testid="changed-by">
            {changedBy}
          </span>
        )}
      </span>
      <span className={styles.right}>
        <span className={`${styles.amount} ${moneyIn ? styles.in : ''} num`}>{amount}</span>
        <span className={styles.leftLine}>
          <span className={`${styles.left} num`}>{left}</span>
          {status === null ? null : <StatusPill status={status} />}
        </span>
      </span>
    </>
  );
  return (
    <li className={styles.item} data-testid={testId}>
      {onOpen === undefined ? (
        <div className={styles.row}>{inside}</div>
      ) : (
        <button
          type="button"
          className={`${styles.row} ${styles.button}`}
          aria-haspopup="dialog"
          data-row-key={rowKey}
          onClick={onOpen}
        >
          {inside}
        </button>
      )}
      {extra}
    </li>
  );
}
