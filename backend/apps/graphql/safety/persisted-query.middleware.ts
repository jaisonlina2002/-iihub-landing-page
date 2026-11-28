import { HttpStatus, Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { GraphQLError } from 'graphql';

import { enforcePersistedQuery, isPersistedOnlyEnabled } from './graphql-safety';

@Injectable()
export class PersistedQueryMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    if (req.method !== 'POST') {
      if (isPersistedOnlyEnabled()) {
        res.status(HttpStatus.METHOD_NOT_ALLOWED).json({
          errors: [
            {
              message: 'GraphQL GET requests are not permitted in persisted-only mode.',
              extensions: { code: 'PERSISTED_QUERY_NOT_SUPPORTED' },
            },
          ],
        });
        return;
      }
      return next();
    }
    const body = (req.body ?? {}) as { query?: string | null; extensions?: unknown };
    try {
      enforcePersistedQuery(body);
      req.body = body;
      return next();
    } catch (error) {
      if (error instanceof GraphQLError) {
        const status = (error.extensions?.http as { status?: number } | undefined)?.status ?? HttpStatus.BAD_REQUEST;
        res.status(status).json({ errors: [{ message: error.message, extensions: { code: error.extensions?.code } }] });
        return;
      }
      return next(error);
    }
  }
}
