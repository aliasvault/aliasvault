import { DEFAULT_LANGUAGE, matchAvailableLanguage } from '@aliasvault/i18n/languages';
import { DEFAULT_PASSWORD_LENGTH, DEFAULT_WORD_COUNT } from '@aliasvault/models/defaults';

import { deviceLanguage } from '../../platform/DeviceLanguage';
import { getIdentityLanguages } from '../../rust/RustCore';
import { logExpected } from '../../utilities/Diagnostics';
import { BaseRepository } from '../BaseRepository';
import { SettingsQueries } from '../queries/SettingsQueries';

import type { DateFormat, DisplayFormatSettings, TimeFormat } from '../../utilities/DisplayFormat';
import type { DbOp } from '../DbOp';
import type { PasswordSettings } from '@aliasvault/models/vault';

/**
 * Sort order options for the items list. The values are stored as-is in the synced vault Settings table.
 */
export enum CredentialSortOrder {
  OldestFirst = 'OldestFirst',
  NewestFirst = 'NewestFirst',
  Alphabetical = 'Alphabetical',
  ReverseAlphabetical = 'ReverseAlphabetical',
  RecentlyUsedFirst = 'RecentlyUsedFirst',
  RecentlyUsedLast = 'RecentlyUsedLast',
  RecentlyModifiedFirst = 'RecentlyModifiedFirst',
  RecentlyModifiedLast = 'RecentlyModifiedLast',
}

/**
 * Keys of the date and time settings in the synced Settings table.
 */
const SettingKeys = {
  DateFormat: 'DateFormat',
  TimeFormat: 'TimeFormat',
  TimeZone: 'TimeZone',
} as const;

/**
 * Repository for the vault's user preferences: the manifest-scoped key/value rows of the Settings table.
 */
export class SettingsRepository extends BaseRepository {
  /**
   * Get setting from database for a given key.
   * @param key - The setting key
   * @param defaultValue - Default value if setting not found
   * @returns The setting value
   */
  public *getSetting(key: string, defaultValue: string = ''): DbOp<string> {
    const manifestId = yield* this.personalManifestId();
    if (!manifestId) {
      return defaultValue;
    }

    const results = yield* this.query<{ Value: string }>(SettingsQueries.GET_SETTING, [manifestId, key]);
    return results.length > 0 ? results[0].Value : defaultValue;
  }

  /**
   * Get the default identity language from the database.
   * @returns The stored override value if set, otherwise empty string
   */
  public *getDefaultIdentityLanguage(): DbOp<string> {
    return yield* this.getSetting('DefaultIdentityLanguage');
  }

  /**
   * Get the default identity gender preference from the database.
   * @returns The gender preference or 'random' if not set
   */
  public *getDefaultIdentityGender(): DbOp<string> {
    return yield* this.getSetting('DefaultIdentityGender', 'random');
  }

  /**
   * Get the default identity age range from the database.
   * @returns The age range preference or 'random' if not set
   */
  public *getDefaultIdentityAgeRange(): DbOp<string> {
    return yield* this.getSetting('DefaultIdentityAgeRange', 'random');
  }

  /**
   * Get the password settings from the database.
   * @returns Password settings object
   */
  public *getPasswordSettings(): DbOp<PasswordSettings> {
    const settingsJson = yield* this.getSetting('PasswordGenerationSettings');

    const defaultSettings: PasswordSettings = {
      Length: DEFAULT_PASSWORD_LENGTH,
      UseLowercase: true,
      UseUppercase: true,
      UseNumbers: true,
      UseSpecialChars: true,
      UseNonAmbiguousChars: false,
      Type: 'basic',
      WordCount: DEFAULT_WORD_COUNT,
      // Empty = "auto": the passphrase language is resolved from the app language during runtime.
      Language: '',
      Capitalization: 'Lowercase',
      Separator: 'Dash',
      Salt: 'None'
    };

    try {
      if (settingsJson) {
        return { ...defaultSettings, ...JSON.parse(settingsJson) };
      }
    } catch (error) {
      logExpected('[Settings] Parsing the stored password settings failed, falling back to defaults', error);
    }

    return defaultSettings;
  }

  /**
   * Persist the password generator settings as a JSON blob.
   * Mirrors the `PasswordGenerationSettings` key used by the other AliasVault clients.
   * @param settings - The password settings to store.
   */
  public *setPasswordSettings(settings: PasswordSettings): DbOp<void> {
    yield* this.updateSetting('PasswordGenerationSettings', JSON.stringify(settings));
  }

  /**
   * Get the default email domain for new aliases.
   * @returns The default email domain or empty string if not set
   */
  public *getDefaultEmailDomain(): DbOp<string> {
    return yield* this.getSetting('DefaultEmailDomain');
  }

  /**
   * Get the effective identity language. Uses the explicit override when set, otherwise matches the
   * browser language to one of the identity generator's available languages via the shared
   * region-variant alternative-code table (e.g. "de-CH" -> "de"), falling back to English.
   * Async because the available languages are owned by the Rust core.
   * @returns The effective language code
   */
  public async getEffectiveIdentityLanguage(): Promise<string> {
    const storedLanguage = await this.run(this.getDefaultIdentityLanguage());
    if (storedLanguage) {
      return storedLanguage;
    }
    return matchAvailableLanguage(deviceLanguage(), await getIdentityLanguages()) ?? DEFAULT_LANGUAGE;
  }

  /**
   * Get the credentials sort order preference.
   * Uses the same key the other clients use for cross-platform sync.
   * @returns The sort order preference
   */
  public *getCredentialsSortOrder(): DbOp<CredentialSortOrder> {
    const value = yield* this.getSetting('CredentialsSortOrder', CredentialSortOrder.NewestFirst);
    return Object.values(CredentialSortOrder).includes(value as CredentialSortOrder) ? value as CredentialSortOrder : CredentialSortOrder.NewestFirst;
  }

  /**
   * Update or insert a setting.
   * @param key - The setting key
   * @param value - The setting value
   */
  public *updateSetting(key: string, value: string): DbOp<void> {
    const now = this.now();
    const manifestId = yield* this.writeManifestId();

    // Check if setting exists within this manifest.
    const results = yield* this.query<{ count: number }>(SettingsQueries.COUNT_BY_KEY, [manifestId, key]);
    const exists = results[0]?.count > 0;

    if (exists) {
      yield* this.execute(SettingsQueries.UPDATE_SETTING, [value, now, manifestId, key]);
    } else {
      yield* this.execute(SettingsQueries.INSERT_SETTING, [manifestId, key, value, now, now, 0]);
    }
  }

  /**
   * Get the date format, time format and timezone settings; an empty value means automatic.
   * @returns The stored display format settings
   */
  public *getDisplayFormatSettings(): DbOp<DisplayFormatSettings> {
    return {
      dateFormat: yield* this.getSetting(SettingKeys.DateFormat),
      timeFormat: yield* this.getSetting(SettingKeys.TimeFormat),
      timeZone: yield* this.getSetting(SettingKeys.TimeZone),
    };
  }

  /**
   * Set the date format; empty for automatic.
   * @param value - A date format such as DD-MM-YYYY, or empty
   */
  public *setDateFormat(value: DateFormat | ''): DbOp<void> {
    yield* this.updateSetting(SettingKeys.DateFormat, value);
  }

  /**
   * Set the time format; empty for automatic.
   * @param value - 24h, 12h or empty
   */
  public *setTimeFormat(value: TimeFormat | ''): DbOp<void> {
    yield* this.updateSetting(SettingKeys.TimeFormat, value);
  }

  /**
   * Set the timezone; empty for automatic (the device's own).
   * @param value - An IANA timezone such as Europe/Amsterdam, or empty
   */
  public *setTimeZone(value: string): DbOp<void> {
    yield* this.updateSetting(SettingKeys.TimeZone, value);
  }

  /**
   * Set the credentials sort order preference.
   * Uses the same key the other clients use for cross-platform sync.
   * @param order - The sort order to set
   */
  public *setCredentialsSortOrder(order: CredentialSortOrder): DbOp<void> {
    yield* this.updateSetting('CredentialsSortOrder', order);
  }
}
