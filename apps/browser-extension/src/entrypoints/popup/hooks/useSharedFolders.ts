import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { sharingView, type SharedFolder } from '@aliasvault/client/sharing/SharingView';
import { CapabilityKeys } from '@aliasvault/models/webapi';
import { useCallback, useEffect, useState } from 'react';

import { useCapabilities } from '@/entrypoints/popup/context/CapabilityContext';

import { sendMessage } from '@/utils/messaging/ExtensionMessaging';

import type { GroupMemberInfo, GroupOverviewResponse, ReceivedManifestInvitation } from '@aliasvault/models/webapi';

/**
 * The sharing overview from the background.
 */
export async function loadSharingOverview(): Promise<GroupOverviewResponse> {
  const overview = await sendMessage('GROUP_GET_OVERVIEW');
  if (!overview) {
    throw new Error('The sharing overview could not be loaded');
  }
  return overview;
}

/**
 * What the vault shows of sharing: the shared folders with their people, the invitations waiting for an answer, the
 * people verified before and this account's own fingerprint.
 */
export type SharedFolders = {
  isEnabled: boolean;
  myUserId: string;
  folders: SharedFolder[];
  invitations: ReceivedManifestInvitation[];
  invitationNames: Record<string, string>;
  verifiedPeople: GroupMemberInfo[];
  ownFingerprint: string | null;
  reload: () => Promise<void>;
};

/**
 * Load the sharing overview while vault sharing is enabled, again whenever a sync reports a different number of open
 * invitations, and on request.
 */
export function useSharedFolders(): SharedFolders {
  const isEnabled = useCapabilities()(CapabilityKeys.VaultSharing);
  const [view, setView] = useState<ReturnType<typeof sharingView>>(sharingView(null));
  const [invitationNames, setInvitationNames] = useState<Record<string, string>>({});
  const [ownFingerprint, setOwnFingerprint] = useState<string | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    if (!isEnabled) {
      return;
    }
    try {
      const overview = await loadSharingOverview();
      setView(sharingView(overview));
      setInvitationNames(await SharingService.openInvitationNames(overview.receivedInvitations));
      setOwnFingerprint(await SharingService.ownAccountFingerprint());
    } catch {
      // Offline or not reachable: the vault keeps showing what it already knew.
    }
  }, [isEnabled]);

  useEffect(() => {
    void reload();
    return SharingService.watchReceivedInvitations(() => void reload());
  }, [reload]);

  return { isEnabled, ...view, invitationNames, ownFingerprint, reload };
}
