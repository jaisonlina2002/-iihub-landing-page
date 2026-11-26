import { describe, expect, it } from '@jest/globals';

import { type FreeDomainKind, emailDomainOf, isWorkDomain, listedKind, normaliseDomain } from './email-domains';

const list = new Map<string, FreeDomainKind>([
  ['gmail.com', 'free'],
  ['yahoo.com', 'free'],
  ['yahoo.co.in', 'free'],
  ['outlook.com', 'free'],
  ['mailinator.com', 'disposable'],
  ['yopmail.com', 'disposable'],
]);
const prod = { APP_ENV: 'production' } as NodeJS.ProcessEnv;
const dev = { TEST_EMAIL_DOMAINS: 'yopmail.com' } as NodeJS.ProcessEnv;

describe('email domains: the one rule for the verified tick', () => {
  describe('normaliseDomain', () => {
    it('trims, lower-cases and drops a trailing dot and a leading www.', () => {
      expect(normaliseDomain('  WWW.IITM.ac.IN. ')).toBe('iitm.ac.in');
    });

    it('converts an internationalised name to punycode', () => {
      expect(normaliseDomain('Bücher.de')).toBe('xn--bcher-kva.de');
    });

    it('is empty for something that is not a domain', () => {
      for (const raw of ['', '   ', 'nodot', 'a..b', '-bad.com', 'x@y.com', '123.456']) {
        expect(normaliseDomain(raw)).toBe('');
      }
    });
  });

  describe('emailDomainOf', () => {
    it('takes the part after the last @, normalised', () => {
      expect(emailDomainOf('Asha.Rao@IITM.ac.in')).toBe('iitm.ac.in');
      expect(emailDomainOf('"a@b"@acme.in')).toBe('acme.in');
    });

    it('is empty without a usable domain', () => {
      expect(emailDomainOf('not-an-email')).toBe('');
      expect(emailDomainOf('x@')).toBe('');
      expect(emailDomainOf('@acme.in')).toBe('');
    });
  });

  describe('listedKind (label boundaries)', () => {
    it('matches the domain and its sub-domains', () => {
      expect(listedKind('gmail.com', list)).toBe('free');
      expect(listedKind('GMAIL.COM ', list)).toBe('free');
      expect(listedKind('mail.gmail.com', list)).toBe('free');
      expect(listedKind('in.mailinator.com', list)).toBe('disposable');
    });

    it('never matches a look-alike', () => {
      for (const domain of ['fakegmail.com', 'gmail.com.evil.in', 'mygmail.com', 'yahoo.co', 'notyahoo.com']) {
        expect(listedKind(domain, list)).toBeNull();
      }
    });
  });

  describe('isWorkDomain', () => {
    it('is true for an institution or company domain', () => {
      for (const domain of ['iitm.ac.in', 'acme.com', 'fakegmail.com', 'cs.iitm.ac.in']) {
        expect(isWorkDomain(domain, list, prod)).toBe(true);
      }
    });

    it('is false for free mail, disposable inboxes and their sub-domains', () => {
      for (const domain of ['gmail.com', 'yahoo.co.in', 'mail.gmail.com', 'mailinator.com', 'yopmail.com']) {
        expect(isWorkDomain(domain, list, prod)).toBe(false);
      }
    });

    it('is false for something that is not a domain', () => {
      expect(isWorkDomain('', list, prod)).toBe(false);
      expect(isWorkDomain('localhost', list, prod)).toBe(false);
    });

    it('counts a TEST_EMAIL_DOMAINS mailbox as work outside production only', () => {
      expect(isWorkDomain('yopmail.com', list, dev)).toBe(true);
      expect(isWorkDomain('yopmail.com', list, { ...dev, APP_ENV: 'production' })).toBe(false);
      // Only that exact domain: other disposable inboxes stay out.
      expect(isWorkDomain('mailinator.com', list, dev)).toBe(false);
    });
  });
});
