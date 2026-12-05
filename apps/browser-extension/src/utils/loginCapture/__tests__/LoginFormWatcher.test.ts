import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { LoginFormWatcher } from '../LoginFormWatcher';

import type { MockMutationObserver } from './TestUtils';

import './TestUtils';

describe('LoginFormWatcher', () => {
  let present: boolean;
  let root: Node;
  let watcher: LoginFormWatcher;
  const isPresent = vi.fn(() => present);
  const callbacks = { onGone: vi.fn(), onStillPresent: vi.fn(), onReappeared: vi.fn() };

  /**
   * Report a change of the page to the watcher's observer.
   */
  const pageChanged = (): void => (root as unknown as { __mutationObserver?: MockMutationObserver }).__mutationObserver?.trigger([]);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    present = true;
    root = {} as Node;
    watcher = new LoginFormWatcher(root, isPresent, callbacks);
  });

  afterEach(() => {
    watcher.stop();
    vi.useRealTimers();
  });

  it('should report the form gone soon after a page change removes it', () => {
    watcher.start();
    vi.advanceTimersByTime(1000);
    present = false;
    pageChanged();

    vi.advanceTimersByTime(200);
    expect(callbacks.onGone).not.toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    expect(callbacks.onGone).toHaveBeenCalledTimes(1);
    expect(callbacks.onStillPresent).not.toHaveBeenCalled();
  });

  it('should still notice the form leaving without a reported page change', () => {
    watcher.start();
    present = false;

    vi.advanceTimersByTime(1000);
    expect(callbacks.onGone).not.toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    expect(callbacks.onGone).toHaveBeenCalledTimes(1);
  });

  it('should not report the form gone when it is only hidden briefly', () => {
    watcher.start();
    present = false;
    pageChanged();
    vi.advanceTimersByTime(100);
    present = true;
    pageChanged();
    vi.advanceTimersByTime(3000);

    expect(callbacks.onGone).not.toHaveBeenCalled();
  });

  it('should check at most once per 200ms while the page keeps changing', () => {
    watcher.start();
    for (let i = 0; i < 10; i++) {
      pageChanged();
      vi.advanceTimersByTime(20);
    }

    expect(isPresent.mock.calls.length).toBeLessThanOrEqual(2);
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
    pageChanged();
    vi.advanceTimersByTime(3000);

    expect(callbacks.onStillPresent).toHaveBeenCalledTimes(1);
    expect(callbacks.onGone).toHaveBeenCalledTimes(1);
  });

  it('should report a form that comes back shortly after it left', () => {
    watcher.start();
    present = false;
    pageChanged();
    vi.advanceTimersByTime(1000);
    expect(callbacks.onGone).toHaveBeenCalledTimes(1);

    present = true;
    pageChanged();
    vi.advanceTimersByTime(300);
    expect(callbacks.onReappeared).toHaveBeenCalledTimes(1);
  });

  it('should stop watching after a while', () => {
    watcher.start();
    vi.advanceTimersByTime(40000);
    present = false;
    pageChanged();
    vi.advanceTimersByTime(10000);

    expect(callbacks.onGone).not.toHaveBeenCalled();
    expect(isPresent).toHaveBeenCalledTimes(30);
  });
});
