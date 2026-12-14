import { sharingText } from '@aliasvault/client/sharing/SharingView';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Platform, Text } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

import { SettingsScreen } from '@/app/(tabs)/settings/index';
import { taskSheetScreenOptions } from '@/components/common/TaskSheet';
import { ServerSyncIndicator } from '@/components/ServerSyncIndicator';
import { defaultHeaderOptions } from '@/components/themed/ThemedHeader';
import { AndroidHeader } from '@/components/ui/AndroidHeader';
import { stackScreenLayout } from '@/components/ui/StackScreenLayout';
import { TwoPaneLayout } from '@/components/ui/TwoPaneLayout';

/**
 * Settings layout.
 */
export default function SettingsLayout(): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();

  return (
    <>
      <TwoPaneLayout path="/(tabs)/settings" primary={<SettingsScreen />} primaryTitle={t('common.settings')}>
        <Stack screenLayout={stackScreenLayout}>
          <Stack.Screen
            name="index"
            options={{
              title: t('common.settings'),
              headerShown: Platform.OS === 'android',
              /**
               * On Android, we use a custom header component that includes the AliasVault logo.
               * On iOS, we don't show the header as a custom collapsible header is used.
               * @returns {React.ReactNode} The header component
               */
              headerTitle: (): React.ReactNode => Platform.OS === 'android' ? <AndroidHeader title={t('common.settings')} /> : <Text>{t('common.settings')}</Text>,
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="ios-autofill"
            options={{
              title: t('settings.autofill'),
              headerBackTitle: t('common.settings'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="android-autofill"
            options={{
              title: t('settings.autofill'),
              headerBackTitle: t('common.settings'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="sharing"
            options={{
              title: sharingText.folderSharingTitle,
              headerBackTitle: t('common.settings'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="vault-unlock"
            options={{
              title: t('settings.vaultUnlock'),
              headerBackTitle: t('common.settings'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="auto-lock"
            options={{
              title: t('settings.autoLock'),
              headerBackTitle: t('common.settings'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="clipboard-clear"
            options={{
              title: t('settings.clipboardClear'),
              headerBackTitle: t('common.settings'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="language-region"
            options={{
              title: t('settings.languageAndRegion'),
              headerBackTitle: t('common.settings'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="date-time-zone"
            options={{
              title: t('settings.general.timeZoneLabel'),
              headerBackTitle: t('settings.languageAndRegion'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="advanced"
            options={{
              title: t('settings.advancedOptions'),
              headerBackTitle: t('common.settings'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="about"
            options={{
              title: t('settings.about.title'),
              headerBackTitle: t('common.settings'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="password-generator"
            options={{
              title: t('settings.passwordGenerator'),
              headerBackTitle: t('common.settings'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="identity-generator"
            options={{
              title: t('settings.identityGenerator'),
              headerBackTitle: t('common.settings'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="import-export"
            options={{
              title: t('settings.importExport'),
              headerBackTitle: t('common.settings'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="credential-exchange-export"
            options={{
              title: t('settings.credentialExchange.exportTitle'),
              headerBackTitle: t('settings.importExport'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="export-file"
            options={{
              title: t('settings.exportToFileTitle'),
              headerBackTitle: t('settings.importExport'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="credential-exchange-import"
            options={{
              title: t('settings.credentialExchange.importTitle'),
              headerBackTitle: t('settings.importExport'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="security/index"
            options={{
              title: t('settings.accountSecurity'),
              headerBackTitle: t('common.settings'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="security/change-password"
            options={{
              title: t('settings.securitySettings.changePassword.changePassword'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="security/change-username"
            options={{
              title: t('settings.securitySettings.changeUsername.title'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="security/active-sessions"
            options={{
              title: t('settings.securitySettings.activeSessionsTitle'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="security/auth-logs"
            options={{
              title: t('settings.securitySettings.recentAuthLogs'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="security/delete-account"
            options={{
              title: t('settings.securitySettings.deleteAccount.deleteAccount'),
              ...defaultHeaderOptions,
            }}
          />
          {/* Developer only screens. Note: not required to be translated. */}
          <Stack.Screen
            name="developer-tools/index"
            options={{
              title: 'Developer tools',
              headerBackTitle: t('common.settings'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="developer-tools/app-review"
            options={{
              title: 'App review',
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="developer-tools/sync-logs"
            options={{
              title: 'Sync logs',
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="qr-scanner"
            options={{
              title: t('settings.qrScanner.title'),
              ...defaultHeaderOptions,
            }}
          />
          <Stack.Screen
            name="mobile-unlock/confirm"
            options={{
              title: t('settings.qrScanner.mobileLogin.confirmTitle'),
              ...defaultHeaderOptions,
              // On iOS the header's cancel button declines the request; a back button would leave it pending.
              headerBackVisible: Platform.OS !== 'ios',
            }}
          />
          <Stack.Screen
            name="mobile-unlock/result"
            options={{
              title: t('common.success'),
              ...defaultHeaderOptions,
              // On iOS the header's close button leaves the screen; a back button would return to the used-up request.
              headerBackVisible: Platform.OS !== 'ios',
            }}
          />
          {/* The one route of every <TaskSheet> opened from a settings screen. */}
          <Stack.Screen name="task-sheet" options={taskSheetScreenOptions(colors)} />
        </Stack>
      </TwoPaneLayout>
      <ServerSyncIndicator />
    </>
  );
}