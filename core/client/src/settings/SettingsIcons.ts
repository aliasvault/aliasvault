import type { UiIconName } from '@aliasvault/models/icons';

/**
 * Icons used for displaying app settings in all AliasVault apps for a consistent user experience.
 */
export const SETTINGS_ICONS = {
  about: 'information-circle',
  advanced: 'cog',
  appearance: 'color-swatch',
  apps: 'view-grid-add',
  autofill: 'document-text',
  autoLock: 'clock',
  changePassword: 'key',
  changeUsername: 'user',
  clipboard: 'clipboard',
  contextMenu: 'menu-alt-3',
  dateTime: 'calendar',
  deleteAccount: 'trash',
  developerTools: 'code',
  general: 'cog',
  identityGenerator: 'user',
  importExport: 'switch-horizontal',
  keyboardShortcuts: 'keyboard',
  language: 'translate',
  logout: 'logout',
  passkeys: 'key',
  passwordGenerator: 'key',
  qrScanner: 'qrcode',
  security: 'shield-check',
  sessions: 'desktop-computer',
  sharing: 'user-group',
  storage: 'database',
  twoFactor: 'device-mobile',
  vaultUnlock: 'lock-closed',
} as const satisfies Record<string, UiIconName>;

/**
 * A setting with an icon.
 */
export type SettingsIconName = keyof typeof SETTINGS_ICONS;
