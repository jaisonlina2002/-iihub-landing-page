import { jest } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';

import type { RbacService } from '../../../identity-service/auth/rbac/rbac.service';
import type { AccountContext } from '../../../identity-service/auth/rbac/rbac.types';
import type { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { POST_NOT_FOUND, PostAccessService } from './post-access.service';

describe('PostAccessService - who may manage a post', () => {
  const USER = '11111111-1111-4111-8111-111111111111';
  const OTHER = '22222222-2222-4222-8222-222222222222';
  const ORG = '33333333-3333-4333-8333-333333333333';
  const INSTITUTION = '44444444-4444-4444-8444-444444444444';
  const POST = '55555555-5555-4555-8555-555555555555';

  const findFirst = jest.fn<(args: unknown) => Promise<unknown>>();
  const orgMemberCount = jest.fn<(args: unknown) => Promise<number>>();
  const institutionMemberCount = jest.fn<(args: unknown) => Promise<number>>();
  const loadAccount = jest.fn<RbacService['loadAccount']>();

  const service = new PostAccessService(
    {
      post: { findFirst },
      orgMember: { count: orgMemberCount },
      institutionMember: { count: institutionMemberCount },
    } as unknown as PrismaService,
    { loadAccount } as unknown as RbacService,
  );

  const post = (accountType: string, accountId: string) => ({ id: POST, accountType, accountId });
  const account = (
    accountType: AccountContext['accountType'],
    accountState = 'active',
  ): AccountContext => ({ accountType, accountState });

  const allowed = () => expect(service.findManageablePost(USER, POST)).resolves.toBeDefined();
  const denied = async () => {
    const attempt = service.findManageablePost(USER, POST);
    await expect(attempt).rejects.toBeInstanceOf(NotFoundException);
    await expect(attempt).rejects.toThrow(POST_NOT_FOUND);
  };

  beforeEach(() => {
    jest.resetAllMocks();
    orgMemberCount.mockResolvedValue(0);
    institutionMemberCount.mockResolvedValue(0);
  });

  it('a missing or deleted post is "not found" without looking at the caller', async () => {
    findFirst.mockResolvedValue(null);
    await denied();
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: POST, deletedAt: null } }),
    );
    expect(loadAccount).not.toHaveBeenCalled();
  });

  it('a deleted user is denied even on their own post', async () => {
    findFirst.mockResolvedValue(post('individual', USER));
    loadAccount.mockResolvedValue(null);
    await denied();
  });

  describe('individual post', () => {
    it('allows the user whose account it is', async () => {
      findFirst.mockResolvedValue(post('individual', USER));
      loadAccount.mockResolvedValue(account('individual'));
      await allowed();
    });

    it('denies anyone else with the same 404 as a missing post', async () => {
      findFirst.mockResolvedValue(post('individual', OTHER));
      loadAccount.mockResolvedValue(account('individual'));
      await denied();
    });
  });

  describe('organisation post', () => {
    beforeEach(() => findFirst.mockResolvedValue(post('organization', ORG)));

    it('allows an active organisation account that is an active admin of THAT organisation', async () => {
      loadAccount.mockResolvedValue(account('organization'));
      orgMemberCount.mockResolvedValue(1);

      await allowed();

      expect(orgMemberCount).toHaveBeenCalledWith({
        where: {
          userId: USER,
          orgId: ORG,
          role: 'admin',
          status: 'active',
          org: { deletedAt: null },
        },
      });
    });

    it.each(['pending_verification', 'pending_approval', 'suspended'])(
      'denies an admin whose account is %s, without checking membership',
      async (state) => {
        loadAccount.mockResolvedValue(account('organization', state));
        orgMemberCount.mockResolvedValue(1);
        await denied();
        expect(orgMemberCount).not.toHaveBeenCalled();
      },
    );

    it('denies an individual account, even with a membership row', async () => {
      loadAccount.mockResolvedValue(account('individual'));
      orgMemberCount.mockResolvedValue(1);
      await denied();
    });

    it('denies when there is no active admin membership of this organisation', async () => {
      // Invited, removed, another organisation's admin, or the organisation
      // is deleted: the count query matches none of them.
      loadAccount.mockResolvedValue(account('organization'));
      await denied();
    });
  });

  describe('institution post', () => {
    beforeEach(() => findFirst.mockResolvedValue(post('institution', INSTITUTION)));

    it('allows an active institution account that is an active admin of THAT institution', async () => {
      loadAccount.mockResolvedValue(account('institution'));
      institutionMemberCount.mockResolvedValue(1);

      await allowed();

      expect(institutionMemberCount).toHaveBeenCalledWith({
        where: {
          userId: USER,
          institutionId: INSTITUTION,
          role: 'admin',
          status: 'active',
          institution: { deletedAt: null },
        },
      });
    });

    it('denies an institution admin whose account is not active', async () => {
      loadAccount.mockResolvedValue(account('institution', 'pending_approval'));
      institutionMemberCount.mockResolvedValue(1);
      await denied();
    });

    it('denies an organisation account on an institution post', async () => {
      loadAccount.mockResolvedValue(account('organization'));
      orgMemberCount.mockResolvedValue(1);
      institutionMemberCount.mockResolvedValue(1);
      await denied();
    });

    it('denies when there is no active admin membership of this institution', async () => {
      loadAccount.mockResolvedValue(account('institution'));
      await denied();
    });
  });

  it('denies an unknown account type', async () => {
    findFirst.mockResolvedValue(post('platform', USER));
    loadAccount.mockResolvedValue(account('individual'));
    await denied();
  });
});
