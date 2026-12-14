import { DEFAULT_BUILTIN_LOGO_KEY, logoSourceTranslationKey } from '@aliasvault/client/items/ItemLogoView';
import { getAllBuiltinLogoKeys } from '@aliasvault/models/icons';
import { LogoKinds } from '@aliasvault/models/vault';
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import ItemIcon from '@/components/items/ItemIcon';
import FormModal from '@/components/shared/FormModal';
import Icon from '@/components/shared/Icon';

import type { Item, ItemLogo, LogoSelection } from '@aliasvault/models/vault';

type LogoPickerModalProps = {
  item: Item;
  currentLogo?: ItemLogo;
  websiteSource?: string | null;
  onSelect: (selection: LogoSelection) => void;
  onFetchFromWebsite: () => void;
  onClose: () => void;
};

/**
 * Lets the user change an item's icon.
 */
const LogoPickerModal: React.FC<LogoPickerModalProps> = ({ item, currentLogo, websiteSource, onSelect, onFetchFromWebsite, onClose }) => {
  const { t } = useTranslation();

  /**
   * Apply a choice and close: the item's save is what actually writes it.
   */
  const choose = useCallback((selection: LogoSelection): void => {
    if (selection.Kind === LogoKinds.Favicon) {
      onFetchFromWebsite();
    } else {
      onSelect(selection);
    }
    onClose();
  }, [onFetchFromWebsite, onSelect, onClose]);

  /**
   * Describe a logo: a library icon by its name, any other by where it comes from.
   */
  const describe = (logo: ItemLogo | undefined): string => {
    return logo?.Kind === LogoKinds.Builtin ? t(`items.logo.builtin.${logo.Source}`) : t(logoSourceTranslationKey(logo), { domain: logo?.Source });
  };

  return (
    <FormModal isOpen id="logoPickerModal" title={t('items.logo.chooseLogo')} maxWidth="md" scrollable showCloseButton showDefaultFooter={false} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center gap-3 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-600">
          <div className="flex items-center justify-center w-10 h-10 flex-shrink-0 rounded-md bg-gray-100 dark:bg-gray-700">
            <ItemIcon item={{ ...item, LogoInfo: currentLogo }} sizeClass="w-7 h-7" />
          </div>
          <div className="min-w-0">
            <div className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">{t('items.logo.currentLogo')}</div>
            <div className="text-sm text-gray-900 dark:text-white truncate">{describe(currentLogo)}</div>
          </div>
        </div>

        <div>
          <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{t('items.logo.builtinLogos')}</h3>
          <div className="grid grid-cols-5 gap-2">
            {/* The first tile is the item type's own icon. */}
            {[DEFAULT_BUILTIN_LOGO_KEY, ...getAllBuiltinLogoKeys()].map(key => (
              <button
                key={key}
                type="button"
                title={t(`items.logo.builtin.${key}`)}
                aria-label={t(`items.logo.builtin.${key}`)}
                onClick={() => choose({ Kind: LogoKinds.Builtin, Source: key })}
                className="flex items-center justify-center p-2 rounded-lg border border-gray-200 dark:border-gray-600 transition-colors hover:bg-gray-50 dark:hover:bg-primary-900/30 hover:border-primary-500 dark:hover:border-primary-500"
              >
                <ItemIcon item={{ ...item, LogoInfo: { Id: '', Kind: LogoKinds.Builtin, Source: key } }} sizeClass="w-8 h-8" />
              </button>
            ))}
          </div>
        </div>

        {/* Only offered when the URL field contains a (valid) URL. */}
        {websiteSource && (
          <button
            type="button"
            onClick={() => choose({ Kind: LogoKinds.Favicon })}
            className="w-full flex items-center gap-3 px-3 py-2 text-left rounded-lg border border-gray-200 dark:border-gray-600 transition-colors hover:bg-gray-50 dark:hover:bg-primary-900/30 hover:border-primary-500 dark:hover:border-primary-500"
          >
            <Icon name="globe-alt" className="w-5 h-5 flex-shrink-0 text-primary-600 dark:text-primary-400" />
            <span className="min-w-0">
              <span className="block text-sm text-gray-900 dark:text-white">
                {currentLogo?.Kind === LogoKinds.Favicon ? t('items.logo.refetchFromWebsite') : t('items.logo.fetchFromWebsite')}
              </span>
              <span className="block text-sm text-gray-500 dark:text-gray-400 truncate">
                {t('items.logo.sourceFavicon', { domain: websiteSource })}
              </span>
            </span>
          </button>
        )}
      </div>
    </FormModal>
  );
};

export default LogoPickerModal;
