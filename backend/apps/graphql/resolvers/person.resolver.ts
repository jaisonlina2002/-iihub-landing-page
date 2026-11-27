import { Args, Context, Query, Resolver } from '@nestjs/graphql';

import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { AuthenticatedRequest, SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { PeopleService } from '../../profile-service/people/people.service';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import type { GraphqlLoaders } from '../loaders/graphql-loaders';
import { GraphqlRateLimitService } from '../safety/graphql-safety';
import { PersonProfileGql } from '../types/graphql.types';

@Resolver(() => PersonProfileGql)
export class PersonResolver {
  constructor(
    private readonly people: PeopleService,
    private readonly prisma: PrismaService,
    private readonly rateLimit: GraphqlRateLimitService,
  ) {}

  @Query(() => PersonProfileGql, { name: 'me' })
  async me(
    @CurrentSession() session: SessionPrincipal,
    @Context() ctx: { req?: AuthenticatedRequest; loaders?: GraphqlLoaders },
  ): Promise<PersonProfileGql> {
    await this.rateLimit.enforce('person', ctx?.req);
    const self = await this.prisma.user.findUnique({
      where: { id: session.userId },
      select: { username: true },
    });
    const profile = await this.people.profile(session.userId, self?.username ?? '');
    return this.mapProfile(profile, null);
  }

  @Query(() => PersonProfileGql, { name: 'person' })
  async person(
    @CurrentSession() session: SessionPrincipal,
    @Args('username') username: string,
    @Context() ctx: { req?: AuthenticatedRequest; loaders?: GraphqlLoaders },
  ): Promise<PersonProfileGql> {
    await this.rateLimit.enforce('person', ctx?.req);
    const profile = await this.people.profile(session.userId, username);
    const rel =
      profile.id !== session.userId && ctx?.loaders
        ? await ctx.loaders.relationshipStatus.load(profile.id)
        : profile.relationship;
    return this.mapProfile({ ...profile, relationship: rel }, null);
  }

  private mapProfile(profile: Record<string, unknown>, mutualCount: number | null): PersonProfileGql {
    return {
      id: String(profile.id),
      fullName: String(profile.fullName),
      username: String(profile.username),
      avatarUrl: (profile.avatarUrl as string | null) ?? null,
      headline: (profile.headline as string | null) ?? null,
      view: String(profile.view ?? 'card'),
      relationship: (profile.relationship as { state: string }) ?? { state: 'none' },
      mutualCount,
      coverUrl: (profile.coverUrl as string | null) ?? null,
      location: (profile.location as string | null) ?? null,
      bio: (profile.bio as string | null) ?? null,
      personas: Array.isArray(profile.personas) ? (profile.personas as string[]) : [],
      verified: Boolean(profile.verified),
      skills: Array.isArray(profile.skills) ? (profile.skills as string[]) : [],
      education: Array.isArray(profile.education) ? (profile.education as PersonProfileGql['education']) : [],
      experience: Array.isArray(profile.experience) ? (profile.experience as PersonProfileGql['experience']) : [],
    };
  }
}
