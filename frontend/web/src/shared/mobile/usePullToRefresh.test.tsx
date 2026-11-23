import { act, fireEvent, render, screen } from '@testing-library/react';

import PullToRefreshIndicator from '@/shared/mobile/PullToRefreshIndicator';

import { MIN_REFRESH_MS, PULL_MAX, PULL_THRESHOLD, usePullToRefresh } from '@/shared/mobile/usePullToRefresh';

function Harness({ onRefresh, disabled = false }: { onRefresh: () => Promise<unknown>; disabled?: boolean }) {
  const pull = usePullToRefresh({ onRefresh, disabled });
  return <PullToRefreshIndicator pull={pull} />;
}

const touch = (clientX: number, clientY: number) => ({ touches: [{ clientX, clientY }] });
const indicator = () => screen.getByTestId('pull-indicator');

/** A finger that goes down at (100, 100), moves down by `dy`, and lets go. */
const drag = (dy: number, { release = true, dx = 0 }: { release?: boolean; dx?: number } = {}) => {
  fireEvent.touchStart(document, touch(100, 100));
  fireEvent.touchMove(document, touch(100 + dx, 100 + dy));
  if (release) fireEvent.touchEnd(document);
};

describe('usePullToRefresh', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true, writable: true });
  });
  afterEach(() => jest.useRealTimers());

  it('shows nothing until the page is pulled', () => {
    render(<Harness onRefresh={jest.fn(async () => undefined)} />);
    expect(indicator()).toHaveAttribute('data-state', 'idle');
    expect(indicator()).toHaveStyle({ height: '0px' });
  });

  it('grows with the pull, with resistance, and says "Pull to refresh" then "Release to refresh"', () => {
    render(<Harness onRefresh={jest.fn(async () => undefined)} />);

    drag(80, { release: false }); // 80px of finger = 40px of page
    expect(indicator()).toHaveAttribute('data-state', 'pulling');
    expect(indicator()).toHaveStyle({ height: '40px' });
    expect(screen.getByText('Pull to refresh')).toBeInTheDocument();

    fireEvent.touchMove(document, touch(100, 100 + 2 * PULL_THRESHOLD + 10));
    expect(indicator()).toHaveAttribute('data-state', 'ready');
    expect(screen.getByText('Release to refresh')).toBeInTheDocument();

    fireEvent.touchMove(document, touch(100, 600));
    expect(indicator()).toHaveStyle({ height: `${PULL_MAX}px` }); // never pulled further than the maximum
  });

  it('does nothing when let go before the threshold', () => {
    const onRefresh = jest.fn(async () => undefined);
    render(<Harness onRefresh={onRefresh} />);

    drag(60);
    expect(onRefresh).not.toHaveBeenCalled();
    expect(indicator()).toHaveAttribute('data-state', 'idle');
  });

  it('refreshes when let go past the threshold, shows "Refreshing…", and goes away when it is done', async () => {
    let finish: () => void = () => undefined;
    const onRefresh = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<Harness onRefresh={onRefresh} />);

    drag(2 * PULL_THRESHOLD + 20);
    expect(indicator()).toHaveAttribute('data-state', 'refreshing');
    expect(screen.getByText('Refreshing…')).toBeInTheDocument();
    expect(indicator()).toHaveStyle({ height: `${PULL_THRESHOLD}px` });
    await act(async () => undefined);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    await act(async () => {
      finish();
      await jest.advanceTimersByTimeAsync(MIN_REFRESH_MS);
    });
    expect(indicator()).toHaveAttribute('data-state', 'idle');
  });

  it('keeps the loader up for a moment even when the refresh is instant, so it does not flicker', async () => {
    render(<Harness onRefresh={jest.fn(async () => undefined)} />);
    drag(2 * PULL_THRESHOLD + 20);
    await act(async () => undefined);
    expect(indicator()).toHaveAttribute('data-state', 'refreshing');

    await act(async () => {
      await jest.advanceTimersByTimeAsync(MIN_REFRESH_MS);
    });
    expect(indicator()).toHaveAttribute('data-state', 'idle');
  });

  it('comes back to idle, and can be used again, even if the refresh fails', async () => {
    const onRefresh = jest.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(undefined);
    render(<Harness onRefresh={onRefresh as never} />);

    drag(2 * PULL_THRESHOLD + 20);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(MIN_REFRESH_MS);
    });
    expect(indicator()).toHaveAttribute('data-state', 'idle');

    drag(2 * PULL_THRESHOLD + 20);
    await act(async () => undefined);
    expect(onRefresh).toHaveBeenCalledTimes(2);
  });

  it('ignores a second pull while one refresh is running', async () => {
    const onRefresh = jest.fn(() => new Promise<void>(() => undefined));
    render(<Harness onRefresh={onRefresh} />);
    drag(2 * PULL_THRESHOLD + 20);
    await act(async () => undefined);
    drag(2 * PULL_THRESHOLD + 20);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('leaves a page that is not at the top alone', () => {
    (window as unknown as { scrollY: number }).scrollY = 120;
    const onRefresh = jest.fn(async () => undefined);
    render(<Harness onRefresh={onRefresh} />);

    drag(2 * PULL_THRESHOLD + 20);
    expect(onRefresh).not.toHaveBeenCalled();
    expect(indicator()).toHaveAttribute('data-state', 'idle');
  });

  it('leaves sideways swipes (the filter pills) and upward scrolling alone', () => {
    const onRefresh = jest.fn(async () => undefined);
    render(<Harness onRefresh={onRefresh} />);

    drag(40, { dx: 90 });
    expect(onRefresh).not.toHaveBeenCalled();
    fireEvent.touchStart(document, touch(100, 300));
    fireEvent.touchMove(document, touch(100, 200));
    fireEvent.touchEnd(document);
    expect(onRefresh).not.toHaveBeenCalled();
    expect(indicator()).toHaveAttribute('data-state', 'idle');
  });

  it('does nothing while disabled (a card is open over the page)', () => {
    const onRefresh = jest.fn(async () => undefined);
    render(<Harness onRefresh={onRefresh} disabled />);

    drag(2 * PULL_THRESHOLD + 20);
    expect(onRefresh).not.toHaveBeenCalled();
    expect(indicator()).toHaveAttribute('data-state', 'idle');
  });

  it('stops the browser\'s own pull-to-refresh while it is on, and puts that back when it is not', () => {
    const { unmount } = render(<Harness onRefresh={jest.fn(async () => undefined)} />);
    expect(document.documentElement.style.overscrollBehaviorY).toBe('contain');
    unmount();
    expect(document.documentElement.style.overscrollBehaviorY).toBe('');
  });
});
