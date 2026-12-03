import { PRIMARY_ITEM_TYPES } from '@aliasvault/client/items/ItemTypeRegistry';
import { ItemTypes, type ItemType } from '@aliasvault/models/vault';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';

import ItemTypeIcon from '@/components/items/ItemTypeIcon';
import FormLabel from '@/components/shared/FormLabel';
import Icon from '@/components/shared/Icon';
import Modal from '@/components/shared/Modal';
import { useDb } from '@/context/DbContext';
import { useLoading } from '@/context/LoadingContext';
import { useNotifications } from '@/context/NotificationContext';
import { useWebApi } from '@/context/WebApiContext';
import { useSaveItem } from '@/hooks/useSaveItem';
import { createNewItemEdit, type ItemEdit, SERVICE_URL_PLACEHOLDER, setFieldValue } from '@/models/ItemEdit';
import { generateIdentity } from '@/utils/IdentityGenerator';
import { createItemRoute, folderFromPath, itemRoute } from '@/utils/ItemRoute';

type QuickCreateDialogProps = {
  /** The type selected when the dialog opens. */
  initialType: ItemType;
  onClose: () => void;
  /** Open the list of all item types. */
  onMore: () => void;
  /** `modal` centers it over the page; `popover` anchors it below its trigger (the parent is `relative`). */
  variant?: 'modal' | 'popover';
};

/**
 * Quick create form, as a modal or a popover: an alias is created in place with a random identity, the other types
 * continue on the create page with the entered values, and "More" opens the list of all types. New items land in the
 * folder the user is looking at.
 */
const QuickCreateDialog: React.FC<QuickCreateDialogProps> = ({ initialType, onClose, onMore, variant = 'modal' }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const dbContext = useDb();
  const { showLoading, hideLoading } = useLoading();
  const notifications = useNotifications();
  const webApi = useWebApi();
  const { saveItem } = useSaveItem();
  const [isCreating, setIsCreating] = useState(false);
  const [itemType, setItemType] = useState<ItemType>(initialType);
  const [serviceName, setServiceName] = useState('');
  const [serviceUrl, setServiceUrl] = useState('');
  const [nameError, setNameError] = useState('');
  const nameInputRef = useRef<HTMLInputElement>(null);
  const folder = folderFromPath(location.pathname);

  useEffect(() => {
    const timer = setTimeout(() => nameInputRef.current?.focus(), 50);
    return (): void => clearTimeout(timer);
  }, [itemType]);

  useEffect(() => {
    /**
     * Escape closes the dialog.
     */
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return (): void => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  /**
   * Create an alias right away with a random identity.
   */
  const createAlias = async (): Promise<void> => {
    if (isCreating) {
      return;
    }
    setIsCreating(true);
    showLoading(t('items.quickCreate.creatingNewAliasMessage'));
    try {
      let edit: ItemEdit = { ...createNewItemEdit(folder, dbContext.sqliteClient?.getPersonalManifestId() ?? null), ItemType: ItemTypes.Alias, ServiceName: serviceName.trim() };
      if (serviceUrl.trim()) {
        edit = setFieldValue(edit, 'login.url', serviceUrl.trim());
      }
      const identity = dbContext.sqliteClient ? await generateIdentity(dbContext.sqliteClient, webApi) : null;
      if (identity) {
        edit = setFieldValue(edit, 'login.username', identity.username);
        edit = setFieldValue(edit, 'login.password', identity.password);
        edit = setFieldValue(edit, 'login.email', identity.email);
        edit = setFieldValue(edit, 'alias.first_name', identity.firstName);
        edit = setFieldValue(edit, 'alias.last_name', identity.lastName);
        edit = setFieldValue(edit, 'alias.gender', identity.gender);
        edit = setFieldValue(edit, 'alias.birthdate', identity.birthdate);
      }
      const saved = await saveItem(edit);
      notifications.addSuccessMessage(t('items.toasts.itemCreated'));
      onClose();
      navigate(itemRoute(saved));
    } catch (error) {
      console.error('Error creating alias:', error);
      notifications.addErrorMessage(t('items.quickCreate.createItemErrorMessage'), true);
    } finally {
      hideLoading();
      setIsCreating(false);
    }
  };

  /**
   * Create the alias in place, or continue to the create page with the entered values.
   */
  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    if (serviceName.trim().length === 0) {
      setNameError(t('validation.serviceNameRequired'));
      return;
    }
    if (itemType === ItemTypes.Alias) {
      void createAlias();
      return;
    }
    onClose();
    navigate(createItemRoute(itemType, folder, { name: serviceName.trim(), url: serviceUrl.trim() }));
  };

  /**
   * Close this dialog and open the list of all item types.
   */
  const openAllTypes = (): void => {
    onClose();
    onMore();
  };

  /**
   * The popup title for the selected type.
   */
  const getPopupTitle = (): string => {
    switch (itemType) {
      case ItemTypes.Alias: return t('items.quickCreate.createNewAliasTitle');
      case ItemTypes.Note: return t('items.quickCreate.createNewNoteTitle');
      default: return t('items.quickCreate.createNewLoginTitle');
    }
  };

  /**
   * The name placeholder for the selected type.
   */
  const getNamePlaceholder = (): string => {
    switch (itemType) {
      case ItemTypes.Alias: return t('items.addEdit.serviceNamePlaceholder');
      case ItemTypes.Note: return t('items.quickCreate.namePlaceholderNote');
      default: return t('items.addEdit.serviceNamePlaceholder');
    }
  };

  /**
   * The classes of a type tab.
   */
  const typeTabClass = (selected: boolean): string => `flex-1 px-2 py-2 text-xs font-medium rounded-md transition-colors flex flex-col items-center gap-1 ${selected ? 'bg-primary-100 text-primary-900 dark:bg-primary-900/30 dark:text-primary-300 border border-primary-300 dark:border-primary-700' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600 border border-transparent'}`;

  const form = (
    <>
      <div className="mb-4">
        <div className="flex gap-1">
          {PRIMARY_ITEM_TYPES.map(({ type, titleKey }) => (
            <button key={type} type="button" id={`quickIdentityType_${type}`} onClick={() => setItemType(type)} className={typeTabClass(itemType === type)}>
              <ItemTypeIcon itemType={type} className="w-4 h-4" />
              <span>{t(titleKey)}</span>
            </button>
          ))}
          <button type="button" id="quickIdentityType_more" onClick={openAllTypes} className="flex-1 px-2 py-2 text-xs font-medium rounded-md transition-colors flex flex-col items-center gap-1 border border-dashed border-gray-300 text-gray-500 hover:bg-gray-50 hover:text-gray-700 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700/50 dark:hover:text-gray-200">
            <Icon name="dots-horizontal" className="w-4 h-4" />
            <span>{t('common.more')}</span>
          </button>
        </div>
      </div>

      <h3 className="text-lg font-semibold mb-4 text-gray-900 dark:text-white">{getPopupTitle()}</h3>
      <form onSubmit={handleSubmit}>
        <div className="mb-4">
          <FormLabel htmlFor="serviceName">{t('items.itemName')}</FormLabel>
          <input
            ref={nameInputRef}
            id="serviceName"
            type="text"
            value={serviceName}
            onChange={(e) => {
              setServiceName(e.target.value); setNameError(''); 
            }}
            placeholder={getNamePlaceholder()}
            className="bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-primary-500 focus:border-primary-500 block w-full p-2.5 dark:bg-gray-700 dark:border-gray-600 dark:placeholder-gray-400 dark:text-white dark:focus:ring-primary-500 dark:focus:border-primary-500" />
          {nameError && <div className="validation-message text-sm mt-1">{nameError}</div>}
        </div>
        {itemType === ItemTypes.Alias && (
          <div className="mb-4">
            <FormLabel htmlFor="serviceUrl">{t('fieldLabels.websiteUrl')}</FormLabel>
            <input
              id="serviceUrl"
              type="text"
              value={serviceUrl}
              onChange={(e) => setServiceUrl(e.target.value)}
              placeholder={SERVICE_URL_PLACEHOLDER}
              className="bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-primary-500 focus:border-primary-500 block w-full p-2.5 dark:bg-gray-700 dark:border-gray-600 dark:placeholder-gray-400 dark:text-white dark:focus:ring-primary-500 dark:focus:border-primary-500" />
          </div>
        )}
        <div className="flex justify-between items-center">
          <button id="quickIdentitySubmit" type="submit" className={`${itemType === ItemTypes.Alias ? 'bg-green-600 hover:bg-green-700' : 'bg-primary-600 hover:bg-primary-700'} text-white font-bold py-2 px-4 rounded flex items-center gap-2`}>
            {itemType === ItemTypes.Alias ? t('common.create') : (
              <>
                {t('common.continue')}
                <Icon name="chevron-right" className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </>
  );

  if (variant === 'popover') {
    return (
      <div id="quickIdentityPopup" className="absolute right-0 top-full z-50 mt-3 p-4 bg-white rounded-lg shadow-xl border border-gray-200 dark:bg-gray-800 dark:border-gray-600" style={{ width: 'min(400px, calc(100vw - 20px))' }}>
        {form}
      </div>
    );
  }

  return (
    <Modal id="quickIdentityPopup" position="top" panelClassName="p-4 sm:p-5 w-full max-w-md" onBackdropClick={onClose}>
      {form}
    </Modal>
  );
};

export default QuickCreateDialog;
