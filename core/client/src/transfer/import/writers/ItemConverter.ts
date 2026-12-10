import { englishTranslations, getTranslation } from '@aliasvault/i18n';
import { FieldKey, FieldTypes, ItemTypes, fieldAppliesToType, getSystemField, itemTypeSupportsPasskeys, itemTypeSupportsTotp, type FieldType, type ItemType } from '@aliasvault/models/vault';

import { CHECKBOX_CHECKED_VALUE } from '../../../items/fieldRules/CheckboxRules';
import { normalizeCardValue } from '../../../items/fieldRules/CreditCardRules';
import { logExpected } from '../../../utilities/Diagnostics';
import { formatDateOnly } from '../../shared/DateTimeUtils';
import { isBlank, nullIfBlank } from '../../shared/StringUtils';
import { buildCustomField, type ImportedCustomField } from '../models/ImportedCustomField';
import { IDENTITY_CUSTOM_FIELDS, IDENTITY_TEXT_FIELD_KEYS, type ImportedIdentity, type ImportedIdentityText } from '../models/ImportedIdentity';
import { normalizeCountry, normalizeGender } from '../readers/FieldParsers';

import { sanitizeTotpSecretKey } from './TotpHelper';

import type { FieldDefinitionEntity, ItemEntity, TotpCodeEntity } from '../../shared/VaultEntities';
import type { ImportedCredential } from '../models/ImportedCredential';
import type { ImportedTwoFactorCode } from '../models/ImportedTwoFactorCode';

/** A system field key and one of its values. */
type SystemValue = [fieldKey: string, value: string | null | undefined];

/**
 * What an item of a type holds of a credential.
 */
type FittedValues = {
  /** The system field values the type has a field for, in credential order. */
  systemValues: [string, string][];
  /** The source's custom fields, plus everything the type has no field for. */
  customFields: ImportedCustomField[];
  /** The 2FA codes, when the type holds them. */
  totpCodes: ImportedTwoFactorCode[];
};

/**
 * Convert one imported credential to a vault item with all its child fields.
 * @param credential - The imported credential
 * @param folderPathToId - Folder paths to folder ids, or null
 * @returns The item
 */
export function convertToItem(credential: ImportedCredential, folderPathToId: Map<string, string> | null): ItemEntity {
  const now = new Date();
  const itemId = crypto.randomUUID();
  const itemType = determineItemType(credential);
  const row = { CreatedAt: credential.CreatedAt ?? now, UpdatedAt: credential.UpdatedAt ?? now, IsDeleted: false };
  const { systemValues, customFields, totpCodes } = fitToType(credential, itemType);

  const item: ItemEntity = {
    Id: itemId,
    Name: credential.ServiceName ?? '',
    ItemType: itemType,
    FolderId: folderPathToId && !isBlank(credential.FolderPath) ? folderPathToId.get(credential.FolderPath) ?? null : null,
    Logo: null,
    ArchivedAt: null,
    IsHiddenFromAutofill: false,
    ...row,
    FieldValues: [],
    FieldHistories: [],
    Attachments: (credential.Attachments ?? []).map(attachment => ({ Id: crypto.randomUUID(), ItemId: itemId, Filename: attachment.Filename, Blob: attachment.Blob, ...row })),
    TotpCodes: totpCodes.flatMap(code => buildTotpCode(code.Secret, code.Name ?? '', itemId, row) ?? []),
    Passkeys: (itemTypeSupportsPasskeys(itemType) ? credential.Passkeys ?? [] : []).map(passkey => ({
      Id: crypto.randomUUID(),
      CredentialId: passkey.CredentialId ?? null,
      ItemId: itemId,
      RpId: passkey.RpId,
      UserHandle: passkey.UserHandle ?? new Uint8Array(0),
      PublicKey: passkey.PublicKey,
      PrivateKey: passkey.PrivateKey,
      PrfKey: passkey.PrfKey ?? null,
      DisplayName: passkey.DisplayName,
      AdditionalData: passkey.AdditionalData ?? null,
      ...row,
    })),
  };

  // The weight of a system value is its position among the values of its field (the URLs of a login).
  const weights = new Map<string, number>();
  for (const [fieldKey, value] of systemValues) {
    const weight = weights.get(fieldKey) ?? 0;
    weights.set(fieldKey, weight + 1);
    item.FieldValues.push({ Id: crypto.randomUUID(), ItemId: itemId, FieldKey: fieldKey, FieldDefinitionId: null, Value: normalizeCardValue(fieldKey, value) ?? value, Weight: weight, ...row });
  }

  /*
   * Values of the same source definition share one definition. A custom field value's weight is the position of its
   * field, since the order decides which section a field is in.
   */
  const definitionsBySourceId = new Map<string, { definition: FieldDefinitionEntity; weight: number }>();
  for (const customField of storedCustomFields(customFields)) {
    let entry = definitionsBySourceId.get(customField.DefinitionId);
    if (!entry) {
      const definition: FieldDefinitionEntity = {
        Id: crypto.randomUUID(),
        Label: customField.Label,
        FieldType: customField.FieldType,
        IsMultiValue: customField.IsMultiValue,
        IsHidden: customField.IsHidden,
        EnableHistory: customField.EnableHistory,
        Weight: customField.Weight,
        ApplicableToTypes: customField.ApplicableToTypes ?? null,
        ...row,
      };
      entry = { definition, weight: definitionsBySourceId.size };
      definitionsBySourceId.set(customField.DefinitionId, entry);
    }

    item.FieldValues.push({ Id: crypto.randomUUID(), ItemId: itemId, FieldDefinition: entry.definition, FieldDefinitionId: entry.definition.Id, FieldKey: null, Value: customField.Value ?? '', Weight: entry.weight, ...row });
  }

  return item;
}

/**
 * The custom fields to store, in order.
 * @param customFields - The custom fields
 * @returns The fields to store
 */
function storedCustomFields(customFields: ImportedCustomField[]): ImportedCustomField[] {
  const filled = customFields.filter(field => !(isBlank(field.Value) && holdsValue(field.FieldType)));
  return filled.filter((field, index) => field.FieldType !== FieldTypes.Section || (index + 1 < filled.length && filled[index + 1].FieldType !== FieldTypes.Section));
}

/**
 * The item with the custom fields above its first section put under a new first section named `sectionName`.
 * @param item - The item to write
 * @param sectionName - The section name, in the user's language
 * @returns The item
 */
export function withCustomFieldSection(item: ItemEntity, sectionName: string): ItemEntity {
  const [first] = item.FieldValues.filter(fieldValue => fieldValue.FieldDefinition).sort((a, b) => a.Weight - b.Weight);
  if (!first || first.FieldDefinition?.FieldType === FieldTypes.Section) {
    return item;
  }

  const row = { CreatedAt: item.CreatedAt, UpdatedAt: item.UpdatedAt, IsDeleted: false };
  const section: FieldDefinitionEntity = { Id: crypto.randomUUID(), Label: sectionName, FieldType: FieldTypes.Section, IsMultiValue: false, IsHidden: false, EnableHistory: false, Weight: 0, ApplicableToTypes: null, ...row };
  return { ...item, FieldValues: [{ Id: crypto.randomUUID(), ItemId: item.Id, FieldDefinition: section, FieldDefinitionId: section.Id, FieldKey: null, Value: '', Weight: first.Weight - 1, ...row }, ...item.FieldValues] };
}

/**
 * Split everything a credential carries into what an item of the type holds.
 * @param credential - The credential
 * @param itemType - The item type
 * @returns The values the item holds
 */
function fitToType(credential: ImportedCredential, itemType: ItemType): FittedValues {
  const filled = systemValuesOf(credential).filter((entry): entry is [string, string] => !isBlank(entry[1]));
  const systemValues = filled.filter(([fieldKey]) => appliesTo(fieldKey, itemType));

  // The values of one system field (the URLs of a login) become one custom field.
  const held = new Set(systemValues.map(([, value]) => value.trim()));
  const movedByKey = new Map<string, string[]>();
  for (const [fieldKey, value] of filled) {
    if (!appliesTo(fieldKey, itemType) && !held.has(value.trim())) {
      held.add(value.trim());
      movedByKey.set(fieldKey, [...(movedByKey.get(fieldKey) ?? []), value]);
    }
  }
  const moved = [...movedByKey].flatMap(([fieldKey, values]) => {
    const field = systemFieldAsCustomField(fieldKey);
    return values.map(value => ({ ...field, Value: value }));
  });

  const holdsTotp = itemTypeSupportsTotp(itemType);
  const codes = credential.TwoFactorCodes ?? [];
  const identityFields = Object.entries(IDENTITY_CUSTOM_FIELDS).map(([property, { label, fieldType }]) => buildCustomField(label, credential.Identity?.[property as keyof typeof IDENTITY_CUSTOM_FIELDS] ?? '', fieldType));
  const totpFields = holdsTotp ? [] : codes.map(code => buildCustomField('TOTP', code.Secret, FieldTypes.Hidden));
  const sections = (credential.CustomFieldSections ?? []).flatMap(section => [buildCustomField(section.Title, '', FieldTypes.Section), ...section.Fields]);

  return {
    systemValues,
    customFields: [...identityFields, ...moved, ...totpFields, ...(credential.CustomFieldValues ?? []), ...sections],
    totpCodes: holdsTotp ? codes : [],
  };
}

/**
 * Every system field value a credential carries, whatever its type; a value the type has no field for becomes a custom field in this order.
 * @param credential - The credential
 * @returns The field keys and values, blank ones included
 */
function systemValuesOf(credential: ImportedCredential): SystemValue[] {
  const card = credential.Creditcard;
  const alias = credential.Alias;
  const identity = normalizedIdentity(credential);
  return [
    ...(Object.entries(IDENTITY_TEXT_FIELD_KEYS) as [ImportedIdentityText, string][]).map(([property, fieldKey]): SystemValue => [fieldKey, identity[property]]),
    [FieldKey.IdentityBirthdate, identity.BirthDate ? formatDateOnly(identity.BirthDate) : null],
    [FieldKey.AliasFirstName, alias?.FirstName],
    [FieldKey.AliasLastName, alias?.LastName],
    [FieldKey.AliasGender, normalizeGender(alias?.Gender)],
    [FieldKey.AliasBirthdate, alias?.BirthDate ? formatDateOnly(alias.BirthDate) : null],
    [FieldKey.CardCardholderName, card?.CardholderName],
    [FieldKey.CardNumber, card?.Number],
    [FieldKey.CardCvv, card?.Cvv],
    [FieldKey.CardPin, card?.Pin],
    [FieldKey.CardExpiryMonth, card?.ExpiryMonth],
    [FieldKey.CardExpiryYear, card?.ExpiryYear],
    [FieldKey.WifiSsid, credential.Wifi?.Ssid],
    [FieldKey.WifiPassword, credential.Wifi?.Password],
    [FieldKey.WifiHidden, credential.Wifi?.Hidden ? CHECKBOX_CHECKED_VALUE : null],
    [FieldKey.LoginUsername, credential.Username],
    [FieldKey.LoginPassword, credential.Password],
    [FieldKey.LoginEmail, credential.Email],
    ...(credential.ServiceUrls ?? []).map((url): SystemValue => [FieldKey.LoginUrl, url]),
    [FieldKey.NotesContent, credential.Notes],
  ];
}

/**
 * Whether an item type has a system field.
 * @param fieldKey - The field key
 * @param itemType - The item type
 * @returns True when the type has the field
 */
function appliesTo(fieldKey: string, itemType: ItemType): boolean {
  const definition = getSystemField(fieldKey);
  return !!definition && fieldAppliesToType(definition, itemType);
}

/**
 * The custom field a system field's values move to: its English label, type and hidden state, without a value yet.
 * @param fieldKey - The system field key
 * @returns The custom field
 */
function systemFieldAsCustomField(fieldKey: string): ImportedCustomField {
  const definition = getSystemField(fieldKey);
  const label = (definition && getTranslation(englishTranslations, definition.LabelKey)) ?? fieldKey;
  const field = buildCustomField(label, '', (definition?.FieldType ?? FieldTypes.Text) as FieldType);
  return { ...field, IsMultiValue: definition?.IsMultiValue ?? false, IsHidden: definition?.IsHidden ?? field.IsHidden };
}

/**
 * Build the TOTP code of an imported 2FA secret. An invalid secret is logged and skipped so the item itself still imports.
 * @param secret - The bare secret or otpauth:// URI
 * @param name - The name the source gave the code, may be blank
 * @param itemId - The item id
 * @param row - The row timestamps
 * @returns The TOTP code, or null when the secret is invalid
 */
function buildTotpCode(secret: string, name: string, itemId: string, row: Pick<TotpCodeEntity, 'CreatedAt' | 'UpdatedAt' | 'IsDeleted'>): TotpCodeEntity | null {
  try {
    const sanitized = sanitizeTotpSecretKey(secret, name);
    return { Id: crypto.randomUUID(), ItemId: itemId, Name: sanitized.name, SecretKey: sanitized.secretKey, Algorithm: sanitized.algorithm, Digits: sanitized.digits, Period: sanitized.period, ...row };
  } catch (error) {
    logExpected('Error importing TOTP code', error);
    return null;
  }
}

/**
 * Determine the item type: what the importer set, else Identity when it carries identity data, else Login.
 * A Login that carries alias data becomes an Alias.
 * @param credential - The credential
 * @returns The item type
 */
export function determineItemType(credential: ImportedCredential): ItemType {
  const itemType = credential.ItemType ?? (hasIdentityData(credential.Identity) ? ItemTypes.Identity : ItemTypes.Login);
  return itemType === ItemTypes.Login && hasAliasData(credential) ? ItemTypes.Alias : itemType;
}

/**
 * How many of the credentials become an item of each item type.
 * @param credentials - The credentials
 * @returns The count per item type
 */
export function countItemTypes(credentials: ImportedCredential[]): Partial<Record<ItemType, number>> {
  const counts: Partial<Record<ItemType, number>> = {};
  for (const credential of credentials) {
    const itemType = determineItemType(credential);
    counts[itemType] = (counts[itemType] ?? 0) + 1;
  }
  return counts;
}

/**
 * The identity with its gender and country normalized; without an email of its own it takes the credential's email.
 * @param credential - The credential
 * @returns The identity
 */
function normalizedIdentity(credential: ImportedCredential): ImportedIdentity {
  const identity = credential.Identity;
  return { ...identity, Email: nullIfBlank(identity?.Email) ?? nullIfBlank(credential.Email), Gender: normalizeGender(identity?.Gender), Country: normalizeCountry(identity?.Country) };
}

/**
 * Whether an identity carries any value.
 * @param identity - The identity
 * @returns True when any identity field is set
 */
function hasIdentityData(identity: ImportedIdentity | null | undefined): boolean {
  return !!identity && Object.values(identity).some(value => !!value);
}

/**
 * Whether the credential carries alias data.
 * @param credential - The credential
 * @returns True when any alias field is set
 */
function hasAliasData(credential: ImportedCredential): boolean {
  const alias = credential.Alias;
  return !!alias && (!!alias.FirstName || !!alias.LastName || !!alias.Gender || !!alias.BirthDate);
}

/**
 * Whether a custom field type is one this build knows to carry a value; blank fields of other types (a section, a newer layout type) are kept.
 * @param fieldType - The field type
 * @returns True for a known value type
 */
function holdsValue(fieldType: string): boolean {
  return fieldType !== FieldTypes.Section && (Object.values(FieldTypes) as string[]).includes(fieldType);
}
