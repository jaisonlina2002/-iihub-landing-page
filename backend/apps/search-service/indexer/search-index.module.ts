import { Module } from '@nestjs/common';

import { SearchBackfillService } from './search-backfill.service';
import { SearchIndexService } from './search-index.service';
import { SearchIndexerWorker } from './search-indexer.worker';

@Module({
  providers: [SearchIndexService, SearchIndexerWorker, SearchBackfillService],
  exports: [SearchIndexService, SearchBackfillService],
})
export class SearchIndexModule {}
