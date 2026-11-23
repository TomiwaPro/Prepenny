// Money between the person's own private account and a shared one (D16,
// D52, D94, step 3f). The server never lets one payment cross from private
// to shared, so "Add a payment" makes two linked halves instead: money going
// out of (or into) their own account, and "From Jess" arriving in (or "To
// Jess" leaving) the shared account, which is all their partner sees of it.
// Pure: the screens give it what the phone knows of the plan's sharing.

import type { EditCommand, NewSeries, PlanRecords } from '@prepenny/engine';
import { strings } from '../strings/en-GB.ts';

export interface SharingNow {
  /** The accounts everyone in the plan sees. */
  readonly sharedAccounts: ReadonlySet<string>;
  /** This person's name in the plan, or null when they haven't given one. */
  readonly myName: string | null;
}

/**
 * The command that adds a new payment: as it is, or, for money between a
 * private account and a shared one, as the private half with its shared
 * half. A savings goal goes on the half in the account it's kept in; the
 * shared half carries nothing else but the money and its timing.
 */
export function addPaymentCommand(
  series: NewSeries,
  madeAt: string,
  sharing: SharingNow | null,
  otherHalfId: string,
  goalAccount: (goalId: string) => string | undefined,
): EditCommand {
  const plain: EditCommand = { kind: 'add-payment', series, madeAt };
  const to = series.toAccountId;
  if (sharing === null || series.direction !== 'transfer' || to === undefined) return plain;
  const fromShared = sharing.sharedAccounts.has(series.accountId);
  const toShared = sharing.sharedAccounts.has(to);
  if (fromShared === toShared) return plain;
  const name = sharing.myName ?? strings.share.yourPartner;
  const privateAccount = fromShared ? to : series.accountId;
  const sharedAccount = fromShared ? series.accountId : to;
  const { toAccountId: _to, goalId, ...rest } = series;
  const keepGoal = goalId !== undefined && goalAccount(goalId) === privateAccount;
  // A shared goal kept in the shared account goes on the shared half, so it
  // counts as this person's money towards it (step 3g, D464).
  const halfGoal = goalId !== undefined && goalAccount(goalId) === sharedAccount;
  return {
    kind: 'add-payment',
    series: {
      ...rest,
      accountId: privateAccount,
      direction: fromShared ? 'in' : 'out',
      ...(keepGoal ? { goalId } : {}),
    },
    madeAt,
    otherHalf: {
      id: otherHalfId,
      accountId: sharedAccount,
      name: fromShared ? strings.share.toPerson(name) : strings.share.fromPerson(name),
      ...(halfGoal ? { goalId } : {}),
    },
  };
}

/** Money kept as the person's own in a shared account, that sharing their account makes one move (step 4l). */
export interface MoveOnSharing {
  /** The name they gave it, which their partner will see. */
  readonly name: string;
  /** The account the money leaves, and the one it arrives in. */
  readonly from: string;
  readonly to: string;
  /** What their partner sees now: "From Jess" or "To Jess". */
  readonly half: string;
}

/**
 * The money kept as the person's own ("From Jess", D16) that sharing these
 * accounts makes one move between two shared accounts (PLAN.md item 52,
 * D654), as the server does it: their half becomes the move, and the shared
 * half goes. A move kept towards two goals can't be one, so the server
 * refuses it, and it isn't listed.
 */
export function movesOnSharing(
  records: Pick<PlanRecords, 'series' | 'accounts'>,
  chosen: readonly string[],
): MoveOnSharing[] {
  const accountName = (id: string) => records.accounts.find((one) => one.id === id)?.name ?? '';
  // One for each payment, not each stretch of it: a split keeps its family (D49).
  const listed = new Set<string>();
  return records.series.flatMap((mine) => {
    if (!chosen.includes(mine.accountId) || listed.has(mine.familyId)) return [];
    const half = records.series.find((one) => one.mirrorOf === mine.id);
    if (half === undefined || (mine.goalId !== undefined && half.goalId !== undefined)) return [];
    listed.add(mine.familyId);
    const out = mine.direction === 'out';
    return [
      {
        name: mine.name,
        from: accountName(out ? mine.accountId : half.accountId),
        to: accountName(out ? half.accountId : mine.accountId),
        half: half.name,
      },
    ];
  });
}
