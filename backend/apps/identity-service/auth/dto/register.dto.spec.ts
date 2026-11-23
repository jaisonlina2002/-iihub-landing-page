import { ArgumentMetadata, BadRequestException, ValidationPipe } from '@nestjs/common';

import { REGISTRATION_MESSAGES } from '../registration/registration.constants';
import { RegisterDto } from './register.dto';
import { ResendOtpDto } from './resend-otp.dto';
import { VerifyOtpDto } from './verify-otp.dto';

// Same options as main.ts.
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

const body = (metatype: new () => unknown): ArgumentMetadata => ({
  type: 'body',
  metatype,
  data: '',
});

// TC_AUTH_001 test data (M2-4-03: name split, no accountRole).
const valid = {
  firstName: 'Aakash',
  lastName: 'S',
  email: 'aakash.test@example.com',
  mobile: '9876543210',
  password: 'Password@123',
  acceptTerms: true,
};

const validate = (input: Record<string, unknown>) =>
  pipe.transform(input, body(RegisterDto)) as Promise<RegisterDto>;

/** The validation messages a rejected payload produced. */
const messagesFor = async (input: Record<string, unknown>): Promise<string[]> => {
  try {
    await validate(input);
  } catch (error) {
    if (error instanceof BadRequestException) {
      return (error.getResponse() as { message: string[] }).message;
    }
    throw error;
  }
  throw new Error('expected the payload to be rejected');
};

describe('RegisterDto', () => {
  it('TC_AUTH_001: accepts the valid individual registration', async () => {
    await expect(validate(valid)).resolves.toMatchObject(valid);
  });

  it('a single-word name needs no last name', async () => {
    await expect(
      validate({ ...valid, firstName: 'Cher', lastName: undefined }),
    ).resolves.toMatchObject({ firstName: 'Cher', lastName: undefined });
    await expect(validate({ ...valid, lastName: '' })).resolves.toMatchObject({
      lastName: undefined,
    });
  });

  describe('accountRole is not part of the contract (M2-4-03)', () => {
    // No role can be chosen at sign-up: organisations and institutions have
    // their own flows, personas come later in profile setup, and unknown
    // properties are refused by the global ValidationPipe.
    it.each([
      'student',
      'researcher',
      'college_admin',
      'corporate_admin',
      'admin',
      'super_admin',
    ])('rejects accountRole %p as an unknown property', async (accountRole) => {
      expect(await messagesFor({ ...valid, accountRole })).toEqual([
        'property accountRole should not exist',
      ]);
    });
  });

  describe('TC_AUTH_002: Terms & Conditions', () => {
    it.each([
      ['unchecked', false],
      ['missing', undefined],
      ['the string "true"', 'true'],
      ['1', 1],
    ])('rejects acceptTerms %s', async (_label, acceptTerms) => {
      expect(await messagesFor({ ...valid, acceptTerms })).toEqual([
        REGISTRATION_MESSAGES.TERMS,
      ]);
    });
  });

  describe('TC_AUTH_003: 10-digit Indian mobile', () => {
    it.each([
      ['fewer than 10 digits', '98765'],
      ['more than 10 digits', '987654321099'],
      ['non-numeric characters', '98765ABCD0'],
      ['a leading digit below 6', '5876543210'],
      ['a country code', '+919876543210'],
      ['missing', undefined],
    ])('rejects %s', async (_label, mobile) => {
      expect(await messagesFor({ ...valid, mobile })).toEqual([
        REGISTRATION_MESSAGES.MOBILE,
      ]);
    });

    it('trims surrounding spaces', async () => {
      await expect(validate({ ...valid, mobile: ' 9876543210 ' })).resolves.toMatchObject({
        mobile: '9876543210',
      });
    });
  });

  describe('password', () => {
    it.each([
      ['shorter than 8', 'Pa@1abc'],
      ['no upper case', 'password@123'],
      ['no lower case', 'PASSWORD@123'],
      ['no digit', 'Password@abc'],
      ['no special character', 'Password123'],
      ['longer than bcrypt’s 72 bytes', `Aa1@${'x'.repeat(69)}`],
    ])('rejects one with %s', async (_label, password) => {
      expect(await messagesFor({ ...valid, password })).toEqual([
        REGISTRATION_MESSAGES.PASSWORD,
      ]);
    });

    it('accepts exactly 8 characters with every class', async () => {
      await expect(validate({ ...valid, password: 'Aa1@aaaa' })).resolves.toBeDefined();
    });
  });

  describe('email', () => {
    it.each(['not-an-email', 'a@b', '', undefined])('rejects %p', async (email) => {
      expect(await messagesFor({ ...valid, email })).toContain(
        REGISTRATION_MESSAGES.EMAIL,
      );
    });

    it('is lower-cased and trimmed so case variants are the same account', async () => {
      await expect(
        validate({ ...valid, email: '  Aakash.Test@Example.COM ' }),
      ).resolves.toMatchObject({ email: 'aakash.test@example.com' });
    });
  });

  it('requires a first name and trims it', async () => {
    expect(await messagesFor({ ...valid, firstName: '   ' })).toContain(
      'firstName should not be empty',
    );
    await expect(validate({ ...valid, firstName: ' Aakash ' })).resolves.toMatchObject({
      firstName: 'Aakash',
    });
  });

  it('leaves non-string values for the validators to reject', async () => {
    expect(await messagesFor({ ...valid, email: 42, firstName: 42 })).toEqual(
      expect.arrayContaining([REGISTRATION_MESSAGES.EMAIL, 'firstName must be a string']),
    );
  });
});

describe('OTP DTOs normalise the email like RegisterDto', () => {
  it.each([
    ['VerifyOtpDto', VerifyOtpDto, { identifier: ' User@Example.COM ', otp: '123456' }],
    ['ResendOtpDto', ResendOtpDto, { identifier: ' User@Example.COM ' }],
  ])('%s', async (_name, metatype, input) => {
    await expect(pipe.transform(input, body(metatype))).resolves.toMatchObject({
      identifier: 'user@example.com',
    });
  });
});
