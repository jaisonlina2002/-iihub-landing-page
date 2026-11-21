import { describe, expect, it, jest } from '@jest/globals';
import {
  ExecutionContext,
  ForbiddenException,
  Get,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { Public } from '../session/session.decorators';
import { PlatformAdminAuthService } from './platform-admin-auth.service';
import {
  AUTH_REQUIRED_MESSAGE,
  FORBIDDEN_MESSAGE,
  PLATFORM_ADMIN_AUDIENCE,
} from './rbac.constants';
import {
  InstitutionAdmin,
  OrgAdmin,
  PlatformAdmin,
  RequireAccountTypes,
} from './rbac.decorators';
import { RbacGuard } from './rbac.guard';
import { RbacService } from './rbac.service';
import type { AccountContext, AuthorizedRequest } from './rbac.types';

class ProbeController {
  @Public()
  @Get('public')
  publicRoute(): void {}

  @Get('session')
  sessionRoute(): void {}

  @OrgAdmin()
  @Get('org')
  orgRoute(): void {}

  @InstitutionAdmin()
  @Get('inst')
  instRoute(): void {}

  @RequireAccountTypes('organization', 'institution')
  @Get('types')
  typesRoute(): void {}

  @Public()
  @PlatformAdmin()
  @Get('platform')
  platformRoute(): void {}
}

const INDIVIDUAL: AccountContext = {
  accountType: 'individual',
  accountState: 'active',
};
const ORG_ACTIVE: AccountContext = {
  accountType: 'organization',
  accountState: 'active',
};
const ORG_PENDING: AccountContext = {
  accountType: 'organization',
  accountState: 'pending_approval',
};
const INST_ACTIVE: AccountContext = {
  accountType: 'institution',
  accountState: 'active',
};

const SPEC_SECRET = 'rbac-matrix-spec-secret';

function makeGuard(account: AccountContext | null) {
  const mocks = {
    loadAccount: jest.fn(
      async (_userId: string): Promise<AccountContext | null> => account,
    ),
    findActiveOrgAdmin: jest.fn(
      async (_userId: string): Promise<{ orgId: string } | null> => ({
        orgId: 'org-a',
      }),
    ),
    findActiveInstitutionAdmin: jest.fn(
      async (_userId: string): Promise<{ institutionId: string } | null> => ({
        institutionId: 'inst-a',
      }),
    ),
    platformFindUnique: jest.fn(
      async (_where: { id: string }): Promise<{ status: string } | null> => ({
        status: 'active',
      }),
    ),
  };
  const rbac = {
    loadAccount: mocks.loadAccount,
    findActiveOrgAdmin: mocks.findActiveOrgAdmin,
    findActiveInstitutionAdmin: mocks.findActiveInstitutionAdmin,
  } as unknown as RbacService;
  const prisma = {
    platformAdmin: { findUnique: mocks.platformFindUnique },
  } as unknown as PrismaService;
  const jwt = new JwtService({
    secret: SPEC_SECRET,
    signOptions: { algorithm: 'HS256', expiresIn: '30m' },
    verifyOptions: { algorithms: ['HS256'] },
  });
  const platformAuth = new PlatformAdminAuthService(jwt, prisma);
  return {
    guard: new RbacGuard(new Reflector(), rbac, platformAuth),
    mocks,
    jwt,
    platformAuth,
  };
}

function exec(method: string, request: AuthorizedRequest): ExecutionContext {
  const handler = (
    ProbeController.prototype as unknown as Record<string, () => void>
  )[method];
  return {
    getHandler: () => handler,
    getClass: () => ProbeController,
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
      getNext: () => undefined,
    }),
  } as unknown as ExecutionContext;
}

/** Runs the guard and reports the HTTP status the caller would see. */
async function status(
  guard: RbacGuard,
  method: string,
  request: AuthorizedRequest,
): Promise<number> {
  try {
    return (await guard.canActivate(exec(method, request))) ? 200 : 403;
  } catch (error) {
    const http = error as { getStatus?: () => number };
    return typeof http.getStatus === 'function' ? http.getStatus() : 500;
  }
}

/** Runs the guard expecting a rejection, and returns its JSON body. */
async function rejectionBody(
  guard: RbacGuard,
  method: string,
  request: AuthorizedRequest,
): Promise<unknown> {
  try {
    await guard.canActivate(exec(method, request));
  } catch (error) {
    return (error as ForbiddenException).getResponse();
  }
  throw new Error(`expected ${method} to be rejected`);
}

const signedIn = (userId: string, extra: Partial<AuthorizedRequest> = {}) =>
  ({ auth: { userId, sessionId: 'sid-1' }, ...extra }) as AuthorizedRequest;

const withHeaders = (headers: Record<string, string>) =>
  ({ headers }) as unknown as AuthorizedRequest;

describe('RbacGuard (M2-4-02 permission matrix)', () => {
  describe('account_type decides, personas never do (DO.1)', () => {
    it('401 when the signed-in account no longer exists', async () => {
      const { guard } = makeGuard(null);
      expect(await status(guard, 'orgRoute', signedIn('u-1'))).toBe(401);
      expect(
        await rejectionBody(guard, 'orgRoute', signedIn('u-1')),
      ).toEqual({
        message: AUTH_REQUIRED_MESSAGE,
        error: 'Unauthorized',
        statusCode: 401,
      });
    });

    it('401 when a protected route is reached with no session at all', async () => {
      const { guard } = makeGuard(ORG_ACTIVE);
      expect(await status(guard, 'orgRoute', {} as AuthorizedRequest)).toBe(401);
    });

    it('an individual can never reach organisation routes, membership or not', async () => {
      const { guard, mocks } = makeGuard(INDIVIDUAL);
      mocks.findActiveOrgAdmin.mockResolvedValue({ orgId: 'org-a' });
      expect(await status(guard, 'orgRoute', signedIn('u-1'))).toBe(403);
      expect(
        await rejectionBody(guard, 'orgRoute', signedIn('u-1')),
      ).toEqual({
        message: FORBIDDEN_MESSAGE,
        error: 'Forbidden',
        statusCode: 403,
      });
    });

    it('an individual fails @RequireAccountTypes for organisation routes', async () => {
      const { guard } = makeGuard(INDIVIDUAL);
      expect(await status(guard, 'typesRoute', signedIn('u-1'))).toBe(403);
    });

    it('an org account passes @RequireAccountTypes without being an admin', async () => {
      const { guard, mocks } = makeGuard(ORG_ACTIVE);
      mocks.findActiveOrgAdmin.mockResolvedValue(null);
      expect(await status(guard, 'typesRoute', signedIn('u-1'))).toBe(200);
    });

    it('a plain session route allows every account type with no extra query', async () => {
      const { guard, mocks } = makeGuard(INDIVIDUAL);
      expect(await status(guard, 'sessionRoute', signedIn('u-1'))).toBe(200);
      expect(mocks.loadAccount).not.toHaveBeenCalled();
    });

    it('a public route runs without a session', async () => {
      const { guard } = makeGuard(null);
      expect(
        await status(guard, 'publicRoute', {} as AuthorizedRequest),
      ).toBe(200);
    });
  });

  describe('organisation scope comes from the session, never the request (DO.2)', () => {
    it('an org admin gets their own organisation on request.rbac', async () => {
      const { guard } = makeGuard(ORG_ACTIVE);
      const request = signedIn('org-admin-a');
      expect(await status(guard, 'orgRoute', request)).toBe(200);
      expect(request.rbac).toMatchObject({
        accountType: 'organization',
        orgId: 'org-a',
      });
    });

    it('organisation A cannot touch organisation B: body orgId B is a 403', async () => {
      const { guard } = makeGuard(ORG_ACTIVE);
      const request = signedIn('org-admin-a', { body: { orgId: 'org-b' } });
      expect(await status(guard, 'orgRoute', request)).toBe(403);
      expect(
        await rejectionBody(
          guard,
          'orgRoute',
          signedIn('org-admin-a', { body: { orgId: 'org-b' } }),
        ),
      ).toEqual({
        message: FORBIDDEN_MESSAGE,
        error: 'Forbidden',
        statusCode: 403,
      });
    });

    it('the guard allows the request when body orgId matches the session scope', async () => {
      const { guard } = makeGuard(ORG_ACTIVE);
      expect(
        await status(
          guard,
          'orgRoute',
          signedIn('org-admin-a', { body: { orgId: 'org-a' } }),
        ),
      ).toBe(200);
    });

    it('a mismatched orgId in query or params is refused too', async () => {
      const { guard } = makeGuard(ORG_ACTIVE);
      expect(
        await status(
          guard,
          'orgRoute',
          signedIn('org-admin-a', {
            query: { organizationId: 'org-b' },
            params: { orgId: 'org-b' },
          }),
        ),
      ).toBe(403);
    });
  });

  describe('one admin per side, no crossing (DO.2)', () => {
    it('an institution admin cannot reach organisation routes', async () => {
      const { guard } = makeGuard(INST_ACTIVE);
      expect(await status(guard, 'orgRoute', signedIn('inst-admin'))).toBe(403);
    });

    it('an organisation admin cannot reach institution routes', async () => {
      const { guard } = makeGuard(ORG_ACTIVE);
      expect(await status(guard, 'instRoute', signedIn('org-admin'))).toBe(403);
    });

    it('an org account without an active admin membership is a 403', async () => {
      const { guard, mocks } = makeGuard(ORG_ACTIVE);
      mocks.findActiveOrgAdmin.mockResolvedValue(null);
      expect(await status(guard, 'orgRoute', signedIn('u-1'))).toBe(403);
    });

    it('TC_AUTH_004: organisation actions are 403 while pending_approval', async () => {
      const { guard } = makeGuard(ORG_PENDING);
      expect(await status(guard, 'orgRoute', signedIn('org-admin'))).toBe(403);
    });

    it('once approved the org admin has full access - no restricted tier (DO.2)', async () => {
      const { guard } = makeGuard(ORG_ACTIVE);
      expect(await status(guard, 'orgRoute', signedIn('org-admin'))).toBe(200);
      expect(await status(guard, 'typesRoute', signedIn('org-admin'))).toBe(200);
    });
  });

  describe('platform admin routes have their own audience (DO.3)', () => {
    it('200 with a platform_admin-audience token', async () => {
      const { guard, platformAuth } = makeGuard(null);
      const token = await platformAuth.issueAccessToken('admin-1');
      expect(
        await status(
          guard,
          'platformRoute',
          withHeaders({ authorization: `Bearer ${token}` }),
        ),
      ).toBe(200);
    });

    it('401 when no platform credential is presented', async () => {
      const { guard } = makeGuard(null);
      expect(await status(guard, 'platformRoute', withHeaders({}))).toBe(401);
      expect(
        await rejectionBody(guard, 'platformRoute', withHeaders({})),
      ).toEqual({
        message: AUTH_REQUIRED_MESSAGE,
        error: 'Unauthorized',
        statusCode: 401,
      });
    });

    it('a normal user token never works on a platform route', async () => {
      const { guard, jwt } = makeGuard(null);
      const userToken = await jwt.signAsync({ sub: 'user-1', sid: 'sid-1' });
      expect(
        await status(
          guard,
          'platformRoute',
          withHeaders({ authorization: `Bearer ${userToken}` }),
        ),
      ).toBe(403);
      expect(
        await rejectionBody(
          guard,
          'platformRoute',
          withHeaders({ authorization: `Bearer ${userToken}` }),
        ),
      ).toEqual({
        message: FORBIDDEN_MESSAGE,
        error: 'Forbidden',
        statusCode: 403,
      });
    });

    it('a token with a wrong audience is a 403, not a silent pass', async () => {
      const { guard, jwt } = makeGuard(null);
      const token = await jwt.signAsync({
        sub: 'admin-1',
        sid: 'sid-1',
        aud: 'something-else',
      });
      expect(
        await status(
          guard,
          'platformRoute',
          withHeaders({ authorization: `Bearer ${token}` }),
        ),
      ).toBe(403);
    });

    it('a valid platform token with no platform_admins row is a 401', async () => {
      const { guard, mocks, platformAuth } = makeGuard(null);
      mocks.platformFindUnique.mockResolvedValue(null);
      const token = await platformAuth.issueAccessToken('ghost');
      expect(
        await status(
          guard,
          'platformRoute',
          withHeaders({ authorization: `Bearer ${token}` }),
        ),
      ).toBe(401);
    });

    it('a suspended platform admin is a 403', async () => {
      const { guard, mocks, platformAuth } = makeGuard(null);
      mocks.platformFindUnique.mockResolvedValue({ status: 'suspended' });
      const token = await platformAuth.issueAccessToken('admin-1');
      expect(
        await status(
          guard,
          'platformRoute',
          withHeaders({ authorization: `Bearer ${token}` }),
        ),
      ).toBe(403);
    });

    it('the i2hub_pa cookie carries the same accepted audience', async () => {
      const { guard, platformAuth } = makeGuard(null);
      const token = await platformAuth.issueAccessToken('admin-1');
      expect(
        await status(
          guard,
          'platformRoute',
          withHeaders({ cookie: `i2hub_pa=${encodeURIComponent(token)}` }),
        ),
      ).toBe(200);
    });

    it('a platform token signed with another secret is a 401', async () => {
      const { guard } = makeGuard(null);
      const forger = new JwtService({ secret: 'not-the-secret' });
      const token = await forger.signAsync({
        sub: 'admin-1',
        aud: PLATFORM_ADMIN_AUDIENCE,
      });
      expect(
        await status(
          guard,
          'platformRoute',
          withHeaders({ authorization: `Bearer ${token}` }),
        ),
      ).toBe(401);
    });
  });

  describe('exception shape (DO.4)', () => {
    it('raises ForbiddenException for 403s and UnauthorizedException for 401s', async () => {
      const { guard } = makeGuard(INDIVIDUAL);
      await expect(
        guard.canActivate(exec('orgRoute', signedIn('u-1'))),
      ).rejects.toBeInstanceOf(ForbiddenException);
      const noSession = makeGuard(ORG_ACTIVE);
      await expect(
        noSession.guard.canActivate(
          exec('orgRoute', {} as AuthorizedRequest),
        ),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('the whole 403 body is the one fixed message - no internal detail', async () => {
      const { guard } = makeGuard(ORG_PENDING);
      expect(
        await rejectionBody(guard, 'orgRoute', signedIn('org-admin')),
      ).toEqual({
        message: FORBIDDEN_MESSAGE,
        error: 'Forbidden',
        statusCode: 403,
      });
    });
  });
});
