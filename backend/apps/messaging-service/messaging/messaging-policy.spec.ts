import { describe, expect, it } from '@jest/globals';

import { maySend, messageMode, type PairFacts, type PolicyPerson } from './messaging-policy';
import { checkMessage } from './safety-shield';
import { uuidv7 } from './uuidv7';

const NOW = new Date('2026-11-24T10:00:00Z');
const adult = new Date('1998-05-01');
const minor = new Date('2012-05-01');

const person = (id: string, over: Partial<PolicyPerson> = {}): PolicyPerson => ({
  id,
  accountState: 'active',
  emailVerified: true,
  deletedAt: null,
  dateOfBirth: adult,
  ...over,
});
const pair = (over: Partial<PairFacts> = {}): PairFacts => ({ connected: false, blocked: false, recipientPolicy: null, ...over });

describe('messageMode: who may message whom (the one rule)', () => {
  it('connected people chat freely', () => {
    expect(messageMode(person('a'), person('b'), pair({ connected: true }), NOW)).toBe('open');
  });

  it('defaults to connections only: a stranger is refused', () => {
    expect(messageMode(person('a'), person('b'), pair(), NOW)).toBe('refuse');
    expect(messageMode(person('a'), person('b'), pair({ recipientPolicy: 'connections' }), NOW)).toBe('refuse');
  });

  it('a verified adult who allows it gets a structured request, not a chat', () => {
    expect(messageMode(person('a'), person('b'), pair({ recipientPolicy: 'verified' }), NOW)).toBe('request');
  });

  it('a block in either direction refuses, even between connections', () => {
    expect(messageMode(person('a'), person('b'), pair({ connected: true, blocked: true }), NOW)).toBe('refuse');
  });

  it.each([
    ['recipient under 18', person('a'), person('b', { dateOfBirth: minor })],
    ['recipient of unknown age', person('a'), person('b', { dateOfBirth: null })],
    ['sender under 18', person('a', { dateOfBirth: minor }), person('b')],
    ['sender of unknown age', person('a', { dateOfBirth: null }), person('b')],
  ])('%s: strangers refused even when the recipient allows requests', (_label, a, b) => {
    expect(messageMode(a, b, pair({ recipientPolicy: 'verified' }), NOW)).toBe('refuse');
    // ...but connections still chat.
    expect(messageMode(a, b, pair({ connected: true }), NOW)).toBe('open');
  });

  it.each([
    ['an unverified email', { emailVerified: false }],
    ['an inactive account', { accountState: 'pending_verification' }],
    ['a deleted account', { deletedAt: new Date() }],
  ])('%s on either side refuses', (_label, over) => {
    expect(messageMode(person('a', over), person('b'), pair({ connected: true }), NOW)).toBe('refuse');
    expect(messageMode(person('a'), person('b', over), pair({ connected: true }), NOW)).toBe('refuse');
  });

  it('nobody messages themselves', () => {
    expect(messageMode(person('a'), person('a'), pair({ connected: true }), NOW)).toBe('refuse');
  });

  it('only an open thread takes new messages', () => {
    expect(maySend('open', 'open')).toBe(true);
    expect(maySend('open', 'request')).toBe(true); // an accepted request between adults
    expect(maySend('open', 'refuse')).toBe(false); // blocked or no longer allowed later
    for (const state of ['request', 'declined', 'expired'] as const) expect(maySend(state, 'open')).toBe(false);
  });
});

describe('safety shield', () => {
  it('flags a fee or UPI ask from a stranger, not between connections', () => {
    for (const body of ['Pay the registration fee of Rs 2000 to confirm', 'send ₹500 to riya@okicici', 'Pay ₹999 to join']) {
      expect(checkMessage({ body, connected: false, recipientMinorOrUnknown: false }).flags).toContain('payment_ask');
      expect(checkMessage({ body, connected: true, recipientMinorOrUnknown: false }).flags).not.toContain('payment_ask');
    }
  });

  it('holds phone numbers and "move to WhatsApp" sent to someone under 18 or of unknown age', () => {
    for (const body of ['call me on 98765 43210', 'lets move to WhatsApp', 'join t.me/abcgroup']) {
      const result = checkMessage({ body, connected: true, recipientMinorOrUnknown: true });
      expect(result.held).toBe(true);
      expect(result.flags).toContain('off_platform');
      expect(checkMessage({ body, connected: true, recipientMinorOrUnknown: false }).held).toBe(false);
    }
  });

  it('warns about shortened links', () => {
    expect(checkMessage({ body: 'see https://bit.ly/xyz', connected: true, recipientMinorOrUnknown: false }).flags).toEqual(['short_link']);
  });

  it('leaves ordinary messages alone', () => {
    expect(checkMessage({ body: 'Can you review my capstone report this week?', connected: false, recipientMinorOrUnknown: true })).toEqual({
      flags: [],
      held: false,
    });
  });
});

describe('uuidv7', () => {
  it('is a version-7 UUID whose order follows time', () => {
    const a = uuidv7(1_700_000_000_000);
    const b = uuidv7(1_700_000_000_001);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a < b).toBe(true);
  });
});
