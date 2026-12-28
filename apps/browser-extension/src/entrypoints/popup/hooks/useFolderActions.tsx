import { isSameItem } from '@aliasvault/client/database/ItemRef';
import { getRecursiveItemCount } from '@aliasvault/client/items/FolderUtils';
import { folderPermissions } from '@aliasvault/client/sharing/FolderPermissions';
import { sharingFailureMessage, unwrapSharingResult } from '@aliasvault/client/sharing/SharingErrors';
import { MAX_SHARED_FOLDER_NAME_LENGTH, folderShareLabel, peopleCount } from '@aliasvault/client/sharing/SharingView';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { MenuItem, MenuSeparator } from '@/entrypoints/popup/components/ContextMenu';
import DeleteFolderModal from '@/entrypoints/popup/components/Folders/DeleteFolderModal';
import FolderModal from '@/entrypoints/popup/components/Folders/FolderModal';
import Icon from '@/entrypoints/popup/components/Icons/Icon';
import SharedFolderAccessModal from '@/entrypoints/popup/components/Sharing/SharedFolderAccessModal';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import type { SharedFolders } from '@/entrypoints/popup/hooks/useSharedFolders';
import { useVaultMutate } from '@/entrypoints/popup/hooks/useVaultMutate';

import { sendMessage } from '@/utils/messaging/ExtensionMessaging';

import type { Folder, FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';
import type { Item } from '@aliasvault/models/vault';

/** A folder as the folder repository returns it. */
type ActionFolder = Omit<Folder, 'Weight'>;

type UseFolderActionsOptions = {
  items: Item[];
  shared: SharedFolders;
  onRenamed: () => void;
  onMoved: (from: ActionFolder, to: FolderRef | null) => void;
};

/**
 * The actions on a folder, with their menu entries and dialogs.
 */
export type FolderActions = {
  /** The people, edit and delete buttons for the header of the open folder. */
  headerButtons: (folder: ActionFolder | null) => React.ReactNode;
  menuItems: (ref: FolderRef) => React.ReactNode;
  dialogs: React.ReactNode;
};

/**
 * Share, rename and delete a folder, shared by the header of an open folder and the menu of a folder pill.
 */
export function useFolderActions({ items, shared, onRenamed, onMoved }: UseFolderActionsOptions): FolderActions {
  const { t } = useTranslation();
  const dbContext = useDb();
  const { executeVaultMutationAsync } = useVaultMutate();
  const [editing, setEditing] = useState<ActionFolder | null>(null);
  const [deleting, setDeleting] = useState<ActionFolder | null>(null);
  /** The folder whose people dialog is open; kept while the folder turns into a shared one. */
  const [people, setPeople] = useState<ActionFolder | null>(null);
  const editingIsVirtual = editing !== null && folderPermissions(editing, shared).isVirtual;

  /**
   * Sync, then reopen the stored vault so the folders show what changed on the server.
   */
  const syncAndReload = async (): Promise<void> => {
    await sendMessage('VAULT_SYNC', {});
    await dbContext.loadStoredDatabase();
  };

  /**
   * Rename a folder; throws so the rename modal shows the error.
   */
  const rename = async (folder: ActionFolder, name: string): Promise<void> => {
    const { isVirtual, shared: sharedFolder } = folderPermissions(folder, shared);
    if (!isVirtual) {
      await executeVaultMutationAsync(async () => {
        await dbContext.sqliteClient!.folders.update(folder, name);
      });
      onRenamed();
      return;
    }
    if (!sharedFolder) {
      return;
    }

    // A shared folder's name is encrypted with its key and kept on the server for every member.
    try {
      unwrapSharingResult(await sendMessage('SHARING_UPDATE_MANIFEST_DETAILS', { groupId: sharedFolder.group.groupId, manifestId: sharedFolder.manifest.manifestId, name }), t);
    } catch (renameError) {
      throw new Error(sharingFailureMessage(renameError, t));
    }
    await syncAndReload();
    onRenamed();
    await shared.reload();
  };

  /**
   * Delete a personal folder, keeping or trashing its contents.
   */
  const deletePersonal = async (folder: ActionFolder, withContents: boolean): Promise<void> => {
    await executeVaultMutationAsync(async () => {
      const { folders } = dbContext.sqliteClient!;
      await (withContents ? folders.deleteWithContents(folder) : folders.delete(folder));
    });
    onMoved(folder, null);
  };

  /**
   * Start deleting a folder; a shared one is deleted for everyone, after a confirmation and the master password.
   */
  const remove = (folder: ActionFolder): void => {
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
    const folder = dbContext.sqliteClient?.folders.getAll().find(candidate => isSameItem(candidate, ref));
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
  const headerButtons = (folder: ActionFolder | null): React.ReactNode => {
    if (!folder) {
      return null;
    }
    const { shared: sharedFolder, canShare, canEdit, canDelete } = folderPermissions(folder, shared);
    return (canShare || canEdit || canDelete) && (
      <div className="flex items-center gap-1 shrink-0">
        {canShare && (
          <button
            id="folder-people"
            onClick={() => setPeople(folder)}
            title={t('sharing.peopleTitle')}
            className="inline-flex items-center gap-1 p-1.5 text-gray-400 hover:text-primary-500 dark:text-gray-500 dark:hover:text-primary-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          >
            <Icon name="users" className="w-4 h-4" />
            {sharedFolder && <span className="text-xs font-medium">{peopleCount(sharedFolder)}</span>}
          </button>
        )}
        {canEdit && (
          <button
            onClick={() => setEditing(folder)}
            title={t('items.folders.editFolder')}
            className="p-1.5 text-gray-400 hover:text-primary-500 dark:text-gray-500 dark:hover:text-primary-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          >
            <Icon name="pencil-alt" className="w-4 h-4" />
          </button>
        )}
        {canDelete && (
          <button
            onClick={() => remove(folder)}
            title={t('items.folders.deleteFolder')}
            className="p-1.5 text-gray-400 hover:text-red-500 dark:text-gray-500 dark:hover:text-red-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          >
            <Icon name="trash" className="w-4 h-4" strokeWidth={1} />
          </button>
        )}
      </div>
    );
  };

  const dialogs = (
    <>
      {/* A shared folder is renamed through its shared manifest, whose name an invitation has to fit. */}
      <FolderModal
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
        onSave={name => (editing ? rename(editing, name) : Promise.resolve())}
        initialName={editing?.Name}
        mode="edit"
        maxLength={editingIsVirtual ? MAX_SHARED_FOLDER_NAME_LENGTH : undefined}
      />
      <DeleteFolderModal
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        onDeleteFolderOnly={() => (deleting ? deletePersonal(deleting, false) : Promise.resolve())}
        onDeleteFolderAndContents={() => (deleting ? deletePersonal(deleting, true) : Promise.resolve())}
        itemCount={deleting ? getRecursiveItemCount(deleting, items, dbContext.sqliteClient?.folders.getAll() ?? []) : 0}
      />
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
