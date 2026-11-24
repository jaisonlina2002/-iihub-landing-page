import { Controller, Get, NotFoundException, Param, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';

import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { OrgLogoService } from '../logo/org-logo.service';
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
  constructor(
    private readonly pages: PagesService,
    private readonly logos: OrgLogoService,
  ) {}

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

  /**
   * The approved page's logo, only once it has passed the security scan.
   * Any signed-in user may fetch it, like the page itself; a pending,
   * infected or absent logo answers 404.
   */
  @Get(':kind/:slug/logo')
  async logo(
    @Param('kind') kind: string,
    @Param('slug') slug: string,
    @CurrentSession() _session: SessionPrincipal,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    if (!(PAGE_KINDS as readonly string[]).includes(kind) || slug.length > 120) {
      throw new NotFoundException(ORG_PROFILE_MESSAGES.PAGE_NOT_FOUND);
    }
    const file = await this.logos.publicLogo(kind as OrgKind, slug);
    response.set({
      'X-Content-Type-Options': 'nosniff',
      // Stable URL; the file only changes when the team approves a new scan.
      'Cache-Control': 'public, max-age=3600',
    });
    return new StreamableFile(file.content, { type: file.contentType, length: file.sizeBytes });
  }
}
