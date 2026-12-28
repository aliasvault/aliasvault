import { sharingText } from '@aliasvault/client/sharing/SharingView';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';
import { type SharedFolders } from '@/hooks/useSharedFolders';

import { UnavailableFolderModal } from '@/components/sharing/UnavailableFolderModal';
import { UiIcon } from '@/components/ui/UiIcon';

interface IUnavailableFoldersProps {
  shared: SharedFolders;
}

/**
 * The shared folders that cannot be opened, as pills in the folder list, so it is clear why their items are missing.
 */
export const UnavailableFolders: React.FC<IUnavailableFoldersProps> = ({ shared }) => {
  const { t } = useTranslation();
  const colors = useColors();
  const [openId, setOpenId] = useState<string | null>(null);

  // Gone once the folder is left or deleted, which closes the sheet.
  const opened = shared.unavailable.find(manifest => manifest.manifestId === openId) ?? null;
  const openedName = opened?.name ?? sharingText.sharedFolder;

  /**
   * Open a folder's explanation. Leaving needs the server's current view, which is not loaded yet when the app was opened offline.
   * @param manifestId - the shared folder.
   */
  const open = (manifestId: string): void => {
    setOpenId(manifestId);
    void shared.reload();
  };

  const styles = StyleSheet.create({
    label: {
      backgroundColor: colors.warningBackground,
      borderRadius: 999,
      color: colors.text,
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
      borderColor: colors.warning,
      borderRadius: 20,
      borderStyle: 'dashed',
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
  });

  return (
    <>
      {shared.unavailable.map(manifest => (
        <TouchableOpacity key={manifest.manifestId} style={styles.pill} onPress={() => open(manifest.manifestId)} activeOpacity={0.7} testID="unavailable-folder">
          <UiIcon name="exclamation" size={16} color={colors.warning} />
          <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">{manifest.name ?? sharingText.sharedFolder}</Text>
          <Text style={styles.label}>{t('common.unavailable')}</Text>
        </TouchableOpacity>
      ))}
      {opened && (
        <UnavailableFolderModal
          manifest={opened}
          folder={shared.folders.find(folder => folder.manifest.manifestId.toLowerCase() === opened.manifestId.toLowerCase()) ?? null}
          busy={shared.isRemoving}
          onLeave={target => shared.leaveFolder(target, openedName)}
          onDelete={target => shared.deleteFolder(target, openedName)}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
};

export default UnavailableFolders;
