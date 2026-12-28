import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { EngineOperations } from '@/utils/EngineOperations';

import { useDb } from '@/context/DbContext';

/**
 * The notice that an export leaves out shared folders, or null when it leaves out none.
 */
export function useExportNotice(): string | null {
  const { sqliteClient, dbAvailable, isSyncing } = useDb();
  const { t } = useTranslation();
  const [leavesOutFolders, setLeavesOutFolders] = useState(false);

  useEffect(() => {
    if (!sqliteClient || !dbAvailable || isSyncing) {
      return;
    }

    let cancelled = false;
    EngineOperations.getExportableManifestIds().then(ids => sqliteClient.importExport.exportLeavesOutSharedFolders(ids)).then(leavesOut => {
      if (!cancelled) {
        setLeavesOutFolders(leavesOut);
      }
    }).catch(error => console.error('The shared folders an export leaves out could not be read:', error));

    return (): void => {
      cancelled = true;
    };
  }, [sqliteClient, dbAvailable, isSyncing]);

  return leavesOutFolders ? t('importExport.exportSharedFoldersNotice') : null;
}
