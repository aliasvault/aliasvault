import type { ImportedAlias } from './ImportedAlias';
import type { ImportedAttachment } from './ImportedAttachment';
import type { ImportedCreditcard } from './ImportedCreditcard';
import type { ImportedCustomField, ImportedCustomFieldSection } from './ImportedCustomField';
import type { ImportedIdentity } from './ImportedIdentity';
import type { ImportedPasskey } from './ImportedPasskey';
import type { ImportedTwoFactorCode } from './ImportedTwoFactorCode';
import type { ImportedWifi } from './ImportedWifi';
import type { ItemEntity } from '../../shared/VaultEntities';
import type { ItemType } from '@aliasvault/models/vault';

/**
 * A credential in the intermediary import format.
 */
export type ImportedCredential = {
  /** Service name (e.g. "Facebook", "Gmail"). */
  ServiceName?: string | null;
  ServiceUrls?: string[] | null;
  Username?: string | null;
  Password?: string | null;
  Email?: string | null;
  /** The 2FA codes of the item. */
  TwoFactorCodes?: ImportedTwoFactorCode[] | null;
  Notes?: string | null;
  CreatedAt?: Date | null;
  UpdatedAt?: Date | null;
  /** Favicon bytes, populated from .avux imports or other sources that provide logo data. */
  FaviconBytes?: Uint8Array | null;
  Alias?: ImportedAlias | null;
  /** Folder path from the source (e.g. "Business" or "Personal/Work"). */
  FolderPath?: string | null;
  /** The item type. If null, defaults to Login or Alias (when alias data is present). */
  ItemType?: ItemType | null;
  Creditcard?: ImportedCreditcard | null;
  Identity?: ImportedIdentity | null;
  Wifi?: ImportedWifi | null;
  Passkeys?: ImportedPasskey[] | null;
  Tags?: string[] | null;
  Attachments?: ImportedAttachment[] | null;
  /** The custom fields outside a section of the source. */
  CustomFieldValues?: ImportedCustomField[] | null;
  /** The sections of the source with their custom fields, stored after the fields above. */
  CustomFieldSections?: ImportedCustomFieldSection[] | null;
  /**
   * The full item from an AliasVault export. When set, the writer stores this item graph instead of rebuilding one
   * from the fields above, which then only serve the preview and the duplicate check. This is used primarily for the
   * .avux and .avex file formats which contains much more detailed item data compared to e.g. CSV.
   */
  AliasVaultItem?: ItemEntity | null;
};
