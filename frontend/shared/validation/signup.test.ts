import {
  GENERIC_ERROR_MESSAGE,
  hasErrors,
  passwordStrength,
  sanitizeErrorMessage,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validateMobile,
  validateNamePart,
  validatePassword,
  validateSignup,
  validateTerms,
  type SignupValues,
} from '@shared/validation/signup';

const valid: SignupValues = {
  firstName: 'Aarav',
  lastName: 'Sharma',
  email: 'aarav@institute.ac.in',
  mobile: '9876543210',
  password: 'Password1!',
  confirmPassword: 'Password1!',
  terms: true,
};

describe('validateFullName', () => {
  it('accepts a normal name', () => {
    expect(validateFullName('Aarav Sharma')).toBeUndefined();
  });

  it('accepts non-Latin names', () => {
    expect(validateFullName('मीरा जोशी')).toBeUndefined();
    expect(validateFullName("O'Brien-Smith")).toBeUndefined();
    expect(validateFullName('José Álvarez')).toBeUndefined();
  });

  it('rejects an empty or too-short name', () => {
    expect(validateFullName('   ')).toBe('Please enter your full name.');
    expect(validateFullName('A')).toBe('That name looks too short.');
  });

  it('rejects numbers in a name', () => {
    expect(validateFullName('Aarav 2')).toBe('A name cannot contain numbers.');
  });

  it('rejects a name with no letters at all', () => {
    expect(validateFullName('!!!')).toBe(
      'A name must contain at least one letter.'
    );
  });

  it('rejects a name longer than the limit', () => {
    expect(validateFullName('a'.repeat(61))).toMatch(/at most 60 characters/);
  });
});

describe('validateNamePart', () => {
  it('accepts a normal name part', () => {
    expect(validateNamePart('Aarav', 'First name')).toBeUndefined();
  });

  it('rejects empty, short, numeric and over-long values', () => {
    expect(validateNamePart('  ', 'First name')).toBe('First name is required.');
    expect(validateNamePart('A', 'First name')).toBe('First name looks too short.');
    expect(validateNamePart('Aa1', 'First name')).toBe(
      'First name cannot contain numbers.'
    );
    expect(validateNamePart('a'.repeat(61), 'First name')).toMatch(
      /at most 60 characters/
    );
  });
});

describe('validateNamePart: last name', () => {
  it('accepts a single letter, such as an initial', () => {
    expect(validateNamePart('S', 'Last name')).toBeUndefined();
    expect(validateNamePart(' s ', 'Last name')).toBeUndefined();
  });

  it('still rejects a single character that is not a letter, or a number', () => {
    expect(validateNamePart('1', 'Last name')).toBe('Last name must contain at least one letter.');
    expect(validateNamePart('S1', 'Last name')).toBe('Last name cannot contain numbers.');
    expect(validateNamePart('-', 'Last name')).toBe('Last name must contain at least one letter.');
  });

  it('is accepted as a whole sign-up form with a one-letter last name', () => {
    expect(validateSignup({ ...valid, lastName: 'S' })).toEqual({});
  });
});

describe('validateEmail', () => {
  it('accepts an institute address', () => {
    expect(validateEmail('aarav@institute.ac.in')).toBeUndefined();
  });

  it('rejects an empty or malformed address', () => {
    expect(validateEmail('')).toBe('Email is required.');
    expect(validateEmail('aarav@')).toBe('Enter a valid email address.');
    expect(validateEmail('not-an-email')).toBe('Enter a valid email address.');
  });
});

describe('validateMobile', () => {
  it('accepts a 10-digit Indian number starting 6-9', () => {
    expect(validateMobile('9876543210')).toBeUndefined();
    expect(validateMobile('6123456789')).toBeUndefined();
    expect(validateMobile('98765 43210')).toBeUndefined();
    expect(validateMobile('98765-43210')).toBeUndefined();
  });

  it('rejects an empty, short or wrongly prefixed number', () => {
    expect(validateMobile('')).toBe('Mobile number is required.');
    expect(validateMobile('98765')).toBe('Enter a 10-digit mobile number.');
    expect(validateMobile('5876543210')).toBe(
      'Indian mobile numbers start with 6, 7, 8 or 9.'
    );
    expect(validateMobile('987654321a')).toBe(
      'A mobile number contains digits only.'
    );
  });
});

describe('validatePassword', () => {
  it('accepts a strong password', () => {
    expect(validatePassword('Password1!')).toBeUndefined();
  });

  it('rejects a password missing each required character class', () => {
    expect(validatePassword('')).toBe('Password is required.');
    expect(validatePassword('Pass1!')).toBe(
      'Password must be at least 8 characters.'
    );
    expect(validatePassword('PASSWORD1!')).toBe(
      'Add at least one lowercase letter.'
    );
    expect(validatePassword('password1!')).toBe(
      'Add at least one uppercase letter.'
    );
    expect(validatePassword('Password!')).toBe('Add at least one digit.');
    expect(validatePassword('Password1')).toBe(
      'Add at least one special character.'
    );
  });
});

describe('validateConfirmPassword', () => {
  it('requires the confirmation and checks it matches', () => {
    expect(validateConfirmPassword('Password1!', '')).toBe(
      'Please re-enter your password.'
    );
    expect(validateConfirmPassword('Password1!', 'Password1')).toBe(
      'Passwords do not match.'
    );
    expect(validateConfirmPassword('Password1!', 'Password1!')).toBeUndefined();
  });
});

describe('validateTerms', () => {
  it('only passes once the box is ticked', () => {
    expect(validateTerms(false)).toBe('Please accept the Terms & Conditions.');
    expect(validateTerms(true)).toBeUndefined();
  });
});

describe('validateSignup', () => {
  it('returns no errors for a complete, valid form', () => {
    expect(validateSignup(valid)).toEqual({});
    expect(hasErrors(validateSignup(valid))).toBe(false);
  });

  it('reports every invalid field at once', () => {
    const errors = validateSignup({
      firstName: '',
      lastName: '',
      email: 'nope',
      mobile: '12345',
      password: 'short',
      confirmPassword: 'different',
      terms: false,
    });

    // lastName is optional, so an empty one is not an error.
    expect(Object.keys(errors).sort()).toEqual([
      'confirmPassword',
      'email',
      'firstName',
      'mobile',
      'password',
      'terms',
    ]);
    expect(hasErrors(errors)).toBe(true);
  });

  it('allows the last name to be left empty', () => {
    expect(validateSignup({ ...valid, lastName: '' })).toEqual({});
  });

  it('requires a first name', () => {
    expect(validateSignup({ ...valid, firstName: '' }).firstName).toBe(
      'First name is required.'
    );
  });

  it('checks the last name only when it is given', () => {
    expect(validateSignup({ ...valid, lastName: 'Sh1' }).lastName).toBe(
      'Last name cannot contain numbers.'
    );
  });

  it('flags a confirm-password mismatch even when the password is strong', () => {
    const errors = validateSignup({ ...valid, confirmPassword: 'Password1' });
    expect(errors.confirmPassword).toBe('Passwords do not match.');
  });
});

describe('passwordStrength', () => {
  it('scores an empty password at zero', () => {
    const result = passwordStrength('');
    expect(result.score).toBe(0);
    expect(result.level).toBe(0);
    expect(result.label).toBe('Too weak');
  });

  it('scores all five conditions for a strong password', () => {
    const result = passwordStrength('Password1!');
    expect(result.score).toBe(5);
    expect(result.level).toBe(4);
    expect(result.label).toBe('Strong');
    expect(result.checks).toEqual({
      length: true,
      lower: true,
      upper: true,
      digit: true,
      special: true,
    });
  });

  it('never reports a password as strong while it is still invalid', () => {
    const weak = passwordStrength('password');
    expect(weak.score).toBeLessThan(5);
    expect(validatePassword('password')).toBeDefined();
  });
});

describe('sanitizeErrorMessage', () => {
  it('maps a known status to safe wording', () => {
    expect(sanitizeErrorMessage({ status: 409 })).toBe(
      'An account with this email address already exists.'
    );
    expect(sanitizeErrorMessage({ response: { status: 429 } })).toMatch(
      /Too many attempts/
    );
  });

  it('falls back to the generic message for anything else', () => {
    expect(sanitizeErrorMessage(new Error('boom: internal host'))).toBe(
      GENERIC_ERROR_MESSAGE
    );
    expect(sanitizeErrorMessage(undefined)).toBe(GENERIC_ERROR_MESSAGE);
    expect(sanitizeErrorMessage({ status: 500 })).toBe(GENERIC_ERROR_MESSAGE);
  });
});