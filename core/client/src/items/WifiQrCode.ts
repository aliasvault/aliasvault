import { FieldKey, getFieldValue } from '@aliasvault/models/vault';

import { isCheckboxChecked } from './fieldRules/CheckboxRules';

import type { Item } from '@aliasvault/models/vault';

/**
 * Escape the characters that have a meaning in a Wi-Fi QR code.
 */
const escapeValue = (value: string): string => value.replace(/([\\;,":])/g, '\\$1');

/**
 * The text of the QR code that lets a phone camera join a Wi-Fi network; a network without a password is joined as an open network.
 */
export function buildWifiQrCodeText(ssid: string, password: string, hidden: boolean = false): string {
  const hiddenPart = hidden ? 'H:true;' : '';
  if (password === '') {
    return `WIFI:T:nopass;S:${escapeValue(ssid)};${hiddenPart};`;
  }
  return `WIFI:T:WPA;S:${escapeValue(ssid)};P:${escapeValue(password)};${hiddenPart};`;
}

/**
 * The join QR code text of a Wi-Fi item, or null when it has no network name.
 */
export function getWifiQrCodeText(item: Pick<Item, 'Fields'>): string | null {
  const ssid = getFieldValue(item, FieldKey.WifiSsid) ?? '';
  return ssid === '' ? null : buildWifiQrCodeText(ssid, getFieldValue(item, FieldKey.WifiPassword) ?? '', isCheckboxChecked(getFieldValue(item, FieldKey.WifiHidden)));
}
