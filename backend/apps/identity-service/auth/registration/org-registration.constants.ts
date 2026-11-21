/**
 * M2-4-06: organisation sign-up. Rules that belong to the organisation track
 * only; the shared pieces (password rule, bcrypt cost, terms version) stay in
 * registration.constants.ts.
 */

/**
 * Public and throw-away mailboxes an organisation cannot register with. An
 * organisation is proved by an address on its own domain (one domain, one
 * organisation), so a shared mailbox proves nothing. Kept in step with
 * FREE_MAIL_DOMAINS in frontend/src/shared/validation/org.ts - the server is the
 * authority, the web list only gives an early inline error.
 *
 * Matched on a dot boundary: mail.yahoo.com is caught by yahoo.com,
 * notyahoo.com is not.
 */
export const FREE_MAIL_DOMAINS: readonly string[] = [
  // Global
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.in',
  'yahoo.in',
  'ymail.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'aol.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'protonmail.com',
  'proton.me',
  'pm.me',
  'gmx.com',
  'gmx.de',
  'mail.com',
  'zoho.com',
  'zohomail.in',
  'yandex.com',
  'fastmail.com',
  'hushmail.com',
  'tutanota.com',
  'tuta.io',
  // India-facing free mail
  'rediffmail.com',
  'indiatimes.com',
  'sancharnet.in',
  // Throw-away / disposable
  'temp-mail.org',
  'tempmail.com',
  '10minutemail.com',
  'guerrillamail.com',
  'mailinator.com',
  'trashmail.com',
  'yopmail.com',
  'sharklasers.com',
  'getnada.com',
  'maildrop.cc',
  'dispostable.com',
  'throwawaymail.com',
];

/**
 * The eight organisation categories (M2-4-06). The form value IS the stored
 * value: organizations.org_type takes these verbatim, so there is no mapping
 * layer. `company` exists only in the database CHECK as the legacy value of
 * rows created before this list and is not offered on new sign-ups.
 *
 * Colleges, universities and research institutes use the SAME sign-up door
 * (the form offers them as types) but are stored as institutions, with their
 * own table and fields (M2-5-02): INSTITUTION_FORM_TYPES below.
 */
export const ORGANISATION_FORM_TYPES = [
  'startup',
  'sme',
  'enterprise',
  'government',
  'ngo',
  'incubator',
  'industry_body',
  'other',
] as const;

export type OrganisationFormType = (typeof ORGANISATION_FORM_TYPES)[number];

export const INSTITUTION_FORM_TYPES = ['college', 'research_institute'] as const;

export type InstitutionFormType = (typeof INSTITUTION_FORM_TYPES)[number];

export function isInstitutionFormType(value: string): value is InstitutionFormType {
  return (INSTITUTION_FORM_TYPES as readonly string[]).includes(value);
}

/** organizations.status values (CHECK in the 20261011150000 migration). */
export const ORG_STATUS = {
  PENDING_APPROVAL: 'pending_approval',
  APPROVED: 'approved',
} as const;

export const ORG_MESSAGES = {
  WORK_EMAIL:
    "Please use your organisation's work email address. Personal mailboxes such as Gmail, Yahoo and Outlook are not accepted.",
  DUPLICATE_DOMAIN: 'That email domain is already registered to another organisation',
  WRONG_PORTAL:
    'That looks like a personal member account, not an organisation. Members sign in on the member portal.',
} as const;

/** Everything after the last "@", lower-cased, without a trailing dot or "www.". */
export function emailDomain(email: string): string {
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
 * Mailbox domains that are let through the work-email rule for TESTING ONLY,
 * for example `yopmail.com` so a tester can read the verification code in a
 * public inbox.
 *
 * Off by default: the list comes from TEST_EMAIL_DOMAINS (comma separated),
 * which only the dev and staging environments set. It is also ignored
 * outright when APP_ENV is "production", so a copied setting can never open
 * the door there. Exact domains only, no sub-domains.
 */
export function testEmailDomains(env: NodeJS.ProcessEnv = process.env): string[] {
  if ((env.APP_ENV ?? '').trim().toLowerCase() === 'production') return [];
  return (env.TEST_EMAIL_DOMAINS ?? '')
    .split(',')
    .map((domain) => domain.trim().toLowerCase())
    .filter(Boolean);
}

export function isTestEmailDomain(
  domain: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return testEmailDomains(env).includes(domain.trim().toLowerCase());
}

export function isFreeMailDomain(
  domain: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const d = domain.trim().toLowerCase();
  if (!d) return false;
  if (isTestEmailDomain(d, env)) return false;
  return FREE_MAIL_DOMAINS.some((listed) => d === listed || d.endsWith(`.${listed}`));
}

/**
 * The domain an organisation is registered under. For a real work address it
 * is the address's own domain. A test mailbox domain is shared by every
 * tester, so each mailbox gets its own ("acme@yopmail.com" becomes
 * "acme.yopmail.com"); otherwise the second test organisation would be
 * refused as a duplicate.
 */
export function organisationDomain(
  email: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const domain = emailDomain(email);
  if (!isTestEmailDomain(domain, env)) return domain;

  const local = email
    .slice(0, email.lastIndexOf('@'))
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return local ? `${local}.${domain}` : domain;
}

/** "Asha Rao" -> { firstName: 'Asha', lastName: 'Rao' }; one word -> no last name. */
export function splitContactName(name: string): {
  firstName: string;
  lastName: string | null;
} {
  const [first, ...rest] = name.trim().split(/\s+/);
  const lastName = rest.join(' ');
  return { firstName: first.slice(0, 75), lastName: lastName ? lastName.slice(0, 75) : null };
}
