import { useCallback, useEffect, useRef } from 'react';

/** How long clicks are ignored after the window opens, and again after each ignored click. */
const CLICK_GUARD_MS = 300;

/**
 * Wrap a click action so it is ignored while the window is just opening. Each ignored click restarts the wait, so a click aimed at
 * the page (the second half of a double-click, or fast repeated clicking) never lands on a button as the window appears.
 */
export function useClickGuard(): (action: () => void) => () => void {
  const readyAt = useRef(Number.POSITIVE_INFINITY);

  useEffect(() => {
    readyAt.current = performance.now() + CLICK_GUARD_MS;
  }, []);

  return useCallback((action: () => void) => (): void => {
    const now = performance.now();
    if (now < readyAt.current) {
      readyAt.current = now + CLICK_GUARD_MS;
      return;
    }
    action();
  }, []);
}
