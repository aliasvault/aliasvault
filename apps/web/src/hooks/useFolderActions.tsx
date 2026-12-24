import { isSameItem } from '@aliasvault/client/database/ItemRef';
import { getRecursiveItemCount } from '@aliasvault/client/items/FolderUtils';
import { folderPermissions } from '@aliasvault/client/sharing/FolderPermissions';
import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { sharingText } from '@aliasvault/client/sharing/SharingView';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import DeleteFolderModal from '@/components/folders/DeleteFolderModal';
import FolderModal from '@/components/folders/FolderModal';
import { MenuItem, MenuSeparator } from '@/components/shared/ContextMenu';
import SharedFolderAccessModal from '@/components/sharing/SharedFolderAccessModal';
import { useConfirmModal } from '@/context/ConfirmModalContext';
import { useDb } from '@/context/DbContext';
import { useNotifications } from '@/context/NotificationContext';
import { useWebApi } from '@/context/WebApiContext';
import { usePasswordConfirmedAction } from '@/hooks/usePasswordConfirmedAction';
import type { SharedFolders } from '@/hooks/useSharedFolders';
import { useVaultMutate, VaultPushFailedError } from '@/hooks/useVaultMutate';
import { useVaultSync } from '@/hooks/useVaultSync';
import { unwrapSharingResult } from '@/utils/SharingErrors';
import { vaultStore } from '@/vault/VaultStore';

import type { Folder, FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';
import type { Item } from '@aliasvault/models/vault';

type UseFolderActionsOptions = {
  folders: Folder[];
  items: Item[];
  shared: SharedFolders;
  onRenamed: () => void;
  onMoved: (from: Folder, to: FolderRef | null) => void;
};

/**
 * The actions on a folder, with their menu entries and dialogs.
 */
export type FolderActions = {
  openPeople: (folder: Folder) => void;
  edit: (folder: Folder) => void;
  remove: (folder: Folder) => void;
  menuItems: (ref: FolderRef) => React.ReactNode;
  dialogs: React.ReactNode;
};

/**
 * Share, rename and delete a folder, shared by the header of an open folder and the menu of a folder pill.
 */
export function useFolderActions({ folders, items, shared, onRenamed, onMoved }: UseFolderActionsOptions): FolderActions {
  const { t } = useTranslation();
  const dbContext = useDb();
  const notifications = useNotifications();
  const webApi = useWebApi();
  const { syncVault } = useVaultSync();
  const { showConfirmation } = useConfirmModal();
  const { askPassword, passwordModal } = usePasswordConfirmedAction();
  const { executeVaultMutationAsync } = useVaultMutate();
  const [editing, setEditing] = useState<Folder | null>(null);
  const [deleting, setDeleting] = useState<Folder | null>(null);
  /** The folder whose people dialog is open; kept while the folder turns into a shared one. */
  const [people, setPeople] = useState<{ folder: Folder; isShared: boolean } | null>(null);

  /**
   * Open the people dialog of a folder.
   */
  const openPeople = (folder: Folder): void => setPeople({ folder, isShared: folderPermissions(folder, shared).isVirtual });

  /**
   * Rename a folder.
   */
  const rename = async (folder: Folder, name: string): Promise<void> => {
    const client = dbContext.sqliteClient;
    if (!client) {
      return;
    }
    const { shared: sharedFolder } = folderPermissions(folder, shared);
    try {
      if (sharedFolder) {
        // A shared folder's name is encrypted with its key and kept on the server for every member.
        unwrapSharingResult(await vaultStore.updateSharedManifest(sharedFolder.group.groupId, sharedFolder.manifest.manifestId, { name }), t('common.errorGeneric'), t);
        await syncVault();
        await dbContext.loadStoredDatabase();
      } else {
        await executeVaultMutationAsync(async () => {
          await client.folders.update(folder, name);
        });
      }
      onRenamed();
    } catch (error) {
      console.error('Failed to rename folder:', error);
      // Failed push (e.g. server not reachable).
      if (!(error instanceof VaultPushFailedError)) {
        notifications.addErrorMessage(t('common.errorGeneric'), true);
      }
    }
  };

  /**
   * Delete a personal folder, keeping or trashing its contents.
   */
  const deletePersonal = async (folder: Folder, withContents: boolean): Promise<void> => {
    const client = dbContext.sqliteClient;
    if (!client) {
      return;
    }
    try {
      await executeVaultMutationAsync(async () => {
        await (withContents ? client.folders.deleteWithContents(folder) : client.folders.delete(folder));
      });
      onMoved(folder, null);
    } catch (error) {
      console.error('Failed to delete folder:', error);
      if (!(error instanceof VaultPushFailedError)) {
        notifications.addErrorMessage(t('items.home.failedToDeleteFolder'), true);
      }
    }
  };

  /**
   * Delete a shared folder for everyone, after a confirmation and the master password.
   */
  const deleteShared = async (folder: Folder): Promise<void> => {
    const { shared: sharedFolder } = folderPermissions(folder, shared);
    if (!sharedFolder || !await showConfirmation(sharingText.deleteVault, sharingText.deleteVaultConfirm(folder.Name), t('common.delete'), t('common.cancel'))) {
      return;
    }

    askPassword({
      title: sharingText.deleteVault,
      description: sharingText.deleteVaultPasswordPrompt(folder.Name),
      failureMessage: sharingText.errors.deleteVaultFailed,
      /**
       * Run the deletion with the password proof.
       * @param answerChallenge - answers the SRP challenge.
       */
      perform: answerChallenge => SharingService.deleteSharedManifest(webApi, sharedFolder.group.groupId, sharedFolder.manifest.manifestId, answerChallenge),
      /**
       * Sync the deletion in.
       */
      onDone: async () => {
        await syncVault();
        await dbContext.loadStoredDatabase();
        await shared.reload();
        notifications.addSuccessMessage(sharingText.vaultDeleted);
        onMoved(folder, null);
      },
    });
  };

  /**
   * Start deleting a folder.
   */
  const remove = (folder: Folder): void => (folderPermissions(folder, shared).isVirtual ? void deleteShared(folder) : setDeleting(folder));

  /**
   * The menu entries of a folder.
   */
  const menuItems = (ref: FolderRef): React.ReactNode => {
    const folder = folders.find(candidate => isSameItem(candidate, ref));
    if (!folder) {
      return null;
    }
    const { canShare, canEdit, canDelete } = folderPermissions(folder, shared);
    return (
      <>
        {canShare && <MenuItem id="folder-menu-share" icon="users" onClick={() => openPeople(folder)}>{t('common.share')}</MenuItem>}
        {canEdit && <MenuItem id="folder-menu-edit" icon="pencil-alt" onClick={() => setEditing(folder)}>{t('common.edit')}</MenuItem>}
        {canDelete && <MenuSeparator />}
        {canDelete && <MenuItem id="folder-menu-delete" danger icon="trash" onClick={() => remove(folder)}>{t('common.delete')}</MenuItem>}
      </>
    );
  };

  const dialogs = (
    <>
      <FolderModal isOpen={editing !== null} mode="edit" initialName={editing?.Name} onClose={() => setEditing(null)} onSave={name => (editing ? rename(editing, name) : Promise.resolve())} />
      <DeleteFolderModal
        isOpen={deleting !== null}
        folderName={deleting?.Name ?? ''}
        itemCount={deleting ? getRecursiveItemCount(deleting, items, folders) : 0}
        onClose={() => setDeleting(null)}
        onDeleteFolderOnly={() => (deleting ? deletePersonal(deleting, false) : Promise.resolve())}
        onDeleteFolderAndContents={() => (deleting ? deletePersonal(deleting, true) : Promise.resolve())} />
      {people && (
        <SharedFolderAccessModal
          isOpen
          folder={people.folder}
          isShared={people.isShared}
          shared={shared}
          onMoved={(ref, isShared) => {
            setPeople(open => (open ? { folder: { ...open.folder, Id: ref.Id, ManifestId: ref.ManifestId, ParentFolderId: null }, isShared } : null));
            onMoved(people.folder, ref);
          }}
          onLeft={() => {
            setPeople(null);
            onMoved(people.folder, null);
          }}
          onClose={() => setPeople(null)}
        />
      )}
      {passwordModal}
    </>
  );

  return { openPeople, edit: setEditing, remove, menuItems, dialogs };
}
