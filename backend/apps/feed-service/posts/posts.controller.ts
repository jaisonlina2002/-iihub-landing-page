import {
  Controller,
  ForbiddenException,
  Get,
  ParseIntPipe,
  Query,
  Req,
} from '@nestjs/common';

import { FORBIDDEN_MESSAGE } from '../../identity-service/auth/rbac/rbac.constants';
import { RequireAccountTypes } from '../../identity-service/auth/rbac/rbac.decorators';
import type { AuthorizedRequest } from '../../identity-service/auth/rbac/rbac.types';
import { CurrentSession, Public } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { NoParamsQueryDto } from './dto/no-params-query.dto';
import { PostsService } from './posts.service';

/**
 * M2-5-PST-02: two read-only endpoints for the create-post screen - what the
 * platform accepts, and whether this account may publish.
 *
 * Both act on the caller alone and take no identifier from the request, so
 * there is nothing to tamper with and no account can read another's balance.
 */
@Controller('api/posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  /**
   * The catalog of post types. Public by design: the picker is part of the
   * product, and an account with no credits still has to be able to see what
   * it could post. It reads constants, so it costs no query either.
   */
  @Public()
  @Get('types')
  catalog(@Query() _query: NoParamsQueryDto) {
    // _query is declared only so the ValidationPipe validates the query and
    // refuses anything sent; the catalog needs no input.
    return this.posts.catalog();
  }

  /**
   * The signed-in account's balance and whether it may publish.
   *
   * All three account types are allowed, matching the account_type CHECK on
   * both tables, so nothing is blocked here. The decorator is on the handler
   * rather than the class because RbacGuard does not read @Public(): on the
   * class it would demand a session for the catalog route above. Putting it
   * here is also what makes RbacGuard populate request.rbac.accountType at all,
   * since a route with no RBAC metadata is skipped before the account is read.
   */
  @RequireAccountTypes('individual', 'organization', 'institution')
  @Get('credits/check')
  creditCheck(
    @CurrentSession() session: SessionPrincipal,
    @Req() request: AuthorizedRequest,
    @Query() _query: NoParamsQueryDto,
  ) {
    const accountType = request.rbac?.accountType;
    if (!accountType) {
      // Unreachable while RbacGuard runs before the handler. Refusing is the
      // only safe answer: defaulting to 'individual' would report a person's
      // own balance to an organisation admin, which is wrong data rather than
      // no data.
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    return this.posts.creditCheck(session.userId, accountType);
  }

  /**
   * The wallet screen: the account's balance and its credit history, newest
   * first. Read-only; the account is the session's own, as for the check.
   */
  @RequireAccountTypes('individual', 'organization', 'institution')
  @Get('credits/history')
  creditHistory(
    @CurrentSession() session: SessionPrincipal,
    @Req() request: AuthorizedRequest,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ) {
    const accountType = request.rbac?.accountType;
    if (!accountType) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    return this.posts.creditHistory(session.userId, accountType, { limit, offset });
  }
}
