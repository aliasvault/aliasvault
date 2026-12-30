/**
 * Decides when a login captured on a page is offered for saving, and saves it.
 *
 * A capture is stored per tab as soon as the user submits it. It turns into a prompt once the frame that captured it,
 * or the next page of the tab, reports that the login form is gone. Only the top frame shows and answers the prompt.
 */

import { handleBlockLoginSaveForDomain, handleIsLoginSaveBlocked } from '@/entrypoints/background/ContentSettingsHandler';
import { clearPendingLogin, getPendingLogin, isRelatedDomain, setPendingLogin, type PendingLogin } from '@/entrypoints/background/SavePromptStateHandler';
import { classifyCapturedLogin, handleCheckAuthStatus, handleGetEncryptionKey, saveCapturedLogin, updateItemLogin } from '@/entrypoints/background/VaultMessageHandler';

import { logFailure } from '@/utils/Diagnostics';
import { LocalPreferencesService } from '@/utils/LocalPreferencesService';
import type { PendingLoginPromptResponse, StagedLogin } from '@/utils/loginCapture';
import { sendMessage } from '@/utils/messaging/ExtensionMessaging';
import type { SaveLoginResponse } from '@/utils/types/messaging/SaveLoginResponse';

/** A login form that comes back this soon after it left was only hidden while the login was checked. */
const REAPPEAR_WINDOW_MS = 10000;

/** How long the save prompt shows before it dismisses itself, counted across page loads. */
const PROMPT_DISMISS_MS = 15000;

/**
 * The frame a login capture message came from, as supplied by the browser.
 */
export type LoginCaptureSender = {
  tabId: number;
  frameId: number;
  frameHost: string | null;
  tabHost: string | null;
};

/** Runs the handlers one at a time, so a report never reads a capture that is still being stored. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Run a handler after the ones before it have finished.
 */
function serialized<T>(handler: () => Promise<T>): Promise<T> {
  const result = queue.then(handler, handler);
  queue = result.catch(() => undefined);
  return result;
}

/**
 * Whether the vault can take a login right now.
 */
async function isVaultReady(): Promise<boolean> {
  const status = await handleCheckAuthStatus();
  return status.isLoggedIn && !status.isVaultLocked && !status.requiresLegacySqliteBlobMigration && !status.requiresManifestMigration && !status.error;
}

/**
 * Whether the tab's top page may show the prompt of a pending login: it is on the login's site, or on the site that embedded it.
 */
async function isShownOnTopPage(login: PendingLogin, sender: LoginCaptureSender): Promise<boolean> {
  const topHost = sender.frameId === 0 ? sender.frameHost : sender.tabHost;
  return topHost !== null && (await isRelatedDomain(login.domain, topHost) || await isRelatedDomain(login.tabDomain, topHost));
}

/**
 * Hand an answer to the top frame: as the reply when it asked, else as a message.
 */
async function deliver(login: PendingLogin, sender: LoginCaptureSender, response: PendingLoginPromptResponse): Promise<PendingLoginPromptResponse> {
  if (!await isShownOnTopPage(login, sender)) {
    return { prompt: null };
  }
  if (sender.frameId === 0) {
    return response;
  }

  const target = { tabId: sender.tabId, frameId: 0 };
  const push = response.prompt ? sendMessage('LOGIN_CAPTURE_SHOW_PROMPT', response.prompt, target) : sendMessage('LOGIN_CAPTURE_HIDE_PROMPT', undefined, target);
  push.catch(error => logFailure('[AliasVault] Could not reach the top frame for the save prompt', error));
  return { prompt: null };
}

/**
 * Store a login the user submitted, merging it with an earlier step of the same login.
 * @param login - The captured login, or the same login with `submitted` false to withdraw the submission.
 * @param sender - The frame that captured it.
 */
export function handleStageLoginCapture(login: StagedLogin, sender: LoginCaptureSender): Promise<void> {
  return serialized(async () => {
    const domain = login.domain.toLowerCase();
    if (!sender.frameHost || !await isRelatedDomain(domain, sender.frameHost)) {
      return;
    }
    if (!await LocalPreferencesService.getLoginSaveEnabled() || await handleGetEncryptionKey() === null) {
      return;
    }

    const existing = await getPendingLogin(sender.tabId);
    const prior = existing && await isRelatedDomain(existing.domain, domain) ? existing : null;

    // A step without a username or password takes it from the earlier step, unless that was for another account.
    const sameAccount = !prior || !login.username || !prior.username || prior.username === login.username;
    const username = login.username || prior?.username || '';
    const password = login.password || (sameAccount ? prior?.password ?? '' : '');
    const filledItem = login.filledItem ?? (prior?.username === username ? prior.filledItem ?? null : null);
    const unchanged = prior !== null && prior.username === username && prior.password === password;

    if (!login.submitted) {
      if (unchanged && prior.committedAt === null) {
        await setPendingLogin(sender.tabId, { ...prior, submittedAt: null });
      }
      return;
    }
    if (unchanged && prior.committedAt !== null) {
      return;
    }
    if (prior?.committedAt) {
      await deliver(prior, sender, { prompt: null, hide: true });
    }

    await setPendingLogin(sender.tabId, {
      username,
      password,
      url: login.url,
      domain,
      suggestedName: login.suggestedName,
      filledItem,
      tabDomain: sender.tabHost ?? domain,
      frameId: sender.frameId,
      submittedAt: Date.now(),
      committedAt: null,
      updatedAt: Date.now(),
      prompt: null,
      item: null,
    });
  });
}

/**
 * Turn a submitted login into a prompt, unless the vault already has it or the site is excluded.
 * @returns The login with its prompt, or null when there is nothing to offer.
 */
async function commit(login: PendingLogin, tabId: number): Promise<PendingLogin | null> {
  if (!await LocalPreferencesService.getLoginSaveEnabled() || !await isVaultReady()) {
    return null;
  }

  const match = await handleIsLoginSaveBlocked(login.domain) ? { kind: 'none' as const } : await classifyCapturedLogin(login);
  if (match.kind === 'none') {
    await clearPendingLogin(tabId);
    return null;
  }

  const committed: PendingLogin = {
    ...login,
    committedAt: Date.now(),
    item: match.kind === 'new' ? null : match.item,
    prompt: {
      kind: match.kind,
      username: login.username,
      name: match.kind === 'new' ? login.suggestedName : match.itemName,
      domain: login.domain,
      logo: match.logo,
      sharedFolder: match.kind === 'new' ? null : match.sharedFolder,
      dismissAt: Date.now() + PROMPT_DISMISS_MS,
      dismissAfterMs: PROMPT_DISMISS_MS,
    },
  };
  await setPendingLogin(tabId, committed);
  return committed;
}

/**
 * Take a frame's report on whether it shows a login form, which decides whether the pending login succeeded.
 * @param data - Whether a login form is on the page, and when the reporting document started loading.
 * @param sender - The reporting frame.
 * @returns The prompt for the top frame to show, when the top frame is the one reporting.
 */
export function handleReportLoginFormState(data: { loginFormPresent: boolean; documentLoadedAt: number }, sender: LoginCaptureSender): Promise<PendingLoginPromptResponse> {
  return serialized(async () => {
    let login = await getPendingLogin(sender.tabId);
    if (!login) {
      return { prompt: null };
    }

    // The capturing frame knows, and so does a top page that loaded after the submission.
    const fromCapturingFrame = sender.frameId === login.frameId;
    const authoritative = fromCapturingFrame || (sender.frameId === 0 && login.submittedAt !== null && data.documentLoadedAt > login.submittedAt);

    try {
      if (login.committedAt === null) {
        if (!authoritative || login.submittedAt === null || data.loginFormPresent || !login.password) {
          return { prompt: null };
        }
        login = await commit(login, sender.tabId);
        if (!login) {
          return { prompt: null };
        }
      } else if (fromCapturingFrame && data.loginFormPresent && Date.now() - login.committedAt < REAPPEAR_WINDOW_MS) {
        await setPendingLogin(sender.tabId, { ...login, submittedAt: null, committedAt: null, prompt: null, item: null });
        return await deliver(login, sender, { prompt: null, hide: true });
      }
    } catch (error) {
      logFailure('[AliasVault] Error deciding on the save prompt', error);
      return { prompt: null };
    }

    return deliver(login, sender, { prompt: login.prompt });
  });
}

/**
 * Get the prompt a freshly loaded top page must show again.
 */
export function handleGetPendingLoginPrompt(sender: LoginCaptureSender): Promise<PendingLoginPromptResponse> {
  return serialized(async () => {
    const login = await getPendingLogin(sender.tabId);
    if (sender.frameId !== 0 || !login?.prompt || !await LocalPreferencesService.getLoginSaveEnabled() || await handleGetEncryptionKey() === null) {
      return { prompt: null };
    }
    if (login.prompt.dismissAt <= Date.now()) {
      await clearPendingLogin(sender.tabId);
      return { prompt: null };
    }
    return deliver(login, sender, { prompt: login.prompt });
  });
}

/**
 * Save the pending login of the tab: as a new item, or into the matched item.
 * @param data - The item name the user chose, for a new item.
 */
export function handleSavePendingLogin(data: { serviceName: string }, sender: LoginCaptureSender): Promise<SaveLoginResponse> {
  return serialized(async () => {
    const login = await getPendingLogin(sender.tabId);
    if (sender.frameId !== 0 || !login?.prompt) {
      return { success: false };
    }

    const result = login.item ? await updateItemLogin(login.item, login.username, login.password) : await saveCapturedLogin({ ...login, serviceName: data.serviceName });
    if (result.success) {
      await clearPendingLogin(sender.tabId);
    }
    return result;
  });
}

/**
 * Drop the pending login of the tab, optionally turning the prompt off for its site.
 * @param data - Whether the user chose "Never for this site".
 */
export function handleDismissPendingLogin(data: { never: boolean }, sender: LoginCaptureSender): Promise<void> {
  return serialized(async () => {
    const login = await getPendingLogin(sender.tabId);
    if (sender.frameId !== 0 || !login) {
      return;
    }
    if (data.never) {
      await handleBlockLoginSaveForDomain(login.domain);
    }
    await clearPendingLogin(sender.tabId);
  });
}
