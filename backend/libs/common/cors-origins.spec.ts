import { afterEach, describe, expect, it } from '@jest/globals';

import { allowedOrigins, assertProductionCorsOrigins, isOriginAllowed } from './cors-origins';

describe('CORS / socket origin allowlist', () => {
  const saved = process.env.CORS_ORIGINS;
  const savedEnv = process.env.NODE_ENV;
  afterEach(() => {
    if (saved === undefined) delete process.env.CORS_ORIGINS;
    else process.env.CORS_ORIGINS = saved;
    if (savedEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = savedEnv;
  });

  it('allows every origin when no list is configured (local development)', () => {
    delete process.env.CORS_ORIGINS;
    expect(allowedOrigins()).toBeNull();
    expect(isOriginAllowed('https://anything.example')).toBe(true);
  });

  it('allows only the configured frontend when a list is set (staging)', () => {
    process.env.CORS_ORIGINS = 'https://staging.i2hub.in';
    expect(isOriginAllowed('https://staging.i2hub.in')).toBe(true);
    expect(isOriginAllowed('https://evil.example')).toBe(false);
    expect(isOriginAllowed('https://staging.i2hub.in.evil.example')).toBe(false);
    expect(isOriginAllowed('http://staging.i2hub.in')).toBe(false);
    expect(isOriginAllowed('https://i2hub.in')).toBe(false);
    expect(isOriginAllowed('null')).toBe(false);
  });

  it('lets a client with no Origin header through (non-browser; it still needs a session)', () => {
    process.env.CORS_ORIGINS = 'https://staging.i2hub.in';
    expect(isOriginAllowed(undefined)).toBe(true);
  });

  it('reads a comma-separated list and ignores blanks', () => {
    process.env.CORS_ORIGINS = ' https://a.example , ,https://b.example ';
    expect(allowedOrigins()).toEqual(['https://a.example', 'https://b.example']);
    expect(isOriginAllowed('https://b.example')).toBe(true);
  });

  it('throws in production when CORS_ORIGINS is missing', () => {
    delete process.env.CORS_ORIGINS;
    process.env.NODE_ENV = 'production';
    expect(() => assertProductionCorsOrigins()).toThrow('CORS_ORIGINS must be configured in production.');
    process.env.CORS_ORIGINS = 'https://staging.i2hub.in';
    expect(() => assertProductionCorsOrigins()).not.toThrow();
  });
});
