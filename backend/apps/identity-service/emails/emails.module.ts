import { Module } from '@nestjs/common';

import { OtpModule } from '../otp/otp.module';
import { DomainVerificationService } from './domain-verification.service';
import { DomainVerificationWorker } from './domain-verification.worker';
import { EmailDomainListService } from './email-domain-list.service';
import { UserEmailsService } from './user-emails.service';

/**
 * A person's email addresses and the verified work-email tick. Imported by
 * the sign-up flows (AuthModule) and Settings (AccountModule); it imports
 * neither, so there is no cycle.
 */
@Module({
  imports: [OtpModule],
  providers: [EmailDomainListService, DomainVerificationService, DomainVerificationWorker, UserEmailsService],
  exports: [EmailDomainListService, DomainVerificationService, UserEmailsService],
})
export class EmailsModule {}
