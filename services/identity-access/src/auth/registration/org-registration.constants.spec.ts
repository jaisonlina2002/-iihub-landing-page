import { describe, expect, it } from '@jest/globals';

import {
  FREE_MAIL_DOMAINS,
  INSTITUTION_FORM_TYPES,
  ORGANISATION_FORM_TYPES,
  emailDomain,
  isFreeMailDomain,
  splitContactName,
} from './org-registration.constants';

describe('organisation registration helpers (M2-4-06)', () => {
  describe('emailDomain', () => {
    it('takes everything after the last @, lower-cased', () => {
      expect(emailDomain('Asha.Rao@Acme.IN')).toBe('acme.in');
    });

    it('uses the LAST @ when the local part contains one', () => {
      expect(emailDomain('"a@b"@acme.in')).toBe('acme.in');
    });

    it('drops a trailing dot and a leading www.', () => {
      expect(emailDomain('x@www.acme.in.')).toBe('acme.in');
    });

    it('is empty when there is no @ at all', () => {
      expect(emailDomain('not-an-email')).toBe('');
    });

    it('is empty when nothing follows the @', () => {
      expect(emailDomain('x@')).toBe('');
    });
  });

  describe('isFreeMailDomain', () => {
    it.each(['gmail.com', 'GMAIL.COM', 'mail.yahoo.com', 'x.outlook.com', 'mailinator.com'])(
      '%s is a free or throw-away domain',
      (domain) => {
        expect(isFreeMailDomain(domain)).toBe(true);
      },
    );

    it.each(['acme.in', 'notgmail.com', 'gmail.com.acme.in', 'i2hub.in'])(
      '%s is not (matching is on a dot boundary)',
      (domain) => {
        expect(isFreeMailDomain(domain)).toBe(false);
      },
    );

    it('treats blank input as "not free mail" and leaves the format check to others', () => {
      expect(isFreeMailDomain('')).toBe(false);
      expect(isFreeMailDomain('   ')).toBe(false);
    });

    it('every listed domain is stored lower-case and trimmed', () => {
      for (const domain of FREE_MAIL_DOMAINS) {
        expect(domain).toBe(domain.trim().toLowerCase());
      }
    });
  });

  describe('splitContactName', () => {
    it('splits first name and the rest', () => {
      expect(splitContactName('Asha Rao')).toEqual({ firstName: 'Asha', lastName: 'Rao' });
    });

    it('keeps a multi-word surname together and collapses extra spaces', () => {
      expect(splitContactName('  Asha   Rao   Kumar ')).toEqual({
        firstName: 'Asha',
        lastName: 'Rao Kumar',
      });
    });

    it('gives no last name for a single word', () => {
      expect(splitContactName('Asha')).toEqual({ firstName: 'Asha', lastName: null });
    });

    it('cuts each part to the 75 characters users.first_name / last_name allow', () => {
      const result = splitContactName(`${'a'.repeat(90)} ${'b'.repeat(90)}`);
      expect(result.firstName).toHaveLength(75);
      expect(result.lastName).toHaveLength(75);
    });
  });

  it('the organisation and institution type lists do not overlap', () => {
    for (const type of INSTITUTION_FORM_TYPES) {
      expect((ORGANISATION_FORM_TYPES as readonly string[]).includes(type)).toBe(false);
    }
  });
});
