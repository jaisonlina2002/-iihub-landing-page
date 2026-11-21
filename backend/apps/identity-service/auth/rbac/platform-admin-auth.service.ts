import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { parseCookies } from '../session/cookie.util';
import type { AccessTokenPayload } from '../session/session.types';
import {
  AUTH_REQUIRED_MESSAGE,
  FORBIDDEN_MESSAGE,
  PLATFORM_ADMIN_ACCESS_COOKIE,
  PLATFORM_ADMIN_AUDIENCE,
} from './rbac.constants';
import type { PlatformAdminPrincipal } from './rbac.types';

interface PlatformAdminTokenPayload extends AccessTokenPayload {
  aud?: string;
}

/**
 * Platform admins are rows in platform_admins, not users, so they never hold
 * a user session token (M2-4-02, DO.3). Their access token is the same JWT
 * with aud=platform_admin, delivered in its own cookie (i2hub_pa) or the
 * Bearer header. Verification is strict in both directions: a user token
 * (no audience) presented here is a 403, and a missing or invalid platform
 * token is a 401 - a normal token never works on either side of the fence.
 */
@Injectable()
export class PlatformAdminAuthService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  /** Issues an access token for M2-5-03's sign-in. No Redis session. */
  issueAccessToken(adminId: string): Promise<string> {
    return this.jwt.signAsync({
      sub: adminId,
      sid: PLATFORM_ADMIN_AUDIENCE,
      aud: PLATFORM_ADMIN_AUDIENCE,
    });
  }

  async verify(request: Request): Promise<PlatformAdminPrincipal> {
    const [scheme, bearer] = (request.headers.authorization ?? '').split(' ');
    const bearerToken = scheme === 'Bearer' && bearer ? bearer : undefined;
    const cookieToken = parseCookies(request.headers.cookie)[
      PLATFORM_ADMIN_ACCESS_COOKIE
    ];
    const token = bearerToken ?? cookieToken;
    if (!token) throw new UnauthorizedException(AUTH_REQUIRED_MESSAGE);

    let payload: PlatformAdminTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<PlatformAdminTokenPayload>(token);
    } catch {
      throw new UnauthorizedException(AUTH_REQUIRED_MESSAGE);
    }

    if (payload.aud !== PLATFORM_ADMIN_AUDIENCE) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    if (typeof payload.sub !== 'string') {
      throw new UnauthorizedException(AUTH_REQUIRED_MESSAGE);
    }

    const admin = await this.prisma.platformAdmin.findUnique({
      where: { id: payload.sub },
      select: { status: true },
    });
    if (!admin) throw new UnauthorizedException(AUTH_REQUIRED_MESSAGE);
    if (admin.status !== 'active') {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }

    return { adminId: payload.sub };
  }
}
