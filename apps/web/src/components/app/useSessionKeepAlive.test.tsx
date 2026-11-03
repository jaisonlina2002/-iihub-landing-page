import { act, render } from '@testing-library/react';

import { ACTIVE_WITHIN_MS, REFRESH_AFTER_MS, useSessionKeepAlive } from './useSessionKeepAlive';

function Probe() {
  useSessionKeepAlive();
  return null;
}

const MINUTE = 60 * 1000;

describe('useSessionKeepAlive: stay signed in while someone is using the screen', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    window.localStorage.clear();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true });
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  afterEach(() => jest.useRealTimers());

  const refreshCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/auth/refresh'));

  it('refreshes once the sign-in cookie is getting old, after recent activity', async () => {
    render(<Probe />);
    // Keep touching the screen so the person counts as active the whole time.
    for (let minute = 0; minute < 21; minute += 1) {
      window.dispatchEvent(new Event('pointerdown'));
      await act(async () => {
        jest.advanceTimersByTime(MINUTE);
      });
    }
    expect(refreshCalls()).toHaveLength(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', credentials: 'include' });
  });

  it('does not refresh before the cookie is old', async () => {
    render(<Probe />);
    window.dispatchEvent(new Event('keydown'));
    await act(async () => {
      jest.advanceTimersByTime(REFRESH_AFTER_MS - 2 * MINUTE);
    });
    expect(refreshCalls()).toHaveLength(0);
  });

  it('does not keep a screen alive that nobody has touched', async () => {
    render(<Probe />);
    // Opening the screen counts as activity, so one refresh at 20 minutes is fine;
    // after 30 minutes with no touch there are no more, however long it stays open.
    await act(async () => {
      jest.advanceTimersByTime(ACTIVE_WITHIN_MS + 90 * MINUTE);
    });
    expect(refreshCalls()).toHaveLength(1);
  });

  it('shrugs off a failed refresh and tries again later', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    render(<Probe />);
    for (let minute = 0; minute < 24; minute += 1) {
      window.dispatchEvent(new Event('pointerdown'));
      await act(async () => {
        jest.advanceTimersByTime(MINUTE);
      });
    }
    expect(refreshCalls().length).toBeGreaterThanOrEqual(2);
  });
});
