import { Controller, Get, Logger, Res } from '@nestjs/common';
import { Response } from 'express';
import { Public } from '../../identity-service/auth/session/session.decorators';
import { HealthService } from './health.service';

/**
 * Probed by container healthchecks, the deploy workflow and the web proxy,
 * which hold no session, so the route stays public.
 *
 * In production (staging included) the body says only whether the service is
 * up. Which databases sit behind the API, and how fast each one answers, is a
 * map of the stack for anyone who requests the URL, so the per-dependency
 * checks stay out of the response and a failing one is logged instead. Every
 * caller decides on the HTTP status and `status`, never on `checks`. Local
 * development keeps the full report for the dev health widget.
 */
@Public()
@Controller()
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly healthService: HealthService) {}

  @Get('health')
  async check(@Res({ passthrough: true }) res: Response) {
    const report = await this.healthService.checkAll();
    if (report.status !== 'ok') {
      res.statusCode = 503;
      const down = Object.entries(report.checks)
        .filter(([, check]) => check.status !== 'up')
        .map(([name]) => name);
      this.logger.warn(`health.degraded down=${down.join(',')}`);
    }
    if (process.env.NODE_ENV === 'production') {
      return { service: report.service, status: report.status, timestamp: report.timestamp };
    }
    return report;
  }
}
