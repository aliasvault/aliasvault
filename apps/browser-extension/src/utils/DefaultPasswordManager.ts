import { LocalPreferencesService } from '@/utils/LocalPreferencesService';

import { browser, type Browser } from '#imports';

type BrowserSetting = typeof browser.privacy.services.passwordSavingEnabled;

/**
 * Makes AliasVault the default password manager by turning off the browser's own password saving and autofill.
 */
export class DefaultPasswordManager {
  private static readonly PERMISSIONS: Browser.permissions.Permissions = { permissions: ['privacy'] };

  /**
   * Whether this browser lets an extension control its built-in password manager.
   */
  public static isSupported(): boolean {
    return !import.meta.env.SAFARI;
  }

  /**
   * Whether the built-in password saving and autofill are currently turned off by this extension.
   */
  public static async isEnabled(): Promise<boolean> {
    if (!this.isSupported() || !await browser.permissions.contains(this.PERMISSIONS)) {
      return false;
    }

    const results = await Promise.all(this.getSettings().map(setting => setting.get({})));
    return results.length > 0 && results.every(result => result.levelOfControl === 'controlled_by_this_extension' && result.value === false);
  }

  /**
   * Ask for the privacy permission and turn off the built-in password saving and autofill. Must be called from a user gesture.
   */
  public static async enable(): Promise<boolean> {
    if (!await browser.permissions.request(this.PERMISSIONS)) {
      return false;
    }

    await this.apply();
    await this.dismissReminder();
    return this.isEnabled();
  }

  /**
   * Turn off the built-in settings that this extension is allowed to control. Requires the privacy permission.
   */
  public static async apply(): Promise<void> {
    for (const setting of this.getSettings()) {
      const { levelOfControl } = await setting.get({});
      if (levelOfControl === 'controllable_by_this_extension' || levelOfControl === 'controlled_by_this_extension') {
        await setting.set({ value: false });
      }
    }
  }

  /**
   * Hand the built-in settings back to the browser and drop the privacy permission.
   */
  public static async disable(): Promise<void> {
    await this.dismissReminder();
    if (!await browser.permissions.contains(this.PERMISSIONS)) {
      return;
    }

    for (const setting of this.getSettings()) {
      await setting.clear({});
    }
    await browser.permissions.remove(this.PERMISSIONS);
  }

  /**
   * Whether the settings badge asks the user to turn this on, until it is on or the user dismisses the reminder.
   */
  public static async isReminderShown(): Promise<boolean> {
    if (!this.isSupported() || await LocalPreferencesService.getBrowserAutofillReminderDismissed()) {
      return false;
    }
    return !await this.isEnabled();
  }

  /**
   * Stop showing the reminder badge.
   */
  public static async dismissReminder(): Promise<void> {
    await LocalPreferencesService.setBrowserAutofillReminderDismissed(true);
  }

  /**
   * The built-in settings this browser exposes. Firefox only has password saving.
   */
  private static getSettings(): BrowserSetting[] {
    const services = browser.privacy?.services;
    return [services?.passwordSavingEnabled, services?.autofillAddressEnabled, services?.autofillCreditCardEnabled].filter(setting => setting !== undefined);
  }
}
