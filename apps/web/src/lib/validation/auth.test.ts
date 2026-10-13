import {
  validateEmail,
  validatePassword,
  validateMobile,
  validateSignup,
  validateOtp,
  validateOtpEntry,
  hasErrors,
  sanitizeErrorMessage,
} from './auth';

describe('Auth Validation & Sanitizer Verification', () => {
  test('Email validation checks format', () => {
    expect(validateEmail('')).toBe('Email is required.');
    expect(validateEmail('invalid-email')).toBe('Enter a valid email address.');
    expect(validateEmail('test@example.com')).toBeUndefined();
  });

  test('Password validation enforces security rules', () => {
    expect(validatePassword('short')).toBe(
      'Password must be at least 8 characters.'
    );
    expect(validatePassword('alllowercase1!')).toBe(
      'Add at least one uppercase letter.'
    );
    expect(validatePassword('ALLUPPERCASE1!')).toBe(
      'Add at least one lowercase letter.'
    );
    expect(validatePassword('NoDigitsHere!')).toBe('Add at least one digit.');
    expect(validatePassword('NoSpecial123')).toBe(
      'Add at least one special character.'
    );
    expect(validatePassword('Passw0rd123!')).toBeUndefined();
  });

  test('Mobile validation checks Indian 10-digit format', () => {
    expect(validateMobile('1234567890')).toBe(
      'Indian mobile numbers start with 6, 7, 8 or 9.'
    );
    expect(validateMobile('987654321')).toBe('Enter a 10-digit mobile number.');
    expect(validateMobile('98765 43210')).toBeUndefined();
    expect(validateMobile('9876543210')).toBeUndefined();
  });

  test('Signup form validates completely', () => {
    const invalidForm = validateSignup({
      fullName: '',
      email: 'bad',
      password: '123',
      mobile: '000',
      terms: false,
    });
    expect(Object.keys(invalidForm).length).toBe(5);

    const validForm = validateSignup({
      fullName: 'Aakash',
      email: 'aakash@example.com',
      password: 'Password@123',
      mobile: '9876543210',
      terms: true,
    });
    expect(Object.keys(validForm).length).toBe(0);
  });

  test('Error sanitizer masks internal server details', () => {
    expect(sanitizeErrorMessage({ status: 401 })).toBe(
      'Email or password is incorrect.'
    );
    expect(sanitizeErrorMessage({ status: 500 })).toBe(
      'Something went wrong. Please try again.'
    );
    expect(sanitizeErrorMessage(new Error('Internal DB Crash'))).toBe(
      'Something went wrong. Please try again.'
    );
  });
});
describe('OTP validation (AC-01.2)', () => {
  test('requires a value', () => {
    expect(validateOtp('')).toBe('Enter the OTP we sent you.');
    expect(validateOtp('   ')).toBe('Enter the OTP we sent you.');
  });

  test('rejects anything that is not digits', () => {
    expect(validateOtp('abcdef')).toBe('An OTP contains digits only.');
    expect(validateOtp('12345a')).toBe('An OTP contains digits only.');
    expect(validateOtp('12 3456')).toBe('An OTP contains digits only.');
    expect(validateOtp('1234-56')).toBe('An OTP contains digits only.');
  });

  test('requires exactly six digits', () => {
    expect(validateOtp('12345')).toBe('The OTP is 6 digits long.');
    expect(validateOtp('1234567')).toBe('The OTP is 6 digits long.');
  });

  test('accepts a six-digit code and trims padding', () => {
    expect(validateOtp('123456')).toBeUndefined();
    expect(validateOtp('  123456  ')).toBeUndefined();
    expect(validateOtp('000000')).toBeUndefined();
  });

  test('validateOtpEntry reports errors under the otp key', () => {
    expect(validateOtpEntry({ otp: '123' })).toEqual({
      otp: 'The OTP is 6 digits long.',
    });
    expect(validateOtpEntry({ otp: '' })).toEqual({
      otp: 'Enter the OTP we sent you.',
    });
  });

  test('validateOtpEntry returns no errors for a valid code', () => {
    const result = validateOtpEntry({ otp: '654321' });
    expect(result).toEqual({});
    expect(hasErrors(result)).toBe(false);
  });
});
