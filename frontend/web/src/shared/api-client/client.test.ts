import { GENERIC_MESSAGE, statusMessage } from '@shared/api/user-message';
import { ApiError, errorStatus, getErrorMessage } from './client';

describe('getErrorMessage', () => {
  it('replaces an ApiError message that reads like a raw status line', () => {
    // The form the interceptor keeps in `detail` - if it ever ends up on an
    // error's message, the status sentence is shown instead.
    const raw = new ApiError(
      'API responded with 409 for https://api-staging.i2hub.in/api/relationships/request/u2',
      { status: 409 },
    );

    expect(getErrorMessage(raw)).toBe(statusMessage(409));
    expect(getErrorMessage(new ApiError('Internal server error', { status: 500 }))).toBe(statusMessage(500));
  });

  it('keeps an ApiError message that is written for people', () => {
    expect(getErrorMessage(new ApiError('Request already sent', { status: 409 }))).toBe('Request already sent');
  });

  it('falls back to the generic sentence for anything technical or unknown', () => {
    expect(getErrorMessage(new Error('Failed to fetch'))).toBe(GENERIC_MESSAGE);
    expect(getErrorMessage('not an error')).toBe(GENERIC_MESSAGE);
  });
});

describe('errorStatus', () => {
  it('reads the status of an ApiError', () => {
    expect(errorStatus(new ApiError('Forbidden', { status: 403 }))).toBe(403);
  });

  it('reads the status of a raw axios-style error', () => {
    expect(errorStatus({ response: { status: 401 } })).toBe(401);
  });

  it('is undefined for network failures and non-errors', () => {
    expect(errorStatus(new ApiError('We could not reach the server.'))).toBeUndefined();
    expect(errorStatus(null)).toBeUndefined();
    expect(errorStatus('boom')).toBeUndefined();
  });
});
