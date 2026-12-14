import { getIdentityAgeRanges, getIdentityLanguages } from '@aliasvault/client/rust/RustCore';
import { getLanguageInfo } from '@aliasvault/i18n/languages';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TouchableOpacity } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';
import { useVaultMutate } from '@/hooks/useVaultMutate';

import { TaskSheet } from '@/components/common/TaskSheet';
import { EMPTY_EMAIL_DOMAINS, offeredEmailDomains } from '@/components/form/EmailDomainField';
import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedScrollView } from '@/components/themed/ThemedScrollView';
import { ThemedText } from '@/components/themed/ThemedText';
import { OptionListScreen, type OptionListSection } from '@/components/ui/OptionListScreen';
import { useDb } from '@/context/DbContext';
import { useDialog } from '@/context/DialogContext';

/** A setting of the identity generator; each is picked on its own option list page. */
type Setting = 'language' | 'gender' | 'ageRange' | 'emailDomain';

/** The vault setting each setting is stored in. */
const SETTING_KEYS: Record<Setting, string> = {
  language: 'DefaultIdentityLanguage',
  gender: 'DefaultIdentityGender',
  ageRange: 'DefaultIdentityAgeRange',
  emailDomain: 'DefaultEmailDomain',
};

/**
 * Identity Generator Settings screen.
 */
export default function IdentityGeneratorSettingsScreen(): React.ReactNode {
  const colors = useColors();
  const { t } = useTranslation();
  const dbContext = useDb();
  const { showAlert } = useDialog();
  const { executeVaultMutation } = useVaultMutate();

  const [values, setValues] = useState<Record<Setting, string>>({ language: 'en', gender: 'random', ageRange: 'random', emailDomain: '' });
  const [options, setOptions] = useState<Record<Setting, OptionListSection[]>>({ language: [], gender: [], ageRange: [], emailDomain: [] });
  const [openSetting, setOpenSetting] = useState<Setting | null>(null);

  const pickers: Record<Setting, { title: string; description: string; testID: string }> = {
    language: { title: t('settings.language'), description: t('settings.identityGeneratorSettings.languageDescription'), testID: 'identity-language' },
    gender: { title: t('fieldLabels.gender'), description: t('settings.identityGeneratorSettings.genderDescription'), testID: 'identity-gender' },
    ageRange: { title: t('settings.identityGeneratorSettings.ageRangeSection'), description: t('settings.identityGeneratorSettings.ageRangeDescription'), testID: 'identity-age-range' },
    emailDomain: { title: t('settings.general.defaultEmailDomainLabel'), description: t('settings.general.defaultEmailDomainDescription'), testID: 'identity-email-domain' },
  };

  useFocusEffect(
    useCallback(() => {
      /**
       * Load the identity generator settings and their options on focus.
       */
      const loadSettings = async (): Promise<void> => {
        try {
          const client = dbContext.sqliteClient!;
          const [language, gender, ageRange, emailDomain, metadata, languages, ageRanges] = await Promise.all([
            client.settings.getEffectiveIdentityLanguage(),
            client.settings.getDefaultIdentityGender(),
            client.settings.getDefaultIdentityAgeRange(),
            client.getDefaultEmailDomain(),
            client.getVaultMetadata(),
            getIdentityLanguages(),
            getIdentityAgeRanges(),
          ]);
          const { privateDomains, publicDomains } = offeredEmailDomains(metadata ?? EMPTY_EMAIL_DOMAINS);
          const randomLabel = t('settings.identityGeneratorSettings.genderOptions.random');
          /**
           * A language with its flag.
           */
          const languageLabel = (code: string): string => `${getLanguageInfo(code).flag} ${getLanguageInfo(code).label}`;
          const emailDomainSections: OptionListSection[] = [
            { title: t('items.privateEmailTitle'), description: t('items.privateEmailDescription'), options: privateDomains.map(domain => ({ value: domain, label: domain })) },
            { title: t('items.publicEmailTitle'), description: t('items.publicEmailDescription'), options: publicDomains.map(domain => ({ value: domain, label: domain })) },
          ];

          setValues({ language, gender, ageRange, emailDomain: emailDomain ?? '' });
          setOptions({
            language: [{ options: [...languages].sort((a, b) => getLanguageInfo(a).label.localeCompare(getLanguageInfo(b).label)).map(code => ({ value: code, label: languageLabel(code) })) }],
            gender: [{ options: [
              { value: 'random', label: randomLabel },
              { value: 'male', label: t('settings.identityGeneratorSettings.genderOptions.male') },
              { value: 'female', label: t('settings.identityGeneratorSettings.genderOptions.female') },
            ] }],
            ageRange: [{ options: ageRanges.map(range => ({ value: range, label: range === 'random' ? randomLabel : range })) }],
            emailDomain: emailDomainSections.filter(section => section.options.length > 0),
          });
        } catch (error) {
          console.error('Error loading identity generator settings:', error);
          showAlert(t('common.error'), t('common.errors.unknownError'));
        }
      };

      loadSettings();
    }, [dbContext.sqliteClient, showAlert, t])
  );

  /**
   * Store the picked value and close the option list; the write is awaited so the reload on focus sees it.
   */
  const handleSelect = useCallback(async (setting: Setting, value: string): Promise<void> => {
    if (value !== values[setting]) {
      await executeVaultMutation(() => dbContext.sqliteClient!.settings.updateSetting(SETTING_KEYS[setting], value));
      setValues(current => ({ ...current, [setting]: value }));
    }
    setOpenSetting(null);
  }, [values, dbContext.sqliteClient, executeVaultMutation]);

  /**
   * The label of the current value of a setting.
   */
  const valueLabel = (setting: Setting): string => options[setting].flatMap(section => section.options).find(option => option.value === values[setting])?.label ?? values[setting];

  const styles = StyleSheet.create({
    chevron: {
      color: colors.textMuted,
      marginLeft: 8,
    },
    descriptionText: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
    },
    headerText: {
      color: colors.textMuted,
      fontSize: 13,
      marginBottom: 8,
    },
    navRow: {
      alignItems: 'center',
      backgroundColor: colors.accentBackground,
      borderRadius: 10,
      flexDirection: 'row',
      gap: 8,
      marginTop: 8,
      paddingHorizontal: 16,
      paddingVertical: 14,
    },
    navRowLabel: {
      color: colors.text,
      fontSize: 16,
    },
    navRowValue: {
      color: colors.textMuted,
      flex: 1,
      fontSize: 16,
      textAlign: 'right',
    },
    sectionTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: '600',
      marginBottom: 8,
      marginTop: 16,
    },
  });

  /**
   * A section with the description of a setting and a row showing its value, which opens its option list.
   */
  const renderSetting = (setting: Setting, sectionTitle: string): React.ReactNode => {
    const { title, description, testID } = pickers[setting];
    const value = valueLabel(setting);
    return (
      <>
        <ThemedText style={styles.sectionTitle}>{sectionTitle}</ThemedText>
        <ThemedText style={styles.descriptionText}>{description}</ThemedText>
        <TouchableOpacity style={styles.navRow} onPress={() => setOpenSetting(setting)} accessibilityRole="button" accessibilityLabel={title} accessibilityValue={{ text: value }} testID={`${testID}-link`}>
          <ThemedText style={styles.navRowLabel}>{title}</ThemedText>
          <ThemedText style={styles.navRowValue} numberOfLines={1}>{value}</ThemedText>
          <Ionicons name="chevron-forward" size={20} style={styles.chevron} />
        </TouchableOpacity>
      </>
    );
  };

  return (
    <ThemedContainer>
      <ThemedScrollView>
        <ThemedText style={styles.headerText}>
          {t('settings.identityGeneratorSettings.description')}
        </ThemedText>

        {renderSetting('language', t('settings.language'))}
        {renderSetting('gender', t('fieldLabels.gender'))}
        {renderSetting('ageRange', t('settings.identityGeneratorSettings.ageRangeSection'))}
        {options.emailDomain.length > 0 && renderSetting('emailDomain', t('settings.general.emailSettingsTitle'))}
      </ThemedScrollView>

      <TaskSheet isOpen={openSetting !== null} size="page" title={openSetting ? pickers[openSetting].title : ''} onClose={() => setOpenSetting(null)}>
        {openSetting && (
          <OptionListScreen description={pickers[openSetting].description} sections={options[openSetting]} selected={values[openSetting]} onSelect={value => void handleSelect(openSetting, value)} testID={pickers[openSetting].testID} />
        )}
      </TaskSheet>
    </ThemedContainer>
  );
}
