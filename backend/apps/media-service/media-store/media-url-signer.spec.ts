import { StreamableFile } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';

import { MediaUrlSigner, mediaUrlSecretFrom } from './media-url-signer';
import { NotificationsGateway } from '../../notification-service/notifications/notifications.gateway';
import { SignMediaUrlsInterceptor } from './sign-media-urls.interceptor';

const BASE = 'https://media.test';
const ID = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
const PLAIN = `${BASE}/profile-photos/3f/a8/${ID}/1/480.webp`;
const NOW = Date.UTC(2026, 10, 18, 10, 20, 0);

describe('expiring image links', () => {
  const signer = new MediaUrlSigner(BASE, Buffer.alloc(32, 7));
  const uriOf = (url: string) => url.slice(BASE.length);

  it('signs our image links and verifies them until they expire', () => {
    const signed = signer.sign(PLAIN, NOW);
    expect(signed).toMatch(new RegExp(`^${PLAIN.replace(/[.?]/g, '\\$&')}\\?e=\\d+&s=[A-Za-z0-9_-]+$`));
    expect(signer.verify(uriOf(signed), NOW)).toBe(true);
    expect(signer.verify(uriOf(signed), NOW + 59 * 60_000)).toBe(true);
    expect(signer.verify(uriOf(signed), NOW + 3 * 3600_000)).toBe(false);
  });

  it('gives the same link within the hour, so browsers can cache it', () => {
    expect(signer.sign(PLAIN, NOW)).toBe(signer.sign(PLAIN, NOW + 5 * 60_000));
  });

  it('refuses an unsigned link, a forged signature and a signature moved to another image', () => {
    const signed = signer.sign(PLAIN, NOW);
    expect(signer.verify(uriOf(PLAIN), NOW)).toBe(false);
    expect(signer.verify(uriOf(signed).replace(/s=.{4}/, 's=AAAA'), NOW)).toBe(false);
    const other = `/profile-photos/3f/a8/${ID}/1/160.webp?${signed.split('?')[1]}`;
    expect(signer.verify(other, NOW)).toBe(false);
    const otherKey = new MediaUrlSigner(BASE, Buffer.alloc(32, 8));
    expect(otherKey.verify(uriOf(signed), NOW)).toBe(false);
  });

  it('refuses a far-future expiry even with a matching shape', () => {
    expect(signer.verify(`/profile-photos/3f/a8/${ID}/1/480.webp?e=9999999999&s=x`, NOW)).toBe(false);
  });

  it('leaves everything else alone and strips signatures for storage', () => {
    expect(signer.sign('https://elsewhere.test/a.webp', NOW)).toBe('https://elsewhere.test/a.webp');
    expect(signer.sign('preset:ocean', NOW)).toBe('preset:ocean');
    expect(signer.canonical(signer.sign(PLAIN, NOW))).toBe(PLAIN);
    expect(signer.canonical('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
  });

  it('accepts the development route prefix', () => {
    expect(signer.verify(`/media${uriOf(signer.sign(PLAIN, NOW))}`, NOW)).toBe(true);
  });

  it('needs a real secret outside development', () => {
    expect(mediaUrlSecretFrom({ MEDIA_URL_SECRET: 'z'.repeat(40) }).toString()).toBe('z'.repeat(40));
    const a = mediaUrlSecretFrom({ APP_ENV: 'staging' });
    const b = mediaUrlSecretFrom({ APP_ENV: 'staging' });
    expect(a.equals(b)).toBe(false); // never a guessable fallback on staging/production
  });
});

describe('SignMediaUrlsInterceptor', () => {
  const signer = new MediaUrlSigner(BASE, Buffer.alloc(32, 7));
  const interceptor = new SignMediaUrlsInterceptor(signer);
  const run = (body: unknown) =>
    lastValueFrom(interceptor.intercept({} as never, { handle: () => of(body) }) as ReturnType<typeof of>);

  it('signs image links anywhere in a JSON response', async () => {
    const out = (await run({ items: [{ author: { avatarUrl: PLAIN } }], coverUrl: PLAIN, name: 'Asha' })) as {
      items: Array<{ author: { avatarUrl: string } }>;
      coverUrl: string;
      name: string;
    };
    expect(out.items[0].author.avatarUrl).toMatch(/\?e=\d+&s=/);
    expect(out.coverUrl).toMatch(/\?e=\d+&s=/);
    expect(out.name).toBe('Asha');
  });

  it('passes files, buffers and dates through untouched', async () => {
    const file = new StreamableFile(Buffer.from('x'));
    expect(await run(file)).toBe(file);
    const when = new Date();
    expect(((await run({ when })) as { when: Date }).when).toBe(when);
  });
});

describe('live notifications (socket)', () => {
  it('signs image links in every message the gateway sends', () => {
    const signer = new MediaUrlSigner(BASE, Buffer.alloc(32, 7));
    const sent: Array<{ room: string; event: string; payload: { actor: { avatarUrl: string } } }> = [];
    const room = (name: string) => ({ emit: (event: string, payload: never) => sent.push({ room: name, event, payload }) });
    const gateway = new NotificationsGateway({} as never, {} as never, {} as never, signer);
    gateway.server = { to: room, local: { to: room } } as never;

    gateway.emitToUser('u1', { actor: { avatarUrl: PLAIN } });
    gateway.emitLocalToUser('u1', 'notification:read', { actor: { avatarUrl: PLAIN } });

    expect(sent).toHaveLength(2);
    for (const message of sent) {
      expect(message.payload.actor.avatarUrl).toMatch(/\?e=\d+&s=[A-Za-z0-9_-]+$/);
      expect(signer.verify(message.payload.actor.avatarUrl.slice(BASE.length))).toBe(true);
    }
  });
});
