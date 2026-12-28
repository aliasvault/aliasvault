import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { toast } from 'sonner-native';

import { useColors } from '@/hooks/useColorScheme';
import type { SharedFolders } from '@/hooks/useSharedFolders';
import { useVaultSync } from '@/hooks/useVaultSync';

import { SharedFolderInvitationModal } from '@/components/sharing/SharedFolderInvitationModal';
import { UnavailableFolders } from '@/components/sharing/UnavailableFolders';

import type { FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';
import type { ReceivedManifestInvitation } from '@aliasvault/models/webapi';

type UseSharedFolderPillsOptions = {
  shared: SharedFolders;
  /** Called once an accepted invitation is synced in, with the shared folder and its name. */
  onJoined: (folder: FolderRef, name: string) => Promise<void> | void;
};

/**
 * The pills of the shared folders that are not in the vault: the ones that cannot be opened, and the invitations waiting for an answer.
 * @returns The pills (null when there are none) and the dialogs, to render where the hook is used
 */
export function useSharedFolderPills({ shared, onJoined }: UseSharedFolderPillsOptions): { pills: React.ReactNode; dialogs: React.ReactNode } {
  const { t } = useTranslation();
  const colors = useColors();
  const { syncVault } = useVaultSync();
  const [openInvitationId, setOpenInvitationId] = useState<string | null>(null);
  const openInvitation = shared.invitations.find(candidate => candidate.id === openInvitationId) ?? null;

  /**
   * The name of the shared folder an invitation is for.
   */
  const folderName = (invitation: ReceivedManifestInvitation): string => shared.invitationNames[invitation.id] ?? t('sharing.sharedFolder');

  /**
   * Close an unanswered invitation, reloading as it may be withdrawn or answered elsewhere by now.
   */
  const closeInvitation = (): void => {
    setOpenInvitationId(null);
    void shared.reload();
  };

  /**
   * Finish an answered invitation; an accepted one is synced in first.
   */
  const finishInvitation = async (invitation: ReceivedManifestInvitation, accepted: boolean): Promise<void> => {
    setOpenInvitationId(null);
    if (accepted) {
      const manifestId = invitation.manifestId.toLowerCase();
      await syncVault();
      await onJoined({ Id: manifestId, ManifestId: manifestId }, folderName(invitation));
      toast.success(t('sharing.invitationAccepted', { folder: folderName(invitation) }));
    }
    await shared.reload();
  };

  const styles = StyleSheet.create({
    label: {
      backgroundColor: colors.primary,
      borderRadius: 999,
      color: colors.primarySurfaceText,
      fontSize: 12,
      fontWeight: '500',
      overflow: 'hidden',
      paddingHorizontal: 6,
      paddingVertical: 1,
    },
    name: {
      color: colors.text,
      fontSize: 14,
      maxWidth: 120,
    },
    pill: {
      alignItems: 'center',
      backgroundColor: colors.accentBackground,
      borderColor: colors.primary,
      borderRadius: 20,
      borderStyle: 'dashed',
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
  });

  const pills = shared.unavailable.length + shared.invitations.length > 0 ? (
    <>
      <UnavailableFolders shared={shared} />
      {shared.invitations.map(invitation => (
        <TouchableOpacity key={invitation.id} style={styles.pill} onPress={() => setOpenInvitationId(invitation.id)} activeOpacity={0.7}>
          <MaterialIcons name="mail-outline" size={16} color={colors.text} />
          <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">{folderName(invitation)}</Text>
          <Text style={styles.label}>{t('common.invitation')}</Text>
        </TouchableOpacity>
      ))}
    </>
  ) : null;

  const dialogs = (
    <SharedFolderInvitationModal
      invitation={openInvitation}
      folderName={openInvitation ? folderName(openInvitation) : ''}
      onDone={accepted => (openInvitation ? finishInvitation(openInvitation, accepted) : Promise.resolve())}
      onClose={closeInvitation}
    />
  );

  return { pills, dialogs };
}
