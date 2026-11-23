import { Module } from '@nestjs/common';

import { SearchBackfillService } from './search-backfill.service';
import { SearchDlqService } from './search-dlq.service';
import { SearchIndexService } from './search-index.service';
import { SearchIndexerWorker } from './search-indexer.worker';
import { SearchReconciliationService } from './search-reconciliation.service';

@Module({
  providers: [SearchIndexService, SearchIndexerWorker, SearchBackfillService, SearchDlqService, SearchReconciliationService],
  exports: [SearchIndexService, SearchBackfillService, SearchDlqService, SearchReconciliationService],
})
export class SearchIndexModule {}
