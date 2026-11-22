import { Module } from '@nestjs/common';

import { SearchIndexService } from './search-index.service';
import { SearchIndexerWorker } from './search-indexer.worker';

@Module({
  providers: [SearchIndexService, SearchIndexerWorker],
  exports: [SearchIndexService],
})
export class SearchIndexModule {}
