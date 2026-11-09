import { createHmac } from 'node:crypto';

import { EMAIL_HTML, type EmailTemplateName } from './email-html.generated';
import {
  fillTemplate,
  renderCriticalEmail,
  renderDigestEmail,
  renderOtpEmail,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
  type CriticalKind,
} from './email-templates';
import { inlineImagesFor } from './inline-images';

const KNOWN_PICTURES = ['logo', 'check', 'cross', 'shield', 'rupee', 'bell', 'lock'];
const configWith = (map: Record<string, string | undefined>) => ({ get: (key: string) => map[key] }) as never;

describe('email HTML', () => {
  const names = Object.keys(EMAIL_HTML) as EmailTemplateName[];

  it('has the six emails', () => {
    expect([...names].sort()).toEqual(['daily-digest', 'otp-email', 'security-alert', 'verification-approved', 'verification-rejected', 'wallet-activity']);
  });

  it.each(names)('%s only uses known pictures, no script, and greets by first_name', (name) => {
    const html = EMAIL_HTML[name];
    expect(html).toContain('{{first_name}}');
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/src="https?:/); // pictures travel inside the email, not as links
    for (const [, cid] of html.matchAll(/src="cid:([a-z_]+)"/g)) expect(KNOWN_PICTURES).toContain(cid);
  });
});

describe('rendering', () => {
  it('fills and escapes every field', () => {
    const mail = renderCriticalEmail({ firstName: '<b>A</b>', title: '<script>x</script>', body: 'a & b', url: 'https://x.test/?a=1&b=2', kind: 'security-alert' });
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).not.toContain('<b>A</b>');
    expect(mail.html).toContain('a=1&amp;b=2');
    expect(mail.html).not.toContain('{{');
  });

  it.each<CriticalKind>(['verification-approved', 'verification-rejected', 'security-alert', 'wallet-activity'])('%s renders with no field left empty', (kind) => {
    const mail = renderCriticalEmail({ firstName: 'Asha', title: 'Title here', body: 'Body here', url: 'https://x.test/u', kind });
    expect(mail.html).not.toContain('{{');
    expect(mail.html).toContain('https://x.test/u');
    expect(mail.text).toContain('Hi Asha');
  });

  it('the sign-up email carries the code and the expiry', () => {
    const mail = renderOtpEmail({ firstName: 'Asha', code: '482915', expiryMinutes: 10 });
    expect(mail.subject).toBe('Your I2HUB verification code is 482915');
    expect(mail.html).toContain('482915');
    expect(mail.html).toContain('10 minutes');
    expect(mail.html).not.toContain('{{');
  });

  it('the digest lists posts as supplied, escaped', () => {
    const mail = renderDigestEmail({ firstName: 'Asha', items: [{ title: 'Jobs <i>', alertName: 'A', excerpt: 'x & y', url: 'https://x.test/p' }], total: 1, appUrl: 'https://x.test', historyUrl: 'https://x.test/h', unsubscribeUrl: 'https://x.test/u' });
    expect(mail.html).toContain('Jobs &lt;i&gt;');
    expect(mail.html).toContain('x &amp; y');
    expect(mail.html).not.toContain('{{');
  });

  it('a field the template needs but is not given is an error, not a blank', () => {
    expect(() => fillTemplate('otp-email', { first_name: 'A' })).toThrow('needs the field "code"');
  });
});

describe('unsubscribe token (E.1: expiry, replay, forgery)', () => {
  const secret = 'test-secret-xyz';
  const userId = '11111111-1111-4111-8111-111111111111';

  it('round-trips a fresh token', () => {
    const token = signUnsubscribeToken(userId, secret);
    expect(verifyUnsubscribeToken(token, secret)).toBe(userId);
  });

  it('is replay-safe: the same token verifies repeatedly (action is idempotent)', () => {
    const token = signUnsubscribeToken(userId, secret);
    expect(verifyUnsubscribeToken(token, secret)).toBe(userId);
    expect(verifyUnsubscribeToken(token, secret)).toBe(userId);
  });

  it('expires after 90 days', () => {
    const issued = new Date('2026-01-01T00:00:00Z');
    const token = signUnsubscribeToken(userId, secret, issued);
    expect(verifyUnsubscribeToken(token, secret, new Date('2026-03-31T00:00:00Z'))).toBe(userId); // 89 days
    expect(verifyUnsubscribeToken(token, secret, new Date('2026-04-01T00:00:00Z'))).toBe(userId); // exactly 90 days: last valid day
    expect(verifyUnsubscribeToken(token, secret, new Date('2026-04-02T00:00:00Z'))).toBeNull(); // 91 days: expired
    expect(verifyUnsubscribeToken(token, secret, new Date('2026-06-01T00:00:00Z'))).toBeNull();
  });

  it('rejects tampering and a different secret', () => {
    const token = signUnsubscribeToken(userId, secret);
    expect(verifyUnsubscribeToken(`${token.slice(0, -2)}ab`, secret)).toBeNull();
    expect(verifyUnsubscribeToken(token, 'other-secret')).toBeNull();
    expect(verifyUnsubscribeToken('garbage.token.here', secret)).toBeNull();
    expect(verifyUnsubscribeToken('', secret)).toBeNull();
  });

  it('still accepts a legacy 2-part token (links already sent, signature-checked)', () => {
    const mac = createHmac('sha256', secret).update(`unsubscribe-digest:${userId}`).digest('base64url');
    const legacy = `${Buffer.from(userId).toString('base64url')}.${mac}`;
    expect(verifyUnsubscribeToken(legacy, secret)).toBe(userId);
    expect(verifyUnsubscribeToken(legacy, 'other-secret')).toBeNull();
  });
});

describe('inline images', () => {
  const html = '<img src="cid:logo"><img src="cid:lock"><img src="cid:logo">';

  it('sends only the pictures the email uses, once each', () => {
    const { images, missing } = inlineImagesFor(html, configWith({ CPASS_INLINE_IMAGES: JSON.stringify({ logo: 'k1', lock: 'k2', bell: 'k3' }) }));
    expect(images).toEqual([{ cid: 'logo', file_cache_key: 'k1' }, { cid: 'lock', file_cache_key: 'k2' }]);
    expect(missing).toEqual([]);
  });

  it('reports pictures with no key, and survives a broken setting', () => {
    expect(inlineImagesFor(html, configWith({ CPASS_INLINE_IMAGES: JSON.stringify({ logo: 'k1' }) })).missing).toEqual(['lock']);
    expect(inlineImagesFor(html, configWith({ CPASS_INLINE_IMAGES: 'not json' })).images).toEqual([]);
    expect(inlineImagesFor(html, configWith({})).missing).toEqual(['logo', 'lock']);
  });
});
