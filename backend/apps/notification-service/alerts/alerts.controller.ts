import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';

import { CurrentSession } from '../../identity-service/auth/session/session.decorators';
import type { SessionPrincipal } from '../../identity-service/auth/session/session.types';
import { AlertsService } from './alerts.service';
import { CreateAlertDto, HistoryQueryDto, LookupQueryDto, ParseAlertDto, UpdateAlertDto } from './dto/alert.dto';

/** The caller's own custom alerts. The owner is always the session user. */
@Controller('api/notification-rules')
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get()
  list(@CurrentSession() session: SessionPrincipal) {
    return this.alerts.list(session.userId);
  }

  // Declared before ":id" so "lookup" is never read as an id.
  @Get('lookup')
  lookup(@Query() query: LookupQueryDto) {
    return this.alerts.lookup(query.kind, query.q);
  }

  /** Every post that matched any of the caller's alerts (or one alert's, with ?ruleId), newest first. */
  @Get('history')
  history(@CurrentSession() session: SessionPrincipal, @Query() query: HistoryQueryDto) {
    return this.alerts.history(session.userId, query);
  }

  /** Reads a sentence into proposed conditions, for review. Saves nothing. */
  @Post('parse')
  @HttpCode(200)
  parse(@Body() dto: ParseAlertDto) {
    return this.alerts.parse(dto.text);
  }

  @Post()
  create(@CurrentSession() session: SessionPrincipal, @Body() dto: CreateAlertDto) {
    return this.alerts.create(session.userId, dto);
  }

  @Put(':id')
  update(
    @CurrentSession() session: SessionPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAlertDto,
  ) {
    return this.alerts.update(session.userId, id, dto);
  }

  @Delete(':id')
  remove(@CurrentSession() session: SessionPrincipal, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.alerts.remove(session.userId, id);
  }
}
