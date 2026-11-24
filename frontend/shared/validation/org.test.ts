import {
  DUPLICATE_DOMAIN_MESSAGE,
  FREE_MAIL_DOMAINS,
  ORGANISATION_TYPES,
  WORK_EMAIL_MESSAGE,
  WRONG_PORTAL_MESSAGE,
  ACCOUNT_LOCKED_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  GENERIC_ORG_LOGIN_ERROR,
  extractEmailDomain,
  isFreeMailDomain,
  isDuplicateDomainError,
  normaliseWebsite,
  sanitizeOrgLoginError,
  sanitizeOrgSignupError,
  validateContactPersonName,
  validateDesignation,
  validateOrgConfirmPassword,
  validateOrgIdentifier,
  validateOrgLogin,
  validateOrgSignup,
  validateOrganisationName,
  validateOrganisationType,
  validateWebsite,
  validateWorkEmail,
  type OrgSignupValues,
} from '@shared/validation/org';

/** A submission that passes every rule - each case then breaks ONE thing. */
const validSignup = (): OrgSignupValues => ({
  organisationName: 'Acme Innovations Pvt Ltd',
  organisationType: 'startup',
  contactPersonName: 'Priya Nair',
  designation: 'Head of Research',
  workEmail: 'priya@acmeinnovations.in',
  mobile: '9876543210',
  website: 'acmeinnovations.in',
  password: 'Passw0rd123!',
  confirmPassword: 'Passw0rd123!',
  terms: true,
});

/* ======================================================================= *
 * Free-mail domain block - the rule the whole track turns on
 * ======================================================================= */

describe('free-mail domain block', () => {
  test('every listed provider is actually blocked', () => {
    // Guards the list itself: a typo'd entry would silently stop blocking.
    for (const domain of FREE_MAIL_DOMAINS) {
      expect(isFreeMailDomain(`someone@${domain}`)).toBe(true);
    }
  });

  test('rejects the three a person types by reflex', () => {
    expect(validateWorkEmail('priya@gmail.com')).toBe(WORK_EMAIL_MESSAGE);
    expect(validateWorkEmail('priya@yahoo.com')).toBe(WORK_EMAIL_MESSAGE);
    expect(validateWorkEmail('priya@outlook.com')).toBe(WORK_EMAIL_MESSAGE);
  });

  test('matching is case-insensitive', () => {
    expect(isFreeMailDomain('PRIYA@GMAIL.COM')).toBe(true);
    expect(isFreeMailDomain('Priya@Gmail.Com')).toBe(true);
    expect(validateWorkEmail('PRIYA@YAHOO.COM')).toBe(WORK_EMAIL_MESSAGE);
  });

  test('subdomains of a listed domain are blocked too', () => {
    expect(isFreeMailDomain('a@mail.googlemail.com')).toBe(true);
    expect(isFreeMailDomain('a@yahoo.co.in')).toBe(true);
  });

  test('a lookalike company domain is NOT blocked', () => {
    // The suffix test is anchored on a dot, so this must not match gmail.com.
    expect(isFreeMailDomain('admin@notgmail.com')).toBe(false);
    expect(isFreeMailDomain('admin@mygmail.com')).toBe(false);
    expect(isFreeMailDomain('admin@gmail.co')).toBe(false);
    expect(isFreeMailDomain('admin@yahootoo.com')).toBe(false);
  });

  test('work emails pass', () => {
    expect(validateWorkEmail('priya@acmeinnovations.in')).toBeUndefined();
    expect(validateWorkEmail('admin@iitb.ac.in')).toBeUndefined();
    expect(validateWorkEmail('hr@corp.example.co.uk')).toBeUndefined();
  });

  test('a malformed address is called malformed, not free mail', () => {
    // Format is checked first, so we never accuse a typo of being Gmail.
    expect(validateWorkEmail('not-an-email')).toBe(
      'Enter a valid email address.'
    );
    expect(validateWorkEmail('priya@gmail')).not.toBe(WORK_EMAIL_MESSAGE);
  });

  test('the field is required', () => {
    expect(validateWorkEmail('')).toBe('Official work email is required.');
    expect(validateWorkEmail('   ')).toBe('Official work email is required.');
  });
});

describe('extractEmailDomain', () => {
  test('takes everything after the last @', () => {
    expect(extractEmailDomain('a@b.com')).toBe('b.com');
    expect(extractEmailDomain('weird@name@corp.in')).toBe('corp.in');
  });

  test('lower-cases and strips www and a trailing dot', () => {
    expect(extractEmailDomain('a@WWW.Corp.IN')).toBe('corp.in');
    expect(extractEmailDomain('a@corp.in.')).toBe('corp.in');
    expect(extractEmailDomain('a@ corp.in ')).toBe('corp.in');
  });

  test('returns an empty string when there is no @', () => {
    expect(extractEmailDomain('priya')).toBe('');
    expect(extractEmailDomain('')).toBe('');
  });
});

/* ======================================================================= *
 * Whole-form: required fields
 * ======================================================================= */

describe('validateOrgSignup - required fields', () => {
  test('an empty form reports every required field', () => {
    const errors = validateOrgSignup(emptySignup());

    expect(Object.keys(errors).sort()).toEqual([
      'confirmPassword',
      'contactPersonName',
      'designation',
      'mobile',
      'organisationName',
      'organisationType',
      'password',
      'terms',
      'workEmail',
    ]);
  });

  test('website is optional, so it is absent from an empty form', () => {
    const errors = validateOrgSignup(emptySignup());

    // Website is the only optional field - it must never appear.
    expect(errors.website).toBeUndefined();
  });

  test('a fully valid submission produces no errors at all', () => {
    expect(validateOrgSignup(validSignup())).toEqual({});
  });

  test('each rule fails on its own field', () => {
    // `password` is the one deliberate exception to "exactly one error":
    // changing it also breaks the match check, so TWO fields report - which
    // is correct, and asserting otherwise would hide a real cascade.
    const cases: Array<[keyof OrgSignupValues, unknown, string, string[]]> = [
      ['organisationName', 'A', 'That name looks too short.', ['organisationName']],
      [
        'organisationType',
        'spaceship',
        'Please choose one of the listed organisation types.',
        ['organisationType'],
      ],
      ['contactPersonName', '9', 'That name looks too short.', ['contactPersonName']],
      ['designation', '', 'Designation is required.', ['designation']],
      ['workEmail', 'x@gmail.com', WORK_EMAIL_MESSAGE, ['workEmail']],
      ['mobile', '12345', 'Enter a 10-digit mobile number.', ['mobile']],
      [
        'website',
        'not a url',
        'Enter a valid website address, such as acme.co.in.',
        ['website'],
      ],
      [
        'password',
        'short',
        'Password must be at least 8 characters.',
        ['password', 'confirmPassword'],
      ],
      ['confirmPassword', 'different', 'Passwords do not match.', ['confirmPassword']],
      ['terms', false, 'Please accept the Terms & Conditions.', ['terms']],
    ];

    for (const [field, badValue, expected, expectedKeys] of cases) {
      const values = { ...validSignup(), [field]: badValue } as OrgSignupValues;
      const errors = validateOrgSignup(values);

      expect(errors[field]).toBe(expected);
      expect(Object.keys(errors).sort()).toEqual([...expectedKeys].sort());
    }
  });

  test('a weak password reports the match too, because it no longer matches', () => {
    const errors = validateOrgSignup({
      ...validSignup(),
      password: 'short',
    });

    expect(errors.password).toBe('Password must be at least 8 characters.');
    expect(errors.confirmPassword).toBe('Passwords do not match.');
  });
});

/* ======================================================================= *
 * Password matching
 * ======================================================================= */

describe('password matching', () => {
  test('a mismatch is reported on the confirmation box only', () => {
    const errors = validateOrgSignup({
      ...validSignup(),
      confirmPassword: 'Passw0rd123',
    });

    expect(errors.confirmPassword).toBe('Passwords do not match.');
    expect(errors.password).toBeUndefined();
  });

  test('an empty confirmation asks for it rather than calling it a mismatch', () => {
    expect(validateOrgConfirmPassword('Passw0rd123!', '')).toBe(
      'Please re-enter your password.'
    );
  });

  test('an organisation password is held to the SAME bar as a member one', () => {
    // Reused from validation/signup.ts on purpose - the two tracks cannot drift.
    expect(validateOrgSignup({ ...validSignup(), password: 'alllowercase1!' }).password).toBe(
      'Add at least one uppercase letter.'
    );
    expect(
      validateOrgSignup({ ...validSignup(), password: 'Passw0rd123!' })
        .confirmPassword
    ).toBeUndefined();
  });
});

/* ======================================================================= *
 * Website
 * ======================================================================= */

describe('website validation', () => {
  test('is optional', () => {
    expect(validateWebsite('')).toBeUndefined();
    expect(validateWebsite('   ')).toBeUndefined();
  });

  test('accepts a bare domain and normalises it to https', () => {
    expect(validateWebsite('acme.co.in')).toBeUndefined();
    expect(normaliseWebsite('acme.co.in')).toBe('https://acme.co.in');
  });

  test('keeps an explicit scheme as written', () => {
    expect(validateWebsite('http://acme.co.in')).toBeUndefined();
    expect(normaliseWebsite('https://acme.co.in')).toBe('https://acme.co.in');
  });

  test('rejects a non-http scheme outright', () => {
    // This value becomes an href later - a script scheme would be injection.
    expect(validateWebsite('javascript:alert(1)')).toBe(
      'A website must start with http:// or https://.'
    );
    expect(validateWebsite('data:text/html,x')).toBe(
      'A website must start with http:// or https://.'
    );
  });

  test('rejects a host with no dot', () => {
    expect(validateWebsite('localhost')).toBe(
      'Enter a valid website address, such as acme.co.in.'
    );
  });
});

/* ======================================================================= *
 * Per-field validators
 * ======================================================================= */

describe('organisation fields', () => {
  test('organisation name', () => {
    expect(validateOrganisationName('')).toBe('Organisation name is required.');
    expect(validateOrganisationName('A')).toBe('That name looks too short.');
    expect(validateOrganisationName('x'.repeat(121))).toBe(
      'An organisation name can be at most 120 characters.'
    );
    expect(validateOrganisationName('Acme Innovations')).toBeUndefined();
  });

  test('organisation type only accepts a listed option', () => {
    expect(validateOrganisationType('')).toBe(
      'Please choose an organisation type.'
    );
    expect(validateOrganisationType('startup')).toBeUndefined();
    expect(validateOrganisationType('other')).toBeUndefined();
    for (const type of ORGANISATION_TYPES) {
      expect(validateOrganisationType(type)).toBeUndefined();
    }
  });

  test('contact person name', () => {
    expect(validateContactPersonName('')).toBe('Contact person name is required.');
    expect(validateContactPersonName('Priya Nair')).toBeUndefined();
    // Non-ASCII names are accepted - the rule is "a letter", not "A-Z".
    expect(validateContactPersonName('मीरा शर्मा')).toBeUndefined();
  });

  test('designation', () => {
    expect(validateDesignation('')).toBe('Designation is required.');
    expect(validateDesignation('Head of Research')).toBeUndefined();
  });
});

/* ======================================================================= *
 * Organisation sign-in
 * ======================================================================= */

describe('validateOrgLogin', () => {
  test('both fields are required', () => {
    expect(validateOrgLogin({ identifier: '', password: '' })).toEqual({
      identifier: 'Enter your official email address or username.',
      password: 'Password is required.',
    });
  });

  test('accepts an email or a username', () => {
    expect(validateOrgLogin({ identifier: 'admin@acme.in', password: 'x' })).toEqual({});
    expect(validateOrgLogin({ identifier: 'acme.admin', password: 'x' })).toEqual({});
  });

  test('rejects a malformed identifier', () => {
    expect(
      validateOrgLogin({ identifier: 'not-an-email@', password: 'x' }).identifier
    ).toBe('Enter a valid email address.');
    expect(
      validateOrgLogin({ identifier: 'ab', password: 'x' }).identifier
    ).toBe(
      'A username is 3-32 characters: letters, numbers, dot, dash or underscore.'
    );
  });

  test('the free-mail block does NOT apply at sign-in', () => {
    // An organisation registered before the rule exists must still get in.
    expect(validateOrgLogin({ identifier: 'old.admin@gmail.com', password: 'x' })).toEqual({});
  });

  test('sign-in never re-checks password complexity', () => {
    // Typing an existing password is not setting one.
    expect(validateOrgLogin({ identifier: 'a@b.in', password: 'short' })).toEqual({});
  });
});

describe('validateOrgIdentifier', () => {
  test('splits on @ rather than full-matching', () => {
    // `not-an-email@` must not be accepted as a username just because it
    // fails the email rules.
    expect(validateOrgIdentifier('not-an-email@')).toBe(
      'Enter a valid email address.'
    );
  });

  test('requires a value', () => {
    expect(validateOrgIdentifier('')).toBe(
      'Enter your official email address or username.'
    );
  });
});

/* ======================================================================= *
 * Error sanitising - duplicate domain and wrong portal
 * ======================================================================= */

describe('sanitizeOrgSignupError', () => {
  test('a 409 is told apart by its reason: mobile, email, or (default) domain', () => {
    expect(sanitizeOrgSignupError({ status: 409, conflict: 'mobile' })).toBe(
      'An account with this mobile number already exists. Use a different mobile number.',
    );
    expect(sanitizeOrgSignupError({ status: 409, conflict: 'email' })).toBe(
      'An account with this email already exists. Sign in instead, or use a different work email.',
    );
    expect(sanitizeOrgSignupError({ status: 409, conflict: 'domain' })).toBe(DUPLICATE_DOMAIN_MESSAGE);
  });

  test('409 is the duplicate-domain refusal', () => {
    expect(sanitizeOrgSignupError({ status: 409 })).toBe(DUPLICATE_DOMAIN_MESSAGE);
    expect(isDuplicateDomainError({ status: 409 })).toBe(true);
  });

  test('a network failure never blames the domain', () => {
    expect(sanitizeOrgSignupError(new Error('ECONNREFUSED 127.0.0.1:4000'))).toBe(
      NETWORK_ERROR_MESSAGE
    );
    expect(isDuplicateDomainError(new Error('boom'))).toBe(false);
  });

  test('400 and 422 ask the user to check the details', () => {
    expect(sanitizeOrgSignupError({ status: 400 })).toBe(
      'Please check the details you entered.'
    );
    expect(sanitizeOrgSignupError({ status: 422 })).toBe(
      'Please check the details you entered.'
    );
  });

  test('an unlisted status collapses to the generic message', () => {
    // Nothing from the raw error can leak through.
    expect(sanitizeOrgSignupError({ status: 500, message: 'SQL: SELECT *' })).toBe(
      'Something went wrong. Please try again.'
    );
  });

  test('reads a nested axios-style response status', () => {
    expect(sanitizeOrgSignupError({ response: { status: 409 } })).toBe(
      DUPLICATE_DOMAIN_MESSAGE
    );
  });
});

describe('sanitizeOrgLoginError - wrong-portal guard', () => {
  test('403 sends an individual to the member portal', () => {
    const failure = sanitizeOrgLoginError({ status: 403 });

    expect(failure.kind).toBe('wrong-portal');
    expect(failure.message).toBe(WRONG_PORTAL_MESSAGE);
    expect(WRONG_PORTAL_MESSAGE).toContain('member portal');
  });

  test('a credential failure stays identical for every other status', () => {
    // Anti-enumeration: no status may reveal which addresses are registered.
    for (const status of [400, 401, 404, 422, 500]) {
      const failure = sanitizeOrgLoginError({ status });
      expect(failure.message).toBe(GENERIC_ORG_LOGIN_ERROR);
      expect(failure.kind).toBe('invalid');
    }
  });

  test('lockout is disclosed, and distinguished from a bad password', () => {
    for (const status of [423, 429]) {
      const failure = sanitizeOrgLoginError({ status });
      expect(failure.message).toBe(ACCOUNT_LOCKED_MESSAGE);
      expect(failure.kind).toBe('locked');
    }
  });

  test('no status at all means the request never completed', () => {
    // Blaming the password here would send the user retyping it for nothing.
    const failure = sanitizeOrgLoginError(new Error('Failed to fetch'));

    expect(failure.kind).toBe('network');
    expect(failure.message).toBe(NETWORK_ERROR_MESSAGE);
    expect(failure.message).not.toBe(GENERIC_ORG_LOGIN_ERROR);
  });
});

/* ------------------------------------------------------------------ *
 * Fixtures
 * ------------------------------------------------------------------ */

function emptySignup(): OrgSignupValues {
  return {
    organisationName: '',
    organisationType: '',
    contactPersonName: '',
    designation: '',
    workEmail: '',
    mobile: '',
    website: '',
    password: '',
    confirmPassword: '',
    terms: false,
  };
}

describe('test mailbox domains (dev and staging builds only)', () => {
  const original = { ...process.env };
  afterEach(() => {
    for (const key of ['NEXT_PUBLIC_TEST_EMAIL_DOMAINS', 'NEXT_PUBLIC_APP_ENV'] as const) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  });

  it('refuses yopmail when nothing is configured, as in production builds', () => {
    delete process.env.NEXT_PUBLIC_TEST_EMAIL_DOMAINS;
    expect(isFreeMailDomain('tester@yopmail.com')).toBe(true);
    expect(validateWorkEmail('tester@yopmail.com')).toBe(WORK_EMAIL_MESSAGE);
  });

  it('lets a configured test domain through, and nothing else', () => {
    process.env.NEXT_PUBLIC_TEST_EMAIL_DOMAINS = ' YopMail.com , ';
    delete process.env.NEXT_PUBLIC_APP_ENV;

    expect(isFreeMailDomain('tester@yopmail.com')).toBe(false);
    expect(validateWorkEmail('tester@yopmail.com')).toBeUndefined();
    expect(isFreeMailDomain('tester@mailinator.com')).toBe(true);
    expect(isFreeMailDomain('tester@gmail.com')).toBe(true);
    expect(isFreeMailDomain('tester@evil.yopmail.com')).toBe(true);
  });

  it('is ignored when the build says production', () => {
    process.env.NEXT_PUBLIC_TEST_EMAIL_DOMAINS = 'yopmail.com';
    process.env.NEXT_PUBLIC_APP_ENV = 'production';
    expect(isFreeMailDomain('tester@yopmail.com')).toBe(true);
  });
});
