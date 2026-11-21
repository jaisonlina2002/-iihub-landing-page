import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuditModule } from './audit/audit.module';
import { PrismaModule } from './prisma/prisma.module';
import { HealthController } from './health/health.controller';
import { HealthService } from './health/health.service';
import { AuthModule } from './auth/auth.module';
import { OrganisationModule } from './organisation/organisation.module';
import { PlatformModule } from './platform/platform.module';
import { AccountModule } from './account/account.module';
import { AcademicModule } from './academic/academic.module';
import { LogoModule } from './logo/logo.module';
import { ApplicationsModule } from './applications/applications.module';
import { NotificationsModule } from './notifications/notifications.module';
import { MediaStoreModule } from './media-store/media-store.module';
import { PostModule } from './post/post.module';
import { AffiliationsModule } from './affiliations/affiliations.module';
import { AssociationsModule } from './associations/associations.module';
import { ProfileModule } from './profile/profile.module';
import { PostsModule } from './posts/posts.module';
import { AlertsModule } from './alerts/alerts.module';
import { PeopleModule } from './people/people.module';
import { RelationshipsModule } from './relationships/relationships.module';
import { RedisModule } from './redis/redis.module';
import { RateLimitModule } from './rate-limit/rate-limit.module';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

/**
 * Observe (https://observe.nestjs.com) is opt-in. The old scaffold shipped
 * literal 'YOUR_APP_KEY' / 'YOUR_APP_SECRET' placeholders, which spawned the
 * telemetry agent in every environment and let the collector reject every
 * batch with 401. Without both keys in the process environment the module is
 * simply not imported; main.ts gates the matching instrument option.
 */
export const observeEnabled = Boolean(
  process.env.OBSERVE_APP_KEY && process.env.OBSERVE_APP_SECRET,
);

const observeModule = observeEnabled
  ? [
      ObserveModule.forRoot({
        appKey: process.env.OBSERVE_APP_KEY!,
        appSecret: process.env.OBSERVE_APP_SECRET!,
        serviceId: process.env.OBSERVE_SERVICE_ID ?? 'backend',
      }),
    ]
  : [];

@Module({
  imports: [
    ConfigModule.forRoot({
  isGlobal: true,
  envFilePath: ['.env', '../.env'],
}),
    PrismaModule,
    AuditModule,
    ...observeModule,
    AuthModule,
    ProfileModule,
    AffiliationsModule,
    AssociationsModule,
    PostsModule,
    OrganisationModule,
    PlatformModule,
    PostModule,
    MediaStoreModule,
    AccountModule,
    NotificationsModule,
    AlertsModule,
    RelationshipsModule,
    PeopleModule,
    AcademicModule,
    LogoModule,
    ApplicationsModule,
    RedisModule,
    RateLimitModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService, HealthService],
})
export class AppModule {}
