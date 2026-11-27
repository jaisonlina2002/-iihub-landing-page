import DataLoader from 'dataloader';

import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { RelationshipsService } from '../../relationship-service/relationships/relationships.service';

export interface LoadedUserSummary {
  id: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
  verified: boolean;
}

export interface GraphqlLoaders {
  userById: DataLoader<string, LoadedUserSummary | null>;
  relationshipStatus: DataLoader<string, { state: string }>;
  ndaState: DataLoader<string, string>;
}

/**
 * Creates per-request DataLoaders so GraphQL field resolution never triggers N+1
 * queries for users, viewer-to-author relationships, or NDA agreement states.
 */
export function createGraphqlLoaders(
  prisma: PrismaService,
  relationships: RelationshipsService,
  viewerId: string | null,
): GraphqlLoaders {
  const userById = new DataLoader<string, LoadedUserSummary | null>(async (ids) => {
    const unique = [...new Set(ids)];
    const rows = await prisma.user.findMany({
      where: { id: { in: unique }, deletedAt: null },
      select: { id: true, fullName: true, username: true, avatarUrl: true, verificationBadge: true },
    });
    const byId = new Map(
      rows.map((u) => [
        u.id,
        {
          id: u.id,
          fullName: u.fullName,
          username: u.username,
          avatarUrl: u.avatarUrl,
          verified: u.verificationBadge,
        },
      ]),
    );
    return ids.map((id) => byId.get(id) ?? null);
  });

  const relationshipStatus = new DataLoader<string, { state: string }>(async (targetIds) => {
    if (!viewerId) return targetIds.map(() => ({ state: 'none' }));
    const statuses = await relationships.statuses(viewerId, [...targetIds]);
    return targetIds.map((id) => statuses[id] ?? { state: 'none' });
  });

  const ndaState = new DataLoader<string, string>(async (postIds) => {
    if (!viewerId) return postIds.map(() => 'none');
    const rows = await prisma.ndaAgreement.findMany({
      where: { requesterId: viewerId, postId: { in: [...new Set(postIds)] } },
      select: { postId: true, status: true },
    });
    const byPost = new Map(rows.map((r) => [r.postId, r.status]));
    return postIds.map((id) => byPost.get(id) ?? 'none');
  });

  return { userById, relationshipStatus, ndaState };
}
