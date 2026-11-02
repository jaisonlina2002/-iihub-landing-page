import { RECENT_REFRESH_MS, refreshSessionOnce } from './sessionRefresh';

/** A stand-in for navigator.locks: callers run one after another, like the real one. */
function installLocks() {
  let tail: Promise<unknown> = Promise.resolve();
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: (_name: string, callback: () => Promise<boolean>) => {
        const result = tail.then(callback);
        tail = result.catch(() => undefined);
        return result;
      },
    },
  });
}

describe('refreshSessionOnce: refreshes never overlap', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete (navigator as unknown as { locks?: unknown }).locks;
  });

  it('shares one request between callers in the same tab', async () => {
    let calls = 0;
    const perform = async () => {
      calls += 1;
      return true;
    };
    const results = await Promise.all([refreshSessionOnce(perform), refreshSessionOnce(perform), refreshSessionOnce(perform)]);
    expect(results).toEqual([true, true, true]);
    expect(calls).toBe(1);
  });

  it('does not refresh again when a refresh just happened (another tab got there first)', async () => {
    window.localStorage.setItem('i2hub:last-refresh', String(Date.now()));
    let calls = 0;
    const ok = await refreshSessionOnce(async () => {
      calls += 1;
      return true;
    });
    expect(ok).toBe(true);
    expect(calls).toBe(0);
  });

  it('refreshes when the last refresh is old, and records it for other tabs', async () => {
    window.localStorage.setItem('i2hub:last-refresh', String(Date.now() - RECENT_REFRESH_MS - 1000));
    let calls = 0;
    await refreshSessionOnce(async () => {
      calls += 1;
      return true;
    });
    expect(calls).toBe(1);
    expect(Date.now() - Number(window.localStorage.getItem('i2hub:last-refresh'))).toBeLessThan(RECENT_REFRESH_MS);
  });

  it('with locks available, a second refresh right after the first reuses it instead of asking again', async () => {
    installLocks();
    let running = 0;
    let worst = 0;
    let calls = 0;
    const perform = async () => {
      calls += 1;
      running += 1;
      worst = Math.max(worst, running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      running -= 1;
      return true;
    };
    const first = refreshSessionOnce(perform);
    await first;
    const second = refreshSessionOnce(perform);
    await second;
    expect(worst).toBe(1);
    expect(calls).toBe(1);
  });

  it('records nothing when the refresh fails', async () => {
    const ok = await refreshSessionOnce(async () => false);
    expect(ok).toBe(false);
    expect(window.localStorage.getItem('i2hub:last-refresh')).toBeNull();
  });
});
