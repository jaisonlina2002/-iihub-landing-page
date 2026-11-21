import { ConfigService } from '@nestjs/config';
import { JwtModuleOptions } from '@nestjs/jwt';

export const DEFAULT_JWT_EXPIRES_IN = '30m';

const UNIT_SECONDS = { s: 1, m: 60, h: 60 * 60, d: 24 * 60 * 60 } as const;

/** '30m' -> 1800. Only the plain forms (s, m, h, d) are accepted. */
export function parseDurationSeconds(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value.trim());
  const seconds = match
    ? Number(match[1]) * UNIT_SECONDS[match[2] as keyof typeof UNIT_SECONDS]
    : 0;
  if (seconds <= 0) {
    throw new Error(
      `JWT_EXPIRES_IN must be a positive duration such as 30m - got "${value}"`,
    );
  }
  return seconds;
}

/**
 * Access tokens are signed by this service with JWT_SECRET (HS256). The
 * secret must differ per environment, so there is deliberately no fallback:
 * the service refuses to boot without one.
 */
export function jwtOptionsFromConfig(config: ConfigService): JwtModuleOptions {
  const secret = config.get<string>('JWT_SECRET');
  if (!secret) {
    throw new Error(
      'JWT_SECRET is not set. Generate a long random value for this ' +
        'environment, e.g. node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"',
    );
  }

  const expiresIn = parseDurationSeconds(
    config.get<string>('JWT_EXPIRES_IN') || DEFAULT_JWT_EXPIRES_IN,
  );

  return {
    secret,
    signOptions: { algorithm: 'HS256', expiresIn },
    // Pinning the algorithm stops a token signed with anything else
    // (including alg "none") from being accepted.
    verifyOptions: { algorithms: ['HS256'] },
  };
}
