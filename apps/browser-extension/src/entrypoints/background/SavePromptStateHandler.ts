/**
 * Holds the login captured in each tab until the user answers the save prompt.
 * The state lives in the background so it survives page loads, and in session storage so it survives a service worker restart.
 */

import { extractRootDomain } from '@aliasvault/client/rust/RustCore';

import { StorageKeys } from '@/utils/constants/storageKeys';
import type { PendingLoginPrompt } from '@/utils/loginDetector';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';

import { storage } from '#imports';

/** How long a captured login waits for its next step or for the user's answer. */
const PENDING_LOGIN_LIFETIME_MS = 5 * 60 * 1000;

/**
 * A login captured in a tab that has not been saved or dismissed yet.
 */
export type PendingLogin = {
  username: string;
  password: string;
  url: string;
  domain: string;
  suggestedName: string;
  /** The vault item that filled the username, which may be saved for another site. */
  filledItem: ItemRef | null;
  /** The host of the tab's top page at capture, which differs from `domain` for a login inside an iframe. */
  tabDomain: string;
  /** The frame the login was captured in. */
  frameId: number;
  submittedAt: number | null;
  committedAt: number | null;
  updatedAt: number;
  /** What the prompt shows, set on commit. */
  prompt: PendingLoginPrompt | null;
  /** The item whose password the prompt updates, for an update prompt. */
  item: ItemRef | null;
};

/** Pending logins by tab id, loaded from session storage on first use. */
let pendingLogins: Map<number, PendingLogin> | null = null;

/**
 * Load the pending logins, dropping the expired ones.
 */
async function load(): Promise<Map<number, PendingLogin>> {
  if (!pendingLogins) {
    const stored = await storage.getItem<Record<string, PendingLogin>>(StorageKeys.PENDING_LOGIN_CAPTURES) ?? {};
    pendingLogins = new Map(Object.entries(stored).map(([tabId, login]) => [Number(tabId), login]));
  }

  for (const [tabId, login] of pendingLogins) {
    if (Date.now() - login.updatedAt > PENDING_LOGIN_LIFETIME_MS) {
      pendingLogins.delete(tabId);
    }
  }

  return pendingLogins;
}

/**
 * Write the pending logins to session storage.
 */
async function persist(logins: Map<number, PendingLogin>): Promise<void> {
  await storage.setItem(StorageKeys.PENDING_LOGIN_CAPTURES, Object.fromEntries(logins));
}

/**
 * Get the pending login of a tab.
 */
export async function getPendingLogin(tabId: number): Promise<PendingLogin | null> {
  return (await load()).get(tabId) ?? null;
}

/**
 * Store the pending login of a tab.
 */
export async function setPendingLogin(tabId: number, login: PendingLogin): Promise<void> {
  const logins = await load();
  logins.set(tabId, { ...login, updatedAt: Date.now() });
  await persist(logins);
}

/**
 * Drop the pending login of a tab.
 */
export async function clearPendingLogin(tabId: number): Promise<void> {
  const logins = await load();
  if (logins.delete(tabId)) {
    await persist(logins);
  }
}

/**
 * Drop the pending login of every tab. Called on vault lock and logout.
 */
export function clearAllSavePromptState(): void {
  pendingLogins = new Map();
  void storage.removeItem(StorageKeys.PENDING_LOGIN_CAPTURES);
}

/**
 * Whether a save prompt stored on `stateDomain` may be shown on `currentDomain` (same host or same root domain).
 * @param stateDomain - The hostname the prompt was persisted on.
 * @param currentDomain - The hostname of the page asking for the prompt.
 * @returns True when the prompt may be restored.
 */
export async function isRelatedDomain(stateDomain: string, currentDomain: string): Promise<boolean> {
  if (stateDomain === currentDomain) {
    return true;
  }
  if (!stateDomain || !currentDomain) {
    return false;
  }
  const [stateRoot, currentRoot] = await Promise.all([extractRootDomain(stateDomain), extractRootDomain(currentDomain)]);
  return stateRoot === currentRoot;
}
