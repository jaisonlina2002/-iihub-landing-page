import { creditUi, parseCreditSummary, topUpRoute } from './credits';

const good = { credits: 2, postCost: 1, canPublish: true };

describe('credit pre-flight (M2-5-PST-04)', () => {
  describe('parseCreditSummary: contract mismatches land on unknown, never on guessed numbers', () => {
    it('accepts the agreed shape', () => {
      expect(parseCreditSummary(good)).toEqual(good);
      expect(parseCreditSummary({ credits: 0, postCost: 1, canPublish: false })).toEqual({
        credits: 0,
        postCost: 1,
        canPublish: false,
      });
    });

    it('refuses missing fields', () => {
      expect(parseCreditSummary({ credits: 2, canPublish: true })).toBeNull();
      expect(parseCreditSummary({ credits: 2, postCost: 1 })).toBeNull();
      expect(parseCreditSummary({})).toBeNull();
    });

    it('refuses non-numbers, fractions and negatives', () => {
      expect(parseCreditSummary({ credits: '2', postCost: 1, canPublish: true })).toBeNull();
      expect(parseCreditSummary({ credits: 2.5, postCost: 1, canPublish: true })).toBeNull();
      expect(parseCreditSummary({ credits: -1, postCost: 1, canPublish: true })).toBeNull();
      expect(parseCreditSummary({ credits: 2, postCost: 0.5, canPublish: true })).toBeNull();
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

  describe('creditUi: the server is the authority', () => {
    it('stays silent while the API has not answered', () => {
      const ui = creditUi({ status: 'unknown' });
      expect(ui.show).toBe(false);
      expect(ui.note).toBe('');
    });

    it('reports a fine balance with the server numbers', () => {
      const ui = creditUi({ status: 'ready', summary: { credits: 5, postCost: 1, canPublish: true } });
      expect(ui).toMatchObject({ show: true, blocked: false, zero: false, note: 'You have 5 credits and publishing costs 1.' });
    });

    it('uses the singular for one credit', () => {
      const ui = creditUi({ status: 'ready', summary: { credits: 1, postCost: 1, canPublish: true } });
      expect(ui.note).toBe('You have 1 credit and publishing costs 1.');
    });

    it('flags the zero-balance state with the top-up explanation', () => {
      const ui = creditUi({ status: 'ready', summary: { credits: 0, postCost: 1, canPublish: false } });
      expect(ui).toMatchObject({ show: true, blocked: true, zero: true });
    });

    it('shows a non-zero refusal as a server decision, not an empty wallet', () => {
      const ui = creditUi({ status: 'ready', summary: { credits: 3, postCost: 1, canPublish: false } });
      expect(ui).toMatchObject({ show: true, blocked: true, zero: false });
      expect(ui.note).toBe('Publishing is not available right now (3 credits · costs 1).');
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
