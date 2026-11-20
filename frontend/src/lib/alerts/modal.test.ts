import { OPEN_ALERTS_EVENT, alertsRequestFromSearch, openAlertsModal } from './modal';

describe('openAlertsModal', () => {
  it('tells whoever listens what to open', () => {
    const seen: unknown[] = [];
    const listener = (event: Event) => seen.push((event as CustomEvent).detail);
    window.addEventListener(OPEN_ALERTS_EVENT, listener);
    openAlertsModal({ tab: 'matches', ruleId: 'r1' });
    openAlertsModal();
    window.removeEventListener(OPEN_ALERTS_EVENT, listener);
    expect(seen).toEqual([{ tab: 'matches', ruleId: 'r1' }, {}]);
  });
});

describe('alertsRequestFromSearch', () => {
  it('reads the digest email link, with or without one alert', () => {
    expect(alertsRequestFromSearch('?alerts=1')).toEqual({ tab: 'matches' });
    expect(alertsRequestFromSearch('?alerts=1&alert=r1')).toEqual({ tab: 'matches', ruleId: 'r1' });
  });

  it('asks for nothing otherwise', () => {
    expect(alertsRequestFromSearch('')).toBeNull();
    expect(alertsRequestFromSearch('?q=solar')).toBeNull();
  });
});
