import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import { FORBIDDEN_MESSAGE } from '../../identity-service/auth/rbac/rbac.constants';
import { InstitutionAdmin } from '../../identity-service/auth/rbac/rbac.decorators';
import type { AuthorizedRequest } from '../../identity-service/auth/rbac/rbac.types';
import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { AssociationsService } from './associations.service';
import {
  AssociationPageQueryDto,
  ChangeTypeDto,
  DirectoryQueryDto,
  InviteAssociationDto,
  StudentDirectoryQueryDto,
  UpdateDetailsDto,
} from './dto/associations.dto';

/**
 * The institution's side: the Students directory, requests to answer, people
 * to invite. Active admins of an approved institution only (RbacGuard,
 * @InstitutionAdmin): the institution comes from the session, never from the
 * request, and every query is scoped to it.
 */
@Controller('api/institution/associations')
@InstitutionAdmin()
export class InstitutionAssociationsController {
  constructor(private readonly associations: AssociationsService) {}

  private institutionId(request: AuthorizedRequest): string {
    const institutionId = request.rbac?.institutionId;
    if (!institutionId) throw new ForbiddenException(FORBIDDEN_MESSAGE);
    return institutionId;
  }

  private context(request: AuthorizedRequest) {
    return { ipAddress: request.ip, userAgent: request.headers['user-agent'] };
  }

  @Get()
  directory(@Req() request: AuthorizedRequest, @Query() query: DirectoryQueryDto) {
    return this.associations.directory(this.institutionId(request), query);
  }

  /**
   * The Student Directory: confirmed students and alumni (faculty left out),
   * filtered by department, academic year and a name / department / course search.
   */
  @Get('directory')
  studentDirectory(@Req() request: AuthorizedRequest, @Query() query: StudentDirectoryQueryDto) {
    return this.associations.studentDirectory(this.institutionId(request), query);
  }

  /** People who list the institution in their education and can be invited. */
  @Get('candidates')
  candidates(@Req() request: AuthorizedRequest, @Query() query: AssociationPageQueryDto) {
    return this.associations.candidates(this.institutionId(request), query);
  }

  @Post('invite')
  invite(
    @Req() request: AuthorizedRequest,
    @CurrentSession() session: SessionPrincipal,
    @Body() dto: InviteAssociationDto,
  ) {
    return this.associations.invite(
      this.institutionId(request),
      session.userId,
      dto.userId,
      dto.relationshipType,
      this.context(request),
    );
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  approve(
    @Req() request: AuthorizedRequest,
    @CurrentSession() session: SessionPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.associations.approve(this.institutionId(request), session.userId, id, this.context(request));
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  reject(
    @Req() request: AuthorizedRequest,
    @CurrentSession() session: SessionPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.associations.reject(this.institutionId(request), session.userId, id, this.context(request));
  }

  /** Cancels the institution's own pending invite, or removes an active association. */
  @Post(':id/remove')
  @HttpCode(HttpStatus.OK)
  remove(
    @Req() request: AuthorizedRequest,
    @CurrentSession() session: SessionPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.associations.remove(this.institutionId(request), session.userId, id, this.context(request));
  }

  @Patch(':id')
  changeType(
    @Req() request: AuthorizedRequest,
    @CurrentSession() session: SessionPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeTypeDto,
  ) {
    return this.associations.changeType(
      this.institutionId(request),
      session.userId,
      id,
      dto.relationshipType,
      this.context(request),
    );
  }

  /** Department, course and admission year of a confirmed person. */
  @Patch(':id/details')
  updateDetails(
    @Req() request: AuthorizedRequest,
    @CurrentSession() session: SessionPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDetailsDto,
  ) {
    return this.associations.updateDetails(
      this.institutionId(request),
      session.userId,
      id,
      { departmentId: dto.departmentId, courseId: dto.courseId, admissionYear: dto.admissionYear },
      this.context(request),
    );
  }
}
