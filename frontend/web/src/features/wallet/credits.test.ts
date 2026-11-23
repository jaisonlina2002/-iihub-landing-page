import { creditUi, fetchCreditState, parseCreditSummary, topUpRoute } from './credits';

jest.mock('@/shared/api-client/client', () => ({
  ApiError: class extends Error {
    readonly status?: number;
    constructor(message: string, options: { status?: number } = {}) {
      super(message);
      this.status = options.status;
    }
  },
  apiClient: { get: jest.fn() },
  // The modules under test turn any failure into a message to show.
  getErrorMessage: (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.'),
}));

import { ApiError, apiClient } from '@/shared/api-client/client';

const good = { accountType: 'individual', balance: 3, canPublish: true };

describe('credit check (M2-5-PST-04)', () => {
  describe('parseCreditSummary: contract mismatches land on unknown, never on guessed numbers', () => {
    it('accepts the agreed shape for both account sides', () => {
      expect(parseCreditSummary(good)).toEqual(good);
      expect(parseCreditSummary({ accountType: 'organization', balance: 5, canPublish: false })).toEqual({
        accountType: 'organization',
        balance: 5,
        canPublish: false,
      });
    });

    it('refuses missing fields', () => {
      expect(parseCreditSummary({ balance: 2, canPublish: true })).toBeNull();
      expect(parseCreditSummary({ accountType: 'individual', canPublish: true })).toBeNull();
      expect(parseCreditSummary({ accountType: 'individual', balance: 2 })).toBeNull();
      expect(parseCreditSummary({})).toBeNull();
    });

    it('refuses an account type it does not know', () => {
      expect(parseCreditSummary({ accountType: 'team', balance: 2, canPublish: true })).toBeNull();
      expect(parseCreditSummary({ balance: 2, canPublish: true })).toBeNull();
    });

    it('refuses non-numbers, fractions and negatives', () => {
      expect(parseCreditSummary({ accountType: 'individual', balance: '2', canPublish: true })).toBeNull();
      expect(parseCreditSummary({ accountType: 'individual', balance: 2.5, canPublish: true })).toBeNull();
      expect(parseCreditSummary({ accountType: 'individual', balance: -1, canPublish: true })).toBeNull();
    });

    it('accepts an institution account', () => {
      expect(parseCreditSummary({ ...good, accountType: 'institution' })).toMatchObject({ accountType: 'institution' });
    });

    it('refuses a computed canPublish: only a boolean from the server passes', () => {
      expect(parseCreditSummary({ ...good, canPublish: 'yes' })).toBeNull();
      expect(parseCreditSummary({ ...good, canPublish: 1 })).toBeNull();
    });

    it('refuses anything that is not an object at all', () => {
      expect(parseCreditSummary(null)).toBeNull();
      expect(parseCreditSummary('ready')).toBeNull();
      expect(parseCreditSummary(undefined)).toBeNull();
    });
  });

  describe('fetchCreditState: one client, distinct states, mock only outside production', () => {
    /** A real-endpoint answer, for the mocked apiClient below. */
    const resolved = (data: unknown) =>
      (apiClient.get as jest.Mock).mockResolvedValueOnce({ data });
    /** An ApiError-shaped rejection, as the axios interceptor throws. */
    const failed = (status: number | undefined, message: string) =>
      (apiClient.get as jest.Mock).mockRejectedValueOnce(new ApiError(message, { status }));

    beforeEach(() => {
      (apiClient.get as jest.Mock).mockReset();
      delete process.env.NEXT_PUBLIC_USE_REAL_CREDIT_CHECK;
      (process.env as { NODE_ENV?: string }).NODE_ENV = 'test';
    });

    it('keeps production honest while the real endpoint is not switched on', async () => {
      (process.env as { NODE_ENV?: string }).NODE_ENV = 'production';
      await expect(fetchCreditState()).resolves.toEqual({ status: 'unknown' });
      expect(apiClient.get).not.toHaveBeenCalled();
    });

    it('serves the dev-only mock for development, with a balance that can be set for a session', async () => {
      (process.env as { NODE_ENV?: string }).NODE_ENV = 'development';
      process.env.NEXT_PUBLIC_MOCK_CREDIT_BALANCE = '4';
      await expect(fetchCreditState()).resolves.toEqual({
        status: 'ready',
        summary: { accountType: 'individual', balance: 4, canPublish: true },
      });
      expect(apiClient.get).not.toHaveBeenCalled();
    });

    it('goes to the real endpoint when the switch is set, whatever the environment', async () => {
      process.env.NEXT_PUBLIC_USE_REAL_CREDIT_CHECK = '1';
      resolved(good);
      await expect(fetchCreditState()).resolves.toMatchObject({
        status: 'ready',
        summary: { accountType: 'individual', balance: 3, canPublish: true },
      });
    });

    it('tells a contract mismatch from a working endpoint with unknown', async () => {
      process.env.NEXT_PUBLIC_USE_REAL_CREDIT_CHECK = '1';
      resolved({ credits: 2 });
      await expect(fetchCreditState()).resolves.toEqual({ status: 'unknown' });
    });

    it('maps a 401 onto its own expired state', async () => {
      process.env.NEXT_PUBLIC_USE_REAL_CREDIT_CHECK = '1';
      failed(401, 'API responded with 401 Unauthorized');
      await expect(fetchCreditState()).resolves.toEqual({ status: 'expired' });
    });

    it('keeps a 404 (endpoint not built yet) quiet', async () => {
      process.env.NEXT_PUBLIC_USE_REAL_CREDIT_CHECK = '1';
      failed(404, 'API responded with 404 Not Found');
      await expect(fetchCreditState()).resolves.toEqual({ status: 'unknown' });
    });

    it('names a network failure its own state, with the client message', async () => {
      process.env.NEXT_PUBLIC_USE_REAL_CREDIT_CHECK = '1';
      failed(undefined, 'Cannot reach the API. The server refused the connection.');
      await expect(fetchCreditState()).resolves.toMatchObject({
        status: 'unreachable',
        message: 'Cannot reach the API. The server refused the connection.',
      });
    });

    it('hands other server failures to the screen with their message', async () => {
      process.env.NEXT_PUBLIC_USE_REAL_CREDIT_CHECK = '1';
      failed(500, 'API responded with 500 Internal Server Error');
      await expect(fetchCreditState()).resolves.toMatchObject({
        status: 'error',
        message: 'API responded with 500 Internal Server Error',
      });
    });

    it('maps an unusual throw onto unreachable rather than crashing the screen', async () => {
      process.env.NEXT_PUBLIC_USE_REAL_CREDIT_CHECK = '1';
      (apiClient.get as jest.Mock).mockRejectedValueOnce(new Error('odd'));
      await expect(fetchCreditState()).resolves.toMatchObject({ status: 'unreachable' });
    });
  });

  describe('creditUi: the server is the authority', () => {
    it('stays silent while the API has not answered', () => {
      const ui = creditUi({ status: 'unknown' });
      expect(ui.show).toBe(false);
      expect(ui.note).toBe('');
    });

    it('shows each side its own balance', () => {
      const individual = creditUi({
        status: 'ready',
        summary: { accountType: 'individual', balance: 5, canPublish: true },
      });
      expect(individual.note).toBe('Individual balance: 5 credits.');
      const org = creditUi({
        status: 'ready',
        summary: { accountType: 'organization', balance: 1, canPublish: true },
      });
      expect(org.note).toBe('Organization balance: 1 credit.');
    });

    it('flags the zero-balance state with the top-up explanation', () => {
      const ui = creditUi({
        status: 'ready',
        summary: { accountType: 'organization', balance: 0, canPublish: false },
      });
      expect(ui).toMatchObject({ show: true, blocked: true, zero: true });
      expect(ui.note).toBe('You are out of credits (Organization balance: 0).');
    });

    it('shows a non-zero refusal as a server decision, not an empty wallet', () => {
      const ui = creditUi({
        status: 'ready',
        summary: { accountType: 'individual', balance: 3, canPublish: false },
      });
      expect(ui).toMatchObject({ show: true, blocked: true, zero: false });
      expect(ui.note).toBe('You cannot publish right now. Your individual balance is 3 credits.');
    });
  });

  describe('topUpRoute: nothing is hard-coded before Product approves a route', () => {
    const KEY = 'NEXT_PUBLIC_TOPUP_ROUTE';

    afterEach(() => {
      delete process.env[KEY];
    });

    it('returns null while no route is approved', () => {
      delete process.env[KEY];
      expect(topUpRoute()).toBeNull();
    });

    it('returns the approved route, trimmed, never empty', () => {
      process.env[KEY] = '  /credits/top-up  ';
      expect(topUpRoute()).toBe('/credits/top-up');
      process.env[KEY] = '   ';
      expect(topUpRoute()).toBeNull();
    });
  });
});
