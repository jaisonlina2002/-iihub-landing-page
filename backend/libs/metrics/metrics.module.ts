import { Global, Module } from '@nestjs/common';

import { SearchMetricsService } from './search-metrics.service';

/**
 * One registry per process. Global so any future search surface (the
 * OpenSearch client, the indexer's lag gauge) records into the same scrape
 * without threading an import through every feature module.
 */
@Global()
@Module({
  providers: [SearchMetricsService],
  exports: [SearchMetricsService],
})
export class MetricsModule {}
