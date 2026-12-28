import { isSameItem } from '@aliasvault/client/database/ItemRef';
import { getRecursiveItemCount } from '@aliasvault/client/items/FolderUtils';
import { folderPermissions } from '@aliasvault/client/sharing/FolderPermissions';
import { unwrapSharingResult } from '@aliasvault/client/sharing/SharingErrors';
import { MAX_SHARED_FOLDER_NAME_LENGTH, folderShareLabel, peopleCount } from '@aliasvault/client/sharing/SharingView';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import DeleteFolderModal from '@/components/folders/DeleteFolderModal';
import FolderModal from '@/components/folders/FolderModal';
import { MenuItem, MenuSeparator } from '@/components/shared/ContextMenu';
import Icon from '@/components/shared/Icon';
import SharedFolderAccessModal from '@/components/sharing/SharedFolderAccessModal';
import { useDb } from '@/context/DbContext';
import { useNotifications } from '@/context/NotificationContext';
import type { SharedFolders } from '@/hooks/useSharedFolders';
import { useVaultMutate, VaultPushFailedError } from '@/hooks/useVaultMutate';
import { useVaultSync } from '@/hooks/useVaultSync';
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
  /** The people, edit and delete buttons for the header of the open folder. */
  headerButtons: (folder: Folder | null) => React.ReactNode;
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
  const { syncVault } = useVaultSync();
  const { executeVaultMutationAsync } = useVaultMutate();
  const [editing, setEditing] = useState<Folder | null>(null);
  const [deleting, setDeleting] = useState<Folder | null>(null);
  /** The folder whose people dialog is open; kept while the folder turns into a shared one. */
  const [people, setPeople] = useState<Folder | null>(null);
  const editingIsVirtual = editing !== null && folderPermissions(editing, shared).isVirtual;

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
        unwrapSharingResult(await vaultStore.updateSharedManifest({ groupId: sharedFolder.group.groupId, manifestId: sharedFolder.manifest.manifestId, name }), t);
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
   * Start deleting a folder; a shared one is deleted for everyone, after a confirmation and the master password.
   */
  const remove = (folder: Folder): void => {
    const { isVirtual, shared: sharedFolder } = folderPermissions(folder, shared);
    if (!isVirtual) {
      setDeleting(folder);
      return;
    }
    if (sharedFolder) {
      void shared.deleteFolder(sharedFolder, folder.Name, () => onMoved(folder, null));
    }
  };

  /**
   * The menu entries of a folder.
   */
  const menuItems = (ref: FolderRef): React.ReactNode => {
    const folder = folders.find(candidate => isSameItem(candidate, ref));
    if (!folder) {
      return null;
    }
    const { shared: sharedFolder, canShare, canEdit, canDelete } = folderPermissions(folder, shared);
    return (
      <>
        {canShare && <MenuItem id="folder-menu-share" icon="users" onClick={() => setPeople(folder)}>{folderShareLabel(sharedFolder, t)}</MenuItem>}
        {canEdit && <MenuItem id="folder-menu-edit" icon="pencil-alt" onClick={() => setEditing(folder)}>{t('common.edit')}</MenuItem>}
        {canDelete && <MenuSeparator />}
        {canDelete && <MenuItem id="folder-menu-delete" danger icon="trash" onClick={() => remove(folder)}>{t('common.delete')}</MenuItem>}
      </>
    );
  };

  /**
   * The header buttons of the open folder, as far as the user may use them.
   */
  const headerButtons = (folder: Folder | null): React.ReactNode => {
    if (!folder) {
      return null;
    }
    const { shared: sharedFolder, canShare, canEdit, canDelete } = folderPermissions(folder, shared);
    return (
      <>
        {canShare && (
          <button id="folder-people" onClick={() => setPeople(folder)} title={t('sharing.peopleTitle')} className="inline-flex items-center gap-1 p-1.5 text-gray-400 hover:text-primary-500 dark:text-gray-500 dark:hover:text-primary-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors">
            <Icon name="users" className="w-5 h-5" />
            {sharedFolder && <span className="text-sm font-medium">{peopleCount(sharedFolder)}</span>}
          </button>
        )}
        {canEdit && (
          <button onClick={() => setEditing(folder)} title={t('items.folders.editFolder')} className="p-1.5 text-gray-400 hover:text-primary-500 dark:text-gray-500 dark:hover:text-primary-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors">
            <Icon name="pencil-alt" className="w-5 h-5" />
          </button>
        )}
        {canDelete && (
          <button onClick={() => remove(folder)} title={t('items.folders.deleteFolder')} className="p-1.5 text-gray-400 hover:text-red-500 dark:text-gray-500 dark:hover:text-red-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors">
            <Icon name="trash" className="w-5 h-5" strokeWidth={1} />
          </button>
        )}
      </>
    );
  };

  const dialogs = (
    <>
      {/* A shared folder is renamed through its shared manifest, whose name an invitation has to fit. */}
      <FolderModal
        isOpen={editing !== null}
        mode="edit"
        initialName={editing?.Name}
        maxLength={editingIsVirtual ? MAX_SHARED_FOLDER_NAME_LENGTH : undefined}
        onClose={() => setEditing(null)}
        onSave={name => (editing ? rename(editing, name) : Promise.resolve())} />
      <DeleteFolderModal
        isOpen={deleting !== null}
        folderName={deleting?.Name ?? ''}
        itemCount={deleting ? getRecursiveItemCount(deleting, items, folders) : 0}
        onClose={() => setDeleting(null)}
        onDeleteFolderOnly={() => (deleting ? deletePersonal(deleting, false) : Promise.resolve())}
        onDeleteFolderAndContents={() => (deleting ? deletePersonal(deleting, true) : Promise.resolve())} />
      {people && (
        <SharedFolderAccessModal
          folder={people}
          shared={shared}
          onMoved={ref => {
            setPeople(open => (open ? { ...open, Id: ref.Id, ManifestId: ref.ManifestId, ParentFolderId: null } : null));
            onMoved(people, ref);
          }}
          onLeft={() => {
            setPeople(null);
            onMoved(people, null);
          }}
          onClose={() => setPeople(null)}
        />
      )}
    </>
  );

  return { headerButtons, menuItems, dialogs };
}
