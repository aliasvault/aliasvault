/**
 * Types for login detection and credential saving functionality.
 */

import type { ItemRef } from '@aliasvault/client/database/ItemRef';

/**
 * Login credentials captured from a page. Username or password may be empty for one step of a multi-step login.
 */
export type CapturedLogin = {
  username: string;
  password: string;
  url: string;
  domain: string;
  timestamp: number;
  suggestedName: string;
  submitted: boolean;
};

/**
 * A captured login as the content script reports it, with the vault item that filled its username, if any.
 */
export type StagedLogin = CapturedLogin & { filledItem: ItemRef | null };

/**
 * Callback type for login capture events.
 */
export type LoginCaptureCallback = (login: CapturedLogin) => void;

/**
 * What the save prompt shows for a pending login. The password stays in the background.
 */
export type PendingLoginPrompt = {
  kind: 'new' | 'update' | 'complete';
  username: string;
  name: string;
  domain: string;
  logo: string | null;
  /** The shared folder the login is saved into, or null for the personal vault. */
  sharedFolder: string | null;
  dismissAt: number;
  dismissAfterMs: number;
};

/**
 * Answer to a content script asking about the pending login of its tab.
 */
export type PendingLoginPromptResponse = {
  prompt: PendingLoginPrompt | null;
  hide?: boolean;
};

/**
 * Options for showing the save prompt.
 */
export type SavePromptOptions = {
  prompt: PendingLoginPrompt;
  onSave: (serviceName: string) => Promise<string | null>;
  onNeverSave: () => void;
  onDismiss: () => void;
};
