'use client';

// The support dashboard's calls to the database (step 4j, D617 to D623),
// with the dashboard's own sign-in (lib/support-client.ts, D641). The
// database decides everything: each support step refuses anyone but
// PrePenny support, signed in with two-step sign-in passed
// (app.support_only). This file only asks, and reads the answers. Nothing
// here writes an email address, words or anything about money to the
// console or anywhere else (CLAUDE.md).

import { signInConfig } from './sign-in-config.ts';
import { type AccessState, accessOf, callWith, count, type Done, text } from './support-calls.ts';
import { supportClient } from './support-client.ts';
import { fetchWithTimeLimit } from './time-limit.ts';

export type { AccessState, Done, ToolsProblem } from './support-calls.ts';

const call = <T>(name: string, args: Record<string, unknown> = {}) =>
  callWith<T>(() => supportClient(), name, args);

// ---------------------------------------------------------------------------
// Who's support.

/** "support", "two-step" for support's own address without two-step sign-in passed, or "no". */
export type SupportStatus = 'support' | 'two-step' | 'no';

export async function supportStatus(): Promise<Done<SupportStatus>> {
  const answer = await call<{ status?: unknown }>('support_status');
  if (!answer.ok) return answer;
  const status = answer.value.status;
  return {
    ok: true,
    value: status === 'support' || status === 'two-step' ? status : 'no',
  };
}

// ---------------------------------------------------------------------------
// The inbox.

export type MessageKind = 'contact' | 'problem' | 'idea';

export interface InboxMessage {
  readonly id: string;
  readonly kind: MessageKind;
  /** UTC, to the second. */
  readonly sentAt: string;
  readonly words: string;
  readonly screen: string | null;
  readonly appVersion: string;
  readonly phoneType: string;
  /** "YYYY-MM-DD": the working day the automatic reply aimed for. */
  readonly answerBy: string | null;
  readonly fileKind: 'picture' | 'plan' | null;
  readonly hasFile: boolean;
  readonly fileGoneAt: string | null;
  /** The account it's from, signed in, or null for an address proved with a code. */
  readonly person: string | null;
  /** The address a reply goes to. */
  readonly from: string | null;
  readonly repliedAt: string | null;
}

function messageOf(raw: unknown): InboxMessage | null {
  if (raw === null || typeof raw !== 'object') return null;
  const one = raw as Record<string, unknown>;
  const id = text(one.id);
  const kind = text(one.kind);
  const sentAt = text(one.sent_at);
  if (
    id === null ||
    sentAt === null ||
    (kind !== 'contact' && kind !== 'problem' && kind !== 'idea')
  )
    return null;
  const fileKind = one.file_kind === 'picture' || one.file_kind === 'plan' ? one.file_kind : null;
  return {
    id,
    kind,
    sentAt,
    words: text(one.words) ?? '',
    screen: text(one.screen),
    appVersion: text(one.app_version) ?? '',
    phoneType: text(one.phone_type) ?? '',
    answerBy: text(one.answer_by),
    fileKind,
    hasFile: one.has_file === true,
    fileGoneAt: text(one.file_gone_at),
    person: text(one.person),
    from: text(one.from),
    repliedAt: text(one.replied_at),
  };
}

export interface Inbox {
  readonly messages: readonly InboxMessage[];
  readonly more: boolean;
  readonly waiting: number;
}

/** Every message and idea, newest first, 50 at a time; older than a moment for the next 50. */
export async function supportInbox(olderThan: string | null = null): Promise<Done<Inbox>> {
  const answer = await call<Record<string, unknown>>(
    'support_inbox',
    olderThan === null ? {} : { older_than: olderThan },
  );
  if (!answer.ok) return answer;
  const raw = Array.isArray(answer.value.messages) ? answer.value.messages : [];
  return {
    ok: true,
    value: {
      messages: raw.flatMap((one) => {
        const found = messageOf(one);
        return found === null ? [] : [found];
      }),
      more: answer.value.more === true,
      waiting: count(answer.value.waiting),
    },
  };
}

export interface MessageFile {
  readonly kind: 'picture' | 'plan';
  readonly contentType: string;
  readonly width: number | null;
  readonly height: number | null;
  /** When it's deleted, 30 days after it was sent. */
  readonly goneAt: string;
}

export interface MessageDetail extends InboxMessage {
  readonly replies: readonly { readonly words: string; readonly sentAt: string }[];
  readonly file: MessageFile | null;
  /** The person who sent it has let support see their plan now. */
  readonly access: boolean;
}

export async function supportMessage(id: string): Promise<Done<MessageDetail>> {
  const answer = await call<Record<string, unknown>>('support_message', { message: id });
  if (!answer.ok) return answer;
  const base = messageOf(answer.value);
  if (base === null) return { ok: false, problem: 'server' };
  const rawFile = answer.value.file as Record<string, unknown> | null;
  const file: MessageFile | null =
    rawFile !== null &&
    typeof rawFile === 'object' &&
    (rawFile.kind === 'picture' || rawFile.kind === 'plan')
      ? {
          kind: rawFile.kind,
          contentType: text(rawFile.content_type) ?? '',
          width: typeof rawFile.width === 'number' ? rawFile.width : null,
          height: typeof rawFile.height === 'number' ? rawFile.height : null,
          goneAt: text(rawFile.gone_at) ?? '',
        }
      : null;
  const replies = Array.isArray(answer.value.replies) ? answer.value.replies : [];
  return {
    ok: true,
    value: {
      ...base,
      file,
      access: answer.value.access === true,
      replies: replies.flatMap((raw) => {
        if (raw === null || typeof raw !== 'object') return [];
        const one = raw as Record<string, unknown>;
        const words = text(one.words);
        const sentAt = text(one.sent_at);
        return words === null || sentAt === null ? [] : [{ words, sentAt }];
      }),
    },
  };
}

/** A message's picture or plan copy: its type and its contents, in base64. */
export async function supportFile(
  id: string,
): Promise<Done<{ readonly contentType: string; readonly data: string }>> {
  const answer = await call<Record<string, unknown>>('support_file', { message: id });
  if (!answer.ok) return answer;
  const contentType = text(answer.value.content_type);
  const data = text(answer.value.data);
  if (contentType === null || data === null) return { ok: false, problem: 'server' };
  return { ok: true, value: { contentType, data } };
}

/** Emails a reply from hello@prepenny.co.uk and keeps it with the message. */
export async function supportReply(id: string, words: string): Promise<Done<true>> {
  const answer = await call<unknown>('support_reply', { message: id, words });
  return answer.ok ? { ok: true, value: true } : answer;
}

// ---------------------------------------------------------------------------
// Accounts.

export async function supportFind(email: string): Promise<Done<string | null>> {
  const answer = await call<{ found?: unknown; person?: unknown }>('support_find', { email });
  if (!answer.ok) return answer;
  return { ok: true, value: answer.value.found === true ? text(answer.value.person) : null };
}

export interface AccountDetail {
  readonly person: string;
  readonly email: string | null;
  readonly backupEmail: string | null;
  readonly signedUpAt: string | null;
  readonly lastSignedInAt: string | null;
  readonly twoStep: boolean;
  readonly plan: 'own' | 'shared' | 'none';
  /** Their subscription (step 5b, D768): the plan type and its state, never a card. */
  readonly billing: {
    readonly access: string | null;
    readonly trialEndsAt: string | null;
    readonly subscription: {
      readonly kind: string | null;
      readonly every: string | null;
      readonly status: string | null;
      readonly periodEnd: string | null;
      readonly endsAt: string | null;
      readonly endedAt: string | null;
      readonly chargeDay: number | null;
      readonly trialEnd: string | null;
    } | null;
    /** Their founders' place (step 5c, D819): held, taken or lost, or null. */
    readonly founders: 'held' | 'taken' | 'lost' | null;
    readonly affordUsed: number;
    readonly friendUsed: number;
    /** Friends who came with their code. */
    readonly friends: number;
    readonly fromAFriend: 'waiting' | 'given' | 'refused' | null;
    /** A place through an organisation (step 5d, D880), never which one (D876). */
    readonly place: { readonly until: string | null; readonly ended: boolean } | null;
    /** Their newest free months, newest first (D824). */
    readonly freeMonths: readonly FreeMonthEntry[];
  };
  readonly devices: number;
  readonly isYou: boolean;
  readonly access: AccessState;
  readonly errorCodes: readonly {
    readonly code: string;
    readonly screen: string | null;
    readonly appVersion: string;
    readonly at: string;
  }[];
  readonly twoStepWait: { readonly startedAt: string; readonly endsAt: string } | null;
  readonly getBackIn: {
    readonly startedAt: string;
    readonly readyAt: string;
    readonly fromSupport: boolean;
    readonly finishLinkAt: string | null;
  } | null;
  readonly messages: readonly {
    readonly id: string;
    readonly kind: MessageKind;
    readonly sentAt: string;
    readonly replied: boolean;
  }[];
  readonly actions: readonly {
    readonly action: string;
    readonly at: string;
    readonly emailed: boolean;
  }[];
}

export interface FreeMonthEntry {
  readonly why: string;
  readonly state: string;
  readonly refusedWhy: string | null;
  readonly madeAt: string;
  readonly movedTo: string | null;
  readonly accessUntil: string | null;
}

function oneOf<T extends string>(value: unknown, known: readonly T[]): T | null {
  return typeof value === 'string' && (known as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.filter((one): one is Record<string, unknown> => one !== null && typeof one === 'object')
    : [];

function billingOf(value: unknown): AccountDetail['billing'] {
  const one = value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const sub =
    one.subscription !== null && typeof one.subscription === 'object'
      ? (one.subscription as Record<string, unknown>)
      : null;
  const place =
    one.place !== null && typeof one.place === 'object'
      ? (one.place as Record<string, unknown>)
      : null;
  return {
    access: text(one.access),
    trialEndsAt: text(one.trial_ends_at),
    subscription:
      sub === null
        ? null
        : {
            kind: text(sub.kind),
            every: text(sub.every),
            status: text(sub.status),
            periodEnd: text(sub.period_end),
            endsAt: text(sub.ends_at),
            endedAt: text(sub.ended_at),
            chargeDay: typeof sub.charge_day === 'number' ? sub.charge_day : null,
            trialEnd: text(sub.trial_end),
          },
    founders: oneOf(one.founders, ['held', 'taken', 'lost'] as const),
    affordUsed: count(one.afford_used),
    friendUsed: count(one.friend_used),
    friends: count(one.friends),
    fromAFriend: oneOf(one.from_a_friend, ['waiting', 'given', 'refused'] as const),
    place: place === null ? null : { until: text(place.until), ended: place.ended === true },
    freeMonths: list(one.free_months).map((month) => ({
      why: text(month.why) ?? '',
      state: text(month.state) ?? '',
      refusedWhy: text(month.refused_why),
      madeAt: text(month.made_at) ?? '',
      movedTo: text(month.moved_to),
      accessUntil: text(month.access_until),
    })),
  };
}

export async function supportAccount(person: string): Promise<Done<AccountDetail>> {
  const answer = await call<Record<string, unknown>>('support_account', { person });
  if (!answer.ok) return answer;
  const one = answer.value;
  const wait = one.two_step_wait as Record<string, unknown> | null;
  const back = one.get_back_in as Record<string, unknown> | null;
  const plan = one.plan === 'own' || one.plan === 'shared' ? one.plan : 'none';
  return {
    ok: true,
    value: {
      person,
      email: text(one.email),
      backupEmail: text(one.backup_email),
      signedUpAt: text(one.signed_up_at),
      lastSignedInAt: text(one.last_signed_in_at),
      twoStep: one.two_step === true,
      plan,
      billing: billingOf(one.billing),
      devices: count(one.devices),
      isYou: one.is_you === true,
      access: accessOf(one.access),
      errorCodes: list(one.error_codes).map((code) => ({
        code: text(code.code) ?? '',
        screen: text(code.screen),
        appVersion: text(code.app_version) ?? '',
        at: text(code.at) ?? '',
      })),
      twoStepWait:
        wait !== null && typeof wait === 'object'
          ? { startedAt: text(wait.started_at) ?? '', endsAt: text(wait.ends_at) ?? '' }
          : null,
      getBackIn:
        back !== null && typeof back === 'object'
          ? {
              startedAt: text(back.started_at) ?? '',
              readyAt: text(back.ready_at) ?? '',
              fromSupport: back.from_support === true,
              finishLinkAt: text(back.finish_link_at),
            }
          : null,
      messages: list(one.messages).flatMap((message) => {
        const id = text(message.id);
        const kind = message.kind;
        if (id === null || (kind !== 'contact' && kind !== 'problem' && kind !== 'idea')) return [];
        return [
          { id, kind, sentAt: text(message.sent_at) ?? '', replied: message.replied === true },
        ];
      }),
      actions: list(one.actions).map((action) => ({
        action: text(action.action) ?? '',
        at: text(action.at) ?? '',
        emailed: action.emailed === true,
      })),
    },
  };
}

/** The plan rows a person sees, while they let support see it: as plan_changes gives their own phone. */
export async function supportPlan(person: string): Promise<Done<Record<string, unknown>>> {
  return call<Record<string, unknown>>('support_plan', { person });
}

// ---------------------------------------------------------------------------
// Actions (D621, D622).

export async function supportSignOut(person: string): Promise<Done<number>> {
  const answer = await call<{ ended?: unknown }>('support_sign_out', { person });
  return answer.ok ? { ok: true, value: count(answer.value.ended) } : answer;
}

export async function supportStartTwoStepWait(person: string): Promise<Done<string>> {
  const answer = await call<{ ends_at?: unknown }>('support_start_two_step_wait', { person });
  if (!answer.ok) return answer;
  const ends = text(answer.value.ends_at);
  return ends === null ? { ok: false, problem: 'server' } : { ok: true, value: ends };
}

export async function supportStopTwoStepWait(person: string): Promise<Done<true>> {
  const answer = await call<unknown>('support_stop_two_step_wait', { person });
  return answer.ok ? { ok: true, value: true } : answer;
}

/** Sends the link to the backup email: "start" asks to get back in, "finish" finishes. */
export async function supportSendBackupLink(person: string): Promise<Done<'start' | 'finish'>> {
  const answer = await call<{ sent?: unknown }>('support_send_backup_link', { person });
  if (!answer.ok) return answer;
  return { ok: true, value: answer.value.sent === 'finish' ? 'finish' : 'start' };
}

/**
 * One more free month (step 5c, D824), on top of the 3 a year: their next
 * payment a month later, or, with no subscription, 30 more days. Recorded
 * with the time. Answers "payment", or the day everything works until.
 */
export async function supportGiveFreeMonth(
  person: string,
): Promise<Done<{ readonly how: 'payment' } | { readonly how: 'access'; readonly until: string }>> {
  const answer = await call<{ how?: unknown; access_until?: unknown }>('support_give_free_month', {
    person,
  });
  if (!answer.ok) return answer;
  const until = text(answer.value.access_until);
  return {
    ok: true,
    value:
      answer.value.how === 'access' && until !== null
        ? { how: 'access', until }
        : { how: 'payment' },
  };
}

// ---------------------------------------------------------------------------
// Usage, counts only (D623).

export interface Usage {
  readonly signUps: readonly { readonly week: string; readonly count: number }[];
  readonly opened7: number;
  readonly opened30: number;
  readonly sharedPlans: number;
  readonly remindersOn: number;
  readonly waiting: number;
  /** Billing emails (step 5c, D825): sent in the last 24 hours, the most a day, and waiting. */
  readonly billingEmails: {
    readonly sent: number;
    readonly aDay: number;
    readonly waiting: number;
  };
  readonly foundersLeft: number;
  /** Organisations with places now (step 5d, D876): counts only. */
  readonly organisations: {
    readonly count: number;
    readonly places: number;
    readonly inUse: number;
  };
}

export async function supportUsage(): Promise<Done<Usage>> {
  const answer = await call<Record<string, unknown>>('support_usage');
  if (!answer.ok) return answer;
  const one = answer.value;
  return {
    ok: true,
    value: {
      signUps: list(one.sign_ups).map((week) => ({
        week: text(week.week) ?? '',
        count: count(week.count),
      })),
      opened7: count(one.opened_7),
      opened30: count(one.opened_30),
      sharedPlans: count(one.shared_plans),
      remindersOn: count(one.reminders_on),
      waiting: count(one.waiting),
      billingEmails: (() => {
        const emails =
          one.billing_emails !== null && typeof one.billing_emails === 'object'
            ? (one.billing_emails as Record<string, unknown>)
            : {};
        return {
          sent: count(emails.sent),
          aDay: count(emails.a_day),
          waiting: count(emails.waiting),
        };
      })(),
      foundersLeft: count(one.founders_left),
      organisations: (() => {
        const all =
          one.organisations !== null && typeof one.organisations === 'object'
            ? (one.organisations as Record<string, unknown>)
            : {};
        return { count: count(all.count), places: count(all.places), inUse: count(all.in_use) };
      })(),
    },
  };
}

// ---------------------------------------------------------------------------
// PrePenny's status (step 4k, D644): the status function's four parts, the
// same as the status page shows, checked now. Asked with no sign-in, as the
// status page asks: the function uses nobody's account or data.

export type StatusPart = 'app' | 'sign-in' | 'saving' | 'reminders';
export const STATUS_PARTS: readonly StatusPart[] = ['app', 'sign-in', 'saving', 'reminders'];

export interface ServiceStatus {
  readonly working: Readonly<Record<StatusPart, boolean>>;
  readonly checkedAt: string;
}

/** The status function's answer, or null when it gave none. */
export function readServiceStatus(body: unknown): ServiceStatus | null {
  if (body === null || typeof body !== 'object') return null;
  const { working, checked_at: checkedAt } = body as Record<string, unknown>;
  if (working === null || typeof working !== 'object' || typeof checkedAt !== 'string') return null;
  const parts = working as Record<string, unknown>;
  if (!STATUS_PARTS.every((part) => typeof parts[part] === 'boolean')) return null;
  return {
    working: Object.fromEntries(STATUS_PARTS.map((part) => [part, parts[part] === true])) as Record<
      StatusPart,
      boolean
    >,
    checkedAt,
  };
}

export async function serviceStatus(): Promise<ServiceStatus | null> {
  const config = signInConfig();
  if (config === null) return null;
  try {
    const answer = await fetchWithTimeLimit()(`${config.url}/functions/v1/status`, {
      cache: 'no-store',
    });
    return answer.ok ? readServiceStatus(await answer.json()) : null;
  } catch {
    return null;
  }
}
