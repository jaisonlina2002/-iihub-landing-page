import { describe, expect, it } from '@jest/globals';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { UpdateNotificationPreferencesDto } from './preferences.dto';

const errorsFor = (body: Record<string, unknown>) =>
  validate(plainToInstance(UpdateNotificationPreferencesDto, body), { whitelist: true, forbidNonWhitelisted: true });

describe('UpdateNotificationPreferencesDto', () => {
  it('accepts an hour from 0 to 23', async () => {
    expect(await errorsFor({ digestHour: 0 })).toHaveLength(0);
    expect(await errorsFor({ digestHour: 23, emailDigest: true })).toHaveLength(0);
  });

  it('refuses an hour outside the day, a fraction, or a string', async () => {
    expect(await errorsFor({ digestHour: 24 })).not.toHaveLength(0);
    expect(await errorsFor({ digestHour: -1 })).not.toHaveLength(0);
    expect(await errorsFor({ digestHour: 9.5 })).not.toHaveLength(0);
    expect(await errorsFor({ digestHour: '9' })).not.toHaveLength(0);
  });

  it('refuses a field that is not part of the settings', async () => {
    expect(await errorsFor({ userId: 'someone-else' })).not.toHaveLength(0);
  });
});
