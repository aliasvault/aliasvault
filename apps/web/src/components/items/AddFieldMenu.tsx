import { FieldCategories, type SystemFieldDefinition, getFieldLabelKey } from '@aliasvault/models/vault';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/components/shared/Icon';
import MenuBackdrop, { ABOVE_MENU_BACKDROP } from '@/components/shared/MenuBackdrop';
import MenuItem from '@/components/shared/MenuItem';

type AddFieldMenuProps = {
  optionalSystemFields: SystemFieldDefinition[];
  visibleFieldKeys: Set<string>;
  show2FA: boolean;
  showAttachments: boolean;
  supportsTotp: boolean;
  hasCustomFields: boolean;
  onAddSystemField: (fieldKey: string) => void;
  onAdd2FA: () => void;
  onAddAttachments: () => void;
  onAddCustomFields: () => void;
};

/**
 * The icon of a field category.
 */
const FieldIcon: React.FC<{ category: string }> = ({ category }) => {
  switch (category) {
    case FieldCategories.Notes:
      return <Icon name="document-text" className="w-5 h-5" />;
    case FieldCategories.Card:
      return <Icon name="credit-card" className="w-5 h-5" />;
    default:
      return <Icon name="plus-sm" className="w-5 h-5" />;
  }
};

/**
 * The "+" menu that adds optional fields and sections to the item form.
 */
const AddFieldMenu: React.FC<AddFieldMenuProps> = ({ optionalSystemFields, visibleFieldKeys, show2FA, showAttachments, supportsTotp, hasCustomFields, onAddSystemField, onAdd2FA, onAddAttachments, onAddCustomFields }) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const hiddenFields = optionalSystemFields.filter(f => !visibleFieldKeys.has(f.FieldKey));

  // Nothing left to add: no "+" at all, rather than one that opens an empty menu.
  if (hiddenFields.length === 0 && (show2FA || !supportsTotp) && showAttachments && hasCustomFields) {
    return null;
  }

  return (
    <div className="relative">
      {isOpen && <MenuBackdrop onClose={() => setIsOpen(false)} />}
      <button type="button" data-add-field-menu aria-label={t('itemTypes.addField')} aria-expanded={isOpen} onClick={() => setIsOpen(v => !v)} className={`relative w-full px-4 py-2 border-2 border-dashed border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 active:scale-[0.99] transition flex items-center justify-center gap-2 ${isOpen ? `${ABOVE_MENU_BACKDROP} bg-gray-100 dark:bg-gray-900` : 'hover:border-primary-500 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-white dark:hover:bg-gray-800'}`}>
        <Icon name="plus-sm" className="w-5 h-5" />
      </button>

      {isOpen && (
        <div className={`absolute bottom-full left-0 right-0 mb-2 ${ABOVE_MENU_BACKDROP} bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl ring-1 ring-black/5 dark:ring-white/10 overflow-hidden max-h-64 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-700`}>
          {hiddenFields.map(field => (
            <MenuItem key={field.FieldKey} size="md" icon={<FieldIcon category={field.Category} />} label={t(getFieldLabelKey(field.FieldKey), { defaultValue: field.FieldKey })} onClick={() => {
              onAddSystemField(field.FieldKey);
              setIsOpen(false);
            }} />
          ))}

          {!show2FA && supportsTotp && (
            <MenuItem size="md" icon={<Icon name="lock-closed" className="w-5 h-5" />} label={t('common.twoFactorAuthentication')} onClick={() => {
              onAdd2FA();
              setIsOpen(false);
            }} />
          )}

          {!showAttachments && (
            <MenuItem size="md" icon={<Icon name="paper-clip" className="w-5 h-5" />} label={t('common.attachments')} onClick={() => {
              onAddAttachments();
              setIsOpen(false);
            }} />
          )}

          {!hasCustomFields && (
            <MenuItem id="add-custom-fields" size="md" icon={<Icon name="collection" className="w-5 h-5" />} label={t('common.customFields')} onClick={() => {
              onAddCustomFields();
              setIsOpen(false);
            }} />
          )}
        </div>
      )}
    </div>
  );
};

export default AddFieldMenu;
