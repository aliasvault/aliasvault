import { apiErrorKey, apiErrorMessage } from '@aliasvault/client/api/errors/ApiErrorMessage';
import { unlockKeyForChallenge } from '@aliasvault/client/auth/DerivationSettings';
import { SrpAuthService } from '@aliasvault/client/auth/SrpAuthService';
import { UsernameAvailabilityCheck, type UsernameCheck } from '@aliasvault/client/auth/UsernameAvailabilityCheck';
import { UsernameChangeService } from '@aliasvault/client/auth/UsernameChangeService';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Switch, View, KeyboardAvoidingView, Platform, Pressable } from 'react-native';

import { isServerUnreachable } from '@/utils/ServerReachability';

import { useColors } from '@/hooks/useColorScheme';

import LoadingOverlay from '@/components/LoadingOverlay';
import { ThemedButton } from '@/components/themed/ThemedButton';
import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedScrollView } from '@/components/themed/ThemedScrollView';
import { ThemedText } from '@/components/themed/ThemedText';
import { ThemedTextInput } from '@/components/themed/ThemedTextInput';
import { UiIcon } from '@/components/ui/UiIcon';
import { useApp } from '@/context/AppContext';
import { useDb } from '@/context/DbContext';
import { useDialog } from '@/context/DialogContext';
import { useWebApi } from '@/context/WebApiContext';
import NativeVaultManager from '@/specs/NativeVaultManager';

import type { UnlockKeyDerivationParams } from '@aliasvault/models/metadata';

type Step = 'choose' | 'confirm';

/**
 * Change username screen.
 * @returns {React.ReactNode} The rendered component
 */
export default function ChangeUsernameScreen(): React.ReactNode {
  const colors = useColors();
  const webApi = useWebApi();
  const { isOffline, setIsOffline } = useDb();
  const { username, verifyPassword, updateUsername } = useApp();
  const { t } = useTranslation();
  const { showAlert } = useDialog();
  const headerHeight = useHeaderHeight();

  const [step, setStep] = useState<Step>('choose');
  const [newUsername, setNewUsername] = useState('');
  const [check, setCheck] = useState<UsernameCheck>({ status: 'idle' });
  const [acknowledged, setAcknowledged] = useState(false);
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState<string | null>(null);

  const availability = useMemo(() => new UsernameAvailabilityCheck(webApi, setCheck), [webApi]);
  const validatedUsername = check.status === 'available' ? check.username : '';
  const canContinue = check.status === 'available';
  const canChange = !isOffline && acknowledged && password !== '';

  const styles = StyleSheet.create({
    availableText: {
      color: colors.success,
    },
    bulletIcon: {
      color: colors.textMuted,
      fontSize: 14,
    },
    bulletItem: {
      flexDirection: 'row',
      marginBottom: 8,
      paddingLeft: 4,
    },
    bulletText: {
      color: colors.text,
      flex: 1,
      fontSize: 14,
      marginLeft: 8,
    },
    change: {
      alignItems: 'center',
      backgroundColor: colors.background,
      borderColor: colors.accentBorder,
      borderRadius: 10,
      borderWidth: 1,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      justifyContent: 'center',
      marginBottom: 20,
      padding: 16,
    },
    changeNew: {
      color: colors.text,
      fontSize: 18,
      fontWeight: '600',
    },
    changeOld: {
      color: colors.textMuted,
      fontSize: 18,
    },
    currentUsername: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '600',
    },
    form: {
      backgroundColor: colors.accentBackground,
      borderRadius: 10,
      marginTop: 16,
      padding: 16,
    },
    headerText: {
      color: colors.textMuted,
      fontSize: 13,
      marginBottom: 16,
    },
    inputContainer: {
      marginBottom: 16,
    },
    keyboardAvoidingView: {
      flex: 1,
    },
    label: {
      color: colors.text,
      fontSize: 16,
      marginBottom: 8,
    },
    sectionTitle: {
      color: colors.text,
      fontSize: 15,
      fontWeight: '600',
      marginBottom: 10,
    },
    statusText: {
      color: colors.textMuted,
      fontSize: 12,
      marginTop: 4,
    },
    switchRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      marginBottom: 16,
      marginTop: 8,
    },
    switchText: {
      color: colors.text,
      flex: 1,
      fontSize: 14,
    },
    warning: {
      alignItems: 'center',
      backgroundColor: colors.warningBackground,
      borderRadius: 12,
      flexDirection: 'row',
      gap: 12,
      marginTop: 16,
      padding: 12,
    },
    warningText: {
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
    },
  });

  useEffect(() => (): void => availability.cancel(), [availability]);

  /**
   * A check that failed without an error code may mean the server is gone; then the screen shows the offline warning.
   */
  useEffect(() => {
    if (check.status !== 'unavailable' || apiErrorKey(check.error)) {
      return;
    }

    void (async (): Promise<void> => {
      if (await isServerUnreachable()) {
        await setIsOffline(true);
      }
    })();
  }, [check, setIsOffline]);

  /**
   * Keep the typed username and check it once typing pauses.
   * @param text - the typed username
   */
  const handleNewUsernameChange = (text: string): void => {
    setNewUsername(text);
    if (!isOffline) {
      availability.update(text, username ?? '');
    }
  };

  /**
   * Continue to the confirmation once the server accepted the typed username.
   */
  const handleChooseContinue = (): void => {
    if (!canContinue) {
      return;
    }

    setAcknowledged(false);
    setStep('confirm');
  };

  /**
   * Back to the username field, keeping the typed username but not the password.
   */
  const handleEditUsername = (): void => {
    setPassword('');
    setStep('choose');
  };

  /**
   * Verify the master password and change the username.
   * @returns {Promise<void>} A promise that resolves when the operation is complete
   */
  const handleSubmit = async (): Promise<void> => {
    // A username change is a handshake with the server, so it cannot run offline.
    if (isOffline) {
      showAlert(t('common.error'), t('common.errors.serverNotAvailable'));
      return;
    }

    try {
      setIsLoading(true);
      setLoadingStatus(t('common.verifyingPassword'));

      const unlockKeyBase64 = await verifyPassword(password);
      if (!unlockKeyBase64) {
        showAlert(t('common.error'), t('settings.securitySettings.changePassword.currentPasswordIncorrect'));
        return;
      }

      setLoadingStatus(t('common.saving'));
      const storedUsername = await UsernameChangeService.changeUsername(webApi, validatedUsername, async (challenge) => {
        const storedParams = await NativeVaultManager.getUnlockKeyDerivationParams();
        const proofUnlockKeyBase64 = storedParams
          ? await unlockKeyForChallenge(challenge, JSON.parse(storedParams) as UnlockKeyDerivationParams, unlockKeyBase64, (salt, encryptionType, encryptionSettings) => NativeVaultManager.deriveKeyFromPassword(password, salt, encryptionType, encryptionSettings))
          : unlockKeyBase64;
        return SrpAuthService.srpPasswordHash(proofUnlockKeyBase64, challenge.encryptionType);
      });

      // The sync engine sends this username with every vault write, so store it before anything syncs again.
      await updateUsername(storedUsername);

      showAlert(t('common.success'), t('settings.securitySettings.changeUsername.usernameChanged', { username: storedUsername }), () => {
        setNewUsername('');
        setPassword('');
        router.back();
      });
    } catch (error) {
      console.error('Username change error:', error);
      if (await isServerUnreachable()) {
        await setIsOffline(true);
        showAlert(t('common.error'), t('common.errors.serverNotAvailable'));
        return;
      }
      showAlert(t('common.error'), apiErrorMessage(error, t, t('common.errors.unknownErrorTryAgain')));
    } finally {
      setIsLoading(false);
      setLoadingStatus(null);
    }
  };

  /**
   * Renders the "old → new" line of the confirmation, with an edit button that returns to the username field.
   * Called inline (not as a JSX component) to avoid creating a new component on every render.
   */
  const renderChange = (): React.ReactNode => (
    <View style={styles.change}>
      <ThemedText style={styles.changeOld}>{username}</ThemedText>
      <Ionicons name="arrow-forward" size={18} color={colors.textMuted} />
      <ThemedText style={styles.changeNew}>{validatedUsername}</ThemedText>
      <Pressable onPress={handleEditUsername} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('common.edit')} testID="edit-new-username-button">
        <UiIcon name="pencil" size={18} color={colors.textMuted} />
      </Pressable>
    </View>
  );

  /**
   * Renders one bullet of the review step.
   * Called inline (not as a JSX component) to avoid creating a new component on every render.
   * @param text - the bullet text
   */
  const renderBullet = (text: string): React.ReactNode => (
    <View style={styles.bulletItem}>
      <ThemedText style={styles.bulletIcon}>•</ThemedText>
      <ThemedText style={styles.bulletText}>{text}</ThemedText>
    </View>
  );

  return (
    <>
      {isLoading && <LoadingOverlay status={loadingStatus ?? ''} />}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'android' ? headerHeight : 0}
        style={styles.keyboardAvoidingView}
      >
        <ThemedContainer testID="change-username-screen">
          <ThemedScrollView>
            {step === 'choose' && (
              <ThemedText style={styles.headerText}>{t('settings.securitySettings.changeUsername.description')}</ThemedText>
            )}
            {isOffline && (
              <View style={styles.warning}>
                <Ionicons name="warning" size={20} color={colors.warning} />
                <ThemedText style={styles.warningText}>{t('common.errors.serverNotAvailable')}</ThemedText>
              </View>
            )}

            {step === 'choose' && (
              <View style={styles.form}>
                <View style={styles.inputContainer}>
                  <ThemedText style={styles.label}>{t('settings.securitySettings.changeUsername.currentUsername')}</ThemedText>
                  <ThemedText style={styles.currentUsername} testID="current-username">{username}</ThemedText>
                </View>
                <View style={styles.inputContainer}>
                  <ThemedText style={styles.label}>{t('settings.securitySettings.changeUsername.newUsername')}</ThemedText>
                  <ThemedTextInput
                    testID="new-username-input"
                    value={newUsername}
                    onChangeText={handleNewUsernameChange}
                    placeholder={t('settings.securitySettings.changeUsername.newUsername')}
                    autoFocus
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!isOffline}
                    error={check.status === 'unavailable' ? apiErrorMessage(check.error, t, t('common.errors.unknownErrorTryAgain')) : undefined}
                    onSubmitEditing={() => !isOffline && handleChooseContinue()}
                  />
                  {check.status === 'checking' && <ThemedText style={styles.statusText} testID="new-username-status">{t('auth.setup.usernameStep.validatingUsernameMessage')}</ThemedText>}
                  {check.status === 'available' && <ThemedText style={[styles.statusText, styles.availableText]} testID="new-username-status">{t('apiErrors.USERNAME_AVAILABLE')}</ThemedText>}
                </View>
                <ThemedButton
                  testID="change-username-continue-button"
                  title={t('common.continue')}
                  onPress={handleChooseContinue}
                  disabled={isOffline || !canContinue}
                />
              </View>
            )}

            {step === 'confirm' && (
              <View style={styles.form}>
                {renderChange()}
                <ThemedText style={styles.sectionTitle}>{t('common.beforeYouContinue')}</ThemedText>
                {renderBullet(t('settings.securitySettings.changeUsername.newUsernameLogin'))}
                {renderBullet(t('settings.securitySettings.changeUsername.otherDevicesSignedOut'))}
                {renderBullet(t('settings.securitySettings.changeUsername.oldUsernameFreed'))}
                <View style={styles.switchRow}>
                  <ThemedText style={styles.switchText}>{t('common.understandAllOfTheAbove')}</ThemedText>
                  <Switch
                    testID="change-username-acknowledge-switch"
                    value={acknowledged}
                    onValueChange={setAcknowledged}
                    trackColor={{ false: colors.accentBorder, true: colors.primary }}
                  />
                </View>
                <View style={styles.inputContainer}>
                  <ThemedText style={styles.label}>{t('common.password')}</ThemedText>
                  <ThemedTextInput
                    testID="master-password-input"
                    secureTextEntry
                    value={password}
                    onChangeText={setPassword}
                    placeholder={t('auth.passwordPlaceholder')}
                    onSubmitEditing={() => canChange && void handleSubmit()}
                  />
                </View>
                <ThemedButton
                  testID="change-username-button"
                  title={t('settings.securitySettings.changeUsername.title')}
                  onPress={() => void handleSubmit()}
                  loading={isLoading}
                  disabled={!canChange}
                />
              </View>
            )}
          </ThemedScrollView>
        </ThemedContainer>
      </KeyboardAvoidingView>
    </>
  );
}
