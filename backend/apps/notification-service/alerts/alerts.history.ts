import { decodeCursor, encodeCursor } from '../../../libs/common/keyset-cursor';
import { Prisma } from '../../../libs/database/generated/prisma/client';
import type { PrismaService } from '../../../libs/database/postgres/prisma.service';

interface Row {
  id: string;
  matched_at: Date;
  emailed_at: Date | null;
  notified: boolean;
  rule_id: string;
  alert_name: string;
  alert_email: boolean;
  post_id: string;
  title: string | null;
  body: string | null;
  post_type: string;
  published_at: Date | null;
  author_name: string;
  source: string | null;
}

/**
 * Posts that matched a person's alerts, newest first: all of them, or one alert's.
 * Email-only alerts appear here too, since they write no bell notification. A post
 * that has since been removed is not listed. Keyset-paged, no count.
 */
export async function alertHistory(
  prisma: PrismaService,
  userId: string,
  opts: { ruleId?: string; cursor?: string; limit?: number },
) {
  const take = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  const after = opts.cursor ? decodeCursor(opts.cursor) : null;
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT m.id, m.matched_at, m.emailed_at, m.notified, r.id AS rule_id, r.name AS alert_name, r.email AS alert_email,
           p.id AS post_id, p.title, left(p.body, 200) AS body, p.post_type, p.published_at,
           a.full_name AS author_name,
           CASE p.account_type
             WHEN 'organization' THEN (SELECT legal_name FROM organizations WHERE id = p.account_id)
             WHEN 'institution' THEN (SELECT name FROM institutions WHERE institution_id = p.account_id)
           END AS source
      FROM alert_matches m
      JOIN notification_rules r ON r.id = m.rule_id
      JOIN posts p ON p.id = m.post_id AND p.status = 'published' AND p.deleted_at IS NULL AND p.audience = 'public'
      JOIN users a ON a.user_id = p.author_id
     WHERE m.user_id = ${userId}::uuid
       ${opts.ruleId ? Prisma.sql`AND m.rule_id = ${opts.ruleId}::uuid` : Prisma.empty}
       ${after ? Prisma.sql`AND (m.matched_at, m.id) < (${after.at}, ${after.id}::uuid)` : Prisma.empty}
     ORDER BY m.matched_at DESC, m.id DESC
     LIMIT ${take + 1}`);
  const items = rows.slice(0, take);
  const last = items[items.length - 1];
  return {
    items: items.map((r) => ({
      id: r.id,
      matchedAt: r.matched_at,
      emailed: r.emailed_at !== null,
      inBell: r.notified,
      alert: { id: r.rule_id, name: r.alert_name, email: r.alert_email },
      post: {
        id: r.post_id,
        title: r.title,
        excerpt: r.body?.replace(/\s+/g, ' ').trim() || null,
        postType: r.post_type,
        publishedAt: r.published_at,
        by: r.source ?? r.author_name,
      },
    })),
    nextCursor: rows.length > take && last ? encodeCursor(last.matched_at, last.id) : null,
  };
}
