import { ArgumentMetadata, BadRequestException, ValidationPipe } from '@nestjs/common';

import { ForgotPasswordDto } from './forgot-password.dto';
import { LoginDto } from './login.dto';
import { OrgDomainStatusQueryDto } from './org-domain-status.query.dto';
import { OrgLoginDto } from './org-login.dto';
import { OrgRegisterDto } from './org-register.dto';
import { ResetPasswordDto } from './reset-password.dto';
import { isEmailOrUsername } from './email-or-username.validator';

// Same options as main.ts.
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

const run = <T>(
  metatype: new () => T,
  input: Record<string, unknown>,
  type: ArgumentMetadata['type'] = 'body',
): Promise<T> => pipe.transform(input, { type, metatype, data: '' }) as Promise<T>;

const rejects = (
  metatype: new () => unknown,
  input: Record<string, unknown>,
  type: ArgumentMetadata['type'] = 'body',
) => expect(run(metatype, input, type)).rejects.toBeInstanceOf(BadRequestException);

/**
 * The trim / lower-case transforms only act on strings. A JSON body can carry
 * a number, boolean or null instead; each must be rejected by validation and
 * never crash a transform (M2-4-04, M2-4-06).
 */
describe('DTO input edge cases', () => {
  describe('forgot / reset password identifier', () => {
    it('rejects a non-string identifier', async () => {
      await rejects(ForgotPasswordDto, { identifier: 12345 });
      await rejects(ResetPasswordDto, {
        identifier: 12345,
        otp: '123456',
        password: 'Password@123',
      });
    });

    it('normalises a padded, upper-case email', async () => {
      const dto = await run(ForgotPasswordDto, { identifier: '  Asha@Acme.IN ' });
      expect(dto.identifier).toBe('asha@acme.in');
    });
  });

  describe('LoginDto', () => {
    it('rejects a non-string identifier or email', async () => {
      await rejects(LoginDto, { identifier: 123, password: 'x' });
      await rejects(LoginDto, { email: 123, password: 'x' });
    });

    it('needs at least one of identifier / email', async () => {
      await rejects(LoginDto, { password: 'x' });
    });

    it('prefers identifier, falls back to email, and lower-cases both', async () => {
      const a = await run(LoginDto, { identifier: ' Asha.Rao ', password: 'x' });
      expect(a.loginIdentifier).toBe('asha.rao');
      const b = await run(LoginDto, { email: ' Asha@Acme.IN ', password: 'x' });
      expect(b.loginIdentifier).toBe('asha@acme.in');
    });
  });

  describe('OrgLoginDto (email field may hold a username)', () => {
    it('rejects non-string values and an empty body', async () => {
      await rejects(OrgLoginDto, { email: 123, password: 'x' });
      await rejects(OrgLoginDto, { identifier: false, password: 'x' });
      await rejects(OrgLoginDto, { password: 'x' });
      await rejects(OrgLoginDto, { email: 'asha@acme.in', password: '' });
    });

    it('accepts an email or a username in `email`, and `identifier` too', async () => {
      const a = await run(OrgLoginDto, { email: ' Asha@Acme.IN ', password: 'x' });
      expect(a.loginIdentifier).toBe('asha@acme.in');
      const b = await run(OrgLoginDto, { email: 'asha.rao', password: 'x' });
      expect(b.loginIdentifier).toBe('asha.rao');
      const c = await run(OrgLoginDto, { identifier: 'asha.rao', password: 'x' });
      expect(c.loginIdentifier).toBe('asha.rao');
    });

    it('rejects something that is neither an email nor a username', async () => {
      await rejects(OrgLoginDto, { email: 'a b', password: 'x' });
      await rejects(OrgLoginDto, { email: '1abc', password: 'x' });
    });
  });

  describe('OrgDomainStatusQueryDto', () => {
    it('rejects a non-string domain and a malformed one', async () => {
      await rejects(OrgDomainStatusQueryDto, { domain: 123 }, 'query');
      await rejects(OrgDomainStatusQueryDto, { domain: 'x@y' }, 'query');
      await rejects(OrgDomainStatusQueryDto, { domain: 'nodot' }, 'query');
    });

    it('trims and lower-cases a valid domain', async () => {
      const dto = await run(OrgDomainStatusQueryDto, { domain: ' ACME.in ' }, 'query');
      expect(dto.domain).toBe('acme.in');
    });
  });

  describe('OrgRegisterDto', () => {
    const valid = {
      organisationName: 'Acme Labs',
      organisationType: 'startup',
      contactPersonName: 'Asha Rao',
      designation: 'Founder',
      email: 'asha@acme.in',
      mobile: '9876543210',
      password: 'Password@123',
      acceptTerms: true,
    };

    it('accepts a complete payload without a website', async () => {
      const dto = await run(OrgRegisterDto, valid);
      expect(dto.website).toBeUndefined();
    });

    it('treats a blank website as absent and keeps a real one', async () => {
      expect((await run(OrgRegisterDto, { ...valid, website: '   ' })).website).toBeUndefined();
      expect(
        (await run(OrgRegisterDto, { ...valid, website: ' https://acme.in ' })).website,
      ).toBe('https://acme.in');
    });

    it('lower-cases and trims the email', async () => {
      const dto = await run(OrgRegisterDto, { ...valid, email: ' Asha@Acme.IN ' });
      expect(dto.email).toBe('asha@acme.in');
    });

    it.each([
      ['organisationName', 12345],
      ['contactPersonName', 12345],
      ['designation', true],
      ['email', 12345],
      ['mobile', 9876543210],
      ['website', 12345],
    ])('rejects a non-string %s', async (field, value) => {
      await rejects(OrgRegisterDto, { ...valid, [field]: value });
    });

    it('rejects an unknown property and an unknown organisation type', async () => {
      await rejects(OrgRegisterDto, { ...valid, accountRole: 'student' });
      await rejects(OrgRegisterDto, { ...valid, organisationType: 'cult' });
    });
  });

  describe('isEmailOrUsername', () => {
    it.each([undefined, null, 123, {}, ''])('is false for %p', (value) => {
      expect(isEmailOrUsername(value)).toBe(false);
    });

    it.each(['asha.rao', 'a_b.c9', 'asha@acme.in'])('is true for %s', (value) => {
      expect(isEmailOrUsername(value)).toBe(true);
    });

    it.each(['ab', '9asha', 'Asha', 'asha@', '@acme.in'])('is false for %s', (value) => {
      expect(isEmailOrUsername(value)).toBe(false);
    });
  });
});
