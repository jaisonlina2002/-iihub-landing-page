import { describe, expect, it } from '@jest/globals';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { PROFILE_LIMITS } from '../profile.constants';
import { ProfileStep1Dto } from './profile-step-1.dto';

const errorsFor = async (input: Record<string, unknown>) =>
  validate(plainToInstance(ProfileStep1Dto, input));

describe('ProfileStep1Dto avatarUrl', () => {
  it.each([
    'data:image/png;base64,iVBORw0KGgo=',
    'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    'data:image/webp;base64,UklGRhoAAABXRUJQ',
    'https://lh3.googleusercontent.com/a/abc123',
  ])('accepts %s', async (avatarUrl) => {
    expect(await errorsFor({ avatarUrl })).toHaveLength(0);
  });

  it('accepts an empty string and null (both remove the picture)', async () => {
    expect(await errorsFor({ avatarUrl: '' })).toHaveLength(0);
    expect(await errorsFor({ avatarUrl: null })).toHaveLength(0);
  });

  it.each([
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    'data:text/html;base64,PGgxPmhpPC9oMT4=',
    'http://example.com/a.png',
    'javascript:alert(1)',
    'not an image',
  ])('rejects %s', async (avatarUrl) => {
    expect(await errorsFor({ avatarUrl })).not.toHaveLength(0);
  });

  it('rejects a picture over the size cap', async () => {
    const huge = `data:image/png;base64,${'A'.repeat(PROFILE_LIMITS.AVATAR_MAX_CHARS)}`;
    expect(await errorsFor({ avatarUrl: huge })).not.toHaveLength(0);
  });
});
