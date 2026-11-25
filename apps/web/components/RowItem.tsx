// One row of the plan, from the engine's figures: the date tile, the name,
// its date (with "estimate" or "paid"), the amount and "Left after this",
// with Tight or Short in words (VOICE.md), and in a shared plan who changed
// it, when it was the other person lately (step 3g). Tapping it opens the
// edit sheet.

import { dateTile } from '../lib/dates.ts';
import { formatMoney } from '../lib/money.ts';
import { secondLine } from '../lib/row-lines.ts';
import type { RowView } from '../lib/rows.ts';
import { strings } from '../strings/en-GB.ts';
import { useRowChangedBy } from './ChangedBy.tsx';
import { PaymentRow } from './PaymentRow.tsx';

export function RowItem({
  row,
  today,
  onOpen,
  icon = false,
}: {
  readonly row: RowView;
  readonly today: string;
  readonly onOpen: (row: RowView) => void;
  /** Show the type's small picture before the name (step 4n-2, D628); Home's top stays as it was (D442). */
  readonly icon?: boolean;
}) {
  const changedBy = useRowChangedBy(row);
  return (
    <PaymentRow
      rowKey={row.key}
      tile={dateTile(row.date)}
      name={row.name}
      type={icon ? row.type : null}
      second={secondLine(row, today)}
      third={row.isLowest ? strings.rows.lowestPoint : null}
      changedBy={changedBy}
      amount={formatMoney(row.change, { sign: 'always' })}
      moneyIn={row.change > 0}
      left={strings.rows.left(formatMoney(row.leftAfter))}
      status={row.status === 'ok' ? null : row.status}
      onOpen={() => onOpen(row)}
    />
  );
}
