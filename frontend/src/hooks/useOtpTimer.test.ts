import { formatTime, mapOtpFailure } from './useOtpTimer';

describe('OTP Controller Logic Verification', () => {
  test('formatTime pads minutes and seconds properly', () => {
    expect(formatTime(59)).toBe('00:59');
    expect(formatTime(5)).toBe('00:05');
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(65)).toBe('01:05');
  });

  test('mapOtpFailure correctly maps status codes', () => {
    expect(mapOtpFailure({ status: 401 }).flag).toBe('wrong-otp');
    expect(mapOtpFailure({ status: 410 }).flag).toBe('expired-otp');
    expect(
      mapOtpFailure({ status: 429, retryAfterSeconds: 45 }).message
    ).toContain('00:45');
  });

  test('mapOtpFailure handles explicit backend codes', () => {
    expect(mapOtpFailure({ code: 'ACCOUNT_LOCKED' }).flag).toBe(
      'account-locked'
    );
    expect(mapOtpFailure({ code: 'OTP_INVALID' }).flag).toBe('wrong-otp');
  });
});
