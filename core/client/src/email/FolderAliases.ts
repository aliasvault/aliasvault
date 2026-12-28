import { hasPrivateEmailAddress } from './PrivateEmailAddresses';

import type { FolderRepository } from '../database/repositories/FolderRepository';
import type { SharingTranslate } from '../sharing/SharingView';
import type { TranslationKey } from '@aliasvault/i18n';

/** The vault client's read of a folder's login emails. */
type FolderEmails = { folders: Pick<FolderRepository, 'getLoginEmails'> };

/**
 * Whether a folder holds email aliases. True when that cannot be told, so a warning about them is never left out by mistake.
 * @param vault - the vault client, or null when the folder cannot be read
 * @param privateEmailDomains - the server's own email domains, if known
 * @param manifestId - the folder's manifest
 * @param folderId - the folder, or null for the whole manifest
 */
export async function folderHasAliases(vault: FolderEmails | null, privateEmailDomains: readonly string[] | undefined, manifestId: string, folderId: string | null): Promise<boolean> {
  if (!vault || !privateEmailDomains) {
    return true;
  }
  try {
    const emails = await vault.folders.getLoginEmails(manifestId, folderId);
    return hasPrivateEmailAddress(emails.map(email => email.address), privateEmailDomains);
  } catch {
    return true;
  }
}

/**
 * A message, followed by a sentence about email aliases when there are any.
 * @param message - the translated message
 * @param aliasKey - the sentence about the aliases
 * @param hasAliases - whether there are aliases
 * @param t - the host's translation function
 */
export function withAliasNotice(message: string, aliasKey: TranslationKey, hasAliases: boolean, t: SharingTranslate): string {
  return hasAliases ? `${message} ${t(aliasKey)}` : message;
}
