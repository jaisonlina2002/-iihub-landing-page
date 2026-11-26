import { MediaStoreModule } from '../../media-service/media-store/media-store.module';
import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { GeoModule } from '../../../libs/common/ip-location/geo.module';
import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { OtpModule } from '../otp/otp.module';
import { AccountDeletionService } from './account-deletion.service';
import { AccountController } from './account.controller';
import { AccountEmailsController } from './account-emails.controller';
import { EmailsModule } from '../emails/emails.module';
import { AccountService } from './account.service';
import { LoginActivityService } from './login-activity.service';

/** Password, email and mobile management for the signed-in person. */
@Module({
  imports: [AuthModule, NotificationsModule, OtpModule, GeoModule, MediaStoreModule, EmailsModule],
  controllers: [AccountController, AccountEmailsController],
  providers: [AccountService, AccountDeletionService, LoginActivityService],
})
export class AccountModule {}
