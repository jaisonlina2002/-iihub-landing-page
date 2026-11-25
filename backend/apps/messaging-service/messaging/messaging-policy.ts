import { isAdult } from '../../../libs/common/age';
import type { DmPolicy } from './messaging.constants';

/**
 * Who may message whom: the ONLY place this rule lives (same principle as the
 * post-visibility function). Called when a thread is started, on every send,
 * and to decide whether a profile shows the Message button.
 *
 * Decisions (spec D2, D3; confirmed 24 Nov 2026):
 *   1. Both accounts active, email-verified and not deleted.
 *   2. No block between them, in either direction.
 *   3. Connected  -> a normal, open conversation.
 *   4. Not connected:
 *        - either person under 18 OR of unknown age -> refused (connections
 *          only, both directions; unknown age counts as under 18);
 *        - the recipient allows only connections (the default) -> refused;
 *        - otherwise a structured REQUEST, which the recipient accepts or
 *          politely declines.
 * Every refusal gives the caller the same answer, so a block or a setting is
 * never revealed.
 */

export interface PolicyPerson {
  id: string;
  accountState: string;
  emailVerified: boolean;
  deletedAt: Date | null;
  dateOfBirth: Date | null;
}

export interface PairFacts {
  connected: boolean;
  /** A block row exists between the two, whoever made it. */
  blocked: boolean;
  /** The recipient's "who can message me" choice; null = the default. */
  recipientPolicy: DmPolicy | null;
}

/** open: chat freely. request: one structured first message, then wait. refuse: no. */
export type MessageMode = 'open' | 'request' | 'refuse';

export function usable(person: PolicyPerson): boolean {
  return person.accountState === 'active' && person.emailVerified && person.deletedAt === null;
}

export function messageMode(sender: PolicyPerson, recipient: PolicyPerson, pair: PairFacts, now: Date = new Date()): MessageMode {
  if (sender.id === recipient.id) return 'refuse';
  if (!usable(sender) || !usable(recipient)) return 'refuse';
  if (pair.blocked) return 'refuse';
  if (pair.connected) return 'open';
  // Not connected from here on.
  if (!isAdult(sender.dateOfBirth, now) || !isAdult(recipient.dateOfBirth, now)) return 'refuse';
  if ((pair.recipientPolicy ?? 'connections') !== 'verified') return 'refuse';
  return 'request';
}

/**
 * Whether a message may go into an EXISTING thread. An accepted request stays
 * open between adults even when they are not connected; a declined or expired
 * request accepts nothing; a pending request accepts only the recipient's
 * answer (through accept/decline), not more messages from the sender.
 */
export function maySend(
  state: 'request' | 'open' | 'declined' | 'expired',
  mode: MessageMode,
): boolean {
  if (mode === 'refuse') return false;
  return state === 'open';
}

/** Under 18, or no date of birth: the safety shield holds contact details sent to them. */
export function isMinorOrUnknown(person: Pick<PolicyPerson, 'dateOfBirth'>, now: Date = new Date()): boolean {
  return !isAdult(person.dateOfBirth, now);
}
