import { act, render, screen } from '@testing-library/react';

import { ACTIVE_WITHIN_MS, IDLE_TIMEOUT_MS, IDLE_WARNING_MS, REFRESH_AFTER_MS, useSessionKeepAlive } from './useSessionKeepAlive';

function Probe({ onSignOut }: { onSignOut?: () => void } = {}) {
  const idle = useSessionKeepAlive(onSignOut);
  return <span data-testid="state">{idle.warning ? 'warning' : 'ok'}</span>;
}

const MINUTE = 60 * 1000;

class MockBroadcastChannel {
  static instances: MockBroadcastChannel[] = [];
  name: string;
  onmessage: ((event: MessageEvent) => void) | null = null;
  postMessage = jest.fn();
  close = jest.fn();
  constructor(name: string) {
    this.name = name;
    MockBroadcastChannel.instances.push(this);
  }
}

describe('useSessionKeepAlive: stay signed in while someone is using the screen', () => {
  const fetchMock = jest.fn();
  const originalBroadcastChannel = global.BroadcastChannel;

  beforeEach(() => {
    jest.useFakeTimers();
    window.localStorage.clear();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true });
    global.fetch = fetchMock as unknown as typeof fetch;
    MockBroadcastChannel.instances = [];
    (global as unknown as { BroadcastChannel: typeof BroadcastChannel }).BroadcastChannel =
      MockBroadcastChannel as unknown as typeof BroadcastChannel;
  });
  afterEach(() => {
    jest.useRealTimers();
    if (originalBroadcastChannel) {
      (global as unknown as { BroadcastChannel: typeof BroadcastChannel }).BroadcastChannel = originalBroadcastChannel;
    } else {
      delete (global as unknown as { BroadcastChannel?: typeof BroadcastChannel }).BroadcastChannel;
    }
  });

  const refreshCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/auth/refresh'));
  const activityCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/session/activity'));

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
    // Only the refresh fails; the activity ping (M2-6-16A) still goes out.
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).endsWith('/api/auth/refresh')) throw new Error('offline');
      return { ok: true };
    });
    render(<Probe />);
    for (let minute = 0; minute < 24; minute += 1) {
      window.dispatchEvent(new Event('pointerdown'));
      await act(async () => {
        jest.advanceTimersByTime(MINUTE);
      });
    }
    expect(refreshCalls().length).toBeGreaterThanOrEqual(2);
  });

  // M2-6-16A: the server measures the idle window against real user action,
  // so the browser tells it. A refresh is a background request and never
  // counts, so without this ping an active reader would still be signed out.
  it('tells the server the person is still there, at most every five minutes', async () => {
    render(<Probe />);
    for (let minute = 0; minute < 21; minute += 1) {
      window.dispatchEvent(new Event('pointerdown'));
      await act(async () => {
        jest.advanceTimersByTime(MINUTE);
      });
    }
    expect(activityCalls().length).toBeGreaterThanOrEqual(1);
    expect(activityCalls().length).toBeLessThanOrEqual(Math.ceil(21 / 5));
    expect(activityCalls()[0][1]).toMatchObject({ method: 'POST', credentials: 'include' });
  });

  it('does not ping for a screen nobody has touched', async () => {
    render(<Probe />);
    // The first half hour still counts as active - the person was just there.
    await act(async () => {
      jest.advanceTimersByTime(ACTIVE_WITHIN_MS + MINUTE);
    });
    const afterActive = activityCalls().length;
    // After that, an untouched screen is not reported any more.
    await act(async () => {
      jest.advanceTimersByTime(90 * MINUTE);
    });
    expect(activityCalls().length).toBe(afterActive);
  });

  // M2-6-17: the warning, five minutes before the session would end.
  it('warns five minutes before the session ends, and not before', async () => {
    render(<Probe />);
    expect(screen.getByTestId('state')).toHaveTextContent('ok');

    await act(async () => {
      jest.advanceTimersByTime(IDLE_WARNING_MS - MINUTE);
    });
    expect(screen.getByTestId('state')).toHaveTextContent('ok');

    await act(async () => {
      jest.advanceTimersByTime(2 * MINUTE);
    });
    expect(screen.getByTestId('state')).toHaveTextContent('warning');
  });

  it('takes the warning away as soon as the person does something', async () => {
    render(<Probe />);
    await act(async () => {
      jest.advanceTimersByTime(IDLE_WARNING_MS + MINUTE);
    });
    expect(screen.getByTestId('state')).toHaveTextContent('warning');

    await act(async () => {
      window.dispatchEvent(new Event('pointerdown'));
    });
    expect(screen.getByTestId('state')).toHaveTextContent('ok');
  });

  it('stops warning once the hour is up', async () => {
    render(<Probe />);
    await act(async () => {
      jest.advanceTimersByTime(IDLE_WARNING_MS + MINUTE);
    });
    expect(screen.getByTestId('state')).toHaveTextContent('warning');

    await act(async () => {
      jest.advanceTimersByTime(IDLE_TIMEOUT_MS - IDLE_WARNING_MS);
    });
    expect(screen.getByTestId('state')).toHaveTextContent('ok');
  });

  it('TC_SESS_011: signing out in one tab signs out all open tabs', async () => {
    const onSignOut = jest.fn();
    render(<Probe onSignOut={onSignOut} />);
    expect(MockBroadcastChannel.instances.length).toBeGreaterThan(0);
    const channel = MockBroadcastChannel.instances[0];
    await act(async () => {
      channel.onmessage?.({ data: { type: 'signout' } } as MessageEvent);
    });
    expect(onSignOut).toHaveBeenCalled();
  });
});
