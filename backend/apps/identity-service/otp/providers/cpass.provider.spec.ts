import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';

import { CpassOtpProvider } from './cpass.provider';

type FetchArgs = [
  string,
  { method?: string; headers?: Record<string, string>; body?: string },
];
type FetchResponse = {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
};

const configWith = (map: Record<string, string | undefined>) =>
  ({ get: (key: string, def?: string) => map[key] ?? def }) as unknown as ConfigService;

const BASE: Record<string, string | undefined> = {
  CPASS_API_URL: 'cpaas.zoho.in',
  CPASS_CLIENT_SECRET: 'raw-key-value',
  CPASS_FROM_ADDRESS: 'verify@i2hub.in',
};

let fetchMock: jest.Mock<(...args: FetchArgs) => Promise<FetchResponse>>;

const makeProvider = (overrides: Record<string, string | undefined> = {}) =>
  new CpassOtpProvider(configWith({ ...BASE, ...overrides }));

const firstCall = () => {
  const [url, init] = fetchMock.mock.calls[0];
  return { url, init, body: JSON.parse(init?.body ?? '{}') };
};

beforeEach(() => {
  fetchMock = jest.fn(async (..._args: FetchArgs) => ({
    ok: true,
    status: 202,
    text: async () => 'accepted',
  }));
  (globalThis as { fetch: unknown }).fetch = fetchMock;
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('CpassOtpProvider', () => {
  it('TC_AUTH_005: sendEmail POSTs /v1.1/email with Zoho auth + code', async () => {
    await makeProvider().sendEmail('user@example.com', '123456');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const { url, init, body } = firstCall();
    expect(url).toBe('https://cpaas.zoho.in/v1.1/email');
    expect(init?.method).toBe('POST');
    expect(init?.headers?.Authorization).toBe('Zoho-enczapikey raw-key-value');
    expect(body.to[0].email_address.address).toBe('user@example.com');
    expect(body.subject).toContain('123456');
    expect(body.htmlbody).toContain('123456');
    expect(body.htmlbody).toContain('10 minutes');
  });

  it('sends the sign-up email from the code, even when an old template key is still set', async () => {
    await makeProvider({
      CPASS_EMAIL_TEMPLATE_KEY: '2518b.abc.k1.some-uuid.1a120677564',
    }).sendEmail('user@example.com', '654321');

    const { url, body } = firstCall();
    expect(url).toBe('https://cpaas.zoho.in/v1.1/email');
    expect(body.template_key).toBeUndefined();
    expect(body.from.address).toBe('verify@i2hub.in');
    expect(body.subject).toBe('Your I2HUB verification code is 654321');
    expect(body.htmlbody).toContain('654321');
    expect(body.textbody).toContain('654321');
  });

  it('attaches the logo and icon as inline images when their File Cache keys are set', async () => {
    await makeProvider({
      CPASS_INLINE_IMAGES: JSON.stringify({ logo: 'key.logo', lock: 'key.lock', check: 'key.unused' }),
    }).sendEmail('user@example.com', '654321');

    const { body } = firstCall();
    expect(body.htmlbody).toContain('src="cid:logo"');
    // Only the pictures this email uses are sent.
    expect(body.inline_images).toEqual([
      { cid: 'logo', file_cache_key: 'key.logo' },
      { cid: 'lock', file_cache_key: 'key.lock' },
    ]);
  });

  it('still sends when no inline image keys are set (pictures are simply missing)', async () => {
    await makeProvider().sendEmail('user@example.com', '654321');

    expect(firstCall().body.inline_images).toBeUndefined();
  });

  it('greets by first name', async () => {
    await makeProvider().sendEmail('user@example.com', '654321', '  Asha ');

    expect(firstCall().body.htmlbody).toContain('Hi Asha,');
  });

  it('falls back to a neutral greeting when no name is known', async () => {
    await makeProvider().sendEmail('user@example.com', '654321');

    expect(firstCall().body.htmlbody).toContain('Hi there,');
  });

  it('escapes the name in the email body', async () => {
    await makeProvider().sendEmail('user@example.com', '123456', 'A&B');

    expect(firstCall().body.htmlbody).toContain('Hi A&amp;B,');
  });

  it('TC_AUTH_005: non-OK template response throws Otp delivery failed', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: async () => 'invalid template_key',
    });

    await expect(
      makeProvider({ CPASS_EMAIL_TEMPLATE_KEY: 'bad.key' }).sendEmail(
        'a@b.c',
        '111111',
      ),
    ).rejects.toThrow('Otp delivery failed');
  });

  it('TC_AUTH_005: bare host gets https:// prefix', async () => {
    await makeProvider({ CPASS_API_URL: 'cpaas.zoho.in' }).sendEmail(
      'a@b.c',
      '111111',
    );

    expect(firstCall().url).toMatch(/^https:\/\//);
  });

  it('TC_AUTH_005: trailing slashes trimmed from base URL', async () => {
    await makeProvider({ CPASS_API_URL: 'https://cpaas.zoho.in///' }).sendEmail(
      'a@b.c',
      '111111',
    );

    expect(firstCall().url).toBe('https://cpaas.zoho.in/v1.1/email');
  });

  it('TC_AUTH_005: Zoho-prefixed API key passed through as-is', async () => {
    await makeProvider({ CPASS_CLIENT_SECRET: 'Zoho-abc123' }).sendEmail(
      'a@b.c',
      '111111',
    );

    expect(firstCall().init?.headers?.Authorization).toBe('Zoho-abc123');
  });

  it('TC_AUTH_005: from-address falls back to CPASS_DOMAIN', async () => {
    await makeProvider({
      CPASS_FROM_ADDRESS: undefined,
      CPASS_DOMAIN: 'i2hub.in',
    }).sendEmail('a@b.c', '111111');

    expect(firstCall().body.from.address).toBe('no-reply@i2hub.in');
  });

  it('TC_AUTH_005: non-OK email response throws Otp delivery failed', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 401,
      text: async () => 'bad api key',
    });

    await expect(makeProvider().sendEmail('a@b.c', '111111')).rejects.toThrow(
      'Otp delivery failed',
    );
  });

  it('TC_AUTH_005: sendSms no-ops unless CPASS_SMS_ENABLED=true', async () => {
    await makeProvider({ CPASS_SMS_ENABLED: undefined }).sendSms(
      '9876543210',
      '123456',
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('TC_AUTH_005: enabled SMS without sender/template keys skips (M2-3-08)', async () => {
    await makeProvider({ CPASS_SMS_ENABLED: 'true' }).sendSms(
      '9876543210',
      '123456',
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('TC_AUTH_005: sendSms POSTs /v1.1/sms with merge_info when configured', async () => {
    await makeProvider({
      CPASS_SMS_ENABLED: 'true',
      CPASS_SMS_SENDER_KEY: 'sender-key',
      CPASS_SMS_TEMPLATE_KEY: 'template-key',
    }).sendSms('9876543210', '123456');

    const { url, init, body } = firstCall();
    expect(url).toBe('https://cpaas.zoho.in/v1.1/sms');
    expect(init?.method).toBe('POST');
    expect(body.sender_key).toBe('sender-key');
    expect(body.template_key).toBe('template-key');
    expect(body.to[0].mobile_no).toBe('9876543210');
    expect(body.merge_info.code).toBe('123456');
  });

  it('TC_AUTH_005: non-OK SMS response throws Otp delivery failed', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: async () => 'template not approved',
    });

    await expect(
      makeProvider({
        CPASS_SMS_ENABLED: 'true',
        CPASS_SMS_SENDER_KEY: 'sender-key',
        CPASS_SMS_TEMPLATE_KEY: 'template-key',
      }).sendSms('9876543210', '123456'),
    ).rejects.toThrow('Otp delivery failed');
  });
});