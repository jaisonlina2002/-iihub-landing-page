// CI container-start-check proof-run marker.
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuditModule } from '../../libs/audit/audit.module';
import { PrismaModule } from '../../libs/database/postgres/prisma.module';
import { MetricsModule } from '../../libs/metrics/metrics.module';
import { HealthController } from './health/health.controller';
import { HealthService } from './health/health.service';
import { AuthModule } from '../identity-service/auth/auth.module';
import { OrganisationModule } from '../organization-service/organisation/organisation.module';
import { PlatformAdminModule } from '../admin-service/platform-admin/platform-admin.module';
import { AccountModule } from '../identity-service/account/account.module';
import { AcademicModule } from '../organization-service/academic/academic.module';
import { LogoModule } from '../organization-service/logo/logo.module';
import { ApplicationsModule } from '../post-service/applications/applications.module';
import { NotificationsModule } from '../notification-service/notifications/notifications.module';
import { MediaStoreModule } from '../media-service/media-store/media-store.module';
import { PostModule } from '../post-service/post/post.module';
import { AffiliationsModule } from '../organization-service/affiliations/affiliations.module';
import { AssociationsModule } from '../organization-service/associations/associations.module';
import { ProfileModule } from '../profile-service/profile/profile.module';
import { PostsModule } from '../feed-service/posts/posts.module';
import { AlertsModule } from '../notification-service/alerts/alerts.module';
import { PeopleModule } from '../profile-service/people/people.module';
import { RelationshipsModule } from '../relationship-service/relationships/relationships.module';
import { MessagingModule } from '../messaging-service/messaging/messaging.module';
import { RedisModule } from '../../libs/cache/redis.module';
import { RateLimitModule } from '../../libs/rate-limit/rate-limit.module';
import { EventsModule } from '../../libs/events/events.module';
import { SearchModule } from '../../libs/search/search.module';
import { SearchIndexModule } from '../search-service/indexer/search-index.module';
import { GraphqlApiModule } from '../graphql/graphql.module';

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
    MetricsModule,
    ...observeModule,
    AuthModule,
    ProfileModule,
    AffiliationsModule,
    AssociationsModule,
    PostsModule,
    OrganisationModule,
    PlatformAdminModule,
    PostModule,
    MediaStoreModule,
    AccountModule,
    NotificationsModule,
    AlertsModule,
    RelationshipsModule,
    MessagingModule,
    PeopleModule,
    AcademicModule,
    LogoModule,
    ApplicationsModule,
    RedisModule,
    RateLimitModule,
    EventsModule,
    SearchModule,
    SearchIndexModule,
    GraphqlApiModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService, HealthService],
})
export class AppModule {}
