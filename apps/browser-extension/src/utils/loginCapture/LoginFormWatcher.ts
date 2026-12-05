/** The shortest time between two checks while the page keeps changing. */
const MIN_CHECK_INTERVAL_MS = 200;

/** How often the page is checked without a reported change, for changes inside a shadow root, which the observer does not see. */
const FALLBACK_CHECK_MS = 1000;

/** How long the login form must stay away before the login counts as succeeded, to sit out a re-render; a form that comes back later withdraws the prompt. */
const GONE_STABLE_MS = 400;

/** After this long with the form still there, the login counts as not submitted. */
const STILL_PRESENT_MS = 5000;

/** How long after the submission the page is watched. */
const WATCH_MS = 30000;

/** How long after the form went away a form that comes back still withdraws the login. */
const REAPPEAR_WINDOW_MS = 10000;

/**
 * What the watcher reports about the login form after a submission.
 */
export type LoginFormWatcherCallbacks = {
  /** The login form left the page: the login succeeded. */
  onGone: () => void;
  /** The login form is still on the page after a while: the login failed or was never sent. */
  onStillPresent: () => void;
  /** The login form came back shortly after it left: it was only hidden while the login was checked. */
  onReappeared: () => void;
};

/**
 * Decides whether a submitted login succeeded by watching whether the login form leaves the page.
 * This needs no URL change and no network access, so it works on single-page logins.
 *
 * Looking for the form walks the whole page, so it runs shortly after the page changes rather than on a fast timer.
 */
export class LoginFormWatcher {
  private observer: MutationObserver | null = null;
  private fallbackTimer: ReturnType<typeof setInterval> | null = null;
  private checkTimer: ReturnType<typeof setTimeout> | null = null;
  private lastCheckAt = 0;
  private startedAt = 0;
  private goneSince: number | null = null;
  private goneReportedAt: number | null = null;
  private stillPresentReported = false;

  /**
   * Creates a new LoginFormWatcher instance.
   * @param root - The document whose changes trigger a check.
   * @param isLoginFormPresent - Whether the page shows a login form right now.
   * @param callbacks - What to do on each outcome.
   */
  public constructor(private readonly root: Node, private readonly isLoginFormPresent: () => boolean, private readonly callbacks: LoginFormWatcherCallbacks) {}

  /**
   * Start watching after a submission, replacing any earlier watch.
   */
  public start(): void {
    this.stop();
    this.startedAt = Date.now();
    this.goneSince = null;
    this.goneReportedAt = null;
    this.stillPresentReported = false;

    this.observer = new MutationObserver(() => this.scheduleCheck(0));
    this.observer.observe(this.root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    this.fallbackTimer = setInterval(() => this.check(), FALLBACK_CHECK_MS);
  }

  /**
   * Stop watching.
   */
  public stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    if (this.fallbackTimer) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.checkTimer) {
      clearTimeout(this.checkTimer);
      this.checkTimer = null;
    }
  }

  /**
   * Check the page after `delayMs`.
   */
  private scheduleCheck(delayMs: number): void {
    if (this.checkTimer !== null) {
      return;
    }

    const wait = Math.max(delayMs, this.lastCheckAt + MIN_CHECK_INTERVAL_MS - Date.now(), 0);
    this.checkTimer = setTimeout(() => {
      this.checkTimer = null;
      this.check();
    }, wait);
  }

  /**
   * Check the page once and report what changed.
   */
  private check(): void {
    const now = Date.now();
    this.lastCheckAt = now;
    const present = this.isLoginFormPresent();

    if (this.goneReportedAt !== null) {
      if (present) {
        this.callbacks.onReappeared();
        this.start();
      } else if (now - this.goneReportedAt >= REAPPEAR_WINDOW_MS) {
        this.stop();
      }
      return;
    }

    if (present) {
      this.goneSince = null;
      if (!this.stillPresentReported && now - this.startedAt >= STILL_PRESENT_MS) {
        this.stillPresentReported = true;
        this.callbacks.onStillPresent();
      }
    } else {
      this.goneSince ??= now;
      if (now - this.goneSince >= GONE_STABLE_MS) {
        this.goneReportedAt = now;
        this.callbacks.onGone();
        return;
      }
      this.scheduleCheck(this.goneSince + GONE_STABLE_MS - now);
    }

    if (now - this.startedAt >= WATCH_MS) {
      this.stop();
    }
  }
}
