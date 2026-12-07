import { AppErrorCode, formatErrorWithCode } from '@aliasvault/client/api/errors/AppErrorCodes';
import { CredentialSortOrder } from '@aliasvault/client/database/repositories/SettingsRepository';
import { countryCode, countryName } from '@aliasvault/client/items/fieldRules/CountryRules';
import { sortItems } from '@aliasvault/client/items/ItemSort';
import { getItemSubtitle, getItemTypeIcon } from '@aliasvault/client/items/ItemTypeRegistry';
import { Gender } from '@aliasvault/models/identity';
import { FieldKey, ItemTypes, getFieldValue, type Item } from '@aliasvault/models/vault';

import { askAutofillSafetyCheck } from '@/entrypoints/background/AutofillSafetyCheckHandler';
import { type FrameSender, secureFrameUrl } from '@/entrypoints/background/FrameSender';
import { createVaultSqliteClient, handleGetEncryptionKey, handleRecordItemUsage, itemLogoSrc } from '@/entrypoints/background/VaultMessageHandler';

import { logFailure } from '@/utils/Diagnostics';
import type { IdentityFillData, IdentityFillResponse } from '@/utils/types/messaging/IdentityFill';
import type { ItemsResponse } from '@/utils/types/messaging/ItemsResponse';

import { getCurrentLanguage, t } from '@/i18n/StandaloneI18n';

/**
 * The fill values of an identity item.
 */
async function toIdentityFillData(item: Item): Promise<IdentityFillData> {
  /**
   * One identity field, trimmed; an empty value is left out.
   */
  const value = (fieldKey: string): string | undefined => getFieldValue(item, fieldKey)?.trim() || undefined;

  const country = value(FieldKey.IdentityCountry);
  const code = countryCode(country) ?? undefined;
  const countryNames = code ? [countryName(code, 'en'), countryName(code, await getCurrentLanguage())] : [country];
  const gender = Object.values(Gender).find(option => option.toLowerCase() === value(FieldKey.IdentityGender)?.toLowerCase());

  return {
    gender,
    firstName: value(FieldKey.IdentityFirstName),
    middleName: value(FieldKey.IdentityMiddleName),
    lastName: value(FieldKey.IdentityLastName),
    company: value(FieldKey.IdentityCompany),
    email: value(FieldKey.IdentityEmail),
    phone: value(FieldKey.IdentityPhone),
    addressLine1: value(FieldKey.IdentityAddressLine1),
    addressLine2: value(FieldKey.IdentityAddressLine2),
    postalCode: value(FieldKey.IdentityPostalCode),
    city: value(FieldKey.IdentityCity),
    state: value(FieldKey.IdentityState),
    countryCode: code,
    countryNames: [...new Set(countryNames.filter((name): name is string => !!name))],
  };
}

/**
 * Whether the asking frame belongs to another site than the page in the tab, which the user may not be aware of.
 */
function isCrossOriginFrame(sender: FrameSender, frameUrl: URL): boolean {
  if (sender.frameId === 0) {
    return false;
  }
  try {
    return !sender.tabUrl || new URL(sender.tabUrl).origin !== frameUrl.origin;
  } catch {
    return true;
  }
}

/**
 * The identity items of the vault as summaries for the in-page popup, last used first. An identity is not tied to a website,
 * so every identity is listed on every page.
 */
export async function handleGetIdentityItems(): Promise<ItemsResponse> {
  if (!await handleGetEncryptionKey()) {
    return { success: false, error: formatErrorWithCode(await t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED) };
  }

  try {
    const identities = sortItems((await createVaultSqliteClient()).items.getAll().filter((item) => item.ItemType === ItemTypes.Identity), CredentialSortOrder.RecentlyUsedFirst);
    const items = identities.map((item) => ({ Id: item.Id, ManifestId: item.ManifestId, Name: item.Name ?? '', LogoSrc: itemLogoSrc(item), TypeIcon: getItemTypeIcon(item), Details: getItemSubtitle(item) }));
    return { success: true, items };
  } catch (error) {
    logFailure('Error getting identity items', error);
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
  }
}

/**
 * Whether the vault holds an identity; false while it is locked.
 */
export async function handleHasIdentityItems(): Promise<boolean> {
  if (!await handleGetEncryptionKey()) {
    return false;
  }

  try {
    return (await createVaultSqliteClient()).items.getAllSummaries().some((item) => item.ItemType === ItemTypes.Identity);
  } catch (error) {
    logFailure('Error checking for identity items', error);
    return false;
  }
}

/**
 * Hand out the fill values of the one identity the user picked in the in-page popup, to a secure frame only. A pick the popup
 * could not verify, or one from a frame of another site, first needs the user's yes in an extension window the page cannot cover.
 *
 * @param message - The identity to fill, and whether the popup asks for a confirmation.
 * @param sender - The sending frame.
 */
export async function handleGetIdentityFill(message: { itemId: string; manifestId: string; confirm?: boolean }, sender: FrameSender): Promise<IdentityFillResponse> {
  if (!await handleGetEncryptionKey()) {
    return { success: false, error: formatErrorWithCode(await t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED) };
  }

  const frameUrl = secureFrameUrl(sender.frameUrl);
  if (!frameUrl || sender.tabId === undefined) {
    return { success: false, cancelled: true };
  }

  try {
    const item = (await createVaultSqliteClient()).items.getById({ Id: message.itemId, ManifestId: message.manifestId });
    if (!item || item.ItemType !== ItemTypes.Identity) {
      return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
    }

    let confirmedByUser = false;
    if (message.confirm === true || isCrossOriginFrame(sender, frameUrl)) {
      const answer = await askAutofillSafetyCheck({
        itemType: item.ItemType,
        itemName: item.Name ?? '',
        itemDetails: getItemSubtitle(item),
        itemUrls: [],
        logoSrc: itemLogoSrc(item) ?? undefined,
        pageHost: frameUrl.hostname,
        matchesPage: true,
      }, sender.tabId);

      // The vault may have been locked while the window was open.
      if (answer === 'cancel' || !await handleGetEncryptionKey()) {
        return { success: false, cancelled: true };
      }
      confirmedByUser = true;
    }

    void handleRecordItemUsage({ itemId: item.Id, manifestId: item.ManifestId, action: 'autofill' });
    return { success: true, identity: await toIdentityFillData(item), confirmedByUser };
  } catch (error) {
    logFailure('Error getting identity fill data', error);
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_READ_FAILED) };
  }
}
