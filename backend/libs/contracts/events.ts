/**
 * The shape of every event between services.
 *
 * An event's subject names who owns it, what changed and the contract version:
 *
 *   i2hub.<service>.<entity>.<verb>.v<N>     e.g. i2hub.post.post.published.v1
 *
 * The owning service is the only one that publishes a subject. A change that
 * breaks consumers gets a new version (v2) published next to the old one until
 * every consumer has moved; adding an optional field does not.
 *
 * Payloads carry ids and the facts a consumer needs, never secrets, and as
 * little personal data as possible (DPDP: purpose limitation). A consumer that
 * needs more asks the owner's API.
 */

/** Allowed subject form; the event_outbox table has the same CHECK constraint. */
export const EVENT_SUBJECT_PATTERN = /^i2hub(\.[a-z][a-z0-9_-]*){3,}\.v[0-9]+$/;

/** Subject constants for outbox events (one per entity write). */
export const SUBJECT_USER = 'i2hub.user.user.update.v1';
export const SUBJECT_USER_DELETION = 'i2hub.user.user.deletion.v1';
export const SUBJECT_POST = 'i2hub.post.post.update.v1';
export const SUBJECT_POST_DRAFT = 'i2hub.post.post.draft.v1';
export const SUBJECT_POST_PUBLISHED = 'i2hub.post.post.published.v1';
export const SUBJECT_POST_DELETE = 'i2hub.post.post.delete.v1';
export const SUBJECT_ORG = 'i2hub.organization.organization.update.v1';
export const SUBJECT_INSTITUTION = 'i2hub.institution.institution.update.v1';
export const SUBJECT_ACCOUNT = 'i2hub.account.account.update.v1';
export const SUBJECT_ACCOUNT_DELETION = 'i2hub.account.account.deletion.v1';

/** The JetStream stream that keeps every I2HUB event. */
export const EVENT_STREAM = 'I2HUB_EVENTS';
export const EVENT_STREAM_SUBJECTS = ['i2hub.>'];

/** What a consumer receives. `id` is the outbox row id and the JetStream message id. */
export interface EventEnvelope<T = unknown> {
  id: string;
  subject: string;
  occurredAt: string;
  requestId: string | null;
  payload: T;
}

/** An event a service asks to publish (the outbox adds id and time). */
export interface NewEvent<T = unknown> {
  subject: string;
  payload: T;
  /** The X-Request-ID of the request that caused it, for tracing across services. */
  requestId?: string | null;
}

export function isEventSubject(subject: string): boolean {
  return subject.length <= 120 && EVENT_SUBJECT_PATTERN.test(subject);
}

/** Message headers on the wire (NATS). */
export const EVENT_HEADERS = {
  requestId: 'I2hub-Request-Id',
  occurredAt: 'I2hub-Occurred-At',
} as const;
