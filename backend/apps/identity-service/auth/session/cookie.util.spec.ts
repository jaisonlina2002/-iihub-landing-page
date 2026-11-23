import { clearCookie, parseCookies, serializeCookie } from './cookie.util';

describe('parseCookies', () => {
  it('parses multiple pairs and decodes values', () => {
    expect(parseCookies('a=1; i2hub_rt=abc%20def; z=9')).toEqual({
      a: '1',
      i2hub_rt: 'abc def',
      z: '9',
    });
  });

  it('handles a missing or empty header', () => {
    expect(parseCookies(undefined)).toEqual({});
    expect(parseCookies('')).toEqual({});
    expect(parseCookies(' ; ;; ')).toEqual({});
  });

  it('keeps values that are not URI-encoded', () => {
    expect(parseCookies('plain=value+with+signs')).toEqual({
      plain: 'value+with+signs',
    });
  });

  it('falls back to the raw value when decoding throws', () => {
    expect(parseCookies('bad=%E0%A4%A')).toEqual({ bad: '%E0%A4%A' });
  });
});

describe('serializeCookie', () => {
  it('marks the session cookie HttpOnly + SameSite=Lax on the default path', () => {
    const value = serializeCookie('i2hub_at', 'token');
    expect(value).toBe('i2hub_at=token; Path=/; HttpOnly; SameSite=Lax');
  });

  it('encodes the value and honours maxAge + custom path', () => {
    const value = serializeCookie('i2hub_rt', 'a b/c', {
      maxAgeSeconds: 600.9,
      path: '/api/auth',
    });
    expect(value).toContain('i2hub_rt=a%20b%2Fc;');
    expect(value).toContain('Path=/api/auth;');
    expect(value).toContain('Max-Age=600;');
  });

  it('never adds Secure outside production (Safari rejects it on http://localhost)', () => {
    expect(serializeCookie('x', 'y')).not.toContain('Secure');
  });
});

describe('clearCookie', () => {
  it('expires the cookie immediately', () => {
    expect(clearCookie('i2hub_at')).toBe(
      'i2hub_at=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax',
    );
  });
});
