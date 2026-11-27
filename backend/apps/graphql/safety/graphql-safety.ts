import type { ApolloServerPlugin, GraphQLRequestListener } from '@apollo/server';
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { GraphQLError } from 'graphql';
import { fieldExtensionsEstimator, getComplexity, simpleEstimator } from 'graphql-query-complexity';

import { RATE_LIMITS } from '../../../libs/rate-limit/rate-limit.constants';
import { RateLimitService } from '../../../libs/rate-limit/rate-limit.service';
import type { AuthenticatedRequest } from '../../identity-service/auth/session/session.types';
import { PERSISTED_QUERY_BY_HASH, sha256Query } from './persisted-queries';

export const GRAPHQL_MAX_DEPTH = 6;
export const GRAPHQL_MAX_COMPLEXITY = 150;

export function isPersistedOnlyEnabled(): boolean {
  if (process.env.GRAPHQL_PERSISTED_ONLY === 'false') return false;
  return process.env.NODE_ENV === 'production' || process.env.GRAPHQL_PERSISTED_ONLY === 'true';
}

@Injectable()
export class GraphqlRateLimitService {
  constructor(private readonly rateLimit: RateLimitService) {}

  async enforce(operation: 'suggest' | 'search' | 'post' | 'person', req: AuthenticatedRequest | undefined): Promise<void> {
    const userId = req?.auth?.userId ?? null;
    const ip = req?.ip ?? 'unknown';
    const bucket =
      operation === 'suggest'
        ? userId
          ? { key: `gql:suggest:u:${userId}`, ...RATE_LIMITS.SEARCH_SUGGEST }
          : { key: `gql:suggest:ip:${ip}`, ...RATE_LIMITS.SEARCH_SUGGEST_IP }
        : userId
          ? { key: `gql:${operation}:u:${userId}`, ...RATE_LIMITS.SEARCH_RESULTS }
          : { key: `gql:${operation}:ip:${ip}`, ...RATE_LIMITS.SEARCH_RESULTS_IP };

    const res = await this.rateLimit.checkLimit(bucket.key, bucket.maxAttempts, bucket.windowSeconds);
    if (!res.allowed) {
      throw new HttpException(
        { message: 'Too many requests', retryAfter: res.retryAfter },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}

/**
 * Apollo Server v5 plugin enforcing:
 * - Server-side persisted queries (sha256 of approved documents; on by default in production)
 * - Query complexity ceiling (GRAPHQL_MAX_COMPLEXITY)
 * - Operation-name-only logging (never logs variables containing personal data)
 */
export function createGraphqlSafetyPlugin(logger: Logger): ApolloServerPlugin {
  return {
    async requestDidStart(requestContext): Promise<GraphQLRequestListener<Record<string, unknown>>> {
      const started = performance.now();
      const opName = requestContext.request.operationName ?? 'anonymous';

      if (isPersistedOnlyEnabled()) {
        const ext = requestContext.request.extensions as { persistedQuery?: { sha256Hash?: string } } | undefined;
        const providedHash = ext?.persistedQuery?.sha256Hash;
        const queryText = requestContext.request.query;
        const hash = queryText ? sha256Query(queryText) : providedHash;

        if (!hash || !PERSISTED_QUERY_BY_HASH.has(hash)) {
          throw new GraphQLError('Persisted query hash not recognized.', {
            extensions: { code: 'PERSISTED_QUERY_NOT_FOUND' },
          });
        }
        if (providedHash && queryText && providedHash !== hash) {
          throw new GraphQLError('Persisted query hash mismatch.', {
            extensions: { code: 'PERSISTED_QUERY_NOT_SUPPORTED' },
          });
        }
        if (!queryText) {
          requestContext.request.query = PERSISTED_QUERY_BY_HASH.get(hash);
        }
      }

      return {
        async didResolveOperation({ request, document, schema }) {
          const complexity = getComplexity({
            schema,
            operationName: request.operationName ?? undefined,
            query: document,
            variables: request.variables ?? {},
            estimators: [fieldExtensionsEstimator(), simpleEstimator({ defaultComplexity: 1 })],
          });
          if (complexity > GRAPHQL_MAX_COMPLEXITY) {
            throw new GraphQLError(
              `Query complexity ${complexity} exceeds limit of ${GRAPHQL_MAX_COMPLEXITY}.`,
              { extensions: { code: 'QUERY_TOO_COMPLEX' } },
            );
          }
        },
        async willSendResponse({ errors }) {
          const durationMs = Math.round(performance.now() - started);
          logger.log(`graphql.op name=${opName} ms=${durationMs} errors=${errors?.length ?? 0}`);
        },
      };
    },
  };
}
