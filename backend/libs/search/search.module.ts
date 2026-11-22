import { Global, Module } from '@nestjs/common';

import { OPENSEARCH_CONFIG, OpenSearchClient } from './opensearch.client';
import { openSearchConfig } from './opensearch.config';

/**
 * The search engine client, shared by the request path and the indexer.
 * Global so a future search surface can inject it without threading an import
 * through every feature module. Off when OPENSEARCH_URL is unset.
 */
@Global()
@Module({
  providers: [
    {
      provide: OPENSEARCH_CONFIG,
      useFactory: () => openSearchConfig(),
    },
    {
      provide: OpenSearchClient,
      inject: [OPENSEARCH_CONFIG],
      useFactory: (config: ReturnType<typeof openSearchConfig>) => new OpenSearchClient(config),
    },
  ],
  exports: [OpenSearchClient],
})
export class SearchModule {}
