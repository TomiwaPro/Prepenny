// "Your bank shows £40.00 less than PrePenny expected since Sun 25 Oct."
// (step 4n, Ideas 2, question 19, D681, D683): what a balance update did to
// the plan, compared with the balance update before it. Pure: "today" is
// passed in, and nothing is saved.

import { workOutPlan } from '../balance/plan.ts';
import type { PlanInput } from '../balance/types.ts';
import { parseTime } from '../dates/time.ts';
import { EngineInputError } from '../errors.ts';
import type { Pence } from '../money/pence.ts';

/** What a balance update changed, against what PrePenny expected from the one before it. */
export interface BalanceDifference {
  readonly accountId: string;
  /** The balance update compared. */
  readonly updateId: string;
  /**
   * The balance update before it, which PrePenny's expectation came from:
   * "since Sun 25 Oct", or its time when it was the same day.
   */
  readonly since: { readonly checkedOn: string; readonly checkedAt: string };
  /**
   * What the bank shows minus what PrePenny expected, in whole pence: below
   * zero when the bank shows less, above zero when it shows more, 0 when
   * it's exactly as expected. It's how far every balance from today on
   * moved with the update (D683): the end of today with the update and its
   * ticks, minus the end of today without them. Payments left unticked are
   * still to come off or come in, so they make no difference.
   */
  readonly difference: Pence;
}

/**
 * What balance update `updateId` changed (D683), worked out from the stored
 * records with it and without it. The update has to be its account's
 * latest; null when it isn't, or when there's no balance update before it
 * to compare with (an account's first balance).
 */
export function balanceDifference(
  input: Omit<PlanInput, 'to'>,
  updateId: string,
): BalanceDifference | null {
  const update = input.balanceUpdates.find((one) => one.id === updateId);
  if (update === undefined) {
    throw new EngineInputError(
      'unknown-balance-update',
      `Balance update ${updateId} isn't in the plan.`,
    );
  }
  const at = parseTime(update.checkedAt, `Balance update ${updateId}: when it was made`);
  const others = input.balanceUpdates.filter(
    (one) => one.accountId === update.accountId && one.id !== updateId,
  );
  if (others.some((one) => parseTime(one.checkedAt) > at)) return null;
  const before = others
    .filter((one) => parseTime(one.checkedAt) < at)
    .sort((a, b) => (parseTime(a.checkedAt) < parseTime(b.checkedAt) ? -1 : 1))
    .at(-1);
  if (before === undefined) return null;

  const endOfToday = (records: Omit<PlanInput, 'to'>): Pence => {
    const plan = workOutPlan({ ...records, to: records.today });
    const account = plan.accounts.find((one) => one.account.id === update.accountId);
    if (account === undefined) {
      throw new EngineInputError(
        'unknown-account',
        `Account ${update.accountId} isn't in the plan.`,
      );
    }
    return account.expected;
  };
  const withIt = endOfToday(input);
  const withoutIt = endOfToday({
    ...input,
    balanceUpdates: input.balanceUpdates.filter((one) => one.id !== updateId),
    ticks: (input.ticks ?? []).filter((one) => one.inBalanceUpdate !== updateId),
  });
  return {
    accountId: update.accountId,
    updateId,
    since: { checkedOn: before.checkedOn, checkedAt: before.checkedAt },
    difference: withIt - withoutIt,
  };
}
