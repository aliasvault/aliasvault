import type { UiIconName } from '@aliasvault/models/icons';

/**
 * Icons used for displaying app settings in all AliasVault apps for a consistent user experience.
 */
export const SETTINGS_ICONS = {
  about: 'information-circle',
  advanced: 'cog',
  appearance: 'color-swatch',
  apps: 'view-grid-add',
  autofill: 'cursor-click',
  autoLock: 'clock',
  changePassword: 'rectangle-ellipsis-lucide',
  changeUsername: 'at-symbol',
  clipboard: 'clipboard',
  contextMenu: 'menu-alt-3',
  deleteAccount: 'trash',
  developerTools: 'code',
  general: 'cog',
  identityGenerator: 'user-add',
  importExport: 'switch-horizontal',
  keyboardShortcuts: 'keyboard',
  language: 'translate',
  logout: 'logout',
  passkeys: 'user-key-lucide',
  passwordGenerator: 'dices-lucide',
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
