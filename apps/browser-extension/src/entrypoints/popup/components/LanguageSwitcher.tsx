import React from 'react';
import { useTranslation } from 'react-i18next';

import Select from '@/entrypoints/popup/components/Forms/Select';

import { StorageKeys } from '@/utils/constants/storageKeys';

import { AVAILABLE_LANGUAGES } from '../../../i18n/config';

import { storage } from '#imports';

/**
 * Language selector that switches the UI language and stores the choice.
 * @returns JSX element for the language selector
 */
const LanguageSwitcher: React.FC = (): React.JSX.Element => {
  const { t, i18n } = useTranslation();

  /**
   * Change the application language
   * @param lng - Language code to switch to
   */
  const changeLanguage = async (lng: string): Promise<void> => {
    await i18n.changeLanguage(lng);
    await storage.setItem(StorageKeys.LANGUAGE, lng);

    // Force immediate re-render by dispatching the event that react-i18next listens to
    i18n.emit('languageChanged', lng);
  };

  return (
    <Select value={i18n.language} onChange={(e) => void changeLanguage(e.target.value)} aria-label={t('settings.language')}>
      {AVAILABLE_LANGUAGES.map((language) => <option key={language.code} value={language.code}>{language.flag} {language.nativeName}</option>)}
    </Select>
  );
};

export default LanguageSwitcher;
