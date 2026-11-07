import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type Redis from 'ioredis';

import { isAdult } from '../common/age';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { type AlertConditions, type PostFacts, cityOf, facetsOf, matches, wordsOf } from './alert-conditions';

/** Rules read from the database per round. */
export const PAGE = 1000;
/** One post can notify at most this many people. */
export const MAX_PER_POST = 5000;
/** One person gets at most this many alert notifications a day, however busy the feed. */
export const MAX_PER_USER_PER_DAY = 50;

/** The tags of a post as saved: a list, or a comma-separated string. */
function tagsOf(details: unknown): string[] {
  const raw = (details as { tags?: unknown } | null)?.tags;
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
  return list
    .filter((t): t is string => typeof t === 'string')
    .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
    .filter(Boolean)
    .slice(0, 30);
}

/**
 * Turns a newly published post into notifications for the people whose custom
 * alerts it matches.
 *
 * It never compares the post with every rule. The post's facts (its type, tags,
 * words, and the author's public school, organisation, city, personas and
 * skills) are looked up in the anchors table, which returns only the rules that
 * share one of them; those few are then checked in full. Work is paged and
 * capped per post and per person, and a failure is logged, never raised, so it
 * can never undo the publish.
 */
@Injectable()
export class AlertMatcherService {
  private readonly logger = new Logger(AlertMatcherService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  /** Fire and forget from the publish path. */
  onPublished(postId: string): void {
    void this.run(postId).catch((error: unknown) =>
      this.logger.warn(`alert.match.failed post=${postId} ${error instanceof Error ? error.message : 'unknown'}`),
    );
  }

  /** Returns how many notifications were written (for tests and logs). */
  async run(postId: string): Promise<number> {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, status: 'published', deletedAt: null },
      select: {
        id: true, authorId: true, postType: true, title: true, body: true, details: true, accountType: true, accountId: true,
        author: {
          select: {
            visibility: true, allowAlertMatching: true, dateOfBirth: true, location: true, skills: true, accountRole: true, institutionId: true,
            educations: { select: { institutionId: true } },
            employment: { select: { organizationId: true } },
          },
        },
      },
    });
    if (!post) return 0;

    const a = post.author;
    const schoolIds = new Set<string>();
    const orgIds = new Set<string>();
    if (a.institutionId) schoolIds.add(a.institutionId.toLowerCase());
    for (const e of a.educations) if (e.institutionId) schoolIds.add(e.institutionId.toLowerCase());
    for (const e of a.employment) if (e.organizationId) orgIds.add(e.organizationId.toLowerCase());
    // A post made as an organisation or an institution is by that page.
    if (post.accountType === 'organization') orgIds.add(post.accountId.toLowerCase());
    if (post.accountType === 'institution') schoolIds.add(post.accountId.toLowerCase());

    const facts: PostFacts = {
      postType: post.postType,
      tags: new Set(tagsOf(post.details)),
      words: wordsOf(post.title, (post.body ?? '').slice(0, 1000)),
      author: {
        // Who the author is can be matched only when the profile is public, the
        // author allows it, and they are known to be 18 or older (DPDP Act s.9:
        // a child's data is not profiled, and an unknown age counts as a child).
        public: a.visibility === 'public' && a.allowAlertMatching && isAdult(a.dateOfBirth),
        schoolIds,
        orgIds,
        city: cityOf(a.location),
        roles: new Set(a.accountRole.map((r) => r.toLowerCase())),
        skills: new Set(a.skills.map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 40)),
      },
    };

    const facets = facetsOf(facts);
    if (facets.length === 0) return 0;

    let written = 0;
    let after = '00000000-0000-0000-0000-000000000000';
    while (written < MAX_PER_POST) {
      const found = await this.prisma.notificationRuleAnchor.findMany({
        where: { ruleId: { gt: after }, OR: facets.map((f) => ({ facet: f.facet, value: f.value })) },
        select: { ruleId: true },
        distinct: ['ruleId'],
        orderBy: { ruleId: 'asc' },
        take: PAGE,
      });
      if (found.length === 0) break;
      after = found[found.length - 1]!.ruleId;

      const rules = await this.prisma.notificationRule.findMany({
        where: { id: { in: found.map((f) => f.ruleId) }, enabled: true, bell: true, userId: { not: post.authorId } },
        select: { id: true, userId: true, name: true, conditions: true },
      });
      for (const rule of rules) {
        if (written >= MAX_PER_POST) break;
        if (!matches(rule.conditions as unknown as AlertConditions, facts)) continue;
        if (!(await this.underDailyCap(rule.userId))) continue;
        try {
          const made = await this.notifications.write({
            userId: rule.userId,
            type: NotificationType.CUSTOM_MATCH,
            title: rule.name,
            body: post.title ?? undefined,
            actorId: post.authorId,
            entityType: 'post',
            entityId: post.id,
            // One notification per alert and post, however often this runs.
            eventId: this.notifications.eventIdFor('custom_match', rule.id, post.id),
          });
          if (made) written += 1;
        } catch (error) {
          this.logger.warn(`alert.write.failed rule=${rule.id} ${error instanceof Error ? error.message : 'unknown'}`);
        }
      }
      if (found.length < PAGE) break;
    }
    if (written >= MAX_PER_POST) this.logger.warn(`alert.match.capped post=${postId} cap=${MAX_PER_POST}`);
    return written;
  }

  private async underDailyCap(userId: string): Promise<boolean> {
    if (!this.redis) return true;
    try {
      const key = `alerts:day:${userId}:${new Date().toISOString().slice(0, 10)}`;
      const n = await this.redis.incr(key);
      if (n === 1) await this.redis.expire(key, 90_000);
      return n <= MAX_PER_USER_PER_DAY;
    } catch {
      return true; // the cap is a safety net; Redis being down must not drop alerts
    }
  }
}
