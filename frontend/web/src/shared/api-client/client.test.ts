import { ApiError, getErrorMessage } from './client';
import { GENERIC_MESSAGE, statusMessage } from '@shared/api/user-message';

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
