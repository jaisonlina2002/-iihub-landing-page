import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { type FreeDomainKind, type FreeDomainList, isWorkDomain, normaliseDomain } from './email-domains';

/** How long a loaded list is reused before it is read again. */
export const DOMAIN_LIST_TTL_MS = 60_000;
/** Hard cap on rows read: the table holds a few hundred domains, never millions. */
const DOMAIN_LIST_MAX_ROWS = 50_000;

/**
 * The free and disposable mailbox domains (free_email_domains), read from the
 * database so admins can add one without a deploy, and kept in memory for a
 * minute: every sign-up and every tick check asks, and the list rarely changes.
 */
@Injectable()
export class EmailDomainListService {
  private cache?: { list: FreeDomainList; loadedAt: number };

  constructor(private readonly prisma: PrismaService) {}

  async list(now: number = Date.now()): Promise<FreeDomainList> {
    if (this.cache && now - this.cache.loadedAt < DOMAIN_LIST_TTL_MS) return this.cache.list;
    const rows = await this.prisma.freeEmailDomain.findMany({
      select: { domain: true, kind: true },
      orderBy: { domain: 'asc' },
      take: DOMAIN_LIST_MAX_ROWS,
    });
    const list = new Map<string, FreeDomainKind>();
    for (const row of rows) {
      const domain = normaliseDomain(row.domain);
      if (domain) list.set(domain, row.kind as FreeDomainKind);
    }
    this.cache = { list, loadedAt: now };
    return list;
  }

  /** Drops the cached copy, so the next check reads the table. */
  forget(): void {
    this.cache = undefined;
  }

  async isWorkDomain(domain: string): Promise<boolean> {
    return isWorkDomain(domain, await this.list());
  }

  /**
   * A fingerprint of the whole list: it changes whenever a domain is added,
   * removed or re-classed, which is when every tick must be re-checked.
   */
  async version(): Promise<string> {
    const rows = await this.prisma.$queryRaw<{ v: string | null }[]>`
      SELECT md5(count(*)::text || ':' || coalesce(string_agg(domain || '=' || kind, ',' ORDER BY domain), '')) AS v
        FROM free_email_domains`;
    return rows[0]?.v ?? '';
  }
}
