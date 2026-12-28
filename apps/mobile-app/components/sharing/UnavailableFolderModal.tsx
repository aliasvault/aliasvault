import { isGroupOwner, unavailableFolderMessage, type SharedFolder } from '@aliasvault/client/sharing/SharingView';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

import { TaskSheet } from '@/components/common/TaskSheet';

import type { UnavailableManifest } from '@aliasvault/client/sync/VaultSyncEngine';

interface IUnavailableFolderModalProps {
  manifest: UnavailableManifest;
  /** The folder as the server lists it; null while that is not loaded, such as offline. */
  folder: SharedFolder | null;
  /** Whether leaving or deleting runs. */
  busy: boolean;
  onLeave: (folder: SharedFolder) => void;
  onDelete: (folder: SharedFolder) => void;
  onClose: () => void;
}

/**
 * A shared folder that cannot be opened: why its items are missing, and leaving it, or deleting it for who administers it.
 */
export const UnavailableFolderModal: React.FC<IUnavailableFolderModalProps> = ({ manifest, folder, busy, onLeave, onDelete, onClose }) => {
  const { t } = useTranslation();
  const colors = useColors();

  const styles = StyleSheet.create({
    bodyText: {
      color: colors.text,
      fontSize: 15,
    },
    button: {
      alignItems: 'center',
      backgroundColor: colors.destructive,
      borderRadius: 8,
      marginTop: 20,
      paddingVertical: 12,
    },
    buttonText: {
      color: colors.white,
      fontSize: 16,
      fontWeight: '600',
    },
  });

  const canDelete = folder !== null && isGroupOwner(folder.group);

  return (
    <TaskSheet isOpen onClose={onClose} busy={busy} title={manifest.name ?? t('sharing.sharedFolder')} size="fit" testID="unavailable-folder-sheet">
      <Text style={styles.bodyText}>{unavailableFolderMessage(manifest, t)}</Text>
      {folder && (
        <TouchableOpacity style={styles.button} disabled={busy} onPress={() => (canDelete ? onDelete(folder) : onLeave(folder))} testID={canDelete ? 'delete-unavailable-folder' : 'leave-unavailable-folder'}>
          {busy ? <ActivityIndicator color={colors.white} size="small" /> : <Text style={styles.buttonText}>{canDelete ? t('items.folders.deleteFolder') : t('sharing.leaveSharedFolder')}</Text>}
        </TouchableOpacity>
      )}
    </TaskSheet>
  );
};

export default UnavailableFolderModal;
