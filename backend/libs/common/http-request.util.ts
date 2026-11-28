import type { ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';

/**
 * Extracts the underlying HTTP request from either a REST (`http`) or GraphQL
 * (`graphql`) NestJS execution context.
 */
export function httpRequestOf<T = unknown>(context: ExecutionContext): T {
  if (typeof context.getType === 'function' && context.getType<string>() === 'graphql') {
    return GqlExecutionContext.create(context).getContext<{ req: T }>().req;
  }
  return context.switchToHttp().getRequest<T>();
}

/**
 * Extracts the underlying HTTP response when present (REST or GraphQL HTTP
 * context). Returns undefined if no response object is attached.
 */
export function httpResponseOf<T = unknown>(context: ExecutionContext): T | undefined {
  if (typeof context.getType === 'function' && context.getType<string>() === 'graphql') {
    return GqlExecutionContext.create(context).getContext<{ res?: T }>().res;
  }
  return context.switchToHttp().getResponse<T>();
}
