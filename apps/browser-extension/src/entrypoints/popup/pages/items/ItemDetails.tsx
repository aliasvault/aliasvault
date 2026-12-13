import { FIELD_SECTIONS } from '@aliasvault/client/items/FieldSections';
import { prepareItemForDisplay } from '@aliasvault/client/items/ItemPreparation';
import { getWifiQrCodeText } from '@aliasvault/client/items/WifiQrCode';
import { FieldCategories, FieldKey, ItemTypes, getFieldValue, itemTypeSupportsPasskeys, itemTypeSupportsTotp, getFieldLabelKey } from '@aliasvault/models/vault';
import { groupFieldsByCategory, groupFilledCustomFieldsBySection } from '@aliasvault/models/vault';
import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';

import FolderBreadcrumb from '@/entrypoints/popup/components/Folders/FolderBreadcrumb';
import HeaderButton from '@/entrypoints/popup/components/HeaderButton';
import { HeaderIconType } from '@/entrypoints/popup/components/Icons/HeaderIcons';
import Icon from '@/entrypoints/popup/components/Icons/Icon';
import {
  TotpBlock,
  AttachmentBlock,
  FieldBlock,
  PasskeyBlock
} from '@/entrypoints/popup/components/Items/Details';
import WifiQrCodeModal from '@/entrypoints/popup/components/Items/Details/WifiQrCodeModal';
import ItemIcon from '@/entrypoints/popup/components/Items/ItemIcon';
import ReloadButton from '@/entrypoints/popup/components/ReloadButton';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useHeaderButtons } from '@/entrypoints/popup/context/HeaderButtonsContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useItemBackButtonTitle } from '@/entrypoints/popup/hooks/useItemBackButtonTitle';
import { useVaultRefresh } from '@/entrypoints/popup/hooks/useVaultRefresh';
import { PopoutUtility } from '@/entrypoints/popup/utils/PopoutUtility';

import { logExpected, logFailure } from '@/utils/Diagnostics';
import { itemRoute } from '@/utils/ItemRoute';

import { EmailPreview } from '../../components/EmailPreview';

import type { Item } from '@aliasvault/models/vault';

/**
 * Item details page with dynamic field rendering.
 */
const ItemDetails: React.FC = (): React.ReactElement => {
  const { t } = useTranslation();
  const { id, manifestId } = useParams();
  const navigate = useNavigate();
  const dbContext = useDb();
  const [item, setItem] = useState<Item | null>(null);
  const [showWifiQrCode, setShowWifiQrCode] = useState(false);
  const { setIsInitialLoading } = useLoading();
  const { setHeaderButtons } = useHeaderButtons();
  const refreshVault = useVaultRefresh();

  /**
   * Open the item details in a new expanded popup.
   */
  const openInNewPopup = useCallback((): void => {
    if (id && manifestId) {
      PopoutUtility.openInNewPopup(itemRoute({ Id: id, ManifestId: manifestId }));
    }
  }, [id, manifestId]);

  /**
   * Navigate to the edit page for this item.
   * Pass fromDetails so save can use navigate(-1) and avoid duplicate details in history.
   */
  const handleEdit = useCallback((): void => {
    if (id && manifestId) {
      navigate(itemRoute({ Id: id, ManifestId: manifestId }, true), { state: { fromDetails: true } });
    }
  }, [id, manifestId, navigate]);

  useEffect(() => {
    if (PopoutUtility.isPopup() && id && manifestId) {
      window.history.replaceState({}, '', `popup.html#/items`);
      window.history.pushState({}, '', `popup.html#${itemRoute({ Id: id, ManifestId: manifestId })}`);
    }

    if (!dbContext?.sqliteClient || !id || !manifestId) {
      return;
    }

    try {
      const result = dbContext.sqliteClient.items.getById({ Id: id, ManifestId: manifestId });
      if (result) {
        setItem(prepareItemForDisplay(result, t));
        setIsInitialLoading(false);
      } else {
        logExpected('[Item] The requested item no longer exists');
        navigate('/items');
      }
    } catch (err) {
      logFailure('Error loading item', err);
    }
  }, [dbContext.sqliteClient, id, manifestId, navigate, setIsInitialLoading, t]);

  // Set header buttons on mount and clear on unmount
  useEffect((): (() => void) => {
    const headerButtonsJSX = (
      <div className="flex items-center gap-2">
        {!PopoutUtility.isPopup() && (
          <HeaderButton
            onClick={openInNewPopup}
            title={t('common.openInNewWindow')}
            iconType={HeaderIconType.EXPAND}
          />
        )}
        <HeaderButton
          onClick={handleEdit}
          title={t('items.editItem')}
          iconType={HeaderIconType.EDIT}
          variant="primary"
        />
      </div>
    );
    setHeaderButtons(headerButtonsJSX);
    return () => {};
  }, [setHeaderButtons, handleEdit, openInNewPopup, t]);

  // Clear header buttons on unmount
  useEffect((): (() => void) => {
    return () => setHeaderButtons(null);
  }, [setHeaderButtons]);

  useItemBackButtonTitle(item);

  if (!item) {
    return <div>{t('common.loading')}</div>;
  }

  // Extract the website URL field for prominent display
  const urlFields = item.Fields.filter(field => field.FieldKey === FieldKey.LoginUrl && field.Value);

  // Create a modified item without the website URL field for grouping
  const itemWithoutUrls = {
    ...item,
    Fields: item.Fields.filter(field => field.FieldKey !== FieldKey.LoginUrl)
  };

  // Group fields by category for organized display (excluding URLs)
  const groupedFields = groupFieldsByCategory(itemWithoutUrls);
  const customFieldSections = groupFilledCustomFieldsBySection(itemWithoutUrls);
  const showPasskeys = itemTypeSupportsPasskeys(item.ItemType) && !!item.HasPasskey;
  const email = getFieldValue(item, FieldKey.LoginEmail);
  const wifiQrCodeText = getWifiQrCodeText(item);

  return (
    <div className="space-y-4">
      {/* Folder breadcrumb navigation */}
      <FolderBreadcrumb folder={item.FolderId ? { Id: item.FolderId, ManifestId: item.ManifestId } : null} />

      {/* Header with name, logo, and URLs */}
      <div className="flex justify-between items-start">
        <div className="flex items-start gap-3">
          <ItemIcon item={item} className="w-12 h-12" />
          <div>
            <h1 className="text-lg font-bold text-gray-900 dark:text-white">
              {item.Name || t('items.untitled')}
            </h1>
            {/* Display URLs prominently below title */}
            {urlFields.length > 0 && (
              <div className="mt-1 space-y-1">
                {urlFields.flatMap((urlField) => {
                  // Handle both single string and array of strings
                  const urlValues = Array.isArray(urlField.Value) ? urlField.Value : [urlField.Value];

                  return urlValues.map((urlValue, idx) => {
                    const isValidUrl = /^https?:\/\//i.test(urlValue);

                    return isValidUrl ? (
                      <a
                        key={`${urlField.FieldKey}-${idx}`}
                        href={urlValue}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300 break-all text-sm"
                      >
                        {urlValue}
                      </a>
                    ) : (
                      <span
                        key={`${urlField.FieldKey}-${idx}`}
                        className="block text-gray-500 dark:text-gray-300 break-all text-sm"
                      >
                        {urlValue}
                      </span>
                    );
                  });
                })}
              </div>
            )}
            {item.IsHiddenFromAutofill && (
              <p id="item-autofill-hidden" className="mt-1 flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                <Icon name="eye-off" className="w-3.5 h-3.5" />
                {t('items.autofillVisibility.hidden')}
              </p>
            )}
          </div>
        </div>
        <ReloadButton onClick={() => void refreshVault()} />
      </div>

      {/* Email block with recent emails */}
      {email && <EmailPreview email={email} manifestId={item.ManifestId} />}

      {/* TOTP codes, shown at top */}
      {itemTypeSupportsTotp(item.ItemType) && (
        <TotpBlock itemId={item.Id} manifestId={item.ManifestId} />
      )}

      {/* Notes - shown at top for Note type (primary content) */}
      {item.ItemType === ItemTypes.Note && groupedFields[FieldCategories.Notes] && groupedFields[FieldCategories.Notes].length > 0 && (
        groupedFields[FieldCategories.Notes].map((field) => (
          <div key={field.FieldKey} className="space-y-2">
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
              {t(getFieldLabelKey(field.FieldKey), { defaultValue: field.Label || field.FieldKey })}
            </h2>
            <FieldBlock field={field} itemId={item.Id} manifestId={item.ManifestId} hideLabel />
          </div>
        ))
      )}

      {/* Render fields dynamically by category */}
      {(Object.keys(groupedFields).length > 0 || showPasskeys) && (
        <>
          {FIELD_SECTIONS.map(section => {
            const fields = groupedFields[section.category] ?? [];
            const withPasskeys = section.category === FieldCategories.Login && showPasskeys;
            return (fields.length > 0 || withPasskeys) && (
              <div key={section.category} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
                    {t(section.titleKey)}
                  </h2>
                  {section.category === FieldCategories.Wifi && wifiQrCodeText && (
                    <button type="button" id="show-wifi-qr-code" onClick={() => setShowWifiQrCode(true)} className="inline-flex items-center gap-1.5 px-2.5 py-1 text-sm font-medium text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors">
                      <Icon name="qrcode" className="w-4 h-4" />
                      <span>{t('common.qrCode')}</span>
                    </button>
                  )}
                </div>
                {fields.map((field) => (
                  <FieldBlock key={field.FieldKey} field={field} itemId={item.Id} manifestId={item.ManifestId} />
                ))}
                {withPasskeys && <PasskeyBlock itemId={item.Id} manifestId={item.ManifestId} />}
              </div>
            );
          })}

          {/* Notes - shown before custom fields for non-Note types */}
          {item.ItemType !== ItemTypes.Note && groupedFields[FieldCategories.Notes] && groupedFields[FieldCategories.Notes].length > 0 && (
            groupedFields[FieldCategories.Notes].map((field) => (
              <div key={field.FieldKey} className="space-y-2">
                <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
                  {t(getFieldLabelKey(field.FieldKey), { defaultValue: field.Label || field.FieldKey })}
                </h2>
                <FieldBlock field={field} itemId={item.Id} manifestId={item.ManifestId} hideLabel />
              </div>
            ))
          )}

          {/* Custom fields, each section under its own heading */}
          {customFieldSections.map(({ Section, Fields }) => (
            <div key={Section?.FieldKey} className="space-y-2">
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
                {Section?.Label}
              </h2>
              {Fields.map((field) => (
                <FieldBlock key={field.FieldKey} field={field} itemId={item.Id} manifestId={item.ManifestId} />
              ))}
            </div>
          ))}
        </>
      )}

      {wifiQrCodeText && (
        <WifiQrCodeModal isOpen={showWifiQrCode} networkName={getFieldValue(item, FieldKey.WifiSsid) ?? ''} qrCodeText={wifiQrCodeText} onClose={() => setShowWifiQrCode(false)} />
      )}

      {/* Attachments - shown at bottom */}
      <AttachmentBlock itemId={item.Id} manifestId={item.ManifestId} />

      {/* Tags */}
      {item.Tags && item.Tags.length > 0 && (
        <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-4">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            {t('items.tags')}
          </label>
          <div className="flex flex-wrap gap-2">
            {item.Tags.map((tag) => (
              <span
                key={tag.Id}
                className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200"
              >
                {tag.Name}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default ItemDetails;
