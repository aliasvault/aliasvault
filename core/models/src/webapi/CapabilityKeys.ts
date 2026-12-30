/**
 * The capability keys the server resolves and hands to clients on the status response.
 *
 * Mirrored on the server side in AliasVault.Shared.Server/Capabilities/CapabilityKeys.cs.
 */
export const CapabilityKeys = {
  /**
   * Shared manifests: creating one, inviting people to it, and accepting an invitation to one. The capability
   * behind the sharing screens, and behind anything else built on a vault more than one account holds.
   */
  FolderSharing: 'folder-sharing',
  /**
   * The most shared manifests an account can own, as a number.
   */
  FolderSharingMaxFolders: 'folder-sharing-max-folders',
  /**
   * The maximum number of people that can be part of a shared folder, as a number.
   */
  FolderSharingMaxPeople: 'folder-sharing-max-people',

  /**
   * The optional feedback question on the delete account screen.
   */
  AccountDeletionFeedback: 'account-deletion-feedback',

  /**
   * Mentions that only apply to the official AliasVault server, such as the contact support link.
   */
  OfficialServer: 'official-server',
} as const;

/**
 * A capability key known to this build.
 */
export type CapabilityKey = typeof CapabilityKeys[keyof typeof CapabilityKeys];

/**
 * Whether a resolved value means the capability is on. Anything that is not "true" is off, so a value this build
 * does not understand fails closed rather than exposing a capability.
 * @param value - the value the server resolved, or undefined when it did not mention the key at all.
 */
export function isCapabilityEnabled(value: string | undefined): boolean {
  return value?.toLowerCase() === 'true';
}

/**
 * The limit a numeric capability sets, 0 when its value is not a whole number.
 * @param capabilities - the capabilities the server resolved.
 * @param key - the numeric capability.
 * @returns The limit, or null when the server did not mention the key.
 */
export function capabilityLimit(capabilities: Record<string, string | undefined>, key: CapabilityKey): number | null {
  const value = capabilities[key];
  if (value === undefined) {
    return null;
  }
  return /^\d+$/.test(value) ? Number(value) : 0;
}
