import { verifyMasterPassword } from '@aliasvault/client/auth/MasterPasswordCheck';
import { manifestIdsWithPermission } from '@aliasvault/client/sharing/ManifestPermissions';
import { sharingText } from '@aliasvault/client/sharing/SharingView';
import { AvexExportService } from '@aliasvault/client/transfer/export/AvexExportService';
import { AvuxExportService } from '@aliasvault/client/transfer/export/AvuxExportService';
import { VAULT_EXPORT_MIME_TYPES, vaultExportFileName } from '@aliasvault/client/transfer/export/VaultExportFile';
import { downloadBytes } from '@aliasvault/client/utilities/FileDownload';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import ExportPasswordModal from '@/components/settings/importexport/ExportPasswordModal';
import ImportServices from '@/components/settings/importexport/ImportServices';
import ResetVaultSection from '@/components/settings/importexport/ResetVaultSection';
import SettingsPageHeader from '@/components/settings/SettingsPageHeader';
import Button from '@/components/shared/Button';
import Card from '@/components/shared/Card';
import Icon from '@/components/shared/Icon';
import PageContent from '@/components/shared/PageContent';
import PasswordConfirmationModal from '@/components/shared/PasswordConfirmationModal';
import { useConfirmModal } from '@/context/ConfirmModalContext';
import { useDb } from '@/context/DbContext';
import { useLoading } from '@/context/LoadingContext';
import { useNotifications } from '@/context/NotificationContext';
import { usePageTitle } from '@/hooks/usePageTitle';
import { vaultStore } from '@/vault/VaultStore';

/**
 * The export formats.
 */
enum ExportType {
  Csv = 'Csv',
  Avux = 'Avux',
  Avex = 'Avex',
}

/**
 * The manifests this account may export.
 */
const getExportableManifestIds = async (): Promise<string[]> => manifestIdsWithPermission(await vaultStore.getCachedManifestMetadata(), 'export');

/**
 * The import/export settings page.
 */
const ImportExport: React.FC = () => {
  const { t } = useTranslation();
  
  usePageTitle(t('settings.importExport'));
  const dbContext = useDb();
  const { showConfirmation } = useConfirmModal();
  const { showLoading, hideLoading } = useLoading();
  const notifications = useNotifications();

  const [showPasswordConfirmation, setShowPasswordConfirmation] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [showExportPasswordModal, setShowExportPasswordModal] = useState(false);
  const [currentExportType, setCurrentExportType] = useState<ExportType>(ExportType.Csv);

  const isDebugBuild = import.meta.env.DEV;
  const [leavesOutFolders, setLeavesOutFolders] = useState(false);

  useEffect(() => {
    getExportableManifestIds()
      .then(ids => setLeavesOutFolders(dbContext.sqliteClient?.importExport.exportLeavesOutSharedFolders(ids) ?? false))
      .catch(error => console.error('[Export] The shared folders an export leaves out could not be read:', error));
  }, [dbContext.sqliteClient]);

  /**
   * Ask for confirmation, then for the master password.
   */
  const showExportConfirmation = async (exportType: ExportType): Promise<void> => {
    setCurrentExportType(exportType);
    const confirmMessage = exportType === ExportType.Avex ? t('importExport.exportEncryptedWarningMessage') : t('importExport.exportWarningMessage');

    const confirmed = await showConfirmation(t('settings.exportConfirmTitle'), confirmMessage, t('common.confirm'), t('common.cancel'));
    if (!confirmed) {
      return;
    }

    // Every export requires the master password.
    setPasswordError('');
    setShowPasswordConfirmation(true);
  };

  /**
   * The current vault as .avux bytes, the base of both the .avux and the .avex export.
   */
  const generateAvuxBytes = async (): Promise<Uint8Array> => {
    const sqliteClient = dbContext.sqliteClient;
    if (!sqliteClient) {
      throw new Error('Vault is not available');
    }
    return AvuxExportService.exportToAvux(sqliteClient.importExport.getExportData(await getExportableManifestIds()));
  };

  /**
   * Export the vault to CSV.
   */
  const exportVaultCsv = async (): Promise<void> => {
    try {
      const sqliteClient = dbContext.sqliteClient;
      if (!sqliteClient) {
        throw new Error('Vault is not available');
      }
      downloadBytes(vaultExportFileName('csv'), sqliteClient.importExport.exportToCsv(await getExportableManifestIds()), VAULT_EXPORT_MIME_TYPES.csv);
      notifications.addSuccessMessage(t('importExport.exportSuccessMessage'), true);
    } catch (error) {
      console.error('[Export] Error downloading file:', error);
      notifications.addErrorMessage(t('common.errorGeneric'), true);
    }
  };

  /**
   * Export the vault to .avux.
   */
  const exportVaultAvux = async (): Promise<void> => {
    showLoading(t('importExport.exportingVaultMessage'));
    try {
      downloadBytes(vaultExportFileName('avux'), await generateAvuxBytes(), VAULT_EXPORT_MIME_TYPES.avux);
      notifications.addSuccessMessage(t('importExport.exportSuccessMessage'), true);
    } catch (error) {
      console.error('[Export] Error exporting vault to .avux format:', error);
      notifications.addErrorMessage(t('common.errorGeneric'), true);
    } finally {
      hideLoading();
    }
  };

  /**
   * Export the vault to .avex, encrypted with the given password.
   */
  const exportVaultAvex = async (exportPassword: string): Promise<void> => {
    showLoading(t('importExport.exportingVaultMessage'));
    try {
      const avexBytes = await AvexExportService.encryptToAvex(await generateAvuxBytes(), exportPassword);
      downloadBytes(vaultExportFileName('avex'), avexBytes, VAULT_EXPORT_MIME_TYPES.avex);
      notifications.addSuccessMessage(t('importExport.exportSuccessMessage'), true);
    } catch (error) {
      console.error('[Export] Error exporting vault to .avex format:', error);
      notifications.addErrorMessage(t('common.errorGeneric'), true);
    } finally {
      hideLoading();
    }
  };

  /**
   * Debug only: the raw SQLite vault file as-is.
   */
  const exportVaultSqlite = (): void => {
    showLoading('Exporting SQLite vault...');
    try {
      const sqliteClient = dbContext.sqliteClient;
      if (!sqliteClient) {
        throw new Error('Vault is not available');
      }
      downloadBytes(vaultExportFileName('avux').replace(/avux$/, 'sqlite'), sqliteClient.exportToBytes());
    } catch (error) {
      console.error('[Export] Error exporting raw SQLite vault:', error);
      notifications.addErrorMessage(t('common.errorGeneric'), true);
    } finally {
      hideLoading();
    }
  };

  /**
   * Run the export the user picked.
   */
  const handleExportConfirmed = async (): Promise<void> => {
    switch (currentExportType) {
      case ExportType.Csv:
        await exportVaultCsv();
        break;
      case ExportType.Avux:
        await exportVaultAvux();
        break;
      case ExportType.Avex:
        break;
    }
  };

  /**
   * Verify the master password, then export (or ask for the export password first for .avex).
   */
  const handlePasswordSubmitted = async (password: string): Promise<void> => {
    setShowPasswordConfirmation(false);
    setPasswordError('');

    showLoading(t('common.verifyingPassword'));
    try {
      const isValid = await verifyMasterPassword(password);
      hideLoading();

      if (!isValid) {
        setPasswordError(t('importExport.passwordIncorrect'));
        setShowPasswordConfirmation(true);
      } else if (currentExportType === ExportType.Avex) {
        setShowExportPasswordModal(true);
      } else {
        await handleExportConfirmed();
      }
    } catch (error) {
      console.error('[Export] Error verifying password:', error);
      hideLoading();
      setPasswordError(t('importExport.passwordVerificationFailed'));
      setShowPasswordConfirmation(true);
    }
  };

  /**
   * The encryption password was entered: create the .avex export.
   */
  const handleExportPasswordSubmitted = async (exportPassword: string): Promise<void> => {
    setShowExportPasswordModal(false);
    await exportVaultAvex(exportPassword);
  };

  return (
    <>
      <SettingsPageHeader icon="importExport" title={t('settings.importExport')} description={t('importExport.pageDescription')} />

      <PageContent>
        <Card className="2xl:col-span-2">
          <h3 className="mb-4 text-xl font-semibold dark:text-white">{t('importExport.importSectionTitle')}</h3>
          <div className="mb-4 text-sm text-gray-500 dark:text-gray-400">{t('importExport.importSectionDescription')}</div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <ImportServices />
          </div>
        </Card>

        <Card className="2xl:col-span-2">
          <h3 className="mb-4 text-xl font-semibold dark:text-white">{t('settings.exportConfirmTitle')}</h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{t('importExport.exportSectionDescription')}</p>
          {leavesOutFolders && (
            <div id="export-left-out-notice" className="flex items-start gap-3 mb-4 p-3 text-sm text-gray-800 dark:text-gray-200 bg-primary-500/10 border border-primary-500/30 rounded-lg">
              <Icon name="information-circle" className="flex-shrink-0 w-5 h-5 text-primary-600 dark:text-primary-400" />
              <p>{sharingText.leftOutOfExport}</p>
            </div>
          )}

          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <h4 className="text-sm font-semibold text-gray-900 dark:text-white">{t('importExport.exportAvexTitle')}</h4>
                  <span className="px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:text-amber-100 bg-amber-100 dark:bg-amber-500/20 rounded">{t('importExport.recommendedLabel')}</span>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-300">{t('importExport.exportAvexDescription')}</p>
              </div>
              <Button onClick={() => void showExportConfirmation(ExportType.Avex)} additionalClasses="w-full sm:w-auto shrink-0">{t('importExport.exportAvexButton')}</Button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-1">{t('importExport.exportAvuxTitle')}</h4>
                <p className="text-sm text-gray-600 dark:text-gray-300">{t('importExport.exportAvuxDescription')}</p>
              </div>
              <Button onClick={() => void showExportConfirmation(ExportType.Avux)} additionalClasses="w-full sm:w-auto shrink-0">{t('importExport.exportAvuxButton')}</Button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-1">{t('importExport.exportCsvTitle')}</h4>
                <p className="text-sm text-gray-600 dark:text-gray-300">{t('importExport.exportCsvDescription')}</p>
              </div>
              <Button onClick={() => void showExportConfirmation(ExportType.Csv)} additionalClasses="w-full sm:w-auto shrink-0">{t('importExport.exportCsvButton')}</Button>
            </div>

            {isDebugBuild && (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3 border border-dashed border-gray-300 dark:border-gray-600 rounded-lg">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h4 className="text-sm font-semibold text-gray-900 dark:text-white">Export raw SQLite</h4>
                    <span className="px-1.5 py-0.5 text-xs font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded">DEBUG</span>
                  </div>
                  <p className="text-sm text-gray-600 dark:text-gray-300">Downloads the unencrypted SQLite vault file as-is. Anyone with the file can read everything.</p>
                </div>
                <Button color="outline" onClick={exportVaultSqlite} additionalClasses="w-full sm:w-auto shrink-0">Download .sqlite</Button>
              </div>
            )}
          </div>
        </Card>

        <ResetVaultSection />
      </PageContent>

      <PasswordConfirmationModal
        isOpen={showPasswordConfirmation}
        title={t('importExport.exportPasswordConfirmTitle')}
        description={t('settings.passwordConfirm.exportDescription')}
        errorMessage={passwordError}
        onPasswordSubmitted={password => void handlePasswordSubmitted(password)}
        onClose={() => {
          setShowPasswordConfirmation(false);
          setPasswordError('');
        }} />

      <ExportPasswordModal
        isOpen={showExportPasswordModal}
        title={t('importExport.exportEncryptedPasswordTitle')}
        description={t('importExport.exportEncryptedPasswordDescription')}
        onPasswordSubmitted={password => void handleExportPasswordSubmitted(password)}
        onClose={() => setShowExportPasswordModal(false)} />
    </>
  );
};

export default ImportExport;
