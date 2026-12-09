import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Platform, Text } from 'react-native';

import { ServerSyncIndicator } from '@/components/ServerSyncIndicator';
import { defaultHeaderOptions } from '@/components/themed/ThemedHeader';
import { AndroidHeader } from '@/components/ui/AndroidHeader';
import { stackScreenLayout } from '@/components/ui/StackScreenLayout';

/**
 * Text messages layout: a single list screen, without the two-pane layout of emails since messages have no detail view.
 */
export default function SmsLayout(): React.ReactNode {
  const { t } = useTranslation();
  return (
    <>
      <Stack screenLayout={stackScreenLayout}>
        <Stack.Screen
          name="index"
          options={{
            title: t('emails.sms.title'),
            headerShown: Platform.OS === 'android',
            /**
             * On Android, a custom header with the AliasVault logo; on iOS the screen draws a collapsible header.
             * @returns {React.ReactNode} The header component
             */
            headerTitle: (): React.ReactNode => Platform.OS === 'android' ? <AndroidHeader title={t('emails.sms.title')} /> : <Text>{t('emails.sms.title')}</Text>,
            ...defaultHeaderOptions,
          }}
        />
      </Stack>
      <ServerSyncIndicator />
    </>
  );
}
