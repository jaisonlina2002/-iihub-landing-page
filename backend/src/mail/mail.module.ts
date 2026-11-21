import { Module } from '@nestjs/common';

import { DigestService } from './digest.service';
import { EmailOutboxService } from './email-outbox.service';
import { MailWorkerService } from './mail-worker.service';
import { MailService } from './mail.service';

/** Email for notifications: the outbox, the daily digest and the worker that sends them. */
@Module({
  providers: [MailService, EmailOutboxService, DigestService, MailWorkerService],
  exports: [EmailOutboxService, MailService],
})
export class MailModule {}
