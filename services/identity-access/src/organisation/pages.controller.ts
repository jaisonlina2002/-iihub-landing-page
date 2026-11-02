import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';

import { CurrentSession } from '../auth/session/session.decorators';
import type { SessionPrincipal } from '../auth/session/session.types';
import { ORG_PROFILE_MESSAGES } from './organisation.constants';
import { PAGE_KINDS, PagesService } from './pages.service';
import type { OrgKind } from './organisation-profile.service';

/**
 * The organisation and institution pages every signed-in user can open. A
 * session is required (the global SessionGuard) but any account type will do:
 * individuals, organisations and institutions all see the same page. The
 * owner's private parts (dashboard, edit) live behind `/api/org/profile`.
 */
@Controller('api/pages')
export class PagesController {
  constructor(private readonly pages: PagesService) {}

  /** The newest approved pages, for the home screen's "Institutes & Labs" card. */
  @Get()
  list(@Query('limit') limit?: string) {
    return this.pages.list(Number(limit) || 6);
  }

  @Get(':kind/:slug')
  find(
    @Param('kind') kind: string,
    @Param('slug') slug: string,
    @CurrentSession() session: SessionPrincipal,
  ) {
    if (!(PAGE_KINDS as readonly string[]).includes(kind) || slug.length > 120) {
      throw new NotFoundException(ORG_PROFILE_MESSAGES.PAGE_NOT_FOUND);
    }
    return this.pages.find(kind as OrgKind, slug, session.userId);
  }
}
