import { createHmac, timingSafeEqual } from 'node:crypto';

/** Escapes text for an HTML body. */
export const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// --- the unsubscribe link ------------------------------------------------------

/**
 * A link in every digest that switches the digest off with one click and no
 * sign-in. The token is the person's id signed with the server secret for this
 * one purpose, so it cannot be forged and unlocks nothing else.
 */
export function signUnsubscribeToken(userId: string, secret: string): string {
  const mac = createHmac('sha256', secret).update(`unsubscribe-digest:${userId}`).digest('base64url');
  return `${Buffer.from(userId).toString('base64url')}.${mac}`;
}

/** The person the token belongs to, or null when it was not signed by us. */
export function verifyUnsubscribeToken(token: string, secret: string): string | null {
  const [encoded, mac] = token.split('.');
  if (!encoded || !mac) return null;
  const userId = Buffer.from(encoded, 'base64url').toString();
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return null;
  const expected = createHmac('sha256', secret).update(`unsubscribe-digest:${userId}`).digest('base64url');
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b) ? userId : null;
}

// --- the emails -----------------------------------------------------------------

export interface DigestItem {
  /** The post's title. */
  title: string;
  /** The alert it matched, then a short description. */
  alertName: string;
  excerpt: string | null;
  url: string;
}

const shell = (heading: string, inner: string, footer: string) => `<!doctype html>
<html><body style="margin:0;background:#f1f4f9;font-family:Inter,Arial,sans-serif;color:#0b1c30">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
<div style="background:#1E1B4B;border-radius:12px 12px 0 0;padding:16px 24px;color:#fff;font-size:18px;font-weight:700">I2HUB</div>
<div style="background:#fff;border:1px solid #c3ceec;border-top:0;border-radius:0 0 12px 12px;padding:24px">
<h1 style="font-size:18px;margin:0 0 16px">${escapeHtml(heading)}</h1>
${inner}
</div>
<p style="font-size:12px;color:#565e74;margin:16px 8px 0">${footer}</p>
</div></body></html>`;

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
  const note = more ? `Showing your ${items.length} most recent of ${total} matches. See all of them on I2HUB.` : null;
  const rows = items
    .map(
      (item) =>
        `<p style="margin:0 0 14px"><a href="${escapeHtml(item.url)}" style="color:#3525cd;font-weight:600;text-decoration:none">${escapeHtml(item.title)}</a><br><span style="color:#565e74;font-size:12px">Alert: ${escapeHtml(item.alertName)}</span>${
          item.excerpt ? `<br><span style="color:#464555;font-size:14px">${escapeHtml(item.excerpt)}</span>` : ''
        }</p>`,
    )
    .join('\n');
  const html = shell(
    `Hi ${firstName}, here is your daily digest`,
    `${rows}${note ? `<p style="margin:16px 0 0;font-weight:600">${escapeHtml(note)}</p>` : ''}<p style="margin:20px 0 0"><a href="${escapeHtml(more ? historyUrl : appUrl)}" style="background:#3525cd;color:#fff;border-radius:999px;padding:10px 18px;text-decoration:none;font-weight:600;font-size:14px">${more ? 'See all matches' : 'Open I2HUB'}</a></p>`,
    `You get this because you switched on the daily email digest in Settings. <a href="${escapeHtml(unsubscribeUrl)}">Stop these emails</a> with one click, or change what you get in Settings. We never sell your data.`,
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

/** An immediate email for a decision the person must not miss. */
export function renderCriticalEmail(input: { firstName: string; title: string; body: string | null; url: string; footer?: string }) {
  const { firstName, title, body, url, footer } = input;
  const html = shell(
    title,
    `<p style="margin:0 0 12px">Hi ${escapeHtml(firstName)},</p>${body ? `<p style="margin:0 0 16px">${escapeHtml(body)}</p>` : ''}<p style="margin:0"><a href="${escapeHtml(url)}" style="background:#3525cd;color:#fff;border-radius:999px;padding:10px 18px;text-decoration:none;font-weight:600;font-size:14px">View on I2HUB</a></p>`,
    footer ?? 'This message is about your account and is sent whatever your notification settings are.',
  );
  const text = [`Hi ${firstName},`, '', title, ...(body ? ['', body] : []), '', `View on I2HUB: ${url}`].join('\n');
  return { subject: title, html, text };
}
