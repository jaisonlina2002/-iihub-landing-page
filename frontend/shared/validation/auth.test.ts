import {
  validateEmail,
  validatePassword,
  validateMobile,
  validateSignup,
  validateOtp,
  validateOtpEntry,
  validateIdentifier,
  validateResetPassword,
  hasErrors,
  sanitizeErrorMessage,
  sanitizeLoginError,
  sanitizeRecoveryError,
  sanitizeResetError,
  isSafeInternalPath,
  resolvePostAuthPath,
  safeHttpUrl,
  safeNavigationUrl,
  GENERIC_LOGIN_ERROR,
  ACCOUNT_LOCKED_MESSAGE,
  CODE_ALREADY_SENT_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  RECOVERY_CONFIRMATION_MESSAGE,
  RESET_MESSAGES,
} from '@shared/validation/auth';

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

/* ======================================================================= *
 * M2-4-09
 * ======================================================================= */

/** Anything `readStatus` understands: a bare status, or an axios shape. */
const httpError = (status: number) => ({ status });
const axiosError = (status: number) => ({ response: { status } });

describe('validateIdentifier (email or username)', () => {
  test('rejects an empty box', () => {
    expect(validateIdentifier('')).toBe('Enter your email address or username.');
    expect(validateIdentifier('   ')).toBe(
      'Enter your email address or username.'
    );
  });

  test('routes anything containing @ through the email rules', () => {
    // The point of splitting on `@` is that a malformed address can never
    // fall through and be accepted as a "username".
    expect(validateIdentifier('not-an-email@')).toBe(
      'Enter a valid email address.'
    );
    expect(validateIdentifier('@example.com')).toBe(
      'Enter a valid email address.'
    );
    expect(validateIdentifier('user@example.com')).toBeUndefined();
  });

  test('accepts a well-formed username', () => {
    expect(validateIdentifier('raj')).toBeUndefined();
    expect(validateIdentifier('raj.kumar_01')).toBeUndefined();
    expect(validateIdentifier('a-b-c')).toBeUndefined();
  });

  test('rejects usernames outside the 3-32 character range', () => {
    expect(validateIdentifier('ab')).toMatch(/3-32/);
    expect(validateIdentifier('a'.repeat(33))).toMatch(/3-32/);
  });

  test('rejects usernames holding characters outside the allow-list', () => {
    expect(validateIdentifier('raj kumar')).toMatch(/3-32/); // space
    expect(validateIdentifier('raj!')).toMatch(/3-32/);
    expect(validateIdentifier('राज')).toMatch(/3-32/); // non-ASCII
  });
});

describe('validateResetPassword', () => {
  const valid = {
    otp: '123456',
    password: 'Passw0rd123!',
    confirmPassword: 'Passw0rd123!',
  };

  test('reports every missing field at once', () => {
    const result = validateResetPassword({
      otp: '',
      password: '',
      confirmPassword: '',
    });

    expect(result.otp).toBe('Enter the OTP we sent you.');
    expect(result.password).toBe('Password is required.');
    expect(result.confirmPassword).toBe('Please re-enter your new password.');
    expect(hasErrors(result)).toBe(true);
  });

  test('enforces exactly the same password bar as sign-up', () => {
    // A password that `validatePassword` rejects at registration must be
    // rejected here too — the two screens share one implementation.
    expect(validateResetPassword({ ...valid, password: 'short' }).password).toBe(
      validatePassword('short')
    );
    expect(
      validateResetPassword({ ...valid, password: 'NoDigitsHere!' }).password
    ).toBe(validatePassword('NoDigitsHere!'));
    expect(
      validateResetPassword({ ...valid, password: 'Passw0rd123!' }).password
    ).toBeUndefined();
  });

  test('requires the confirmation to match', () => {
    expect(
      validateResetPassword({ ...valid, confirmPassword: 'Passw0rd1234!' })
        .confirmPassword
    ).toBe('Passwords do not match.');
  });

  test('rejects a code that is not six digits', () => {
    expect(validateResetPassword({ ...valid, otp: '12345' }).otp).toBe(
      'The OTP is 6 digits long.'
    );
    expect(validateResetPassword({ ...valid, otp: '12345a' }).otp).toBe(
      'An OTP contains digits only.'
    );
  });

  test('accepts a fully valid submission', () => {
    const result = validateResetPassword(valid);
    expect(result).toEqual({});
    expect(hasErrors(result)).toBe(false);
  });
});

describe('sanitizeLoginError (anti-enumeration)', () => {
  test('returns one identical sentence for every credential failure', () => {
    // 401 wrong password, 404 unknown user, 400 malformed, 403 blocked, 500
    // server fault — all must be indistinguishable, or the form tells an
    // attacker which addresses are registered.
    const statuses = [400, 401, 403, 404, 409, 500, 503];
    const messages = statuses.map((status) =>
      sanitizeLoginError(httpError(status))
    );

    expect(new Set(messages).size).toBe(1);
    expect(messages[0]).toBe(GENERIC_LOGIN_ERROR);
  });

  test('reads the status from an axios-shaped error too', () => {
    expect(sanitizeLoginError(axiosError(401))).toBe(GENERIC_LOGIN_ERROR);
    expect(sanitizeLoginError(axiosError(404))).toBe(GENERIC_LOGIN_ERROR);
  });

  test('discloses lockout, which the user already knows about', () => {
    expect(sanitizeLoginError(httpError(423))).toBe(ACCOUNT_LOCKED_MESSAGE);
    expect(sanitizeLoginError(httpError(429))).toBe(ACCOUNT_LOCKED_MESSAGE);
  });

  test('a second sign-in within the code resend wait says the code was sent, not "locked"', () => {
    const body = { message: 'Please wait before requesting a new code', retryAfter: 55 };
    // axios error, and the ApiError the web client wraps it in (cause).
    expect(sanitizeLoginError({ response: { status: 429, data: body } })).toBe(CODE_ALREADY_SENT_MESSAGE);
    expect(sanitizeLoginError({ status: 429, cause: { response: { status: 429, data: body } } })).toBe(
      CODE_ALREADY_SENT_MESSAGE
    );
    // Real lockout (5 wrong passwords) keeps the lockout message.
    const locked = { message: 'Too many failed login attempts', retryAfter: 900 };
    expect(sanitizeLoginError({ response: { status: 429, data: locked } })).toBe(ACCOUNT_LOCKED_MESSAGE);
  });

  test('keeps the network message when the request never completed', () => {
    expect(sanitizeLoginError(new Error('fetch failed'))).toBe(
      NETWORK_ERROR_MESSAGE
    );
    expect(sanitizeLoginError(undefined)).toBe(NETWORK_ERROR_MESSAGE);
  });

  test('never leaks the underlying error text', () => {
    const leaky = { status: 401, message: 'user raj@example.com not in table' };
    expect(sanitizeLoginError(leaky)).toBe(GENERIC_LOGIN_ERROR);
  });
});

describe('sanitizeRecoveryError (ambiguous recovery response)', () => {
  test('answers identically whether or not the account exists', () => {
    // 404 = unknown identifier, 400 = malformed, 409 = already pending,
    // 429 = throttled. Every one has to produce the same sentence.
    const statuses = [400, 404, 409, 410, 422, 423, 429];
    const messages = statuses.map((status) =>
      sanitizeRecoveryError(httpError(status))
    );

    expect(new Set(messages).size).toBe(1);
    expect(messages[0]).toBe(RECOVERY_CONFIRMATION_MESSAGE);
  });

  test('only a dead connection differs, and reveals nothing', () => {
    expect(sanitizeRecoveryError(new Error('network down'))).toBe(
      NETWORK_ERROR_MESSAGE
    );
    expect(sanitizeRecoveryError(httpError(404))).not.toBe(NETWORK_ERROR_MESSAGE);
  });
});

describe('sanitizeResetError', () => {
  test('maps each documented failure onto its own message', () => {
    expect(sanitizeResetError(httpError(410))).toBe(RESET_MESSAGES.expired);
    expect(sanitizeResetError(httpError(400))).toBe(RESET_MESSAGES.incorrect);
    expect(sanitizeResetError(httpError(422))).toBe(RESET_MESSAGES.incorrect);
    // A wrong code is answered with 401 by the server; it must not fall
    // through to "Something went wrong".
    expect(sanitizeResetError(httpError(401))).toBe(RESET_MESSAGES.incorrect);
    expect(sanitizeResetError(httpError(429))).toBe(
      RESET_MESSAGES.tooManyRequests
    );
    expect(sanitizeResetError(httpError(423))).toBe(RESET_MESSAGES.locked);
  });

  test('falls back to the generic message for anything else', () => {
    expect(sanitizeResetError(httpError(500))).toBe(RESET_MESSAGES.generic);
    expect(sanitizeResetError(httpError(418))).toBe(RESET_MESSAGES.generic);
  });

  test('reports a dead connection honestly', () => {
    expect(sanitizeResetError(undefined)).toBe(NETWORK_ERROR_MESSAGE);
  });
});

describe('isSafeInternalPath (open-redirect guard)', () => {
  test('accepts paths inside this app', () => {
    expect(isSafeInternalPath('/dashboard')).toBe(true);
    expect(isSafeInternalPath('/')).toBe(true);
    expect(isSafeInternalPath('/profile-setup?from=login')).toBe(true);
  });

  test('rejects anything that could leave the site', () => {
    // Browsers treat `//host` and `/\host` as protocol-relative, so both
    // would bounce a freshly signed-in user to another origin.
    expect(isSafeInternalPath('//evil.example')).toBe(false);
    expect(isSafeInternalPath('/\\evil')).toBe(false);
    expect(isSafeInternalPath('https://evil.example')).toBe(false);
    expect(isSafeInternalPath('http://evil.example')).toBe(false);
    expect(isSafeInternalPath('javascript:alert(1)')).toBe(false);
  });

  test('rejects a missing or relative value', () => {
    expect(isSafeInternalPath(null)).toBe(false);
    expect(isSafeInternalPath(undefined)).toBe(false);
    expect(isSafeInternalPath('')).toBe(false);
    expect(isSafeInternalPath('dashboard')).toBe(false);
  });
});

describe('resolvePostAuthPath', () => {
  test('returns the callbackUrl when it is internal', () => {
    expect(resolvePostAuthPath('/profile-setup')).toBe('/profile-setup');
  });

  test('falls back when the callbackUrl is absent or unsafe', () => {
    expect(resolvePostAuthPath(null)).toBe('/welcome');
    expect(resolvePostAuthPath('')).toBe('/welcome');
    expect(resolvePostAuthPath('https://evil.example')).toBe('/welcome');
    expect(resolvePostAuthPath('//evil.example')).toBe('/welcome');
  });

  test('honours a custom fallback', () => {
    expect(resolvePostAuthPath(null, '/dashboard')).toBe('/dashboard');
    expect(resolvePostAuthPath('/settings', '/dashboard')).toBe('/settings');
  });
});

describe('safeHttpUrl', () => {
  test('accepts http and https URLs and trims surrounding whitespace', () => {
    expect(safeHttpUrl('https://linkedin.com/in/asha')).toBe('https://linkedin.com/in/asha');
    expect(safeHttpUrl('  http://example.org/path?x=1  ')).toBe('http://example.org/path?x=1');
  });

  test('rejects script schemes, relative paths, and blank values', () => {
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeHttpUrl('vbscript:msgbox(1)')).toBeNull();
    expect(safeHttpUrl('/relative/path')).toBeNull();
    expect(safeHttpUrl('')).toBeNull();
    expect(safeHttpUrl(null)).toBeNull();
  });
});

describe('safeNavigationUrl', () => {
  test('accepts safe internal paths and http(s) URLs', () => {
    expect(safeNavigationUrl('/api/posts/1/attachments/2')).toBe('/api/posts/1/attachments/2');
    expect(safeNavigationUrl('https://cdn.example.com/file.pdf?sig=1')).toBe('https://cdn.example.com/file.pdf?sig=1');
  });

  test('rejects protocol-relative paths and script schemes', () => {
    expect(safeNavigationUrl('//evil.example/file.pdf')).toBeNull();
    expect(safeNavigationUrl('/\\evil.example')).toBeNull();
    expect(safeNavigationUrl('javascript:alert(1)')).toBeNull();
    expect(safeNavigationUrl(undefined)).toBeNull();
  });
});
