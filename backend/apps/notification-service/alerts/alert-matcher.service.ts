import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type Redis from 'ioredis';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { type AlertConditions, type PostFacts, cityOf, facetsOf, matches, wordsOf } from './alert-conditions';
import { resolvePlaceWithCoords } from './places';

/** Rules read from the database per round. */
export const PAGE = 1000;
/** One post can match at most this many alerts (configurable per B.1). */
export const MAX_PER_POST = 5000;
export function alertCeiling(): number {
  const n = Number(process.env.ALERT_MAX_PER_POST);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : MAX_PER_POST;
}
/** One person gets at most this many matches a day, however busy the feed. */
export const MAX_PER_USER_PER_DAY = 50;
/** A post is tried this many times before its job is given up. */
export const MAX_JOB_ATTEMPTS = 5;
/** How long a worker holds a job; if it dies, another retries after this. */
export const JOB_LEASE_MINUTES = 5;
export const JOB_BATCH = 20;
/** Matches are kept this long, like notifications. */
export const MATCH_RETENTION_DAYS = 60;
/** The short description on a card. */
export const EXCERPT_CHARS = 140;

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

/** Where the post itself says it is: its location, or the venue of an event. */
export function postLocationText(details: unknown): string | null {
  const d = (details ?? {}) as Record<string, unknown>;
  for (const key of ['location', 'venue', 'city']) {
    const v = d[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
}

const excerptOf = (text: string | null | undefined) => {
  const flat = (text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > EXCERPT_CHARS ? `${flat.slice(0, EXCERPT_CHARS - 1)}…` : flat;
};

/**
 * Turns a newly published post into matches (and, for alerts that use the bell,
 * notifications) for the people whose custom alerts it fits.
 *
 * - Publishing adds a row to alert_match_jobs in its own transaction; a worker
 *   claims it (SKIP LOCKED), so a restart cannot lose a post and several
 *   workers never match the same post twice.
 * - The post is never compared with every alert. Its facts (type, tags, words,
 *   place, and the author's public school, organisation, city, personas and
 *   skills) are looked up in the anchors table, which returns only the alerts
 *   that share one of them; those few are then checked in full.
 * - Every match is recorded in alert_matches (unique per alert and post). A bell
 *   alert also writes a notification through NotificationsService.write; an
 *   email-only alert does not, and waits for the daily digest.
 * - Only alerts created before the post was published can match it.
 * - Work is paged and capped per post and per person.
 */
@Injectable()
export class AlertMatcherService {
  private readonly logger = new Logger(AlertMatcherService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  /** Fast path after a publish commits: try this post's job now. The worker is the safety net. */
  onPublished(postId: string): void {
    void this.processOne(postId).catch((error: unknown) =>
      this.logger.warn(`alert.match.failed post=${postId} ${error instanceof Error ? error.message : 'unknown'}`),
    );
  }

  /** Claims and runs due jobs. Returns how many posts were processed. */
  async drain(limit = JOB_BATCH): Promise<number> {
    const claimed = await this.prisma.$queryRaw<{ post_id: string; attempts: number }[]>(Prisma.sql`
      UPDATE alert_match_jobs
         SET attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => ${JOB_LEASE_MINUTES})
       WHERE post_id IN (
         SELECT post_id FROM alert_match_jobs
          WHERE status = 'pending' AND next_attempt_at <= now()
          ORDER BY next_attempt_at LIMIT ${limit}
          FOR UPDATE SKIP LOCKED)
      RETURNING post_id, attempts`);
    for (const job of claimed) await this.finish(job.post_id, job.attempts);
    return claimed.length;
  }

  /** Deletes finished jobs after a week, and matches after 60 days (like notifications), in small batches. */
  async purge(now: Date = new Date()): Promise<number> {
    const { count } = await this.prisma.alertMatchJob.deleteMany({
      where: { status: { in: ['done', 'failed'] }, createdAt: { lt: new Date(now.getTime() - 7 * 86_400_000) } },
    });
    const cutoff = new Date(now.getTime() - MATCH_RETENTION_DAYS * 86_400_000);
    let removed = count;
    for (;;) {
      const deleted = await this.prisma.$executeRaw`
        DELETE FROM alert_matches WHERE id IN (
          SELECT id FROM alert_matches WHERE matched_at < ${cutoff} ORDER BY matched_at LIMIT 5000)`;
      removed += deleted;
      if (deleted < 5000) return removed;
    }
  }

  private async processOne(postId: string): Promise<void> {
    const claimed = await this.prisma.$queryRaw<{ post_id: string; attempts: number }[]>(Prisma.sql`
      UPDATE alert_match_jobs
         SET attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => ${JOB_LEASE_MINUTES})
       WHERE post_id = ${postId}::uuid AND status = 'pending' AND next_attempt_at <= now()
      RETURNING post_id, attempts`);
    for (const job of claimed) await this.finish(job.post_id, job.attempts);
  }

  private async finish(postId: string, attempts: number): Promise<void> {
    try {
      await this.run(postId);
      await this.prisma.alertMatchJob.update({ where: { postId }, data: { status: 'done' } });
    } catch (error) {
      this.logger.warn(`alert.match.failed post=${postId} attempt=${attempts} ${error instanceof Error ? error.message : 'unknown'}`);
      if (attempts >= MAX_JOB_ATTEMPTS) await this.prisma.alertMatchJob.update({ where: { postId }, data: { status: 'failed' } });
    }
  }

  /** Matches one post. Safe to run again: it returns how many NEW matches it recorded. */
  async run(postId: string): Promise<number> {
    // Custom alerts reach anyone on the platform, so an institution-only post
    // never matches: its own people hear about it through "Notify my students".
    const post = await this.prisma.post.findFirst({
      where: { id: postId, status: 'published', deletedAt: null, audience: 'public' },
      select: {
        id: true, authorId: true, postType: true, title: true, body: true, details: true, accountType: true, accountId: true, publishedAt: true,
        author: {
          select: {
            fullName: true, visibility: true, allowAlertMatching: true, location: true, skills: true, accountRole: true, institutionId: true,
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

    // Who the author is can be matched only when the profile is public and the author allows it.
    const authorPublic = a.visibility === 'public' && a.allowAlertMatching;

    // Where the post is: what it says itself; only if it says nothing, the author's public city.
    let place = resolvePlaceWithCoords(postLocationText(post.details));
    if (!place.city && !place.state && authorPublic) place = resolvePlaceWithCoords(a.location);

    const facts: PostFacts = {
      postType: post.postType,
      tags: new Set(tagsOf(post.details)),
      words: wordsOf(post.title, (post.body ?? '').slice(0, 1000), postLocationText(post.details)),
      place,
      byPage: post.accountType === 'organization',
      author: {
        public: authorPublic,
        schoolIds,
        orgIds,
        city: cityOf(a.location),
        roles: new Set(a.accountRole.map((r) => r.toLowerCase())),
        skills: new Set(a.skills.map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 40)),
      },
    };

    const facets = facetsOf(facts);
    if (facets.length === 0) return 0;

    // The name shown as "by": the page's name for a page post, else the person's.
    let source = a.fullName;
    if (post.accountType === 'organization') {
      source = (await this.prisma.organization.findUnique({ where: { id: post.accountId }, select: { legalName: true } }))?.legalName ?? source;
    } else if (post.accountType === 'institution') {
      source = (await this.prisma.institution.findUnique({ where: { institutionId: post.accountId }, select: { name: true } }))?.name ?? source;
    }
    const publishedAt = post.publishedAt ?? new Date();

    const ceiling = alertCeiling();
    let recorded = 0;
    let after = '00000000-0000-0000-0000-000000000000';
    while (recorded < ceiling) {
      const found = await this.nextRuleIds(facets, after);
      if (found.length === 0) break;
      after = found[found.length - 1]!.ruleId;

      const rules = await this.prisma.notificationRule.findMany({
        where: {
          id: { in: found.map((f) => f.ruleId) },
          enabled: true,
          deletedAt: null,
          userId: { not: post.authorId },
          createdAt: { lte: publishedAt }, // a new alert never reaches back to older posts
        },
        select: { id: true, userId: true, name: true, conditions: true },
      });
      // Every match is a notification, unless the person has turned the whole bell off (it is still listed on the Alerts page).
      const bellOn = await this.notifications.bellOn([...new Set(rules.map((r) => r.userId))]);

      // Who among these follows the page that made the post (one query for the whole round).
      const wantsFollow = rules.filter((r) => (r.conditions as unknown as AlertConditions).following).map((r) => r.userId);
      const followers = new Set<string>(
        wantsFollow.length && post.accountType === 'organization'
          ? (await this.prisma.orgFollow.findMany({ where: { orgId: post.accountId, userId: { in: wantsFollow } }, select: { userId: true } })).map((f) => f.userId)
          : [],
      );

      for (const rule of rules) {
        if (recorded >= ceiling) break;
        if (!matches(rule.conditions as unknown as AlertConditions, facts, { follows: followers.has(rule.userId) })) continue;
        try {
          let match = await this.prisma.alertMatch.findUnique({ where: { ruleId_postId: { ruleId: rule.id, postId: post.id } } });
          if (!match) {
            if (!(await this.underDailyCap(rule.userId))) continue;
            try {
              match = await this.prisma.alertMatch.create({ data: { ruleId: rule.id, userId: rule.userId, postId: post.id } });
              recorded += 1;
            } catch (error) {
              if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
              match = await this.prisma.alertMatch.findUnique({ where: { ruleId_postId: { ruleId: rule.id, postId: post.id } } });
            }
          }
          // A bell alert also notifies, exactly once. The match is claimed first in one
          // atomic step (notified false -> true), so when two workers run the same post
          // at once only the one that wins the claim writes. If the write then fails the
          // claim is released, so the job's retry can still deliver it. (The notification's
          // fixed event id and its unique index remain the last line of defence.)
          const inBell = bellOn.get(rule.userId) !== false;
          if (match && !match.notified && inBell) {
            const { count: claimed } = await this.prisma.alertMatch.updateMany({
              where: { id: match.id, notified: false },
              data: { notified: true },
            });
            if (claimed === 0) continue; // another worker has it
            try {
              await this.notifications.write({
                userId: rule.userId,
                type: NotificationType.CUSTOM_MATCH,
                title: post.title ?? 'New post',
                body: excerptOf(post.body) || undefined,
                actorId: post.authorId,
                entityType: 'post',
                entityId: post.id,
                eventId: this.notifications.eventIdFor('custom_match', rule.id, post.id),
                data: { alertName: rule.name, ruleId: rule.id, source, publishedAt: publishedAt.toISOString() },
              });
            } catch (error) {
              await this.prisma.alertMatch.updateMany({ where: { id: match.id }, data: { notified: false } });
              throw error;
            }
          }
          // With the bell off, the match stays recorded (and listed on the Alerts page) with notified = false.
        } catch (error) {
          this.logger.warn(`alert.write.failed rule=${rule.id} ${error instanceof Error ? error.message : 'unknown'}`);
        }
      }
      if (found.length < PAGE) break;
    }
    if (recorded >= ceiling) this.logger.warn(`alert.match.capped post=${postId} cap=${ceiling} recorded=${recorded}`);
    return recorded;
  }

  /**
   * The next PAGE rule ids (ascending, after `after`) that share any facet with the post.
   *
   * Each facet reads at most PAGE ids from the primary key (facet, value, rule_id), already
   * in order; the union of those is cut to PAGE. That is exactly the first PAGE ids across
   * all facets (an id in the true first PAGE has fewer than PAGE ids before it in its own
   * facet), and it costs at most facets x PAGE index entries however many rules there are.
   * Prisma's `distinct` would instead load every matching anchor and sort in memory:
   * measured 17.9 s for one page at 1M rules (docs/engineering-baseline.md, 8.6).
   */
  private async nextRuleIds(facets: { facet: string; value: string }[], after: string): Promise<{ ruleId: string }[]> {
    const unique = [...new Map(facets.map((f) => [`${f.facet}\u0000${f.value}`, f])).values()];
    const rows = await this.prisma.$queryRaw<{ rule_id: string }[]>(Prisma.sql`
      SELECT rule_id FROM (
        ${Prisma.join(
          unique.map(
            (f) => Prisma.sql`(SELECT rule_id FROM notification_rule_anchors
                                WHERE facet = ${f.facet} AND value = ${f.value} AND rule_id > ${after}::uuid
                                ORDER BY rule_id LIMIT ${PAGE})`,
          ),
          ' UNION ',
        )}
      ) candidates
      ORDER BY rule_id
      LIMIT ${PAGE}`);
    return rows.map((r) => ({ ruleId: r.rule_id }));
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
