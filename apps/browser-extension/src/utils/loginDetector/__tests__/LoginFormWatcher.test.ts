import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { LoginFormWatcher } from '../LoginFormWatcher';

describe('LoginFormWatcher', () => {
  let present: boolean;
  let watcher: LoginFormWatcher;
  const callbacks = { onGone: vi.fn(), onStillPresent: vi.fn(), onReappeared: vi.fn() };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    present = true;
    watcher = new LoginFormWatcher(() => present, callbacks);
  });

  afterEach(() => {
    watcher.stop();
    vi.useRealTimers();
  });

  it('should report the form gone once it has stayed away', () => {
    watcher.start();
    vi.advanceTimersByTime(1000);
    present = false;

    vi.advanceTimersByTime(200);
    expect(callbacks.onGone).not.toHaveBeenCalled();

    vi.advanceTimersByTime(600);
    expect(callbacks.onGone).toHaveBeenCalledTimes(1);
    expect(callbacks.onStillPresent).not.toHaveBeenCalled();
  });

  it('should not report the form gone when it is only hidden briefly', () => {
    watcher.start();
    present = false;
    vi.advanceTimersByTime(200);
    present = true;
    vi.advanceTimersByTime(3000);

    expect(callbacks.onGone).not.toHaveBeenCalled();
  });

  it('should report a form that stays as still present, once', () => {
    watcher.start();
    vi.advanceTimersByTime(12000);

    expect(callbacks.onStillPresent).toHaveBeenCalledTimes(1);
    expect(callbacks.onGone).not.toHaveBeenCalled();
  });

  it('should still report the form gone after it was reported as still present', () => {
    watcher.start();
    vi.advanceTimersByTime(8000);
    present = false;
    vi.advanceTimersByTime(3000);

    expect(callbacks.onStillPresent).toHaveBeenCalledTimes(1);
    expect(callbacks.onGone).toHaveBeenCalledTimes(1);
  });

  it('should report a form that comes back shortly after it left', () => {
    watcher.start();
    present = false;
    vi.advanceTimersByTime(3000);
    expect(callbacks.onGone).toHaveBeenCalledTimes(1);

    present = true;
    vi.advanceTimersByTime(1000);
    expect(callbacks.onReappeared).toHaveBeenCalledTimes(1);
  });

  it('should stop watching after a while', () => {
    watcher.start();
    vi.advanceTimersByTime(40000);
    present = false;
    vi.advanceTimersByTime(10000);

    expect(callbacks.onGone).not.toHaveBeenCalled();
  });
});
