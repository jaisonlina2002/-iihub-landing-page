import { EmailsModule } from '../emails/emails.module';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { NotificationsModule } from '../../notification-service/notifications/notifications.module';
import { OtpModule } from '../otp/otp.module';
import { RateLimitModule } from '../../../libs/rate-limit/rate-limit.module';
import { RateLimitGuard } from '../../../libs/rate-limit/rate-limit.guard';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GoogleAuthController } from './google/google-auth.controller';
import { GoogleAuthService } from './google/google-auth.service';
import { GoogleSessionStore } from './google/google-session.store';
import { HttpGoogleOAuthClient } from './google/google-oauth.client';
import { GOOGLE_OAUTH_CLIENT } from './google/google.constants';
import { OrgAuthController } from './org-auth.controller';
import { OrgRegistrationService } from './registration/org-registration.service';
import { RegistrationService } from './registration/registration.service';
import { SessionGuard } from './session/session.guard';
import { SessionModule } from './session/session.module';
import { DeviceRetentionService } from './session/device-retention.service';
import { SessionEvictionNotifier } from './session/session-eviction.notifier';
import { SignInDeviceService } from './session/sign-in-device.service';
import { TrustedDeviceService } from './session/trusted-device.service';
import { PlatformAdminAuthService } from './rbac/platform-admin-auth.service';
import { RbacGuard } from './rbac/rbac.guard';
import { RbacService } from './rbac/rbac.service';

@Module({
  imports: [
    RateLimitModule,
    OtpModule,
    // The session store and the JWT it signs with. SessionModule re-exports
    // JwtModule, so the platform-admin token issuer below still gets one.
    SessionModule,
    // NotificationsModule takes SessionModule rather than this module, so
    // there is no cycle and a sign-in can write its own security alert.
    NotificationsModule,
    // The verified work-email tick, checked after sign-up and Google sign-in.
    EmailsModule,
  ],
  controllers: [AuthController, OrgAuthController, GoogleAuthController],
  providers: [
    AuthService,
    RegistrationService,
    OrgRegistrationService,
    GoogleAuthService,
    GoogleSessionStore,
    // The real Google client; tests swap it for a fake (no network).
    { provide: GOOGLE_OAUTH_CLIENT, useClass: HttpGoogleOAuthClient },
    TrustedDeviceService,
    // Ties a sign-in to its device and raises the new-device alert.
    SignInDeviceService,
    // M2-6-16B: tells the person when a sign-in signed another session out.
    SessionEvictionNotifier,
    // Removes devices nobody has used for six months.
    DeviceRetentionService,
    // Global: every route in the app needs a live session unless @Public().
    { provide: APP_GUARD, useClass: SessionGuard },
    // Global, runs second: account_type / membership checks for routes with
    // RBAC metadata, platform-admin audience for @PlatformAdmin() (M2-4-02).
    RbacService,
    PlatformAdminAuthService,
    { provide: APP_GUARD, useClass: RbacGuard },
    // Global, runs last: the rate-limit floor. Registered here (AuthModule) and
    // not in RateLimitModule on purpose - Nest applies global guards in module
    // scan order, and AuthModule's own providers are scanned after the modules
    // it imports, so placing it here keeps the order SessionGuard ->
    // RbacGuard -> RateLimitGuard. Without this the rate-limit guard ran first
    // and authenticated traffic was counted per IP instead of per user.
    { provide: APP_GUARD, useClass: RateLimitGuard },
  ],
  exports: [
    SessionModule,
    TrustedDeviceService,
    PlatformAdminAuthService,
    // M2-5-PST-02: PostsModule reads the same membership rows to decide which
    // organisation or institution a signed-in account administers.
    RbacService,
  ],
})
export class AuthModule {}
