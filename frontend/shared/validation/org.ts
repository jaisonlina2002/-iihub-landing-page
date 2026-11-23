/**
 * Client-side validation for the organisation track (M2-4-12).
 *
 * Two screens use this module:
 *
 *   /org/signup  - nine fields plus the Terms tick, and the rule the whole
 *                  track turns on: an organisation cannot register with a
 *                  personal mailbox.
 *   /org/login   - the same "Email or Username" + password shape as the
 *                  member portal, but with a WRONG-PORTAL guard, because an
 *                  individual who lands here must be sent to /login rather
 *                  than told "invalid password".
 *
 * Everything here is pure - no React, no network, no side effects - so the
 * forms, Jest and the API layer share one set of rules, exactly as
 * `validation/signup.ts` and `validation/auth.ts` already do.
 *
 * The password, mobile and terms rules are re-exported from the two existing
 * modules rather than reimplemented, so an organisation password can never
 * be weaker than a member password by accident.
 */

import {
  MOBILE_LENGTH,
  PASSWORD_MIN_LENGTH,
  validateMobile,
  validatePassword,
  validateTerms,
} from '@shared/validation/signup';

/* ======================================================================= *
 * Constants
 * ======================================================================= */

/** Fields `/org/signup` collects. */
export interface OrgSignupValues {
  organisationName: string;
  organisationType: string;
  contactPersonName: string;
  designation: string;
  workEmail: string;
  mobile: string;
  website: string;
  password: string;
  confirmPassword: string;
  terms: boolean;
}

/** Fields that can hold an error on `/org/signup`. */
export type OrgSignupField = keyof OrgSignupValues;

/** Errors keyed by field. `{}` means "the form is valid". */
export type OrgSignupErrors = Partial<Record<OrgSignupField, string>>;

/** Fields `/org/login` collects. */
export interface OrgLoginValues {
  identifier: string;
  password: string;
}

/** Fields that can hold an error on `/org/login`. */
export type OrgLoginField = keyof OrgLoginValues;

/** Errors keyed by field. `{}` means "the form is valid". */
export type OrgLoginErrors = Partial<Record<OrgLoginField, string>>;

/**
 * Public mailboxes an organisation must not sign up with.
 *
 * The list is matched case-insensitively against the domain AND any
 * subdomain of it, so `mail.yahoo.com` is caught by `yahoo.com` while
 * `notyahoo.com` is not - matching on a suffix without the dot boundary
 * would block a legitimate company that merely spells similarly.
 *
 * It is a block-list rather than an allow-list on purpose: an allow-list
 * would have to name every company domain on earth, and the ones it missed
 * would be real organisations wrongly refused at the door.
 */
export const FREE_MAIL_DOMAINS: readonly string[] = [
  // Global
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.in',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'aol.com',
  'icloud.com',
  'me.com',
  'protonmail.com',
  'proton.me',
  'gmx.com',
  'gmx.de',
  'mail.com',
  'zoho.com',
  'yandex.com',
  'fastmail.com',
  'hushmail.com',
  'tutanota.com',
  'tuta.io',
  // India-facing free mail
  'rediffmail.com',
  'indiatimes.com',
  'sancharnet.in',
  // Throwaway / disposable - an organisation has no business on one
  'temp-mail.org',
  'tempmail.com',
  '10minutemail.com',
  'guerrillamail.com',
  'mailinator.com',
  'trashmail.com',
  'yopmail.com',
];

/** Organisation types offered by the `/org/signup` dropdown. */
export const ORGANISATION_TYPES = [
  'startup',
  'sme',
  'enterprise',
  'college',
  'research_institute',
  'government',
  'ngo',
  'other',
] as const;

export type OrganisationType = (typeof ORGANISATION_TYPES)[number];

/** The words a person actually sees in the dropdown. */
export const ORGANISATION_TYPE_LABELS: Record<OrganisationType, string> = {
  startup: 'Startup',
  sme: 'Small or medium business',
  enterprise: 'Large enterprise',
  college: 'College or university',
  research_institute: 'Research institute',
  government: 'Government or public sector',
  ngo: 'NGO or non-profit',
  other: 'Other',
};

/** Field lengths, so a paste bomb cannot bloat the registration request. */
export const ORG_NAME_MAX_LENGTH = 120;
export const ORG_PERSON_NAME_MAX_LENGTH = 80;
export const ORG_DESIGNATION_MAX_LENGTH = 80;

/** Used whenever we cannot (or must not) explain the real cause. */
export const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.';

/**
 * The inline error for a free-mail address.
 *
 * Name-checks Gmail, Yahoo and Outlook because those are the three a person
 * actually types by reflex, and says what is wanted instead rather than only
 * what was refused.
 */
export const WORK_EMAIL_MESSAGE =
  "Please use your organisation's work email address. Personal mailboxes such as Gmail, Yahoo and Outlook are not accepted.";

/**
 * Shown when the domain is already on another organisation's account.
 *
 * Deliberately does NOT confirm which organisation holds it or offer to
 * merge - the person reading it has not proved they control the domain yet,
 * and telling them who does would leak that to anyone typing an address.
 */
/** Which of the three sign-up uniqueness rules a 409 broke. */
export type OrgConflict = 'domain' | 'mobile' | 'email';

export const DUPLICATE_MOBILE_MESSAGE =
  'An account with this mobile number already exists. Use a different mobile number.';

export const DUPLICATE_EMAIL_MESSAGE =
  'An account with this email already exists. Sign in instead, or use a different work email.';

export const DUPLICATE_DOMAIN_MESSAGE =
  'That email domain is already registered to another organisation. If you believe this is your organisation, ask an existing administrator to invite you.';

/**
 * Guidance for an individual who tried to sign in on the organisation portal.
 *
 * This is the ONE message that names the other portal, because the user's
 * problem is not a bad password - it is the wrong door. Hiding that behind
 * "invalid credentials" is what makes people retry a password that was
 * never wrong.
 */
export const WRONG_PORTAL_MESSAGE =
  'That looks like a personal member account, not an organisation. Members sign in on the member portal.';

/** What `/org/login` shows when the credentials themselves are wrong. */
export const GENERIC_ORG_LOGIN_ERROR =
  'Invalid email or password.';

/** Shown for `423 Locked` / `429 Too Many Requests`. */
export const ACCOUNT_LOCKED_MESSAGE =
  'Too many failed attempts. Your account is locked for a few minutes. Please try again later.';

/** Shown when the request never reached our backend (network / CORS). */
export const NETWORK_ERROR_MESSAGE =
  'We could not reach the server. Check your connection and try again.';

/* ======================================================================= *
 * Email domain rules - the rule the whole track turns on
 * ======================================================================= */

/**
 * Everything after the LAST `@`, lower-cased, with a trailing dot and any
 * `www.` stripped so `User@www.GMAIL.COM ` and `user@gmail.com` are treated
 * as the same domain.
 *
 * Returns `''` when there is no `@`, which callers read as "not a domain
 * yet" rather than as "not free mail".
 */
export function extractEmailDomain(email: string): string {
  const at = email.lastIndexOf('@');
  if (at === -1) return '';

  return email
    .slice(at + 1)
    .trim()
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^www\./, '');
}

/**
 * True when the address belongs to a public mailbox.
 *
 * Subdomains of a listed domain count - `user@mail.googlemail.com` is still
 * a Google mailbox - but `notgmail.com` does not, because the comparison is
 * anchored on a dot boundary.
 */
export function isFreeMailDomain(email: string): boolean {
  const domain = extractEmailDomain(email);
  if (!domain) return false;
  if (isTestEmailDomain(domain)) return false;

  return FREE_MAIL_DOMAINS.some(
    (listed) => domain === listed || domain.endsWith(`.${listed}`)
  );
}

/**
 * Mailbox domains the form lets through for TESTING ONLY, for example
 * `yopmail.com`, so a tester can read the code in an open inbox.
 *
 * Set at build time (NEXT_PUBLIC_TEST_EMAIL_DOMAINS, comma separated) in the
 * dev and staging builds and left empty in production, which also ignores it
 * when NEXT_PUBLIC_APP_ENV=production. The API has the same setting and has
 * the final say; this only stops the form refusing an address the server
 * would accept. Exact domains only.
 */
export function testEmailDomains(): string[] {
  if (process.env.NEXT_PUBLIC_APP_ENV?.trim().toLowerCase() === 'production') {
    return [];
  }
  return (process.env.NEXT_PUBLIC_TEST_EMAIL_DOMAINS ?? '')
    .split(',')
    .map((domain) => domain.trim().toLowerCase())
    .filter(Boolean);
}

export function isTestEmailDomain(domain: string): boolean {
  return testEmailDomains().includes(domain.trim().toLowerCase());
}

/**
 * The work-email rule: a valid address that is not a public mailbox.
 *
 * The format check runs FIRST, so a malformed address is told it is
 * malformed rather than being accused of being a Gmail account it never
 * spelled out.
 */
export function validateWorkEmail(email: string): string | undefined {
  const trimmed = email.trim();

  if (!trimmed) return 'Official work email is required.';
  if (!EMAIL_PATTERN.test(trimmed)) return 'Enter a valid email address.';
  if (isFreeMailDomain(trimmed)) return WORK_EMAIL_MESSAGE;

  return undefined;
}

/**
 * Email pattern from the HTML5 / W3C "valid email" definition - RFC 5322
 * minus the corner cases that cannot be written in one line.
 *
 * Identical to the pattern in `validation/signup.ts` and `validation/auth.ts`
 * so the three screens cannot disagree about what an email address is.
 */
const EMAIL_PATTERN =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

/* ======================================================================= *
 * Per-field validators
 * ======================================================================= */

/** A registered organisation name: a letter, no digits-only slugs. */
export function validateOrganisationName(
  organisationName: string
): string | undefined {
  const value = organisationName.trim();

  if (!value) return 'Organisation name is required.';
  if (value.length < 2) return 'That name looks too short.';
  if (value.length > ORG_NAME_MAX_LENGTH) {
    return `An organisation name can be at most ${ORG_NAME_MAX_LENGTH} characters.`;
  }

  return undefined;
}

/**
 * The dropdown always submits a real option, so this only catches the
 * untouched initial state - which matters, because an empty `<select>` would
 * otherwise post an empty string and look like a valid "Other".
 */
export function validateOrganisationType(
  organisationType: string
): string | undefined {
  if (!organisationType) return 'Please choose an organisation type.';
  if (!(ORGANISATION_TYPES as readonly string[]).includes(organisationType)) {
    return 'Please choose one of the listed organisation types.';
  }

  return undefined;
}

/** The person we can call about the account. Same rules as a member name. */
export function validateContactPersonName(
  contactPersonName: string
): string | undefined {
  const value = contactPersonName.trim();

  if (!value) return 'Contact person name is required.';
  if (value.length < 2) return 'That name looks too short.';
  if (value.length > ORG_PERSON_NAME_MAX_LENGTH) {
    return `A name can be at most ${ORG_PERSON_NAME_MAX_LENGTH} characters.`;
  }
  if (!/[A-Za-z]/.test(value) && !/[^\x00-\x7F]/.test(value)) {
    return 'A name must contain at least one letter.';
  }

  return undefined;
}

/** Job title on the account - required, because it names the authority. */
export function validateDesignation(
  designation: string
): string | undefined {
  const value = designation.trim();

  if (!value) return 'Designation is required.';
  if (value.length < 2) return 'That designation looks too short.';
  if (value.length > ORG_DESIGNATION_MAX_LENGTH) {
    return `A designation can be at most ${ORG_DESIGNATION_MAX_LENGTH} characters.`;
  }

  return undefined;
}

/**
 * Website is OPTIONAL, but when present it has to be a URL we could
 * actually open.
 *
 * A bare `acme.co.in` is accepted and normalised to `https://acme.co.in` so
 * a person who leaves the scheme off is not refused for it - the field asks
 * for a website, not for knowledge of URL syntax.
 *
 * `javascript:` and `data:` are rejected outright: this value is rendered as
 * an anchor href later, and an attacker-supplied scheme there is a script
 * injection.
 */
export function validateWebsite(website: string): string | undefined {
  const value = website.trim();
  if (!value) return undefined;

  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)
    ? value
    : `https://${value}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return 'Enter a valid website address, such as acme.co.in.';
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'A website must start with http:// or https://.';
  }

  if (!parsed.hostname.includes('.')) {
    return 'Enter a valid website address, such as acme.co.in.';
  }

  return undefined;
}

/**
 * Adds `https://` when the person left the scheme off, so the value stored
 * and later rendered is always absolute.
 */
export function normaliseWebsite(website: string): string {
  const value = website.trim();
  if (!value) return '';

  return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value) ? value : `https://${value}`;
}

/** The confirmation box exists to catch a typo, so it only has to match. */
export function validateOrgConfirmPassword(
  password: string,
  confirmPassword: string
): string | undefined {
  if (!confirmPassword) return 'Please re-enter your password.';
  if (password !== confirmPassword) return 'Passwords do not match.';

  return undefined;
}

/* ======================================================================= *
 * Whole-form validators
 * ======================================================================= */

/** Validates every `/org/signup` field. `{}` means the form is valid. */
export function validateOrgSignup(values: OrgSignupValues): OrgSignupErrors {
  const errors: OrgSignupErrors = {};

  const organisationName = validateOrganisationName(values.organisationName);
  if (organisationName) errors.organisationName = organisationName;

  const organisationType = validateOrganisationType(values.organisationType);
  if (organisationType) errors.organisationType = organisationType;

  const contactPersonName = validateContactPersonName(
    values.contactPersonName
  );
  if (contactPersonName) errors.contactPersonName = contactPersonName;

  const designation = validateDesignation(values.designation);
  if (designation) errors.designation = designation;

  const workEmail = validateWorkEmail(values.workEmail);
  if (workEmail) errors.workEmail = workEmail;

  const mobile = validateMobile(values.mobile);
  if (mobile) errors.mobile = mobile;

  const website = validateWebsite(values.website);
  if (website) errors.website = website;

  const password = validatePassword(values.password);
  if (password) errors.password = password;

  const confirmPassword = validateOrgConfirmPassword(
    values.password,
    values.confirmPassword
  );
  if (confirmPassword) errors.confirmPassword = confirmPassword;

  const terms = validateTerms(values.terms);
  if (terms) errors.terms = terms;

  return errors;
}

/**
 * A username, as the sign-in field accepts one: 3-32 characters drawn from
 * letters, digits, dot, dash and underscore.
 *
 * Same rule as `validation/auth.ts`, so a person cannot sign in with a
 * username on one portal and be rejected for its shape on the other.
 */
const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,32}$/;

/**
 * Accepts EITHER an email address or a username - the single sign-in field
 * is labelled "Email or Username".
 *
 * Anything containing `@` is routed to `validateEmail`; everything else is
 * treated as a username. The split happens on `@` rather than on a full
 * match, because `not-an-email@` must not be accepted as a *username* just
 * because it fails the email rules.
 *
 * NOTE: this deliberately does NOT apply the free-mail block. Blocking a
 * Gmail address at SIGN IN would lock out organisations that registered
 * before this rule existed, and an organisation's admin may legitimately
 * sign in with whatever address the account actually holds. The block belongs
 * at registration only.
 */
export function validateOrgIdentifier(value: string): string | undefined {
  const trimmed = value.trim();

  if (!trimmed) return 'Enter your official email address or username.';
  if (trimmed.includes('@')) return validateEmail(trimmed);

  if (!USERNAME_PATTERN.test(trimmed)) {
    return 'A username is 3-32 characters: letters, numbers, dot, dash or underscore.';
  }

  return undefined;
}

/** Thin wrapper kept private so the two email paths cannot drift. */
function validateEmail(email: string): string | undefined {
  const value = email.trim();

  if (!value) return 'Email is required.';
  if (!EMAIL_PATTERN.test(value)) return 'Enter a valid email address.';

  return undefined;
}

/**
 * Sign-in only checks that the fields are present and shaped correctly -
 * the complexity rules exist for SETTING a password, not for typing an
 * existing one. Whether the pair is correct is the backend's decision.
 */
export function validateOrgLogin(values: OrgLoginValues): OrgLoginErrors {
  const errors: OrgLoginErrors = {};

  const identifier = validateOrgIdentifier(values.identifier);
  if (identifier) errors.identifier = identifier;

  if (!values.password) errors.password = 'Password is required.';

  return errors;
}

/** True when a validation result holds at least one error. */
export function hasOrgErrors(
  errors: OrgSignupErrors | OrgLoginErrors
): boolean {
  return Object.keys(errors).length > 0;
}

/* ======================================================================= *
 * Error sanitising
 * ======================================================================= */

/** Reads the status from a `Response`, an `ApiError` or an axios error. */
function readStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;

  const direct = (error as { status?: unknown }).status;
  if (typeof direct === 'number' && direct >= 400 && direct < 600) {
    return direct;
  }

  const nested = (error as { response?: { status?: unknown } }).response
    ?.status;
  if (typeof nested === 'number' && nested >= 400 && nested < 600) {
    return nested;
  }

  return undefined;
}

/**
 * `/org/login` failure, with the branch the form needs to know about.
 *
 * `kind` carries the decision the form cannot re-derive from the sentence:
 * `wrong-portal` must render a link to `/login`, and `locked` should not.
 */
export interface OrgLoginFailure {
  message: string;
  kind: 'wrong-portal' | 'locked' | 'invalid' | 'network' | 'generic';
}

/**
 * Maps an `/org/login` failure onto the sentence to show.
 *
 * Status mapping:
 *
 *   no status  -> the request never completed, so blaming the password would
 *                 send the user retyping it for nothing. Keeps the network
 *                 message.
 *   403        -> WRONG PORTAL. An individual member account was presented
 *                 on the organisation portal. The backend must be the one to
 *                 decide this - the form cannot know from the address alone -
 *                 so see docs/api/backend-changes.md §5 for the contract.
 *   423 / 429  -> lockout, which is safe and useful to disclose.
 *   anything   -> one identical credential failure, so the screen cannot
 *                 confirm which official addresses are registered.
 */
export function sanitizeOrgLoginError(error: unknown): OrgLoginFailure {
  const status = readStatus(error);

  if (status === undefined) {
    return { message: NETWORK_ERROR_MESSAGE, kind: 'network' };
  }
  if (status === 403) {
    return { message: WRONG_PORTAL_MESSAGE, kind: 'wrong-portal' };
  }
  if (status === 423 || status === 429) {
    return { message: ACCOUNT_LOCKED_MESSAGE, kind: 'locked' };
  }

  return { message: GENERIC_ORG_LOGIN_ERROR, kind: 'invalid' };
}

/**
 * `/org/signup` failure, with the two cases the spec calls out by name.
 *
 * Unlike sign-in there is no anti-enumeration rule to hide behind: the
 * domain-collision message is MEANT to be read, because the person needs to
 * know the domain is taken before they fill in nine more fields.
 */
export function sanitizeOrgSignupError(error: unknown): string {
  const status = readStatus(error);

  if (status === undefined) return NETWORK_ERROR_MESSAGE;
  // The domain is already on another organisation's account.
  // A uniqueness refusal. The API client has already sorted it into one of
  // three fixed reasons, so no server text reaches the screen; an unsorted
  // 409 is read as the domain one, as before.
  if (status === 409) {
    const conflict = (error as { conflict?: unknown }).conflict;
    if (conflict === 'mobile') return DUPLICATE_MOBILE_MESSAGE;
    if (conflict === 'email') return DUPLICATE_EMAIL_MESSAGE;
    return DUPLICATE_DOMAIN_MESSAGE;
  }
  if (status === 429) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (status === 400 || status === 422) {
    return 'Please check the details you entered.';
  }

  return GENERIC_ERROR_MESSAGE;
}

/** True when an `/org/signup` failure was a duplicate-domain refusal. */
export function isDuplicateDomainError(error: unknown): boolean {
  return readStatus(error) === 409;
}

/** Re-exported so a form does not need two imports for one field. */
export { MOBILE_LENGTH, PASSWORD_MIN_LENGTH, validateMobile, validatePassword };
