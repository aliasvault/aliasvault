import { FIELD_SECTIONS, type FieldSection } from '@aliasvault/client/items/FieldSections';
import { isSharedFolder } from '@aliasvault/client/items/FolderUtils';
import { prepareItemForDisplay } from '@aliasvault/client/items/ItemPreparation';
import { getWifiQrCodeText } from '@aliasvault/client/items/WifiQrCode';
import { FieldCategories, FieldKey, ItemTypes, TRASH_RETENTION_DEFAULT_DAYS, getFieldValue, type Attachment, type Item, type Passkey, type TotpCode } from '@aliasvault/models/vault';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';

import AttachmentViewer from '@/components/attachments/AttachmentViewer';
import RecentEmails from '@/components/email/RecentEmails';
import FolderIcon from '@/components/folders/FolderIcon';
import CopyPasteFormRow from '@/components/forms/CopyPasteFormRow';
import { type DisplayField, getUrlValues, groupDisplayCustomFields, groupDisplayFields, shouldBeFullWidth, splitSectionColumns } from '@/components/items/DisplayField';
import FieldBlock from '@/components/items/FieldBlock';
import { buildFolderBreadcrumbs } from '@/components/items/FolderBreadcrumbs';
import ItemIcon from '@/components/items/ItemIcon';
import { ItemTypePill } from '@/components/items/ItemTypeSelector';
import WifiQrCodeModal from '@/components/items/WifiQrCodeModal';
import LoadingIndicator from '@/components/loading/LoadingIndicator';
import type { BreadcrumbItem } from '@/components/shared/Breadcrumb';
import Button from '@/components/shared/Button';
import Card from '@/components/shared/Card';
import FormModal from '@/components/shared/FormModal';
import Icon from '@/components/shared/Icon';
import LinkButton from '@/components/shared/LinkButton';
import PageContent from '@/components/shared/PageContent';
import PageHeader from '@/components/shared/PageHeader';
import RefreshButton from '@/components/shared/RefreshButton';
import SectionTitle from '@/components/shared/SectionTitle';
import TotpViewer from '@/components/totp/TotpViewer';
import { useDb } from '@/context/DbContext';
import { useNotifications } from '@/context/NotificationContext';
import { useEmailDomains } from '@/hooks/useEmailDomains';
import { useKeyboardShortcut } from '@/hooks/useKeyboardShortcut';
import { LG_UP, useMediaQuery } from '@/hooks/useMediaQuery';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useVaultMutate } from '@/hooks/useVaultMutate';
import { useVaultRefresh } from '@/hooks/useVaultRefresh';
import { folderRoute, itemRoute } from '@/utils/ItemRoute';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';
import type { Folder } from '@aliasvault/client/database/repositories/FolderRepository';

/**
 * A card section on the item page.
 */
const Section: React.FC<{ title?: string; children: React.ReactNode }> = ({ title, children }) => (
  <Card variant="section">
    {title && <SectionTitle>{title}</SectionTitle>}
    {children}
  </Card>
);

/**
 * The fields of a section in the six column grid.
 */
const FieldGrid: React.FC<{ fields: DisplayField[]; item: ItemRef; fullWidth?: (field: DisplayField) => boolean; hideLabel?: boolean; withForm?: boolean }> = ({ fields, item, fullWidth, hideLabel = false, withForm = true }) => {
  const grid = (
    <div className="grid grid-cols-6 gap-6">
      {fields.map((field, index) => (
        <FieldBlock key={`${field.FieldKey}-${index}`} field={field} item={item} fullWidth={fullWidth ? fullWidth(field) : false} hideLabel={hideLabel} />
      ))}
    </div>
  );
  return withForm ? <form action="#">{grid}</form> : grid;
};

/**
 * The item details page.
 */
const ItemView: React.FC = () => {
  const { manifestId, id } = useParams<{ manifestId: string; id: string }>();
  const { t } = useTranslation();
  // The columns sit side by side from Tailwind's lg breakpoint.
  const sideBySide = useMediaQuery(LG_UP);
  const navigate = useNavigate();
  const dbContext = useDb();
  const notifications = useNotifications();
  const domains = useEmailDomains();
  const { executeVaultMutationAsync } = useVaultMutate();
  usePageTitle(t('items.view.viewItemTitle'));

  const [isLoading, setIsLoading] = useState(true);
  const [item, setItem] = useState<Item | null>(null);
  const [folder, setFolder] = useState<Folder | null>(null);
  const [totpCodes, setTotpCodes] = useState<TotpCode[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const [breadcrumbItems, setBreadcrumbItems] = useState<BreadcrumbItem[]>([]);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showWifiQrCode, setShowWifiQrCode] = useState(false);

  /**
   * Load the item and everything shown with it.
   */
  const loadEntry = useCallback((): void => {
    const client = dbContext.sqliteClient;
    if (!client || !manifestId || !id) {
      return;
    }
    setIsLoading(true);

    const ref = { Id: id, ManifestId: manifestId };
    const loaded = client.items.getById(ref);
    if (!loaded) {
      notifications.addErrorMessage(t('items.view.itemNotFoundError'));
      navigate('/items', { replace: true });
      return;
    }

    const allFolders = client.folders.getAll();
    const folderRef = loaded.FolderId ? { Id: loaded.FolderId, ManifestId: loaded.ManifestId } : null;
    const itemFolder = folderRef ? allFolders.find(f => f.Id === folderRef.Id && f.ManifestId === folderRef.ManifestId) ?? null : null;
    const crumbs = folderRef ? buildFolderBreadcrumbs(folderRef, allFolders) : [];
    crumbs.push({ displayName: t('items.view.viewItemTitle') });

    setItem(prepareItemForDisplay(loaded, t));
    setFolder(itemFolder);
    setBreadcrumbItems(crumbs);
    setTotpCodes(client.items.getTotpCodesForItem(ref));
    setAttachments(client.items.getAttachmentsForItem(ref));
    setPasskeys(client.passkeys.getByItemId(ref));
    setIsLoading(false);
  }, [dbContext.sqliteClient, manifestId, id, navigate, notifications, t]);

  // Reload when the vault is (re)loaded, so changes synced from other devices show without a refresh.
  useEffect(() => loadEntry(), [loadEntry]);

  const refreshVault = useVaultRefresh(loadEntry);

  useKeyboardShortcut('ge', () => {
    if (item) {
      navigate(itemRoute(item, true));
    }
  });
  useKeyboardShortcut('gd', () => setShowDeleteModal(true));

  const groupedFields = useMemo(() => item ? groupDisplayFields(item) : null, [item]);
  const customFieldGroups = useMemo(() => item ? groupDisplayCustomFields(item) : [], [item]);
  const urlValues = useMemo(() => item ? getUrlValues(item) : [], [item]);
  const emailAddress = item ? getFieldValue(item, FieldKey.LoginEmail) ?? '' : '';

  /**
   * Delete the item (move it to the trash / recently deleted items) and go back to the list.
   */
  const confirmDelete = async (): Promise<void> => {
    if (isDeleting) {
      return;
    }
    if (!item) {
      notifications.addErrorMessage(t('items.delete.deleteItemNotFoundError'), true);
      setShowDeleteModal(false);
      return;
    }

    setIsDeleting(true);
    try {
      await executeVaultMutationAsync(async () => {
        await dbContext.sqliteClient?.items.trash(item);
      });
      notifications.addSuccessMessage(t('items.delete.deleteSuccessMessage'));
      navigate('/items');
    } finally {
      setIsDeleting(false);
      setShowDeleteModal(false);
    }
  };

  if (isLoading || !item || !groupedFields) {
    return <LoadingIndicator />;
  }

  const aliasFields = groupedFields[FieldCategories.Alias];
  const notesFields = groupedFields[FieldCategories.Notes];
  const firstName = aliasFields.find(f => f.FieldKey === FieldKey.AliasFirstName)?.Value ?? '';
  const lastName = aliasFields.find(f => f.FieldKey === FieldKey.AliasLastName)?.Value ?? '';
  const passkey = passkeys[0];
  const wifiQrCodeText = getWifiQrCodeText(item);

  /**
   * A field section with values: login and alias are laid out by hand, other sections show their fields in the grid.
   */
  const renderSection = (section: FieldSection, inSideColumn: boolean): React.ReactNode => {
    const fields = groupedFields[section.category];
    switch (section.category) {
      case FieldCategories.Login:
        return (fields.length > 0 || passkey) && (
          <Card key={section.category} variant="section">
            <SectionTitle className="mb-2">{t(section.titleKey)}</SectionTitle>
            <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
              <span>{domains.isAliasVaultSupportedDomain(emailAddress) ? t('items.view.generatedItemDescription') : t('items.view.storedItemDescription')}</span>
            </p>

            <FieldGrid fields={fields} item={item} fullWidth={f => shouldBeFullWidth(f, fields)} />

            {passkey && (
              <div className="mt-6 p-3 rounded-lg bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700">
                <div className="flex items-start gap-3">
                  <Icon name="key" className="w-5 h-5 text-gray-600 dark:text-gray-400 mt-0.5 flex-shrink-0" />
                  <div className="flex-1">
                    <div className="mb-1">
                      <span className="text-sm font-semibold text-gray-900 dark:text-white">{t('passkeys.passkey')}</span>
                    </div>
                    <div className="space-y-1 mb-2">
                      {passkey.RpId.trim().length > 0 && (
                        <div>
                          <span className="text-sm text-gray-500 dark:text-gray-400">{t('passkeys.site')}: </span>
                          <span className="text-sm text-gray-900 dark:text-white">{passkey.RpId}</span>
                        </div>
                      )}
                    </div>
                    <p className="text-sm text-gray-600 dark:text-gray-400">{t('items.view.passkeyHelpText')}</p>
                  </div>
                </div>
              </div>
            )}
          </Card>
        );
      case FieldCategories.Alias:
        return fields.length > 0 && (
          <Section key={section.category} title={t(section.titleKey)}>
            <form action="#">
              <div className="grid grid-cols-6 gap-6">
                {firstName.trim().length > 0 && lastName.trim().length > 0 && (
                  <div className="col-span-6">
                    <CopyPasteFormRow id="alias-full-name" label={t('items.fullName')} value={`${firstName} ${lastName}`} item={item} />
                  </div>
                )}
                {fields.map((field, index) => (
                  <FieldBlock key={`${field.FieldKey}-${index}`} field={field} item={item} fullWidth={shouldBeFullWidth(field, fields)} />
                ))}
              </div>
            </form>
          </Section>
        );
      case FieldCategories.Wifi:
        return fields.length > 0 && (
          <Card key={section.category} variant="section">
            <div className="flex items-center justify-between gap-4 mb-3">
              <SectionTitle className="">{t(section.titleKey)}</SectionTitle>
              {wifiQrCodeText && (
                <button type="button" id="show-wifi-qr-code" onClick={() => setShowWifiQrCode(true)} className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors">
                  <Icon name="qrcode" className="w-4 h-4" />
                  <span>{t('common.qrCode')}</span>
                </button>
              )}
            </div>
            <FieldGrid fields={fields} item={item} fullWidth={(f): boolean => inSideColumn || shouldBeFullWidth(f, fields)} />
          </Card>
        );
      default:
        return fields.length > 0 && (
          <Section key={section.category} title={t(section.titleKey)}>
            <FieldGrid fields={fields} item={item} fullWidth={(f): boolean => inSideColumn || shouldBeFullWidth(f, fields)} />
          </Section>
        );
    }
  };

  const columns = splitSectionColumns(FIELD_SECTIONS, sideBySide);

  return (
    <>
      <PageHeader
        breadcrumbItems={breadcrumbItems}
        title={t('items.view.viewItemTitle')}
        titleSuffix={<ItemTypePill itemType={item.ItemType} />}
        customActions={(
          <>
            <RefreshButton onClick={refreshVault} buttonText={t('common.refresh')} iconOnly />
            <LinkButton icon="pencil" text={t('items.editItem')} href={itemRoute(item, true)} color="primary" />
            <Button color="danger" display="flex" onClick={() => setShowDeleteModal(true)}>
              <Icon name="trash" className="w-[18px] h-[18px]" />
              <span className="sr-only md:not-sr-only">{t('items.deleteItem')}</span>
            </Button>
          </>
        )}
      />

      <PageContent>
        <div className="grid grid-cols-1 px-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-4 dark:bg-gray-900">
          <div className="col-span-1 md:col-span-2 lg:col-span-1">
            <Section>
              <div className="items-center flex space-x-4">
                <ItemIcon item={item} altText={item.Name ?? 'Item'} sizeClass="w-14 h-14" />
                <div className="flex-1 min-w-0">
                  <h3 className="mb-1 text-xl font-bold text-gray-900 dark:text-white truncate">{item.Name ?? t('items.untitled')}</h3>
                  {urlValues.map((url) => (
                    <div key={url} className="text-sm truncate">
                      {/^https?:\/\//i.test(url)
                        ? <a href={url} target="_blank" rel="noopener noreferrer" className="text-primary-600 break-all dark:text-primary-400 hover:underline">{url}</a>
                        : <span className="text-gray-700 break-all dark:text-gray-300">{url}</span>}
                    </div>
                  ))}
                  {item.IsHiddenFromAutofill && (
                    <p id="item-autofill-hidden" className="mt-1 flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                      <Icon name="eye-off" className="w-3.5 h-3.5" />
                      {t('items.autofillVisibility.hidden')}
                    </p>
                  )}
                  {folder && (
                    <Link to={folderRoute(folder)} className="inline-flex items-center gap-2 mt-2 px-3 py-1.5 text-sm font-medium text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors">
                      <FolderIcon isShared={isSharedFolder(folder, dbContext.sqliteClient?.getPersonalManifestId())} className="w-4 h-4 text-primary-500" badgeClassName="bg-gray-100 dark:bg-gray-700 ring-gray-200 dark:ring-gray-600" />
                      <span>{folder.Name}</span>
                    </Link>
                  )}
                </div>
              </div>
            </Section>

            {emailAddress.length > 0 && <RecentEmails emailAddress={emailAddress} manifestId={item.ManifestId} />}

            {totpCodes.length > 0 && <TotpViewer totpCodes={totpCodes} item={item} />}

            {columns.side.map(section => renderSection(section, true))}

            {item.ItemType !== ItemTypes.Note && notesFields.length > 0 && (
              <Section title={t('common.notes')}>
                <FieldGrid fields={notesFields} item={item} hideLabel withForm={false} />
              </Section>
            )}

            {attachments.some(a => !a.IsDeleted) && <AttachmentViewer attachments={attachments} />}
          </div>

          <div className="col-span-1 md:col-span-2 lg:col-span-2">
            {columns.main.map(section => renderSection(section, false))}

            {item.ItemType === ItemTypes.Note && notesFields.length > 0 && (
              <Section title={t('common.notes')}>
                <FieldGrid fields={notesFields} item={item} hideLabel withForm={false} />
              </Section>
            )}

            {customFieldGroups.map(group => (
              <Section key={group.key} title={group.title}>
                <FieldGrid fields={group.fields} item={item} fullWidth={() => true} />
              </Section>
            ))}
          </div>
        </div>
      </PageContent>

      {showWifiQrCode && wifiQrCodeText && (
        <WifiQrCodeModal networkName={getFieldValue(item, FieldKey.WifiSsid) ?? ''} qrCodeText={wifiQrCodeText} onClose={() => setShowWifiQrCode(false)} />
      )}

      <FormModal
        isOpen={showDeleteModal}
        title={t('items.deleteItem')}
        iconBackgroundClass="bg-red-100 dark:bg-red-900/30"
        confirmText={t('items.delete.yesImSureButton')}
        cancelText={t('items.delete.noCancelButton')}
        confirmButtonClass="bg-red-600 hover:bg-red-700"
        isLoading={isDeleting}
        onConfirm={() => void confirmDelete()}
        onClose={() => {
          if (!isDeleting) {
            setShowDeleteModal(false);
          }
        }}
        icon={(
          <Icon name="exclamation" className="h-6 w-6 text-red-600 dark:text-red-400" />
        )}
      >
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">{t('items.delete.deleteItemDescription', { days: TRASH_RETENTION_DEFAULT_DAYS })}</p>
        <div className="bg-gray-50 dark:bg-gray-700/50 rounded-md p-3">
          <p className="text-sm font-medium text-gray-900 dark:text-white break-all">{item.Name ?? ''}</p>
        </div>
      </FormModal>
    </>
  );
};

export default ItemView;
