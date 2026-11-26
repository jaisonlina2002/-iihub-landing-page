import { domainToASCII } from 'node:url';

import { isTestEmailDomain } from '../auth/registration/org-registration.constants';

/** free = a public mailbox provider (gmail.com); disposable = a throw-away inbox. */
export type FreeDomainKind = 'free' | 'disposable';

/** The free and disposable domains, keyed by normalised domain. */
export type FreeDomainList = ReadonlyMap<string, FreeDomainKind>;

/**
 * A domain in the one form every comparison uses: trimmed, lower-case,
 * without a trailing dot or a leading "www.", and an internationalised name
 * converted to punycode ("bücher.de" -> "xn--bcher-kva.de"). '' when it is
 * not a usable domain.
 */
export function normaliseDomain(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/\.+$/, '').replace(/^www\./, '');
  if (!cleaned) return '';
  const ascii = domainToASCII(cleaned);
  return ascii && isDomainSyntax(ascii) ? ascii : '';
}

/** Everything after the last "@", normalised; '' for something that is not an email. */
export function emailDomainOf(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) return '';
  return normaliseDomain(email.slice(at + 1));
}

/** At least two labels, each 1-63 letters, digits or hyphens, not starting or ending with one. */
function isDomainSyntax(domain: string): boolean {
  if (domain.length > 253) return false;
  const labels = domain.split('.');
  return (
    labels.length >= 2 &&
    labels.every((l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l)) &&
    /[a-z]/.test(labels[labels.length - 1])
  );
}

/**
 * Whether the domain, or a parent of it on a label boundary, is on the list:
 * mail.gmail.com matches gmail.com; fakegmail.com does not.
 */
export function listedKind(domain: string, list: FreeDomainList): FreeDomainKind | null {
  const d = normaliseDomain(domain);
  if (!d) return null;
  const labels = d.split('.');
  for (let i = 0; i < labels.length - 1; i += 1) {
    const kind = list.get(labels.slice(i).join('.'));
    if (kind) return kind;
  }
  return null;
}

/**
 * A work domain earns the verified tick: a valid domain that is neither a free
 * mailbox provider nor a disposable inbox. Outside production a shared test
 * mailbox domain (TEST_EMAIL_DOMAINS, e.g. yopmail.com) counts as one, so the
 * tick can be tried on dev and staging; production ignores that setting.
 *
 * This is the one rule for the tick; nothing else decides it.
 */
export function isWorkDomain(
  domain: string,
  list: FreeDomainList,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const d = normaliseDomain(domain);
  if (!d) return false;
  if (isTestEmailDomain(d, env)) return true;
  return listedKind(d, list) === null;
}
