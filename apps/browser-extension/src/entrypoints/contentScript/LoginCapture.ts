/**
 * Content script side of the save prompt: reports submitted logins and whether the login form is still on the page
 * to the background, and shows the prompt the background decides on. Runs in every frame, the prompt only in the top frame.
 */

import { getFilledVaultItem } from '@/entrypoints/contentScript/Form';
import { removeSavePrompt, showSavePrompt } from '@/entrypoints/contentScript/SavePrompt';

import { logFailure } from '@/utils/Diagnostics';
import { LoginCapture, LoginFormWatcher } from '@/utils/loginCapture';
import type { CapturedLogin, PendingLoginPromptResponse } from '@/utils/loginCapture';
import { onMessage, sendMessage } from '@/utils/messaging/ExtensionMessaging';

import { t } from '@/i18n/StandaloneI18n';

/** How long a page gets to finish loading before its login form is looked for. */
const PAGE_LOAD_TIMEOUT_MS = 4000;

/** Extra time after loading for a page that renders its login form from script. */
const PAGE_SETTLE_MS = 400;

/** The longest wait for the document's body. */
const BODY_WAIT_MAX_MS = 10000;

/**
 * What the content script entry point provides.
 */
type LoginCaptureHost = {
  /** Whether the extension was reloaded or removed, after which nothing may run. */
  isInvalid: () => boolean;
  /** Creates, once, the element the prompt is drawn in. */
  getPromptContainer: () => Promise<HTMLElement>;
};

/**
 * Wait until the document has a body. False for a document still without one once parsed (XML, SVG) or after BODY_WAIT_MAX_MS.
 */
async function waitForBody(): Promise<boolean> {
  const deadline = Date.now() + BODY_WAIT_MAX_MS;
  while (!document.body && document.readyState === 'loading' && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  return document.body !== null;
}

/**
 * Wait until the page has loaded and had a moment to render, or the timeout passes.
 */
async function waitForPageSettled(): Promise<void> {
  if (document.readyState !== 'complete') {
    await new Promise<void>(resolve => {
      window.addEventListener('load', () => resolve(), { once: true });
      setTimeout(resolve, PAGE_LOAD_TIMEOUT_MS);
    });
  }
  await new Promise(resolve => setTimeout(resolve, PAGE_SETTLE_MS));
}

/**
 * Start capturing logins in this frame and, in the top frame, showing the save prompt.
 * @param host - Access to the content script context and the prompt container.
 */
export async function initializeLoginCapture(host: LoginCaptureHost): Promise<void> {
  const isTopFrame = window.top === window;

  /**
   * Show or remove the prompt as the background answered.
   */
  const apply = async (response: PendingLoginPromptResponse): Promise<void> => {
    if (!isTopFrame || host.isInvalid()) {
      return;
    }
    if (response.hide) {
      removeSavePrompt();
    }
    // The prompt is mounted next to the body, which a restored prompt can arrive before.
    if (!response.prompt || !await waitForBody()) {
      return;
    }

    await showSavePrompt(await host.getPromptContainer(), {
      prompt: response.prompt,
      /**
       * Save the pending login and return the error to show, if any.
       */
      onSave: async (serviceName) => {
        try {
          const result = await sendMessage('LOGIN_CAPTURE_SAVE', { serviceName });
          return result.success ? null : result.error ?? await t('common.errors.unknownErrorTryAgain');
        } catch (error) {
          logFailure('[AliasVault] Error saving login', error);
          return t('common.errors.unknownErrorTryAgain');
        }
      },
      /**
       * Turn the prompt off for this site.
       */
      onNeverSave: () => void sendMessage('LOGIN_CAPTURE_DISMISS', { never: true }).catch(error => logFailure('[AliasVault] Error blocking the save prompt for a site', error)),
      /**
       * Drop the pending login.
       */
      onDismiss: () => void sendMessage('LOGIN_CAPTURE_DISMISS', { never: false }).catch(error => logFailure('[AliasVault] Error dismissing the save prompt', error)),
    });
  };

  /**
   * Tell the background whether this frame shows a login form.
   */
  const report = async (loginFormPresent: boolean): Promise<void> => {
    try {
      await apply(await sendMessage('LOGIN_CAPTURE_REPORT_FORM_STATE', { loginFormPresent, documentLoadedAt: performance.timeOrigin }));
    } catch (error) {
      logFailure('[AliasVault] Error reporting the login form state', error);
    }
  };

  /**
   * Hand a captured login to the background, with the vault item that filled its username.
   */
  const stage = async (login: CapturedLogin): Promise<void> => {
    try {
      await sendMessage('LOGIN_CAPTURE_STAGE', { ...login, filledItem: login.username ? getFilledVaultItem(login.username) : null });
    } catch (error) {
      logFailure('[AliasVault] Error storing a captured login', error);
    }
  };

  if (isTopFrame) {
    onMessage('LOGIN_CAPTURE_SHOW_PROMPT', ({ data }) => void apply({ prompt: data }));
    onMessage('LOGIN_CAPTURE_HIDE_PROMPT', () => removeSavePrompt());

    // A prompt the user has not answered yet comes back on every page load, before the page has settled.
    void sendMessage('LOGIN_CAPTURE_GET_PROMPT').then(apply).catch(error => logFailure('[AliasVault] Error restoring the save prompt', error));
  }

  if (!await waitForBody() || host.isInvalid()) {
    return;
  }

  const detector = new LoginCapture(document);
  let lastLogin: CapturedLogin | null = null;

  const watcher = new LoginFormWatcher(document, () => detector.hasVisiblePasswordField(), {
    /**
     * The login form left the page, so the login succeeded.
     */
    onGone: (): void => {
      if (lastLogin) {
        // Sent again because the submission is withdrawn when the form stays for a while first.
        void stage(lastLogin).then(() => report(false));
      }
    },
    /**
     * The login form is still there, so the login does not count as submitted.
     */
    onStillPresent: (): void => {
      if (lastLogin) {
        void stage({ ...lastLogin, submitted: false });
      }
    },
    /**
     * The login form came back, so it was only hidden while the login was checked.
     */
    onReappeared: (): void => void report(true),
  });

  detector.onLoginCapture((login) => {
    if (host.isInvalid()) {
      return;
    }

    // Sent right away, before a form submission unloads the page.
    void stage(login);
    if (login.password) {
      lastLogin = login;
      watcher.start();
    }
  });
  detector.initialize();

  await waitForPageSettled();
  if (!host.isInvalid()) {
    await report(detector.hasVisiblePasswordField());
  }
}
