import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Platform } from 'react-native';

import { CredentialExchangeHandoff } from '@/utils/CredentialExchangeHandoff';

import { useNavigationDebounce } from '@/hooks/useNavigationDebounce';
import { useTranslation } from '@/hooks/useTranslation';

import { useDialog } from '@/context/DialogContext';
import NativeVaultManager from '@/specs/NativeVaultManager';

/**
 * Returns the action behind "Import from another app": Android shows the system's app picker and opens the import screen
 * with what the chosen app sent, iOS explains that the transfer starts in the other app.
 */
export function useImportFromOtherApp(): () => void {
  const { t } = useTranslation();
  const { showAlert } = useDialog();
  const router = useRouter();
  const debounce = useNavigationDebounce(1000);

  /**
   * Let the user pick an app, then open the import screen with its document.
   */
  const pickAndReceive = useCallback(async (): Promise<void> => {
    try {
      CredentialExchangeHandoff.set(await NativeVaultManager.credentialExchangeImport(null));
      router.push('/(tabs)/settings/credential-exchange-import');
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code === 'CANCELLED') {
        return;
      }
      if (code === 'NO_EXPORTERS') {
        showAlert(t('common.notice'), t('settings.credentialExchange.noExportersAndroid'));
        return;
      }
      console.error('Credential exchange import failed:', error);
      showAlert(t('common.error'), t(code === 'UNAVAILABLE' ? 'settings.credentialExchange.notAvailableAndroid' : 'importExport.serviceCard.importErrorGeneric'));
    }
  }, [router, showAlert, t]);

  return useCallback((): void => {
    if (Platform.OS === 'android') {
      debounce(() => void pickAndReceive());
      return;
    }
    showAlert(t('settings.credentialExchange.importTitle'), t('settings.credentialExchange.importInstructionsIos'));
  }, [debounce, pickAndReceive, showAlert, t]);
}
