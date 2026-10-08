import { readFileSync } from 'node:fs';
import path from 'node:path';

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

import {
  DEFAULT_JWT_EXPIRES_IN,
  jwtOptionsFromConfig,
  parseDurationSeconds,
} from './jwt.config';

const configWith = (values: Record<string, string | undefined>) =>
  ({ get: (key: string) => values[key] }) as unknown as ConfigService;

// Specs run with cwd = services/identity-access.
const repoRoot = path.resolve(process.cwd(), '..', '..');

describe('JWT configuration', () => {
  describe('JWT_EXPIRES_IN is 30m', () => {
    it('defaults to 30m', () => {
      expect(DEFAULT_JWT_EXPIRES_IN).toBe('30m');
      const options = jwtOptionsFromConfig(configWith({ JWT_SECRET: 's' }));
      expect(options.signOptions?.expiresIn).toBe(1800);
    });

    it('treats an empty JWT_EXPIRES_IN as unset', () => {
      const options = jwtOptionsFromConfig(
        configWith({ JWT_SECRET: 's', JWT_EXPIRES_IN: '' }),
      );
      expect(options.signOptions?.expiresIn).toBe(1800);
    });

    it('issues tokens that live exactly 30 minutes', () => {
      const jwt = new JwtService(
        jwtOptionsFromConfig(
          configWith({ JWT_SECRET: 's', JWT_EXPIRES_IN: '30m' }),
        ),
      );
      const { iat, exp } = jwt.decode(jwt.sign({ sub: 'u', sid: 's' }));
      expect(exp - iat).toBe(30 * 60);
    });

    it('.env.example documents 30m, not the old 15m', () => {
      const example = readFileSync(path.join(repoRoot, '.env.example'), 'utf8');
      expect(example).toMatch(/^JWT_EXPIRES_IN=30m\s*$/m);
      expect(example).not.toMatch(/JWT_EXPIRES_IN=15m/);
    });

    it('docker-compose passes JWT_SECRET and JWT_EXPIRES_IN=30m to identity-access', () => {
      const compose = readFileSync(
        path.join(repoRoot, 'docker-compose.yml'),
        'utf8',
      );
      const start = compose.indexOf('\n  identity-access:');
      const end = compose.indexOf('\n  web:', start);
      const block = compose.slice(start, end);

      expect(start).toBeGreaterThan(-1);
      expect(block).toMatch(/^\s+JWT_SECRET: \$\{JWT_SECRET:\?/m);
      expect(block).toMatch(/^\s+JWT_EXPIRES_IN: \$\{JWT_EXPIRES_IN:-30m\}/m);
    });
  });

  it('refuses to start without JWT_SECRET', () => {
    expect(() => jwtOptionsFromConfig(configWith({}))).toThrow(/JWT_SECRET/);
    expect(() => jwtOptionsFromConfig(configWith({ JWT_SECRET: '' }))).toThrow(
      /JWT_SECRET/,
    );
  });

  it('pins HS256 for both signing and verification', () => {
    const options = jwtOptionsFromConfig(configWith({ JWT_SECRET: 's' }));
    expect(options.signOptions?.algorithm).toBe('HS256');
    expect(options.verifyOptions?.algorithms).toEqual(['HS256']);
  });

  it.each([
    ['45s', 45],
    ['30m', 1800],
    ['2h', 7200],
    ['7d', 604800],
  ])('parses %s as %i seconds', (value, seconds) => {
    expect(parseDurationSeconds(value)).toBe(seconds);
  });

  it.each(['15', '30 minutes', 'abc', '0m', '-5m'])('rejects %s', (value) => {
    expect(() => parseDurationSeconds(value)).toThrow(/JWT_EXPIRES_IN/);
  });
});
