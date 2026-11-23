import { createHmac, timingSafeEqual } from 'node:crypto';

import { EMAIL_HTML, type EmailTemplateName } from './email-html.generated';

/** Escapes text for an HTML body. */
export const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// --- the unsubscribe link ------------------------------------------------------

/** Tokens expire after this long (days). Old links stop working; the person can switch off in Settings. */
export const UNSUBSCRIBE_TOKEN_MAX_AGE_DAYS = 90;

/**
 * A link in every digest that switches the digest off with one click and no
 * sign-in. The token is the person's id + issued day, signed with the server
 * secret for this one purpose (E.1: expiry, replay-safe/idempotent action).
 */
export function signUnsubscribeToken(userId: string, secret: string, now: Date = new Date()): string {
  const issued = Math.floor(now.getTime() / 86_400_000).toString(36);
  const mac = createHmac('sha256', secret).update(`unsubscribe-digest:${userId}:${issued}`).digest('base64url');
  return `${Buffer.from(userId).toString('base64url')}.${issued}.${mac}`;
}

/** The person the token belongs to, or null when unsigned/expired/invalid. Accepts the legacy 2-part form (no expiry) for links already sent. */
export function verifyUnsubscribeToken(token: string, secret: string, now: Date = new Date()): string | null {
  const parts = token.split('.');
  if (parts.length === 3) {
    const [encoded, issued, mac] = parts;
    const userId = Buffer.from(encoded ?? '', 'base64url').toString();
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return null;
    const day = parseInt(issued ?? '', 36);
    if (!Number.isFinite(day)) return null;
    const ageDays = Math.floor(now.getTime() / 86_400_000) - day;
    if (ageDays < 0 || ageDays > UNSUBSCRIBE_TOKEN_MAX_AGE_DAYS) return null;
    const expected = createHmac('sha256', secret).update(`unsubscribe-digest:${userId}:${issued}`).digest('base64url');
    const a = Buffer.from(mac ?? '');
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b) ? userId : null;
  }
  // Legacy 2-part token (pre-expiry). Still signature-checked; no expiry enforced.
  const [encoded, mac] = parts;
  if (!encoded || !mac) return null;
  const userId = Buffer.from(encoded, 'base64url').toString();
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return null;
  const expected = createHmac('sha256', secret).update(`unsubscribe-digest:${userId}`).digest('base64url');
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b) ? userId : null;
}

// --- the emails -----------------------------------------------------------------
//
// The HTML of every email lives in email-html.generated.ts (made by the email design script).
// Here we only fill in the {{fields}} and write the plain-text twin. Fields are HTML-escaped unless
// listed as `raw`, which only code we wrote may supply.

/** Fills the {{fields}} of one template. A field the template asks for but is not given is a bug, so it throws. */
export function fillTemplate(name: EmailTemplateName, vars: Record<string, string>, raw: readonly string[] = []): string {
  return EMAIL_HTML[name].replace(/{{([a-z_]+)}}/g, (_match, key: string) => {
    const value = vars[key];
    if (value === undefined) throw new Error(`Email template "${name}" needs the field "${key}"`);
    return raw.includes(key) ? value : escapeHtml(value);
  });
}

export interface DigestItem {
  /** The post's title. */
  title: string;
  /** The alert it matched, then a short description. */
  alertName: string;
  excerpt: string | null;
  url: string;
}

const FONT = "Inter,'Segoe UI',Helvetica,Arial,sans-serif";

/** One numbered row of the digest. Everything a person wrote is escaped here. */
const digestRow = (item: DigestItem, index: number) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>` +
  `<td width="30" valign="top" style="padding:13px 0;border-top:1px solid #EAEAE6;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="24" height="24" align="center" bgcolor="#FFF0E3" style="width:24px;height:24px;background:#FFF0E3;border-radius:12px;font-family:${FONT};font-size:12px;line-height:24px;font-weight:700;color:#C4570D;">${index}</td></tr></table></td>` +
  `<td style="padding:13px 0;border-top:1px solid #EAEAE6;font-family:${FONT};"><a href="${escapeHtml(item.url)}" style="color:#16181D;font-size:15px;line-height:21px;font-weight:700;text-decoration:none;">${escapeHtml(item.title)}</a>` +
  (item.excerpt ? `<br><span style="font-size:13px;line-height:19px;color:#8B8E98;">${escapeHtml(item.excerpt)}</span>` : '') +
  `<br><span style="display:inline-block;margin-top:5px;background:#E8F4EA;color:#138808;border-radius:4px;padding:2px 8px;font-size:11px;line-height:16px;font-weight:700;">${escapeHtml(item.alertName)}</span></td></tr></table>`;

/**
 * The daily digest: the posts that matched the alerts the person asked to get by email.
 * At most 10 are listed; `total` is how many are waiting, and the rest stay on I2HUB.
 */
export function renderDigestEmail(input: {
  firstName: string;
  items: DigestItem[];
  total: number;
  appUrl: string;
  historyUrl: string;
  unsubscribeUrl: string;
}) {
  const { firstName, items, total, appUrl, historyUrl, unsubscribeUrl } = input;
  const subject = total === 1 ? '1 new match for your I2HUB alerts' : `${total} new matches for your I2HUB alerts`;
  const more = total > items.length;
  const note = more ? `Showing your ${items.length} most recent of ${total} matches. See all of them on I2HUB.` : '';
  const html = fillTemplate(
    'daily-digest',
    {
      first_name: firstName,
      total: String(total),
      items_html: items.map((item, i) => digestRow(item, i + 1)).join('\n'),
      note,
      cta_label: more ? 'See all matches' : 'Open I2HUB',
      cta_url: more ? historyUrl : appUrl,
      unsubscribe_url: unsubscribeUrl,
    },
    ['items_html'],
  );
  const text = [
    `Hi ${firstName}, here is your daily digest`,
    '',
    ...items.map((item) => `- ${item.title}\n  Alert: ${item.alertName}${item.excerpt ? `\n  ${item.excerpt}` : ''}\n  ${item.url}`),
    '',
    ...(note ? [note, `See all: ${historyUrl}`, ''] : [`Open I2HUB: ${appUrl}`, '']),
    `Stop these emails: ${unsubscribeUrl}`,
  ].join('\n');
  return { subject, html, text };
}

/** The kinds of immediate email, each with its own look. */
export type CriticalKind = 'verification-approved' | 'verification-rejected' | 'security-alert' | 'wallet-activity';

/** An immediate email for a decision the person must not miss, or a wallet change they asked to hear about. */
export function renderCriticalEmail(input: { firstName: string; title: string; body: string | null; url: string; kind?: CriticalKind; at?: Date }) {
  const { firstName, title, body, url, kind = 'security-alert', at = new Date() } = input;
  if (kind === 'security-alert') {
    // Same layout as the new-login email: what happened, when, and the password reset.
    const time = formatUtcMoment(at);
    const html = fillTemplate(kind, { first_name: firstName, title, body: body ?? '', time, url });
    const text = [
      `Hi ${firstName},`,
      '',
      ...(body ? [body, ''] : []),
      `Time: ${time}`,
      '',
      "If this was you, there's nothing for you to do right now.",
      '',
      "If it wasn't you, change your password to a strong one you haven't used before:",
      url,
      '',
      'The I2HUB team',
    ].join('\n');
    return { subject: title, html, text };
  }
  const html = fillTemplate(kind, { first_name: firstName, title, body: body ?? '', reason: body ?? title, url });
  const text = [`Hi ${firstName},`, '', title, ...(body ? ['', body] : []), '', `Open I2HUB: ${url}`].join('\n');
  return { subject: title, html, text };
}

/**
 * What a new login needs in its email: where it came from, when, and from
 * what. The device is named by browser and OS family (never a version), the
 * location is the city of the SHORTENED network - the server never knows more
 * than that, and neither does the email.
 */
export interface NewLoginFacts {
  /** The device, named by browser and operating-system family. */
  device: string;
  /** The place, in words ("Madurai, Tamil Nadu, India"), or null when unknown. */
  location: string | null;
  /** When the sign-in happened. */
  at: Date;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A moment in words: "15 Nov 2026 05:19 PM UTC".
 *
 * UTC, always. The person reads it wherever they are, so one time zone has to
 * be named rather than guessed.
 */
export function formatUtcMoment(when: Date): string {
  const hours = when.getUTCHours();
  const twelve = hours % 12 === 0 ? 12 : hours % 12;
  const minutes = String(when.getUTCMinutes()).padStart(2, '0');
  return `${String(when.getUTCDate()).padStart(2, '0')} ${MONTHS[when.getUTCMonth()]} ${when.getUTCFullYear()} ${String(twelve).padStart(2, '0')}:${minutes} ${hours < 12 ? 'AM' : 'PM'} UTC`;
}

/** The place as the email shows it: the city, and that it is only approximate. */
export function formatNewLoginLocation(location: string | null): string {
  return location ? `${location} (Approximate location)` : 'Unknown location';
}

/**
 * The email for a sign-in from a device the person has not used before.
 *
 * It says where the sign-in came from and when, and gives one way out: the
 * password reset. It never asks for the password itself, and it is a security
 * notice, so it is always sent - it is not one of the switches a person can
 * turn off.
 */
export function renderNewLoginEmail(input: {
  firstName: string;
  facts: NewLoginFacts;
  resetUrl: string;
}) {
  const { firstName, facts, resetUrl } = input;
  const location = formatNewLoginLocation(facts.location);
  const time = formatUtcMoment(facts.at);
  const html = fillTemplate('new-login', {
    first_name: firstName,
    device: facts.device,
    location,
    time,
    reset_url: resetUrl,
  });
  const text = [
    `Hi ${firstName},`,
    '',
    'We noticed a new login to your I2HUB account. Here are the details:',
    '',
    `Location: ${location}`,
    `Time: ${time}`,
    `Device: ${facts.device}`,
    '',
    "If you logged in to your account recently, there's nothing for you to do right now.",
    '',
    "If you don't recognise this login, we recommend you change your password to a strong one you haven't used before by clicking here:",
    resetUrl,
    '',
    'Cheers,',
    'The I2HUB team',
  ].join('\n');
  return { subject: 'New login to your I2HUB account', html, text };
}

/** The sign-up verification code email. */
export function renderOtpEmail(input: { firstName: string; code: string; expiryMinutes: number }) {
  const { firstName, code, expiryMinutes } = input;
  const html = fillTemplate('otp-email', { first_name: firstName, code, expiry_minutes: String(expiryMinutes) });
  const text = [`Hi ${firstName},`, '', `Your I2HUB verification code is ${code}.`, `It works once and expires in ${expiryMinutes} minutes.`, '', 'Please keep it to yourself. No one from I2HUB will ever ask you for it.', "Didn't ask for this? Just ignore it."].join('\n');
  return { subject: `Your I2HUB verification code is ${code}`, html, text };
}
