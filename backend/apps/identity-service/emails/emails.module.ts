import { Module } from '@nestjs/common';

import { OtpModule } from '../otp/otp.module';
import { DomainVerificationService } from './domain-verification.service';
import { DomainVerificationWorker } from './domain-verification.worker';
import { EmailDomainListService } from './email-domain-list.service';

/**
 * A person's email addresses and the verified work-email tick. Imported by
 * the sign-up flows (AuthModule) and Settings (AccountModule); it imports
 * neither, so there is no cycle.
 */
@Module({
  imports: [OtpModule],
  providers: [EmailDomainListService, DomainVerificationService, DomainVerificationWorker],
  exports: [EmailDomainListService, DomainVerificationService],
})
export class EmailsModule {}
