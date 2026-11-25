// A budget's bar (step 4n-2, D626): what's spent this week or month against
// what it has, with the words beside it saying both, so the bar is only a
// picture. Spent more than it has: the bar is full and the words say how much
// over, in the same colours, as overspending a budget isn't Short.

import type { Pence } from '@prepenny/engine';
import { formatMoney } from '../lib/money.ts';
import { strings } from '../strings/en-GB.ts';
import { chartStyles as styles } from './ChartParts.tsx';

const t = strings.charts.budget;

export function BudgetMeter({
  amount,
  spent,
  left,
}: {
  /** What the week or month has: its own amount and anything rolled over. */
  readonly amount: Pence;
  readonly spent: Pence;
  readonly left: Pence;
}) {
  const share = amount <= 0 ? (spent > 0 ? 1 : 0) : Math.min(1, spent / amount);
  const over = spent - amount;
  return (
    <div className={styles.meter} data-testid="budget-meter">
      <span className={styles.track} aria-hidden="true">
        <span className={styles.trackFill} style={{ width: `${(share * 100).toFixed(2)}%` }} />
      </span>
      <p className={`${styles.meterWords} num`}>
        <span>{t.spent(formatMoney(spent))}</span>
        <span className={styles.meterLeft}>
          {over > 0 ? t.over(formatMoney(over)) : t.left(formatMoney(left))}
        </span>
      </p>
    </div>
  );
}
