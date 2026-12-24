import { isSameItem } from '@aliasvault/client/database/ItemRef';
import { getRecursiveItemCount } from '@aliasvault/client/items/FolderUtils';
import { folderPermissions } from '@aliasvault/client/sharing/FolderPermissions';
import { multiManifestRendering } from '@aliasvault/client/sharing/MultiManifestRendering';
import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { MAX_SHARED_VAULT_NAME_LENGTH, sharingText } from '@aliasvault/client/sharing/SharingView';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner-native';

import emitter from '@/utils/EventEmitter';
import { runSharingOperation, sharingFailureMessage } from '@/utils/SharingErrors';

import { usePasswordConfirmedAction } from '@/hooks/usePasswordConfirmedAction';
import type { SharedFolders } from '@/hooks/useSharedFolders';
import { useVaultMutate } from '@/hooks/useVaultMutate';
import { useVaultSync } from '@/hooks/useVaultSync';

import { FolderModal } from '@/components/folders/FolderModal';
import type { FolderMenuAction } from '@/components/folders/FolderPill';
import { SharedFolderAccessModal } from '@/components/sharing/SharedFolderAccessModal';
import { useDb } from '@/context/DbContext';
import { useDialog } from '@/context/DialogContext';
import { useWebApi } from '@/context/WebApiContext';

import type { Folder, FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';

type UseFolderActionsOptions = {
  folders: Folder[];
  items: { FolderId?: string | null; ManifestId?: string | null }[];
  shared: SharedFolders;
  onMoved?: (from: Folder, to: FolderRef | null) => void;
};

/**
 * Share, rename and delete a folder, shared by the header of an open folder and the menu of a folder pill.
 */
export function useFolderActions({ folders, items, shared, onMoved }: UseFolderActionsOptions): {
  openPeople: (folder: Folder) => void;
  edit: (folder: Folder) => void;
  remove: (folder: Folder) => void;
  menuActions: (ref: FolderRef) => FolderMenuAction[];
  folderDialogs: React.ReactNode;
} {
  const { t } = useTranslation();
  const dbContext = useDb();
  const webApi = useWebApi();
  const { syncVault } = useVaultSync();
  const { executeVaultMutation } = useVaultMutate();
  const { showConfirm, showDialog } = useDialog();
  const runWithPassword = usePasswordConfirmedAction();
  const [editing, setEditing] = useState<Folder | null>(null);
  /** The folder whose people sheet is open; kept while the folder turns into a shared one or a personal one. */
  const [people, setPeople] = useState<{ folder: Folder; isVirtual: boolean } | null>(null);
  const editingIsVirtual = editing !== null && folderPermissions(editing, shared).isVirtual;

  // Stable, so screens can use it in their header options.
  const openPeople = useCallback((folder: Folder): void => setPeople({ folder, isVirtual: multiManifestRendering.isVirtualFolder(folder) }), []);

  /**
   * Rename a folder; throws so the sheet shows the error.
   */
  const rename = async (folder: Folder, name: string): Promise<void> => {
    const { isVirtual, shared: sharedFolder } = folderPermissions(folder, shared);
    if (!isVirtual) {
      await executeVaultMutation(async () => {
        await dbContext.sqliteClient!.folders.update(folder, name);
      });
    } else if (sharedFolder) {
      // A shared folder's name is encrypted with its key and kept on the server for every member.
      await runSharingOperation('updateSharedManifest', { groupId: sharedFolder.group.groupId, manifestId: sharedFolder.manifest.manifestId, name }, t('common.errors.unknownErrorTryAgain'));
      await syncVault();
    }
    emitter.emit('itemChanged');
  };

  /**
   * Delete a personal folder, keeping or trashing its contents.
   */
  const deletePersonal = useCallback(async (folder: Folder, withContents: boolean): Promise<void> => {
    await executeVaultMutation(async () => {
      const repository = dbContext.sqliteClient!.folders;
      await (withContents ? repository.deleteWithContents(folder) : repository.delete(folder));
    });
    emitter.emit('itemChanged');
    onMoved?.(folder, null);
  }, [dbContext.sqliteClient, executeVaultMutation, onMoved]);

  /**
   * Delete a folder: a shared one for everyone, after a confirmation and the master password; an empty one after a
   * confirmation; else ask whether to keep or delete its items.
   */
  const remove = useCallback((folder: Folder): void => {
    const { isVirtual, shared: sharedFolder } = folderPermissions(folder, shared);
    if (!isVirtual) {
      if (getRecursiveItemCount(folder, items, folders) === 0) {
        showConfirm(t('items.folders.deleteFolder'), '', t('common.delete'), () => deletePersonal(folder, false), { confirmStyle: 'destructive' });
        return;
      }
      showDialog(t('items.folders.deleteFolder'), t('items.folders.deleteModal.deleteFolderDescription', { name: folder.Name }), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('items.folders.deleteFolderKeepItems'), onPress: () => deletePersonal(folder, false) },
        { text: t('items.folders.deleteFolderAndItems'), style: 'destructive', onPress: () => deletePersonal(folder, true) },
      ]);
      return;
    }
    if (!sharedFolder) {
      return;
    }
    showConfirm(sharingText.deleteVault, sharingText.deleteVaultConfirm(folder.Name), t('common.delete'), async () => {
      try {
        const done = await runWithPassword(sharingText.deleteVault, sharingText.deleteVaultPasswordPrompt(folder.Name), t('common.delete'), answerChallenge => (
          SharingService.deleteSharedManifest(webApi, sharedFolder.group.groupId, sharedFolder.manifest.manifestId, answerChallenge)
        ));
        if (!done) {
          return;
        }
        await syncVault();
        emitter.emit('itemChanged');
        await shared.reload();
        toast.success(sharingText.vaultDeleted);
        onMoved?.(folder, null);
      } catch (deleteError) {
        toast.error(sharingFailureMessage(deleteError, sharingText.errors.deleteVaultFailed));
      }
    }, { confirmStyle: 'destructive' });
  }, [folders, items, shared, onMoved, deletePersonal, showConfirm, showDialog, runWithPassword, webApi, syncVault, t]);

  /**
   * The menu entries of a folder.
   */
  const menuActions = useCallback((ref: FolderRef): FolderMenuAction[] => {
    const folder = folders.find(candidate => isSameItem(candidate, ref));
    if (!folder) {
      return [];
    }
    const { canShare, canEdit, canDelete } = folderPermissions(folder, shared);
    return [
      ...(canShare ? [{ title: t('common.share'), ios: 'person.2', android: 'ic_ui_users', onPress: (): void => openPeople(folder) }] : []),
      ...(canEdit ? [{ title: t('common.edit'), ios: 'pencil', android: 'ic_ui_pencil_alt', onPress: (): void => setEditing(folder) }] : []),
      ...(canDelete ? [{ title: t('common.delete'), ios: 'trash', android: 'ic_ui_trash', destructive: true, onPress: (): void => remove(folder) }] : []),
    ];
  }, [folders, shared, openPeople, remove, t]);

  const folderDialogs = (
    <>
      {/* A shared folder is renamed through its shared manifest, whose name an invitation has to fit. */}
      <FolderModal
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
        onSave={async name => {
          if (editing) {
            await rename(editing, name);
          }
        }}
        initialName={editing?.Name}
        mode="edit"
        maxLength={editingIsVirtual ? MAX_SHARED_VAULT_NAME_LENGTH : undefined}
        isShared={editingIsVirtual}
      />
      {people && (
        <SharedFolderAccessModal
          folder={people.folder}
          isShared={people.isVirtual}
          shared={shared}
          onMoved={(ref, isShared) => {
            setPeople(open => (open ? { folder: { ...open.folder, Id: ref.Id, ManifestId: ref.ManifestId, ParentFolderId: null }, isVirtual: isShared } : null));
            onMoved?.(people.folder, ref);
          }}
          onLeft={() => {
            setPeople(null);
            onMoved?.(people.folder, null);
          }}
          onClose={() => setPeople(null)}
        />
      )}
    </>
  );

  return { openPeople, edit: setEditing, remove, menuActions, folderDialogs };
}
