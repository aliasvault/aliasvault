import { IDENTITY_SECTIONS } from '@aliasvault/client/items/IdentityFields';
import { isUnknownItemType } from '@aliasvault/client/items/ItemTypeRegistry';
import { getRemovedByTypeChange, switchItemTypeFields } from '@aliasvault/client/items/ItemTypeSwitch';
import { FieldCategories, fieldAppliesToType, FieldKey, FieldTypes, getFieldConfigForType, getFieldLabelKey, getMenuOptionalFields, getSectionOptionalFields, getSystemField, getSystemFieldsForItemType, isFieldHighlighted, isItemType, type Item, type ItemLogo, type ItemType, ItemTypes, itemTypeSupportsTotp, type SystemFieldDefinition, type FieldCategory } from '@aliasvault/models/vault';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams } from 'react-router-dom';

import AttachmentUploader from '@/components/attachments/AttachmentUploader';
import DraggableCustomFieldsList from '@/components/forms/DraggableCustomFieldsList';
import EditFormRow from '@/components/forms/EditFormRow';
import EditPasswordFormRow from '@/components/forms/EditPasswordFormRow';
import EditUsernameFormRow from '@/components/forms/EditUsernameFormRow';
import EmailDomainField, { EMPTY_EMAIL_DOMAINS } from '@/components/forms/EmailDomainField';
import FormInput from '@/components/forms/FormInput';
import MultiValueFormRow from '@/components/forms/MultiValueFormRow';
import RemovableSection from '@/components/forms/RemovableSection';
import AddFieldMenu from '@/components/items/AddFieldMenu';
import { buildFolderBreadcrumbs } from '@/components/items/FolderBreadcrumbs';
import FolderSelector from '@/components/items/FolderSelector';
import ItemLogoPicker from '@/components/items/ItemLogoPicker';
import ItemTypeSelector from '@/components/items/ItemTypeSelector';
import LoadingIndicator from '@/components/loading/LoadingIndicator';
import type { BreadcrumbItem } from '@/components/shared/Breadcrumb';
import Button from '@/components/shared/Button';
import Card from '@/components/shared/Card';
import ContextMenu, { MenuItem } from '@/components/shared/ContextMenu';
import FormLabel from '@/components/shared/FormLabel';
import Icon from '@/components/shared/Icon';
import PageContent from '@/components/shared/PageContent';
import PageHeader from '@/components/shared/PageHeader';
import SectionTitle from '@/components/shared/SectionTitle';
import StickyActionBar from '@/components/shared/StickyActionBar';
import TotpCodes from '@/components/totp/TotpCodes';
import { useConfirmModal } from '@/context/ConfirmModalContext';
import { useDb } from '@/context/DbContext';
import { useLoading } from '@/context/LoadingContext';
import { useNotifications } from '@/context/NotificationContext';
import { useWebApi } from '@/context/WebApiContext';
import useItemLogo from '@/hooks/useItemLogo';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useSaveItem } from '@/hooks/useSaveItem';
import { VaultPushFailedError } from '@/hooks/useVaultMutate';
import {
  addCustomField, createNewItemEdit, type FieldEdit, getCustomFields, getFieldValue, getFieldValues, hasAliasValues, hasFieldValue,
  isFieldFilledIn, type ItemEdit, itemEditFromItem, itemEditToItem, removeCustomField, reorderCustomFields, SERVICE_URL_PLACEHOLDER, setFieldValue, setFieldValues, setFolder,
  updateCustomField,
} from '@/models/ItemEdit';
import { waitForMinimumDuration } from '@/utils/Delay';
import { generateAliasEmail, generateIdentity, generateRandomEmail, generateUsername, type GeneratedAliasData } from '@/utils/IdentityGenerator';
import { itemRoute } from '@/utils/ItemRoute';
import { type VaultMetadata, vaultStore } from '@/vault/VaultStore';

const MIN_SAVE_INDICATOR_MS = 250;

/** Classes of the dashed "+" buttons in a section title that add an optional field, without their size and shape. */
const ADD_FIELD_PILL_CLASS = 'inline-flex items-center transition-colors focus:outline-none text-gray-500 dark:text-gray-400 hover:text-primary-600 dark:hover:text-primary-400 border border-dashed border-gray-300 dark:border-gray-600 hover:border-primary-400 dark:hover:border-primary-500';

/**
 * A card section on the form.
 */
const Section: React.FC<{ title?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ title, children, className = '' }) => (
  <Card variant="section" className={className}>
    {title && <SectionTitle className="mb-3 flex items-center gap-2">{title}</SectionTitle>}
    <div className="grid gap-4">
      {children}
    </div>
  </Card>
);

/**
 * The passkey key icon.
 */
const PasskeyIcon: React.FC<{ className: string }> = ({ className }) => (
  <Icon name="key" className={className} />
);

/**
 * The item create and edit form.
 */
const ItemAddEditForm: React.FC = () => {
  const { manifestId, id } = useParams<{ manifestId: string; id: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const dbContext = useDb();
  const notifications = useNotifications();
  const { showLoading, hideLoading } = useLoading();
  const { showConfirmation } = useConfirmModal();
  const { saveItem } = useSaveItem();
  const webApi = useWebApi();
  const editMode = id !== undefined;
  
  usePageTitle(editMode ? t('items.editItem') : t('items.addItem'));

  const [loading, setLoading] = useState(true);
  const initializedFor = useRef<string | null>(null);
  const [edit, setEdit] = useState<ItemEdit>(() => ({ Id: '', ManifestId: '', ItemType: ItemTypes.Login, ServiceName: '', FolderId: null, CreatedAt: '', Fields: [], Attachments: [], TotpCodes: [], Passkeys: [] }));
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [passkeyMarkedForDeletion, setPasskeyMarkedForDeletion] = useState(false);
  const [showTypeDropdown, setShowTypeDropdown] = useState(false);
  const [show2FA, setShow2FA] = useState(false);
  const [showAttachments, setShowAttachments] = useState(false);
  const [manuallyAddedFields, setManuallyAddedFields] = useState<Set<string>>(new Set());
  const [initiallyVisibleFields, setInitiallyVisibleFields] = useState<Set<string>>(new Set());
  const [breadcrumbItems, setBreadcrumbItems] = useState<BreadcrumbItem[]>([]);
  const [nameError, setNameError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const originalTotpCodeIds = useRef<string[]>([]);
  const originalAttachmentIds = useRef<string[]>([]);
  const lastGenerated = useRef<GeneratedAliasData | null>(null);
  const typeSwitchStash = useRef<Record<string, FieldEdit>>({});
  const storedItem = useRef<Item | null>(null);
  const [storedLogo, setStoredLogo] = useState<ItemLogo | undefined>(undefined);
  const [logoBytes, setLogoBytes] = useState<Item['Logo']>(undefined);
  const [emailDomains, setEmailDomains] = useState<VaultMetadata>(EMPTY_EMAIL_DOMAINS);

  /**
   * Keep the icon bytes the form previews, so saving stores exactly what is shown.
   */
  const handleLogoBytesChange = useCallback((data?: Uint8Array): void => setLogoBytes(current => current === data ? current : data), []);

  /**
   * Apply a change to the form.
   */
  const update = useCallback((updater: (current: ItemEdit) => ItemEdit): void => setEdit(current => updater(current)), []);

  /**
   * Fill the alias fields with a random identity. Username, password and email are only replaced when empty or
   * still the last generated value, so manual entries survive a regenerate.
   */
  const generateRandomAlias = useCallback(async (current: ItemEdit): Promise<ItemEdit> => {
    const client = dbContext.sqliteClient;
    const generated = client ? await generateIdentity(client, webApi) : null;
    if (!generated) {
      return current;
    }
    const currentUsername = getFieldValue(current, FieldKey.LoginUsername);
    const currentPassword = getFieldValue(current, FieldKey.LoginPassword);
    const currentEmail = getFieldValue(current, FieldKey.LoginEmail);
    const previous = lastGenerated.current;
    lastGenerated.current = generated;

    let next = current;
    next = setFieldValue(next, FieldKey.AliasFirstName, generated.firstName);
    next = setFieldValue(next, FieldKey.AliasLastName, generated.lastName);
    next = setFieldValue(next, FieldKey.AliasGender, generated.gender);
    next = setFieldValue(next, FieldKey.AliasBirthdate, generated.birthdate);
    if (currentUsername.trim().length === 0 || currentUsername === previous?.username) {
      next = setFieldValue(next, FieldKey.LoginUsername, generated.username);
    }
    if (currentPassword.trim().length === 0 || currentPassword === previous?.password) {
      next = setFieldValue(next, FieldKey.LoginPassword, generated.password);
      setIsPasswordVisible(true);
    }
    if (currentEmail.trim().length === 0 || currentEmail === previous?.email || currentEmail.startsWith('@')) {
      next = setFieldValue(next, FieldKey.LoginEmail, generated.email);
    }
    return next;
  }, [dbContext.sqliteClient, webApi]);

  /**
   * Switch the item type. Fields the new type does not have are stashed, so switching back restores them.
   */
  const handleItemTypeChange = useCallback(async (current: ItemEdit, newType: ItemType): Promise<ItemEdit> => {
    if (current.ItemType === newType) {
      return current;
    }
    const switched = switchItemTypeFields(Object.fromEntries(current.Fields.map(f => [f.FieldKey, f])), typeSwitchStash.current, newType, isFieldFilledIn);
    typeSwitchStash.current = switched.stash;
    let next: ItemEdit = { ...current, ItemType: newType, Fields: Object.values(switched.values) };
    /**
     * Whether a field key applies to the new type.
     */
    const applies = (fieldKey: string): boolean => {
      const definition = getSystemField(fieldKey);
      return !definition || fieldAppliesToType(definition, newType);
    };
    setManuallyAddedFields(prev => new Set([...[...prev].filter(applies), ...switched.restored]));
    setInitiallyVisibleFields(prev => new Set([...prev].filter(applies)));

    if (newType === ItemTypes.Alias && !hasAliasValues(next)) {
      next = await generateRandomAlias(next);
    }
    return next;
  }, [generateRandomAlias]);

  // Load the item (edit) or prefill the form from the quick create widget's query (create).
  useEffect(() => {
    const client = dbContext.sqliteClient;
    const routeKey = `${manifestId}/${id}${location.search}`;
    if (!client || initializedFor.current === routeKey) {
      return;
    }
    let cancelled = false;

    /**
     * Set up the form.
     */
    const initialize = async (): Promise<void> => {
      setLoading(true);
      typeSwitchStash.current = {};
      setManuallyAddedFields(new Set());
      setInitiallyVisibleFields(new Set());
      setPasskeyMarkedForDeletion(false);
      setNameError('');
      const allFolders = client.folders.getAll();
      setEmailDomains(await vaultStore.getVaultMetadata() ?? EMPTY_EMAIL_DOMAINS);

      if (editMode) {
        if (!manifestId) {
          return;
        }
        const ref = { Id: id, ManifestId: manifestId };
        const item = client.items.getById(ref);
        if (!item) {
          notifications.addErrorMessage(t('items.view.itemNotFoundError'));
          navigate('/items', { replace: true });
          return;
        }
        if (isUnknownItemType(item.ItemType)) {
          navigate(itemRoute(ref), { replace: true });
          return;
        }
        const totpCodes = client.items.getTotpCodesForItem(ref);
        const attachments = client.items.getAttachmentsForItem(ref);
        const passkeys = client.passkeys.getByItemId(ref);
        storedItem.current = item;
        setStoredLogo(item.LogoInfo);
        setLogoBytes(item.Logo);
        let loaded = itemEditFromItem(item, totpCodes, attachments, passkeys);
        originalTotpCodeIds.current = loaded.TotpCodes.map(c => c.Id);
        originalAttachmentIds.current = loaded.Attachments.map(a => a.Id);
        setInitiallyVisibleFields(new Set(getSystemFieldsForItemType(loaded.ItemType).filter(f => hasFieldValue(loaded, f.FieldKey)).map(f => f.FieldKey)));
        setShow2FA(loaded.TotpCodes.length > 0);
        setShowAttachments(loaded.Attachments.length > 0);
        const crumbs = loaded.FolderId ? buildFolderBreadcrumbs({ Id: loaded.FolderId, ManifestId: loaded.ManifestId }, allFolders) : [];
        crumbs.push({ displayName: t('items.view.viewItemTitle'), url: itemRoute(ref) });
        crumbs.push({ displayName: t('items.editItem') });
        if (!cancelled) {
          initializedFor.current = routeKey;
          setEdit(loaded);
          setBreadcrumbItems(crumbs);
          setLoading(false);
        }
        return;
      }

      const params = new URLSearchParams(location.search);
      const folderId = params.get('folderId');
      const folderManifestId = params.get('folderManifestId');
      const folder = folderId && folderManifestId ? allFolders.find(f => f.Id === folderId && f.ManifestId === folderManifestId) ?? null : null;
      let created = createNewItemEdit(folder, client.getPersonalManifestId());
      const name = params.get('name');
      const url = params.get('url');
      const type = params.get('type');
      if (name) {
        created = { ...created, ServiceName: name };
      }
      if (url) {
        created = setFieldValue(created, FieldKey.LoginUrl, url);
      }
      if (isItemType(type)) {
        created = await handleItemTypeChange(created, type);
      }
      originalTotpCodeIds.current = [];
      originalAttachmentIds.current = [];
      setShow2FA(false);
      setShowAttachments(false);
      const crumbs = folder ? buildFolderBreadcrumbs(folder, allFolders) : [];
      crumbs.push({ displayName: t('items.addNewItem') });
      if (!cancelled) {
        initializedFor.current = routeKey;
        setEdit(created);
        setBreadcrumbItems(crumbs);
        setLoading(false);
        setTimeout(() => document.getElementById('service-name')?.focus(), 50);
      }
    };

    void initialize();
    return (): void => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbContext.sqliteClient, editMode, manifestId, id, location.search]);

  const hasLoginFields = edit.ItemType === ItemTypes.Login || edit.ItemType === ItemTypes.Alias;
  const supportsTotp = itemTypeSupportsTotp(edit.ItemType);
  const urlKey = getFieldValues(edit, FieldKey.LoginUrl).join('\n');
  const logoUrls = useMemo(() => urlKey.split('\n'), [urlKey]);

  // The item's icon: a pick from the built-in catalog, or the website's own favicon resolved from the URL.
  const { logoSelection, isFetchingLogo, resolvedFaviconSource, websiteSource, selectLogo, fetchLogoFromWebsite } = useItemLogo({
    url: logoUrls,
    currentLogoKind: storedLogo?.Kind,
    isReady: !loading,
    isExistingItem: editMode,
    onLogoBytesChange: handleLogoBytesChange,
  });
  const logoPreviewItem = useMemo(() => ({ ...itemEditToItem(edit), LogoInfo: storedLogo, Logo: logoBytes }), [edit, storedLogo, logoBytes]);

  /**
   * Whether a system field is on the form: it applies to the type and was added, was there on load, has a value or
   * shows by default.
   */
  const shouldShowField = (fieldKey: string): boolean => {
    const definition = getSystemField(fieldKey);
    if (!definition || !fieldAppliesToType(definition, edit.ItemType)) {
      return false;
    }
    if (manuallyAddedFields.has(fieldKey) || initiallyVisibleFields.has(fieldKey) || hasFieldValue(edit, fieldKey)) {
      return true;
    }
    return getFieldConfigForType(definition, edit.ItemType)?.ShowByDefault ?? false;
  };

  /**
   * Whether a field is optional for the type and can be removed.
   */
  const canRemoveField = (fieldKey: string): boolean => {
    const definition = getSystemField(fieldKey);
    const config = definition ? getFieldConfigForType(definition, edit.ItemType) : undefined;
    return config !== undefined && !config.ShowByDefault;
  };

  const visibleFieldKeys = new Set(getSystemFieldsForItemType(edit.ItemType).filter(f => shouldShowField(f.FieldKey)).map(f => f.FieldKey));

  /**
   * Show an optional field.
   */
  const addOptionalField = (fieldKey: string): void => setManuallyAddedFields(prev => new Set([...prev, fieldKey]));

  /**
   * Hide an optional field and clear it.
   */
  const removeOptionalField = (fieldKey: string): void => {
    setManuallyAddedFields(prev => new Set([...prev].filter(k => k !== fieldKey)));
    setInitiallyVisibleFields(prev => new Set([...prev].filter(k => k !== fieldKey)));
    update(current => setFieldValue(current, fieldKey, ''));
  };

  /**
   * Show the 2FA section, restoring codes removed with it.
   */
  const add2FASection = (): void => {
    setShow2FA(true);
    update(current => ({ ...current, TotpCodes: current.TotpCodes.map(c => c.IsDeleted ? { ...c, IsDeleted: false } : c) }));
  };

  /**
   * Hide the 2FA section: existing codes are soft deleted, new ones dropped.
   */
  const remove2FASection = (): void => {
    setShow2FA(false);
    update(current => ({ ...current, TotpCodes: current.TotpCodes.filter(c => originalTotpCodeIds.current.includes(c.Id)).map(c => ({ ...c, IsDeleted: true })) }));
  };

  /**
   * Show the attachments section, restoring attachments removed with it.
   */
  const addAttachmentsSection = (): void => {
    setShowAttachments(true);
    update(current => ({ ...current, Attachments: current.Attachments.map(a => a.IsDeleted ? { ...a, IsDeleted: false } : a) }));
  };

  /**
   * Hide the attachments section: existing attachments are soft deleted, new ones dropped.
   */
  const removeAttachmentsSection = (): void => {
    setShowAttachments(false);
    update(current => ({ ...current, Attachments: current.Attachments.filter(a => originalAttachmentIds.current.includes(a.Id)).map(a => ({ ...a, IsDeleted: true })) }));
  };

  /**
   * Regenerate the alias identity.
   */
  const onGenerateRandomAlias = async (): Promise<void> => setEdit(await generateRandomAlias(edit));

  /**
   * Regenerate the username.
   */
  const onGenerateUsername = async (): Promise<void> => {
    if (!dbContext.sqliteClient) {
      return;
    }
    const username = await generateUsername(dbContext.sqliteClient, edit);
    update(current => setFieldValue(current, FieldKey.LoginUsername, username));
  };

  /**
   * Regenerate the email address, from the identity for an alias and at random for a login, on the given domain if set.
   */
  const onGenerateEmail = async (domain?: string): Promise<void> => {
    if (!dbContext.sqliteClient) {
      return;
    }
    const email = edit.ItemType === ItemTypes.Alias ? await generateAliasEmail(dbContext.sqliteClient, edit, domain) : await generateRandomEmail(dbContext.sqliteClient, domain);
    update(current => setFieldValue(current, FieldKey.LoginEmail, email));
  };

  /**
   * Save the item and go to its page.
   */
  const save = async (): Promise<void> => {
    if (isSaving) {
      return;
    }
    if (edit.ServiceName.trim().length === 0) {
      setNameError(t('validation.serviceNameRequired'));
      return;
    }
    setNameError('');
    const removed = getRemovedByTypeChange(storedItem.current, edit.ItemType).map(key => t(key));
    if (removed.length > 0 && !await showConfirmation(t('items.addEdit.typeChangeRemovesFieldsTitle'), t('items.addEdit.typeChangeRemovesFields', { fields: removed.join(', ') }),t('common.confirm'), t('common.cancel'), 'danger')) {
      return;
    }
    setIsSaving(true);
    showLoading(t('items.addEdit.savingVaultMessage'));
    const startedAt = Date.now();
    try {
      const saved = await saveItem(edit, { original: editMode && manifestId ? { Id: edit.Id, ManifestId: manifestId } : undefined, originalAttachmentIds: originalAttachmentIds.current, originalTotpCodeIds: originalTotpCodeIds.current, deletePasskeys: passkeyMarkedForDeletion, logoSelection, resolvedFaviconSource, resolvedFaviconBytes: logoBytes });
      // Keep the saving indicator up for a moment: a save that completes instantly reads as a flicker.
      await waitForMinimumDuration(startedAt, MIN_SAVE_INDICATOR_MS);
      notifications.addSuccessMessage(editMode ? t('items.toasts.itemUpdated') : t('items.toasts.itemCreated'));
      navigate(itemRoute(saved));
    } catch (error) {
      console.error('Error saving item:', error);
      // Failed push (e.g. server not reachable).
      if (!(error instanceof VaultPushFailedError)) {
        notifications.addErrorMessage(t('items.addEdit.errorSavingItem'), true);
      }
    } finally {
      hideLoading();
      setIsSaving(false);
    }
  };

  /**
   * Leave without saving.
   */
  const cancel = (): void => {
    navigate(editMode && manifestId ? itemRoute({ Id: id, ManifestId: manifestId }) : '/items/');
  };

  const customFields = getCustomFields(edit);
  const passkey = editMode ? edit.Passkeys[0] : undefined;

  const addFieldMenu = (
    <AddFieldMenu
      optionalSystemFields={getMenuOptionalFields(edit.ItemType)}
      visibleFieldKeys={visibleFieldKeys}
      show2FA={show2FA}
      showAttachments={showAttachments}
      supportsTotp={supportsTotp}
      customFieldCount={customFields.length}
      onAddSystemField={addOptionalField}
      onAddCustomField={(label, fieldType) => update(current => addCustomField(current, label, fieldType))}
      onAdd2FA={add2FASection}
      onAddAttachments={addAttachmentsSection}
    />
  );

  const emailField = (
    <EmailDomainField
      id="email"
      value={getFieldValue(edit, FieldKey.LoginEmail)}
      onChange={value => update(current => setFieldValue(current, FieldKey.LoginEmail, value))}
      domains={emailDomains}
      defaultToEmailMode={edit.ItemType === ItemTypes.Login}
      onRemove={!passkey && canRemoveField(FieldKey.LoginEmail) ? (): void => removeOptionalField(FieldKey.LoginEmail) : undefined}
      onGenerateAlias={domain => void onGenerateEmail(domain)}
    />
  );

  const usernameField = (
    <EditUsernameFormRow id="username" label={t('common.username')} value={getFieldValue(edit, FieldKey.LoginUsername)} onChange={value => update(current => setFieldValue(current, FieldKey.LoginUsername, value))} onGenerateNewUsername={() => void onGenerateUsername()} />
  );

  const passwordField = (
    <EditPasswordFormRow id="password" label={t('common.password')} value={getFieldValue(edit, FieldKey.LoginPassword)} onChange={value => update(current => setFieldValue(current, FieldKey.LoginPassword, value))} showPassword={isPasswordVisible} />
  );

  /**
   * A plain text field bound to a system field.
   */
  const textField = (fieldKey: string, inputId: string, label: string, placeholder: string = ''): React.ReactNode => (
    <EditFormRow id={inputId} label={label} placeholder={placeholder} value={getFieldValue(edit, fieldKey)} onChange={value => update(current => setFieldValue(current, fieldKey, value))} />
  );

  /**
   * A masked field bound to a system field.
   */
  const secretField = (fieldKey: string, inputId: string, label: string): React.ReactNode => (
    <EditPasswordFormRow id={inputId} label={label} value={getFieldValue(edit, fieldKey)} onChange={value => update(current => setFieldValue(current, fieldKey, value))} showPassword={false} showGenerateButtons={false} />
  );

  /**
   * An identity field, masked when the field is hidden, with a remove button when it is optional.
   */
  const identityField = (definition: SystemFieldDefinition): React.ReactNode => {
    const inputId = definition.FieldKey.replace(/[._]/g, '-');
    const label = t(getFieldLabelKey(definition.FieldKey));
    return (
      <div key={definition.FieldKey} className="col-span-6 relative">
        {definition.FieldType === FieldTypes.Hidden ? secretField(definition.FieldKey, inputId, label) : textField(definition.FieldKey, inputId, label, definition.FieldType === FieldTypes.Date ? t('items.birthDatePlaceholder') : '')}
        {canRemoveField(definition.FieldKey) && (
          <button type="button" onClick={() => removeOptionalField(definition.FieldKey)} className="absolute top-0 right-0 text-gray-400 hover:text-red-500 transition-colors" title={t('items.addEdit.removeField')}>
            <Icon name="x" className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  };

  /**
   * The fields of an identity section that are shown on the form.
   */
  const identitySectionFields = (category: FieldCategory): SystemFieldDefinition[] => getSystemFieldsForItemType(ItemTypes.Identity).filter(definition => definition.Category === category && shouldShowField(definition.FieldKey));
  const contactFields = edit.ItemType === ItemTypes.Identity ? identitySectionFields(FieldCategories.Contact) : [];

  /**
   * A section title with a "+ label" button for each highlighted optional field that is not on the form, and a "+" menu with the other ones.
   */
  const sectionTitle = (title: string, category: FieldCategory): React.ReactNode => {
    const addable = getSectionOptionalFields(edit.ItemType, category).filter(definition => !shouldShowField(definition.FieldKey));
    const inMenu = addable.filter(definition => !isFieldHighlighted(definition, edit.ItemType));
    return (
      <>
        <span>{title}</span>
        {addable.filter(definition => isFieldHighlighted(definition, edit.ItemType)).map(definition => (
          <button key={definition.FieldKey} type="button" onClick={() => addOptionalField(definition.FieldKey)} className={`${ADD_FIELD_PILL_CLASS} gap-1 px-2 py-0.5 text-xs rounded-full`}>
            <Icon name="plus" className="w-2.5 h-2.5 -ml-0.5" strokeWidth={2.5} />
            <span>{t(getFieldLabelKey(definition.FieldKey))}</span>
          </button>
        ))}
        {inMenu.length > 0 && (
          <div className="ml-auto font-normal">
            <ContextMenu renderTrigger={(triggerProps) => (
              <button ref={triggerProps.ref} type="button" onClick={triggerProps.onClick} aria-haspopup="menu" aria-expanded={triggerProps.isOpen} title={t('itemTypes.addField')} className={`${ADD_FIELD_PILL_CLASS} justify-center w-7 h-7 rounded-md`}>
                <Icon name="plus" className="w-4 h-4" strokeWidth={2} />
              </button>
            )}>
              {inMenu.map(definition => <MenuItem key={definition.FieldKey} onClick={() => addOptionalField(definition.FieldKey)}>{t(getFieldLabelKey(definition.FieldKey))}</MenuItem>)}
            </ContextMenu>
          </div>
        )}
      </>
    );
  };

  return (
    <>
      <PageHeader
        breadcrumbItems={breadcrumbItems}
        title={editMode ? t('items.editItem') : t('items.addItem')}
        description={editMode ? t('items.addEdit.editItemDescription') : t('items.addEdit.addItemDescription')}
        titleSuffix={!loading && (
          <ItemTypeSelector selectedType={edit.ItemType} onSelectedTypeChange={(type) => {
            void handleItemTypeChange(edit, type).then(setEdit);
          }} showDropdown={showTypeDropdown} onShowDropdownChange={setShowTypeDropdown} />
        )}
        customActions={(
          <>
            <Button color="success" display="flex" onClick={() => void save()}>
              <Icon name="check" className="w-[18px] h-[18px]" />
              <span className="sr-only md:not-sr-only">{t('items.saveItem')}</span>
            </Button>
            <Button color="outline" display="flex" onClick={cancel}>
              <Icon name="x" className="w-[18px] h-[18px]" />
              <span className="sr-only md:not-sr-only">{t('common.cancel')}</span>
            </Button>
          </>
        )}
      />

      {loading ? <LoadingIndicator /> : (
        <PageContent>
          <form onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}>
            <div className="grid grid-cols-1 px-4 pt-6 md:grid-cols-2 lg:grid-cols-3 md:gap-4 dark:bg-gray-900">
              <div className="col-span-1 md:col-span-1 lg:col-span-1">
                <Card variant="section">
                  <div className="grid gap-4">
                    <div className="col-span-6 sm:col-span-3">
                      <FormLabel htmlFor="service-name">{t('items.itemName')}</FormLabel>
                      <div className="flex items-start gap-4">
                        <ItemLogoPicker
                          item={logoPreviewItem}
                          pendingSelection={logoSelection}
                          faviconSource={resolvedFaviconSource}
                          websiteSource={websiteSource}
                          isFetching={isFetchingLogo}
                          onSelect={selectLogo}
                          onFetchFromWebsite={() => void fetchLogoFromWebsite()}
                        />
                        <div className="flex-1 min-w-0">
                          <FormInput id="service-name" value={edit.ServiceName} placeholder={edit.ItemType === ItemTypes.Identity ? t('items.quickCreate.namePlaceholderIdentity') : t('items.addEdit.serviceNamePlaceholder')} onValueChange={(next) => {
                            setNameError('');
                            update(current => ({ ...current, ServiceName: next }));
                          }} />
                          {nameError.length > 0 && <div className="validation-message text-red-600 dark:text-red-400 text-sm mt-1">{nameError}</div>}
                          <FolderSelector selectedFolder={edit.FolderId ? { Id: edit.FolderId, ManifestId: edit.ManifestId } : null} onSelectedFolderChange={folder => update(current => setFolder(current, folder, dbContext.sqliteClient?.getPersonalManifestId() ?? null))} />
                        </div>
                      </div>
                    </div>
                    {shouldShowField(FieldKey.LoginUrl) && (
                      <div className="col-span-6 sm:col-span-3">
                        <MultiValueFormRow id="service-url" label={t('fieldLabels.websiteUrl')} values={getFieldValues(edit, FieldKey.LoginUrl)} onChange={values => update(current => setFieldValues(current, FieldKey.LoginUrl, values))} placeholder={SERVICE_URL_PLACEHOLDER} addLabel={t('itemTypes.fieldTypes.url')} />
                      </div>
                    )}
                  </div>
                </Card>

                {show2FA && supportsTotp && (
                  <div className="col-span-1 md:col-span-1 lg:col-span-1">
                    <TotpCodes
                      totpCodes={edit.TotpCodes}
                      onTotpCodesChange={totpCodes => update(current => ({ ...current, TotpCodes: totpCodes }))}
                      canRemove={!edit.TotpCodes.some(c => !c.IsDeleted)}
                      onRemove={remove2FASection}
                      itemDisplayName={edit.ServiceName}
                      itemUsername={getFieldValue(edit, FieldKey.LoginUsername) || getFieldValue(edit, FieldKey.LoginEmail)}
                    />
                  </div>
                )}

                {contactFields.length > 0 && (
                  <div className="col-span-1 md:col-span-1 lg:col-span-1">
                    <Section title={sectionTitle(t('itemTypes.identity.sections.contact'), FieldCategories.Contact)}>{contactFields.map(identityField)}</Section>
                  </div>
                )}

                {shouldShowField(FieldKey.NotesContent) && edit.ItemType !== ItemTypes.Note && (
                  <div className="col-span-1 md:col-span-1 lg:col-span-1">
                    <RemovableSection canRemove={canRemoveField(FieldKey.NotesContent)} onRemove={() => removeOptionalField(FieldKey.NotesContent)}>
                      <div className="col-span-6 sm:col-span-3">
                        <EditFormRow type="textarea" id="notes" label={t('common.notes')} labelStyle="header" value={getFieldValue(edit, FieldKey.NotesContent)} onChange={value => update(current => setFieldValue(current, FieldKey.NotesContent, value))} />
                      </div>
                    </RemovableSection>
                  </div>
                )}

                {showAttachments && (
                  <div className="col-span-1 md:col-span-1 lg:col-span-1">
                    <RemovableSection title={t('common.attachments')} canRemove onRemove={removeAttachmentsSection}>
                      <div className="col-span-6 sm:col-span-3">
                        <AttachmentUploader attachments={edit.Attachments} onAttachmentsChange={attachments => update(current => ({ ...current, Attachments: attachments }))} />
                      </div>
                    </RemovableSection>
                  </div>
                )}

                <div className="hidden lg:block mb-4">{addFieldMenu}</div>
              </div>

              <div className="col-span-1 md:col-span-1 lg:col-span-2">
                {hasLoginFields && (
                  <Section className="overflow-visible" title={sectionTitle(t('items.loginCredentials'), FieldCategories.Login)}>
                    {shouldShowField(FieldKey.LoginEmail) && <div className="col-span-6">{emailField}</div>}
                    <div className="col-span-6">{usernameField}</div>
                    <div className="col-span-6">{passwordField}</div>
                    {passkey && (!passkeyMarkedForDeletion ? (
                      <div className="col-span-6">
                        <div className="p-3 rounded-lg bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700">
                          <div className="flex items-start gap-3">
                            <PasskeyIcon className="w-5 h-5 text-gray-600 dark:text-gray-400 mt-0.5 flex-shrink-0" />
                            <div className="flex-1">
                              <div className="mb-1 flex items-center justify-between">
                                <span className="text-sm font-semibold text-gray-900 dark:text-white">{t('passkeys.passkey')}</span>
                                <button type="button" onClick={() => setPasskeyMarkedForDeletion(true)} className="text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300" title={t('items.addEdit.deletePasskeyButton')}>
                                  <Icon name="trash" className="w-4 h-4" />
                                </button>
                              </div>
                              <div className="space-y-1 mb-2">
                                {passkey.RpId.trim().length > 0 && (
                                  <div>
                                    <span className="text-sm text-gray-500 dark:text-gray-400">{t('passkeys.site')}: </span>
                                    <span className="text-sm text-gray-900 dark:text-white">{passkey.RpId}</span>
                                  </div>
                                )}
                              </div>
                              <p className="text-sm text-gray-600 dark:text-gray-400">{t('items.addEdit.passkeyHelpText')}</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="col-span-6">
                        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800">
                          <div className="flex items-start gap-3">
                            <PasskeyIcon className="w-5 h-5 text-red-600 dark:text-red-400 mt-0.5 flex-shrink-0" />
                            <div className="flex-1">
                              <div className="mb-1 flex items-center justify-between">
                                <span className="text-sm font-semibold text-red-900 dark:text-red-100">{t('passkeys.passkeyMarkedForDeletion')}</span>
                                <button type="button" onClick={() => setPasskeyMarkedForDeletion(false)} className="text-gray-600 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300" title={t('common.undo')}>
                                  <Icon name="reply" className="w-4 h-4" />
                                </button>
                              </div>
                              <p className="text-sm text-red-800 dark:text-red-200">{t('items.addEdit.passkeyWillBeDeleted')}</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </Section>
                )}

                {edit.ItemType === ItemTypes.Alias && (
                  <div className="col-span-1 md:col-span-1 lg:col-span-2">
                    <Card variant="section">
                      <SectionTitle className="mb-3 flex items-center justify-between gap-2">
                        <span>{t('common.alias')}</span>
                        <button type="button" id="generate-random-alias" onClick={() => void onGenerateRandomAlias()} className="p-1.5 text-gray-400 hover:text-primary-500 transition-colors focus:outline-none" title={t('common.generate')}>
                          <Icon name="refresh" className="w-4 h-4" />
                        </button>
                      </SectionTitle>
                      <div className="grid gap-4">
                        <div className="col-span-6 sm:col-span-3">{textField(FieldKey.AliasFirstName, 'first-name', t('fieldLabels.firstName'))}</div>
                        <div className="col-span-6 sm:col-span-3">{textField(FieldKey.AliasLastName, 'last-name', t('fieldLabels.lastName'))}</div>
                        <div className="col-span-6 sm:col-span-3">{textField(FieldKey.AliasGender, 'gender', t('fieldLabels.gender'))}</div>
                        <div className="col-span-6 sm:col-span-3">{textField(FieldKey.AliasBirthdate, 'birthdate', t('fieldLabels.birthDate'))}</div>
                      </div>
                    </Card>
                  </div>
                )}

                {edit.ItemType === ItemTypes.CreditCard && (
                  <div className="col-span-1 md:col-span-1 lg:col-span-2">
                    <Section title={t('items.view.cardSection')}>
                      <div className="col-span-6">{textField(FieldKey.CardCardholderName, 'cardholder-name', t('fieldLabels.cardholderName'))}</div>
                      <div className="col-span-6">{secretField(FieldKey.CardNumber, 'card-number', t('fieldLabels.cardNumber'))}</div>
                      <div className="col-span-3">{textField(FieldKey.CardExpiryMonth, 'expiry-month', t('fieldLabels.expiryMonth'), 'MM')}</div>
                      <div className="col-span-3">{textField(FieldKey.CardExpiryYear, 'expiry-year', t('fieldLabels.expiryYear'), 'YYYY')}</div>
                      <div className="col-span-6 sm:col-span-3">{secretField(FieldKey.CardCvv, 'cvv', t('fieldLabels.cvv'))}</div>
                      {shouldShowField(FieldKey.CardPin) && (
                        <div className="col-span-6 sm:col-span-3 relative">
                          {secretField(FieldKey.CardPin, 'pin', t('fieldLabels.pin'))}
                          {canRemoveField(FieldKey.CardPin) && (
                            <button type="button" onClick={() => removeOptionalField(FieldKey.CardPin)} className="absolute top-0 right-0 text-gray-400 hover:text-red-500 transition-colors" title={t('items.addEdit.removeField')}>
                              <Icon name="x" className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </Section>
                  </div>
                )}

                {edit.ItemType === ItemTypes.Identity && IDENTITY_SECTIONS.map(section => {
                  const fields = identitySectionFields(section.category);
                  return section.category !== FieldCategories.Contact && fields.length > 0 && (
                    <div key={section.category} className="col-span-1 md:col-span-1 lg:col-span-2">
                      <Section title={sectionTitle(t(section.titleKey), section.category)}>{fields.map(identityField)}</Section>
                    </div>
                  );
                })}

                {edit.ItemType === ItemTypes.Note && (
                  <div className="col-span-1 md:col-span-1 lg:col-span-2">
                    <Section title={t('common.notes')}>
                      <div className="col-span-6">
                        <EditFormRow type="textarea" id="notes" label="" value={getFieldValue(edit, FieldKey.NotesContent)} onChange={value => update(current => setFieldValue(current, FieldKey.NotesContent, value))} />
                      </div>
                    </Section>
                  </div>
                )}

                {customFields.length > 0 && (
                  <div className="col-span-1 md:col-span-1 lg:col-span-2">
                    <Card variant="section">
                      <SectionTitle>{t('common.customFields')}</SectionTitle>
                      <DraggableCustomFieldsList
                        customFields={customFields}
                        onReorder={reordered => update(current => reorderCustomFields(current, reordered))}
                        onValueChange={(fieldKey, value) => update(current => ({ ...current, Fields: current.Fields.map(f => f.FieldKey === fieldKey ? { ...f, Value: value } : f) }))}
                        onFieldUpdate={(fieldKey, label, fieldType) => update(current => updateCustomField(current, fieldKey, label, fieldType))}
                        onDelete={fieldKey => update(current => removeCustomField(current, fieldKey))}
                      />
                    </Card>
                  </div>
                )}

                <div className="col-span-1 md:col-span-1 lg:col-span-2 mb-4">{addFieldMenu}</div>
              </div>
            </div>
            <button type="submit" className="hidden">{t('items.saveItem')}</button>
          </form>

          <StickyActionBar>
            <Button color="success" display="flex" onClick={() => void save()}>
              <Icon name="check" className="w-[18px] h-[18px]" />
              <span>{t('items.saveItem')}</span>
            </Button>
            <Button color="outline" display="flex" onClick={cancel}>
              <Icon name="x" className="w-[18px] h-[18px]" />
              <span>{t('common.cancel')}</span>
            </Button>
          </StickyActionBar>
        </PageContent>
      )}
    </>
  );
};

/**
 * The item create and edit page.
 */
const ItemAddEdit: React.FC = () => {
  const { manifestId, id } = useParams<{ manifestId: string; id: string }>();
  const location = useLocation();
  return <ItemAddEditForm key={`${manifestId}/${id}${location.search}`} />;
};

export default ItemAddEdit;
