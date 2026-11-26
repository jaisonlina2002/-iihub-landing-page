import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';

import { RequireAccountTypes } from '../../identity-service/auth/rbac/rbac.decorators';
import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { AssociationsService } from './associations.service';
import { AssociationPageQueryDto, RequestAssociationDto } from './dto/associations.dto';

const contextOf = (request: Request) => ({ ipAddress: request.ip, userAgent: request.headers['user-agent'] });

/**
 * The person's side of institution associations ("My institutions"). Personal
 * accounts only; every route acts on the caller's own rows (the session's user
 * id is part of each query), so no id can reach someone else's association.
 */
@Controller('api/associations')
@RequireAccountTypes('individual')
export class AssociationsController {
  constructor(private readonly associations: AssociationsService) {}

  @Get()
  mine(@CurrentSession() session: SessionPrincipal, @Query() query: AssociationPageQueryDto) {
    return this.associations.mine(session.userId, query);
  }

  /** Where the person stands with one institution: drives the page's button. */
  @Get('institution/:slug')
  statusWith(@CurrentSession() session: SessionPrincipal, @Param('slug') slug: string) {
    return this.associations.statusWith(session.userId, slug.slice(0, 120));
  }

  @Post()
  request(
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: RequestAssociationDto,
    @Req() request: Request,
  ) {
    return this.associations.request(session.userId, dto.institution, dto.relationshipType, contextOf(request));
  }

  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  accept(@CurrentSession() session: SessionPrincipal, @Param('id', ParseUUIDPipe) id: string, @Req() request: Request) {
    return this.associations.accept(session.userId, id, contextOf(request));
  }

  @Post(':id/decline')
  @HttpCode(HttpStatus.OK)
  decline(@CurrentSession() session: SessionPrincipal, @Param('id', ParseUUIDPipe) id: string, @Req() request: Request) {
    return this.associations.decline(session.userId, id, contextOf(request));
  }

  @Post(':id/withdraw')
  @HttpCode(HttpStatus.OK)
  withdraw(@CurrentSession() session: SessionPrincipal, @Param('id', ParseUUIDPipe) id: string, @Req() request: Request) {
    return this.associations.withdraw(session.userId, id, contextOf(request));
  }
}
