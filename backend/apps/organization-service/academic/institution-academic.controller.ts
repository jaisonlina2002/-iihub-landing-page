import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';

import { FORBIDDEN_MESSAGE } from '../../identity-service/auth/rbac/rbac.constants';
import { InstitutionAdmin } from '../../identity-service/auth/rbac/rbac.decorators';
import type { AuthorizedRequest } from '../../identity-service/auth/rbac/rbac.types';
import { InstitutionAcademicService } from './institution-academic.service';
import {
  CreateCourseDto,
  CreateDepartmentDto,
  UpdateCourseDto,
  UpdateDepartmentDto,
  UpdatePatentsDto,
} from './dto/academic.dto';

/**
 * The institution's academic lists: departments and courses & programmes.
 * Active institution admins only (RbacGuard, @InstitutionAdmin): the
 * institution comes from the session, never from the request, so no
 * identifier anywhere points at another institution. Institutions see the
 * same routes; organisations get 403.
 */
@Controller('api/institution/academic')
@InstitutionAdmin()
export class InstitutionAcademicController {
  constructor(private readonly academic: InstitutionAcademicService) {}

  private institutionId(request: AuthorizedRequest): string {
    const institutionId = request.rbac?.institutionId;
    if (!institutionId) throw new ForbiddenException(FORBIDDEN_MESSAGE);
    return institutionId;
  }

  @Get()
  list(@Req() request: AuthorizedRequest) {
    return this.academic.list(this.institutionId(request));
  }

  /** Patent statistics (filed / published / granted), as the institution reports them. */
  @Put('patents')
  updatePatents(@Req() request: AuthorizedRequest, @Body() dto: UpdatePatentsDto) {
    const actorId = request.auth?.userId;
    if (!actorId) throw new ForbiddenException(FORBIDDEN_MESSAGE);
    return this.academic.updatePatents(this.institutionId(request), actorId, dto);
  }

  /* ------------------------------------------------------- departments */

  @Post('departments')
  createDepartment(
    @Req() request: AuthorizedRequest,
    @Body() dto: CreateDepartmentDto,
  ) {
    return this.academic.createDepartment(this.institutionId(request), dto);
  }

  @Patch('departments/:id')
  updateDepartment(
    @Req() request: AuthorizedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDepartmentDto,
  ) {
    return this.academic.updateDepartment(this.institutionId(request), id, dto);
  }

  @Delete('departments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteDepartment(
    @Req() request: AuthorizedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.academic.deleteDepartment(this.institutionId(request), id);
  }

  /* ------------------------------------------------------------ courses */

  @Post('courses')
  createCourse(
    @Req() request: AuthorizedRequest,
    @Body() dto: CreateCourseDto,
  ) {
    return this.academic.createCourse(this.institutionId(request), dto);
  }

  @Patch('courses/:id')
  updateCourse(
    @Req() request: AuthorizedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCourseDto,
  ) {
    return this.academic.updateCourse(this.institutionId(request), id, dto);
  }

  @Delete('courses/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteCourse(
    @Req() request: AuthorizedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.academic.deleteCourse(this.institutionId(request), id);
  }
}
