import { sharingText } from '@aliasvault/client/sharing/SharingView';
import { useEffect, useState } from 'react';

import { SharingOperations } from '@/utils/SharingOperations';

import { useDb } from '@/context/DbContext';

/**
 * The notice that an export leaves out shared folders, or null when it leaves out none.
 */
export function useExportNotice(): string | null {
  const { sqliteClient, dbAvailable, isSyncing } = useDb();
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!sqliteClient || !dbAvailable || isSyncing) {
      return;
    }

    let cancelled = false;
    SharingOperations.getExportableManifestIds().then(ids => sqliteClient.importExport.exportLeavesOutSharedFolders(ids)).then(leavesOut => {
      if (!cancelled) {
        setNotice(leavesOut ? sharingText.leftOutOfExport : null);
      }
    }).catch(error => console.error('The shared folders an export leaves out could not be read:', error));

    return (): void => {
      cancelled = true;
    };
  }, [sqliteClient, dbAvailable, isSyncing]);

  return notice;
}
