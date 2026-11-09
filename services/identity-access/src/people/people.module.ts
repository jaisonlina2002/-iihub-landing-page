import { Module } from '@nestjs/common';

import { RateLimitModule } from '../rate-limit/rate-limit.module';
import { RelationshipsModule } from '../relationships/relationships.module';
import { PeopleController } from './people.controller';
import { PeopleService } from './people.service';
import { SearchService } from './search.service';

@Module({
  imports: [RelationshipsModule, RateLimitModule],
  controllers: [PeopleController],
  providers: [PeopleService, SearchService],
})
export class PeopleModule {}
