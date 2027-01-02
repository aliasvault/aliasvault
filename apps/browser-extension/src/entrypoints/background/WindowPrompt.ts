import { logFailure } from '@/utils/Diagnostics';

import { browser } from '#imports';

/**
 * A question waiting for the user's answer in an extension window.
 */
type PendingPrompt<TDetails, TAnswer> = {
  details: TDetails;
  tabId?: number;
  windowId?: number;
  settle: (answer: TAnswer) => void;
};

/**
 * Asks the user a question in an extension window, which a web page cannot cover or click through.
 */
export class WindowPrompt<TDetails, TAnswer> {
  private readonly pending = new Map<string, PendingPrompt<TDetails, TAnswer>>();

  /**
   * Set up the prompt for one kind of question.
   * @param route - The popup route of the window, which receives the request id as `requestId`.
   * @param cancelAnswer - The answer for a closed window, a window that failed to open, or a question replaced by a newer one.
   */
  public constructor(private readonly route: string, private readonly cancelAnswer: TAnswer) {}

  /**
   * Open the window and wait for the answer. One question per tab: a newer one replaces an unanswered one.
   */
  public async ask(details: TDetails, tabId: number | undefined): Promise<TAnswer> {
    await this.cancelForTab(tabId);

    const requestId = crypto.randomUUID();
    const url = browser.runtime.getURL('/popup.html') + `#${this.route}?` + new URLSearchParams({ requestId }).toString();

    return new Promise<TAnswer>((resolve) => {
      let closedCheck: ReturnType<typeof setInterval> | undefined;
      const pending: PendingPrompt<TDetails, TAnswer> = {
        details,
        tabId,
        /**
         * Stop watching the window and hand the answer to the waiting caller.
         */
        settle: (answer) => {
          clearInterval(closedCheck);
          resolve(answer);
        },
      };
      this.pending.set(requestId, pending);

      browser.windows.create({ url, type: 'popup', width: 450, height: 600, focused: true }).then(async (created) => {
        pending.windowId = created?.id;
        if (!this.pending.has(requestId)) {
          // Replaced or answered while the window was opening.
          await closeWindow(pending.windowId);
          return;
        }

        // Treat a closed window as a cancel; the poll also keeps the service worker alive while the user decides.
        closedCheck = setInterval(async () => {
          try {
            await browser.windows.get(pending.windowId!);
          } catch {
            await this.settle(requestId, this.cancelAnswer);
          }
        }, 1000);
      }).catch(async (error) => {
        logFailure(`Failed to open the ${this.route} window`, error);
        await this.settle(requestId, this.cancelAnswer);
      });
    });
  }

  /**
   * Cancel the unanswered questions of a tab and close their windows. Returns false when the tab has none.
   */
  public async cancelForTab(tabId: number | undefined): Promise<boolean> {
    let cancelled = false;
    for (const [requestId, pending] of this.pending) {
      if (tabId !== undefined && pending.tabId === tabId) {
        await this.settle(requestId, this.cancelAnswer);
        cancelled = true;
      }
    }
    return cancelled;
  }

  /**
   * What the window shows, or null for an unknown or answered request.
   */
  public getDetails(requestId: string): TDetails | null {
    return this.pending.get(requestId)?.details ?? null;
  }

  /**
   * Answer a pending question and close its window. Returns false for an unknown or answered request.
   */
  public async settle(requestId: string, answer: TAnswer): Promise<boolean> {
    const pending = this.pending.get(requestId);
    if (!pending) {
      return false;
    }

    this.pending.delete(requestId);
    pending.settle(answer);
    await closeWindow(pending.windowId);
    return true;
  }
}

/**
 * Close a prompt window from the background, since window.close() in the page does not work in every browser.
 */
async function closeWindow(windowId: number | undefined): Promise<void> {
  if (windowId === undefined) {
    return;
  }

  try {
    await browser.windows.remove(windowId);
  } catch {
    // Already closed.
  }
}
