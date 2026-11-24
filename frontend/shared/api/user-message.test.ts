import {
  GENERIC_MESSAGE,
  NETWORK_MESSAGE,
  SERVER_MESSAGE,
  displayMessage,
  isDisplaySafe,
  safeServerText,
  statusMessage,
  userMessage,
} from '@shared/api/user-message';

describe('user-facing error text', () => {
  it('keeps plain messages the server wrote for people', () => {
    expect(userMessage(409, 'That username is already taken.')).toBe('That username is already taken.');
    expect(userMessage(400, ['Title is required', 'Add a description'])).toBe(
      'Title is required, Add a description',
    );
  });

  it('never shows technical or server-internal text', () => {
    for (const raw of [
      'API responded with 500 Internal Server Error for http://localhost:4000/api/posts',
      'Cannot reach the API at https://api.example/x',
      'Cannot POST /api/posts/drafts',
      'property foo should not exist',
      'title must be a string',
      "TypeError: Cannot read properties of undefined (reading 'id')",
      'PrismaClientKnownRequestError: Unique constraint failed',
      'Request failed with status code 404',
      '{"statusCode":400}',
    ]) {
      expect(isDisplaySafe(raw)).toBe(false);
      expect(userMessage(400, raw)).toBe(statusMessage(400));
    }
  });

  it("replaces the framework's default wording with a sentence for people", () => {
    for (const raw of [
      'Forbidden resource',
      'Unauthorized',
      'Not Found',
      'ThrottlerException: Too Many Requests',
      'email must be an email',
      'title should not be empty',
      'each value in tags must be a string',
    ]) {
      expect(isDisplaySafe(raw)).toBe(false);
    }
    expect(userMessage(403, 'Forbidden resource')).toBe('You do not have permission to do that.');
    expect(userMessage(400, ['email must be an email'])).toBe(statusMessage(400));
    // A real sentence with a capital letter still comes through.
    expect(userMessage(400, 'Email must be a valid address.')).toBe('Email must be a valid address.');
  });

  it('ignores the server text on a 5xx and says it is our side', () => {
    expect(safeServerText(500, 'Database is down')).toBeUndefined();
    expect(userMessage(503, 'Service Unavailable')).toBe(SERVER_MESSAGE);
  });

  it('says the server could not be reached when there was no answer', () => {
    expect(userMessage(undefined)).toBe(NETWORK_MESSAGE);
  });

  it('falls back for any thrown value whose text is not a plain sentence', () => {
    expect(displayMessage(new TypeError('Failed to fetch'), 'Could not save.')).toBe('Could not save.');
    expect(displayMessage(new Error('Your photo is too large.'))).toBe('Your photo is too large.');
    expect(displayMessage('boom')).toBe(GENERIC_MESSAGE);
  });
});
