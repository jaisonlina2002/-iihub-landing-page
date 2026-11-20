import { rm } from 'node:fs/promises';

import {
  ArgumentsHost,
  CallHandler,
  Catch,
  ExceptionFilter,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { catchError, mergeMap, type Observable } from 'rxjs';

import { ATTACHMENT_MESSAGES } from './attachment-policy';

/**
 * Deletes multer's temporary upload file once the request is over - success,
 * validation error, refused access or a 400 from a pipe that ran before the
 * handler. The file has either been copied into storage or must not be kept.
 */
@Injectable()
export class TempUploadCleanupInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    // Awaited before the response or error goes out, so a client never sees
    // an answer while the temporary file is still on disk.
    const removeTempFile = async () => {
      const tempPath = request.file?.path;
      if (tempPath) await rm(tempPath, { force: true }).catch(() => undefined);
    };
    return next.handle().pipe(
      mergeMap(async (result) => {
        await removeTempFile();
        return result;
      }),
      catchError(async (error) => {
        await removeTempFile();
        throw error;
      }),
    );
  }
}

/**
 * multer's own message for an oversized body is "File too large"; answer with
 * the documented limit instead. multer has already removed the partial file.
 */
@Catch(PayloadTooLargeException)
export class AttachmentTooLargeFilter implements ExceptionFilter {
  catch(_exception: PayloadTooLargeException, host: ArgumentsHost): void {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(413)
      .json({
        statusCode: 413,
        message: ATTACHMENT_MESSAGES.TOO_LARGE,
        error: 'Payload Too Large',
      });
  }
}
