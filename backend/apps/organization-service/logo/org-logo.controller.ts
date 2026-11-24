import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import type { Request } from 'express';
import { ArgumentsHost, Catch, ExceptionFilter, PayloadTooLargeException } from '@nestjs/common';

import { RequireAccountTypes } from '../../identity-service/auth/rbac/rbac.decorators';
import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { LOGO_MESSAGES, LOGO_UPLOAD } from './logo.constants';
import { OrgLogoService, type LogoRequestContext } from './org-logo.service';
import type { IncomingLogoFile } from './logo-policy';

@Catch(PayloadTooLargeException)
class LogoTooLargeFilter implements ExceptionFilter {
  catch(_exception: PayloadTooLargeException, host: ArgumentsHost): void {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(413)
      .json({ statusCode: 413, message: LOGO_MESSAGES.TOO_LARGE, error: 'Payload Too Large' });
  }
}

/**
 * The logo of the organisation or institution the caller administrates
 * (M2-4-02: the account is resolved from the session, never from the
 * request). Active institution and organisation admins only; individuals get
 * 403. The file is served to nobody until it has passed the security scan.
 */
@Controller('api/org/logo')
@RequireAccountTypes('organization', 'institution')
export class OrgLogoController {
  constructor(private readonly logos: OrgLogoService) {}

  private context(session: SessionPrincipal, request: Request): LogoRequestContext {
    return {
      sessionId: session.sessionId,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    };
  }

  /** multipart/form-data with exactly one part: the file, in field "file". */
  @Post()
  @UseFilters(LogoTooLargeFilter)
  @UseInterceptors(
    FileInterceptor(LOGO_UPLOAD.FIELD, {
      storage: memoryStorage(),
      limits: { fileSize: LOGO_UPLOAD.MAX_BYTES },
    }),
  )
  async upload(
    @CurrentSession() session: SessionPrincipal,
    @UploadedFile() file: IncomingLogoFile | undefined,
    @Req() request: Request,
  ) {
    return this.logos.upload(session.userId, file, this.context(session, request));
  }

  /** Metadata and scan status for the owner; nothing else. */
  @Get()
  status(@CurrentSession() session: SessionPrincipal) {
    return this.logos.status(session.userId);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentSession() session: SessionPrincipal, @Req() request: Request): Promise<void> {
    await this.logos.remove(session.userId, this.context(session, request));
  }
}
