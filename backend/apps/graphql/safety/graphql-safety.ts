import type { ApolloServerPlugin, GraphQLRequestListener } from '@apollo/server';
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { getOperationAST, getVariableValues, GraphQLError } from 'graphql';
import { fieldExtensionsEstimator, getComplexity, simpleEstimator } from 'graphql-query-complexity';

import { RATE_LIMITS } from '../../../libs/rate-limit/rate-limit.constants';
import { RateLimitService } from '../../../libs/rate-limit/rate-limit.service';
import type { AuthenticatedRequest } from '../../identity-service/auth/session/session.types';
import { PERSISTED_QUERY_BY_HASH, sha256Query } from './persisted-queries';

const badRequest = (message: string, code: string): GraphQLError =>
  new GraphQLError(message, { extensions: { code, http: { status: 400 } } });

export const GRAPHQL_MAX_DEPTH = 6;
export const DEFAULT_GRAPHQL_MAX_COMPLEXITY = 150;
export function getGraphqlMaxComplexity(): number {
  const raw = Number(process.env.GRAPHQL_MAX_COMPLEXITY ?? DEFAULT_GRAPHQL_MAX_COMPLEXITY);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_GRAPHQL_MAX_COMPLEXITY;
}

export function isPersistedOnlyEnabled(): boolean {
  if (process.env.GRAPHQL_PERSISTED_ONLY === 'false') return false;
  return process.env.NODE_ENV === 'production' || process.env.GRAPHQL_PERSISTED_ONLY === 'true';
}

export function enforcePersistedQuery(request: { query?: string | null; extensions?: unknown }): void {
  if (!isPersistedOnlyEnabled()) return;
  const ext = request.extensions as { persistedQuery?: { sha256Hash?: string } } | undefined;
  const providedHash = ext?.persistedQuery?.sha256Hash;
  const queryText = request.query ?? undefined;
  const hash = queryText ? sha256Query(queryText) : providedHash;
  if (!hash || !PERSISTED_QUERY_BY_HASH.has(hash)) {
    throw badRequest('Persisted query hash not recognized.', 'PERSISTED_QUERY_NOT_FOUND');
  }
  if (providedHash && queryText && providedHash !== hash) {
    throw badRequest('Persisted query hash mismatch.', 'PERSISTED_QUERY_NOT_SUPPORTED');
  }
  if (!queryText) {
    request.query = PERSISTED_QUERY_BY_HASH.get(hash) ?? undefined;
  }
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
      let opName = requestContext.request.operationName ?? 'anonymous';
      enforcePersistedQuery(requestContext.request);

      return {
        async didResolveOperation({ request, document, schema }) {
          opName = request.operationName ?? opName;
          const operation = getOperationAST(document, request.operationName);
          if (!operation) {
            throw badRequest('GraphQL operation could not be resolved.', 'OPERATION_RESOLUTION_FAILURE');
          }
          const variableValues = getVariableValues(
            schema,
            operation.variableDefinitions ?? [],
            request.variables ?? {},
          );
          if (variableValues.errors?.length) {
            throw badRequest(
              variableValues.errors.map((error) => error.message).join('\n'),
              'BAD_USER_INPUT',
            );
          }
          const complexity = getComplexity({
            schema,
            operationName: request.operationName ?? undefined,
            query: document,
            variables: request.variables ?? {},
            estimators: [fieldExtensionsEstimator(), simpleEstimator({ defaultComplexity: 1 })],
          });
          const maxComplexity = getGraphqlMaxComplexity();
          if (complexity > maxComplexity) {
            throw badRequest(
              `Query complexity ${complexity} exceeds limit of ${maxComplexity}.`,
              'QUERY_TOO_COMPLEX',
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
