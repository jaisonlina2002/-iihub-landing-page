import { describe, expect, it } from '@jest/globals';

import {
  INSTITUTION_FORM_TYPES,
  ORGANISATION_FORM_TYPES,
  emailDomain,
  isTestEmailDomain,
  organisationDomain,
  splitContactName,
  testEmailDomains,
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

  describe('test mailbox domains (dev and staging only)', () => {
    const dev = { TEST_EMAIL_DOMAINS: 'yopmail.com' } as NodeJS.ProcessEnv;

    it('are off unless TEST_EMAIL_DOMAINS names them', () => {
      expect(testEmailDomains({} as NodeJS.ProcessEnv)).toEqual([]);
      expect(isTestEmailDomain('yopmail.com', {} as NodeJS.ProcessEnv)).toBe(false);
    });

    it('match exactly the named domain, never a sub-domain', () => {
      expect(isTestEmailDomain('yopmail.com', dev)).toBe(true);
      expect(isTestEmailDomain('YopMail.com', dev)).toBe(true);
      expect(isTestEmailDomain('evil.yopmail.com', dev)).toBe(false);
    });

    it('reads a comma separated list, ignoring spaces and case', () => {
      const env = { TEST_EMAIL_DOMAINS: ' YopMail.com , mailinator.com ,, ' } as NodeJS.ProcessEnv;
      expect(testEmailDomains(env)).toEqual(['yopmail.com', 'mailinator.com']);
    });

    it('are ignored outright when APP_ENV is production', () => {
      const prod = { APP_ENV: 'production', TEST_EMAIL_DOMAINS: 'yopmail.com' } as NodeJS.ProcessEnv;
      expect(testEmailDomains(prod)).toEqual([]);
      expect(isTestEmailDomain('yopmail.com', prod)).toBe(false);
    });

    it('register a test mailbox under its own domain, and a real address under its own', () => {
      expect(organisationDomain('Acme.Labs@yopmail.com', dev)).toBe('acme-labs.yopmail.com');
      expect(organisationDomain('first@yopmail.com', dev)).not.toBe(organisationDomain('second@yopmail.com', dev));
      expect(organisationDomain('priya@acmeinnovations.in', dev)).toBe('acmeinnovations.in');
      // With the switch off nothing is rewritten.
      expect(organisationDomain('acme@yopmail.com', {} as NodeJS.ProcessEnv)).toBe('yopmail.com');
    });
  });
});
