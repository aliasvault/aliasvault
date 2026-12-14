import * as RustCore from '@aliasvault/client/rust/RustCore';
import { SETTINGS_ICONS } from '@aliasvault/client/settings/SettingsIcons';
import { getLanguageInfo } from '@aliasvault/i18n/languages';
import React, { useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import HelpModal from '@/entrypoints/popup/components/Dialogs/HelpModal';
import { EMPTY_EMAIL_DOMAINS, offeredEmailDomains, pickDefaultEmailDomain } from '@/entrypoints/popup/components/Forms/EmailDomainField';
import Select from '@/entrypoints/popup/components/Forms/Select';
import { SettingsField, SettingsGroup } from '@/entrypoints/popup/components/Settings/SettingsMenu';
import SettingsPageHeader from '@/entrypoints/popup/components/Settings/SettingsPageHeader';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useVaultMutate } from '@/entrypoints/popup/hooks/useVaultMutate';

/**
 * Identity Generator Settings page: the defaults for newly generated identities, including their email domain.
 */
const IdentityGeneratorSettings: React.FC = () => {
  const { t } = useTranslation();
  const { setIsInitialLoading } = useLoading();
  const dbContext = useDb();
  const { getVaultMetadata } = dbContext;
  const { executeVaultMutationAsync } = useVaultMutate();

  const [language, setLanguage] = useState<string>('en');
  const [gender, setGender] = useState<string>('random');
  const [ageRange, setAgeRange] = useState<string>('random');
  const [emailDomain, setEmailDomain] = useState<string>('');
  const [languageOptions, setLanguageOptions] = useState<string[]>([]);
  const [ageRangeOptions, setAgeRangeOptions] = useState<string[]>([]);
  const [emailDomains, setEmailDomains] = useState(() => offeredEmailDomains(EMPTY_EMAIL_DOMAINS));

  const GENDER_OPTIONS = [
    { label: t('settings.identityGeneratorSettings.genderOptions.random'), value: 'random' },
    { label: t('settings.identityGeneratorSettings.genderOptions.male'), value: 'male' },
    { label: t('settings.identityGeneratorSettings.genderOptions.female'), value: 'female' }
  ];

  /**
   * Load settings on mount.
   */
  useEffect(() => {
    /**
     * Load available options from the Rust core and current settings from the vault.
     */
    const loadSettings = async (): Promise<void> => {
      const languages = (await RustCore.getIdentityLanguages()).sort(
        (a, b) => getLanguageInfo(a).label.localeCompare(getLanguageInfo(b).label)
      );
      const ranges = await RustCore.getIdentityAgeRanges();
      setLanguageOptions(languages);
      setAgeRangeOptions(ranges);

      if (dbContext?.sqliteClient) {
        const currentLanguage = await dbContext.sqliteClient.settings.getEffectiveIdentityLanguage();
        const currentGender = dbContext.sqliteClient.settings.getDefaultIdentityGender();
        const currentAgeRange = dbContext.sqliteClient.settings.getDefaultIdentityAgeRange();
        const domains = await getVaultMetadata() ?? EMPTY_EMAIL_DOMAINS;

        setLanguage(currentLanguage);
        setGender(currentGender);
        setAgeRange(currentAgeRange);
        setEmailDomains(offeredEmailDomains(domains));
        setEmailDomain(pickDefaultEmailDomain(domains, dbContext.sqliteClient.settings.getDefaultEmailDomain()));
      }

      setIsInitialLoading(false);
    };

    void loadSettings();
  }, [dbContext?.sqliteClient, getVaultMetadata, setIsInitialLoading]);

  /**
   * Show the new value at once, then write the vault setting and sync.
   */
  const saveSetting = useCallback(async (key: string, value: string, show: (value: string) => void): Promise<void> => {
    show(value);
    if (dbContext?.sqliteClient) {
      await executeVaultMutationAsync(async () => {
        dbContext.sqliteClient!.settings.updateSetting(key, value);
      });
    }
  }, [dbContext?.sqliteClient, executeVaultMutationAsync]);

  const hasEmailDomains = emailDomains.privateDomains.length > 0 || emailDomains.publicDomains.length > 0;
  const emailDomainHelp = (
    <>
      {t('settings.general.defaultEmailDomainDescriptionNote')}{' '}
      <a href="https://docs.aliasvault.com/misc/private-vs-public-email.html" target="_blank" rel="noopener noreferrer" className="text-primary-600 hover:underline dark:text-primary-400">
        {t('settings.general.defaultEmailDomainLearnMore')}
      </a>
    </>
  );

  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={SETTINGS_ICONS.identityGenerator} title={t('settings.identityGenerator')} />
      <SettingsGroup>
        <SettingsField id="identity-language" label={t('settings.language')} description={t('settings.identityGeneratorSettings.languageDescription')}>
          <Select id="identity-language" value={language} onChange={(e) => saveSetting('DefaultIdentityLanguage', e.target.value, setLanguage)}>
            {languageOptions.map((code) => {
              const info = getLanguageInfo(code);
              return (
                <option key={code} value={code}>
                  {info.flag} {info.label}
                </option>
              );
            })}
          </Select>
        </SettingsField>
        <SettingsField id="identity-gender" label={t('fieldLabels.gender')} description={t('settings.identityGeneratorSettings.genderDescription')}>
          <Select id="identity-gender" value={gender} onChange={(e) => saveSetting('DefaultIdentityGender', e.target.value, setGender)}>
            {GENDER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </SettingsField>
        <SettingsField id="identity-age-range" label={t('settings.identityGeneratorSettings.ageRangeSection')} description={t('settings.identityGeneratorSettings.ageRangeDescription')}>
          <Select id="identity-age-range" value={ageRange} onChange={(e) => saveSetting('DefaultIdentityAgeRange', e.target.value, setAgeRange)}>
            {ageRangeOptions.map((option) => (
              <option key={option} value={option}>
                {option === 'random' ? t('settings.identityGeneratorSettings.genderOptions.random') : option}
              </option>
            ))}
          </Select>
        </SettingsField>
      </SettingsGroup>

      {hasEmailDomains && (
        <SettingsGroup title={t('settings.general.emailSettingsTitle')}>
          <SettingsField
            id="default-email-domain"
            label={t('settings.general.defaultEmailDomainLabel')}
            labelSuffix={<HelpModal title={t('settings.general.defaultEmailDomainLabel')} content={emailDomainHelp} />}
            description={t('settings.general.defaultEmailDomainDescription')}
          >
            <Select id="default-email-domain" value={emailDomain} onChange={(e) => saveSetting('DefaultEmailDomain', e.target.value, setEmailDomain)}>
              <optgroup label={t('settings.general.privateDomainsLabel')}>
                {emailDomains.privateDomains.length > 0
                  ? emailDomains.privateDomains.map(domain => <option key={domain} value={domain}>{domain}</option>)
                  : <option disabled value="">{t('settings.general.privateDomainsDisabledLabel')}</option>}
              </optgroup>
              {emailDomains.publicDomains.length > 0 && (
                <optgroup label={t('settings.general.publicDomainsLabel')}>
                  {emailDomains.publicDomains.map(domain => <option key={domain} value={domain}>{domain}</option>)}
                </optgroup>
              )}
            </Select>
          </SettingsField>
        </SettingsGroup>
      )}
    </div>
  );
};

export default IdentityGeneratorSettings;
