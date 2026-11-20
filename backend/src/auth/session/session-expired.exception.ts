import { HttpException, HttpStatus } from '@nestjs/common';

import { SESSION_EXPIRED_MESSAGE } from './session.constants';

/**
 * 401 whose body is exactly { message: SESSION_EXPIRED_MESSAGE }. Passing an
 * object to HttpException makes Nest send it verbatim, so no `error` or
 * `statusCode` field and no hint of why the session was rejected.
 */
export class SessionExpiredException extends HttpException {
  constructor() {
    super({ message: SESSION_EXPIRED_MESSAGE }, HttpStatus.UNAUTHORIZED);
  }
}
