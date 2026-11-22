import { fetchWalletHistory, parseWalletPage, walletEntryTitle, walletAccountName, type WalletEntry } from './wallet';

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

const get = apiClient.get as jest.Mock;

const entry = (overrides: Partial<WalletEntry> = {}): WalletEntry => ({
  id: 'e1',
  amount: -1,
  reason: 'publish',
  postId: 'p1',
  postTitle: 'My project',
  createdAt: '2026-01-02T00:00:00.000Z',
  ...overrides,
});

describe('wallet history (M2-5-PST-04B)', () => {
  describe('parseWalletPage: contract mismatches land on unknown, never on guessed numbers', () => {
    const good = {
      accountType: 'individual',
      balance: 2,
      total: 20,
      entries: [entry()],
    };

    it('accepts the agreed shape', () => {
      expect(parseWalletPage(good)).toEqual(good);
      expect(parseWalletPage({ ...good, accountType: 'organization', balance: 0, total: 0, entries: [] })).toEqual({
        accountType: 'organization',
        balance: 0,
        total: 0,
        entries: [],
      });
    });

    it('refuses missing fields, a non-array of entries, or anything not an object', () => {
      expect(parseWalletPage({ ...good, balance: undefined })).toBeNull();
      expect(parseWalletPage({ ...good, total: '20' })).toBeNull();
      expect(parseWalletPage({ ...good, entries: 'none' })).toBeNull();
      expect(parseWalletPage(null)).toBeNull();
      expect(parseWalletPage('ready')).toBeNull();
      expect(parseWalletPage(undefined)).toBeNull();
    });

    it('refuses a negative or fractional balance and unknown account types', () => {
      expect(parseWalletPage({ ...good, balance: -1 })).toBeNull();
      expect(parseWalletPage({ ...good, balance: 2.5 })).toBeNull();
      expect(parseWalletPage({ ...good, accountType: 'team' })).toBeNull();
    });

    it('rejects the whole page when one entry is broken', () => {
      expect(parseWalletPage({ ...good, entries: [{ id: 'e1' }] })).toBeNull();
      expect(parseWalletPage({ ...good, entries: [{ ...entry(), amount: 'publish' }] })).toBeNull();
      expect(parseWalletPage({ ...good, entries: [{ ...entry(), postId: 7 }] })).toBeNull();
      expect(parseWalletPage({ ...good, entries: [{ ...entry(), createdAt: '' }] })).toBeNull();
    });

    it('accepts entries the contract allows: no post linked, no title', () => {
      expect(parseWalletPage({ ...good, entries: [entry({ reason: 'dev_seed', postId: null, postTitle: null, amount: 3 })] })).toEqual({
        ...good,
        entries: [entry({ reason: 'dev_seed', postId: null, postTitle: null, amount: 3 })],
      });
    });
  });

  describe('fetchWalletHistory: every failure keeps a distinct state', () => {
    it('asks for one page with limit and offset, through the session cookie', async () => {
      get.mockResolvedValueOnce({ data: { accountType: 'individual', balance: 0, total: 0, entries: [] } });
      await fetchWalletHistory(20, 0);

      expect(get).toHaveBeenCalledWith('/api/posts/credits/history?limit=20&offset=0');
      expect(get.mock.calls[0][1]?.withCredentials ?? true).toBeTruthy();
    });

    it('maps each failure onto its own state', async () => {
      get.mockRejectedValueOnce(new ApiError('gone', { status: 401 }));
      await expect(fetchWalletHistory(20, 0)).resolves.toEqual({ status: 'expired' });

      get.mockRejectedValueOnce(new ApiError('no', { status: 404 }));
      await expect(fetchWalletHistory(20, 0)).resolves.toEqual({ status: 'unknown' });

      get.mockRejectedValueOnce(new ApiError('huge', { status: 500 }));
      await expect(fetchWalletHistory(20, 0)).resolves.toEqual({ status: 'error', message: 'huge' });

      get.mockRejectedValueOnce(new ApiError('timeout'));
      await expect(fetchWalletHistory(20, 0)).resolves.toEqual({ status: 'unreachable', message: 'timeout' });

      get.mockRejectedValueOnce(new Error('boom'));
      await expect(fetchWalletHistory(20, 0)).resolves.toEqual({ status: 'unreachable', message: 'Something went wrong. Please try again.' });
    });

    it('returns unknown when the answer does not match the contract', async () => {
      get.mockResolvedValueOnce({ data: { balance: -3 } });
      await expect(fetchWalletHistory(20, 0)).resolves.toEqual({ status: 'unknown' });
    });
  });

  describe('labels and sides', () => {
    const base = { id: 'e1', createdAt: '2026-01-02T00:00:00.000Z', postId: null as string | null, postTitle: null as string | null };

    it('says what each ledger row means in words', () => {
      expect(walletEntryTitle({ ...base, amount: -1, reason: 'publish', postTitle: 'My project', postId: 'p' })).toBe(
        'Published a post: My project',
      );
      expect(walletEntryTitle({ ...base, amount: -1, reason: 'publish' })).toBe('Published a post');
      expect(walletEntryTitle({ ...base, amount: 10, reason: 'dev_seed' })).toBe('Credits added');
      expect(walletEntryTitle({ ...base, amount: 10, reason: 'top_up' })).toBe('Credits added');
      expect(walletEntryTitle({ ...base, amount: 1, reason: 'refund' })).toBe('Refund');
      expect(walletEntryTitle({ ...base, amount: 1, reason: 'adjustment' })).toBe('Adjustment');
      // An unknown reason shows itself; nothing is invented.
      expect(walletEntryTitle({ ...base, amount: 1, reason: 'promo' })).toBe('promo');
    });

    it('names each side', () => {
      expect(walletAccountName('individual')).toBe('Individual');
      expect(walletAccountName('organization')).toBe('Organization');
      expect(walletAccountName('institution')).toBe('Institution');
    });
  });
});
