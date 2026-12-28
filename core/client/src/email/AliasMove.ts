import { sharingErrorMessage, type SharingTranslate } from '../sharing/SharingView';

import { hasPrivateEmailAddress } from './PrivateEmailAddresses';

import type { BulkMoveSummary } from '../items/BulkItemActions';
import type { VaultSync } from '../sync/VaultSync';
import type { LeavingEmail } from '../sync/VaultSyncEngine';

/**
 * A move into or out of a shared folder that waits for the user to confirm it, with the email aliases that move along.
 */
export type PendingItemMove = { summary: BulkMoveSummary; aliases: LeavingEmail[] };

/** How many aliases the move dialog lists before it counts the rest. */
export const MAX_LISTED_ALIASES = 3;

/**
 * The move to confirm: an email address is an alias when it is on one of the server's own domains.
 * @param summary - the move
 * @param emails - the login emails of the items that change manifest
 * @param privateEmailDomains - the server's own email domains
 */
export function pendingItemMove(summary: BulkMoveSummary, emails: LeavingEmail[], privateEmailDomains: readonly string[]): PendingItemMove {
  return { summary, aliases: emails.filter(email => hasPrivateEmailAddress([email.address], privateEmailDomains)) };
}

/**
 * Let the aliases of a confirmed move go along in the vault write that moves the items.
 * @param transfer - the sync engine's alias transfer
 * @param move - the confirmed move
 * @param t - the host's translation function
 * @returns The message to show when the aliases could not move and the items must stay too, or null
 */
export async function moveAliases(transfer: VaultSync['transferEmailClaim'], { summary, aliases }: PendingItemMove, t: SharingTranslate): Promise<string | null> {
  if (aliases.length === 0) {
    return null;
  }
  const result = await transfer({ manifestId: summary.targetManifestId, aliases, withItems: true });
  return result.success ? null : sharingErrorMessage(result.apiErrorCode, t) ?? t('common.errors.unknownErrorTryAgain');
}
