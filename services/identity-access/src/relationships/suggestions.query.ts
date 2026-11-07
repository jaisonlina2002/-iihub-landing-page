import { Prisma } from '../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

/** Why a person is suggested; shown next to them. */
export type SuggestionReason = 'school' | 'org' | 'mutual' | 'city';

/** One suggested person, before their name and photo are looked up. */
export interface SuggestionCandidate {
  id: string;
  score: number;
  reasons: SuggestionReason[];
}

/**
 * Ranking from the Sprint 6 baseline: a shared institution (300), a shared
 * organisation (200), a mutual connection (50) and the same city (20), added up.
 * (The baseline also lists a shared department, 100; the profile has no
 * department yet, so it is left out until it does.)
 */
export const SCORES = { school: 300, org: 200, mutual: 50, city: 20 } as const;

/** People looked at per source before scoring. Keeps the work bounded however big the network is. */
const SOURCE_CAP = 400;
const FRIENDS_CAP = 500;
const FRIEND_OF_FRIEND_CAP = 800;

interface Row {
  id: string;
  same_school: boolean;
  same_org: boolean;
  mutual: boolean;
  same_city: boolean;
}

/**
 * People the viewer may want to connect with, best first.
 *
 * Only people who could be suggested at all appear: an adult individual with an
 * active account and a public profile who has not switched suggestions off
 * (DPDP Act s.9: children are not profiled), and with whom the viewer has no
 * connection, request, decline or block in either direction. The candidate set
 * comes from four indexed lookups, each capped, so the cost does not grow with
 * the size of the network; the viewer's own adult status is checked by the caller.
 */
export async function findSuggestions(prisma: PrismaService, userId: string, limit: number): Promise<SuggestionCandidate[]> {
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    WITH me AS (
      SELECT user_id, institution_id,
             NULLIF(lower(btrim(split_part(coalesce(location, ''), ',', 1))), '') AS city
      FROM users WHERE user_id = ${userId}::uuid
    ),
    my_schools AS (
      SELECT institution_id FROM me WHERE institution_id IS NOT NULL
      UNION
      SELECT institution_id FROM user_education
      WHERE user_id = ${userId}::uuid AND institution_id IS NOT NULL
    ),
    my_orgs AS (
      SELECT organization_id AS org_id FROM user_employment
      WHERE user_id = ${userId}::uuid AND organization_id IS NOT NULL
    ),
    related AS (
      SELECT CASE WHEN requester_id = ${userId}::uuid THEN addressee_id ELSE requester_id END AS other_id,
             status
      FROM user_connections
      WHERE requester_id = ${userId}::uuid OR addressee_id = ${userId}::uuid
    ),
    friends AS (SELECT other_id FROM related WHERE status = 'accepted' LIMIT ${FRIENDS_CAP}),
    candidates AS (
      (SELECT user_id AS uid FROM user_education
        WHERE institution_id IN (SELECT institution_id FROM my_schools) LIMIT ${SOURCE_CAP})
      UNION
      (SELECT user_id FROM users
        WHERE institution_id IN (SELECT institution_id FROM my_schools) LIMIT ${SOURCE_CAP})
      UNION
      (SELECT user_id FROM user_employment
        WHERE organization_id IN (SELECT org_id FROM my_orgs) LIMIT ${SOURCE_CAP})
      UNION
      (SELECT CASE WHEN c.requester_id IN (SELECT other_id FROM friends) THEN c.addressee_id ELSE c.requester_id END
         FROM user_connections c
        WHERE c.status = 'accepted'
          AND (c.requester_id IN (SELECT other_id FROM friends) OR c.addressee_id IN (SELECT other_id FROM friends))
        LIMIT ${FRIEND_OF_FRIEND_CAP})
    ),
    eligible AS (
      SELECT u.user_id, u.location FROM users u
      WHERE u.user_id IN (SELECT uid FROM candidates)
        AND u.user_id <> ${userId}::uuid
        AND u.account_type = 'individual'
        AND u.account_state = 'active'
        AND u.deleted_at IS NULL
        AND u.visibility = 'public'
        AND u.allow_alert_matching
        AND u.date_of_birth IS NOT NULL
        AND u.date_of_birth <= (CURRENT_DATE - INTERVAL '18 years')
        AND u.user_id NOT IN (SELECT other_id FROM related)
    )
    SELECT e.user_id AS id,
           (EXISTS (SELECT 1 FROM user_education x WHERE x.user_id = e.user_id
                      AND x.institution_id IN (SELECT institution_id FROM my_schools))
            OR EXISTS (SELECT 1 FROM users x WHERE x.user_id = e.user_id
                         AND x.institution_id IN (SELECT institution_id FROM my_schools))) AS same_school,
           EXISTS (SELECT 1 FROM user_employment x WHERE x.user_id = e.user_id
                     AND x.organization_id IN (SELECT org_id FROM my_orgs)) AS same_org,
           EXISTS (SELECT 1 FROM user_connections c
                    WHERE c.status = 'accepted'
                      AND ((c.requester_id = e.user_id AND c.addressee_id IN (SELECT other_id FROM friends))
                        OR (c.addressee_id = e.user_id AND c.requester_id IN (SELECT other_id FROM friends)))) AS mutual,
           (me.city IS NOT NULL
             AND NULLIF(lower(btrim(split_part(coalesce(e.location, ''), ',', 1))), '') = me.city) AS same_city
    FROM eligible e CROSS JOIN me
  `);

  return rows
    .map((r): SuggestionCandidate => {
      const reasons: SuggestionReason[] = [];
      if (r.same_school) reasons.push('school');
      if (r.same_org) reasons.push('org');
      if (r.mutual) reasons.push('mutual');
      if (r.same_city) reasons.push('city');
      const score =
        (r.same_school ? SCORES.school : 0) +
        (r.same_org ? SCORES.org : 0) +
        (r.mutual ? SCORES.mutual : 0) +
        (r.same_city ? SCORES.city : 0);
      return { id: r.id, score, reasons };
    })
    // A city alone is not a reason to introduce two people.
    .filter((c) => c.reasons.some((reason) => reason !== 'city'))
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))
    .slice(0, limit);
}
