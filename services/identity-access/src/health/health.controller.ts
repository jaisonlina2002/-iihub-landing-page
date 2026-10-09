import { Controller, Get, Res } from '@nestjs/common';
import { Response } from 'express';
import { Public } from '../auth/session/session.decorators';
import { HealthService } from './health.service';

// Probed by container healthchecks and the web proxy, which hold no session.
@Public()
@Controller()
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('health')
  async check(@Res({ passthrough: true }) res: Response) {
    const report = await this.healthService.checkAll();
    if (report.status !== 'ok') {
      res.statusCode = 503;
    }
    return report;
  }
}
