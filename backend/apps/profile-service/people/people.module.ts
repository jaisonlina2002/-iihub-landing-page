import { Module } from '@nestjs/common';

import { RateLimitModule } from '../../../libs/rate-limit/rate-limit.module';
import { MetricsModule } from '../../../libs/metrics/metrics.module';
import { RelationshipsModule } from '../../relationship-service/relationships/relationships.module';
import { PeopleController, PeopleSearchController } from './people.controller';
import { PeopleService } from './people.service';
import { SearchService } from '../../search-service/search/search.service';

@Module({
  imports: [RelationshipsModule, RateLimitModule, MetricsModule],
  controllers: [PeopleController, PeopleSearchController],
  providers: [PeopleService, SearchService],
})
export class PeopleModule {}
