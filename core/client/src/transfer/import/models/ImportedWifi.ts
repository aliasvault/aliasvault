/**
 * A Wi-Fi network in the intermediary import format.
 */
export type ImportedWifi = {
  Ssid?: string | null;
  Password?: string | null;
  Hidden?: boolean | null;
};
