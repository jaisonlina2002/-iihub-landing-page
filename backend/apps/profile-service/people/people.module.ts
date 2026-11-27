import { Module } from '@nestjs/common';

import { RateLimitModule } from '../../../libs/rate-limit/rate-limit.module';
import { MetricsModule } from '../../../libs/metrics/metrics.module';
import { PostModule } from '../../post-service/post/post.module';
import { RelationshipsModule } from '../../relationship-service/relationships/relationships.module';
import { PeopleController, PeopleSearchController } from './people.controller';
import { PeopleService } from './people.service';
import { SearchPrivacyService } from '../../search-service/search/search-privacy.service';
import { SearchService } from '../../search-service/search/search.service';

@Module({
  imports: [RelationshipsModule, RateLimitModule, MetricsModule, PostModule],
  controllers: [PeopleController, PeopleSearchController],
  providers: [PeopleService, SearchService, SearchPrivacyService],
  exports: [PeopleService, SearchService, SearchPrivacyService],
})
export class PeopleModule {}
