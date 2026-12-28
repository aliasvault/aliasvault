import { manifestForItemIn, type ItemRef } from '@aliasvault/client/database/ItemRef';
import { moveAliases, pendingItemMove, type PendingItemMove } from '@aliasvault/client/email/AliasMove';
import { describeBulkMove } from '@aliasvault/client/items/BulkItemActions';
import { insertIntoSection } from '@aliasvault/client/items/CustomFieldSections';
import { cardValueStartsRevealed, formatCardInput, formatCardValue } from '@aliasvault/client/items/fieldRules/CreditCardRules';
import { FaviconService } from '@aliasvault/client/items/FaviconService';
import { fieldTypeLabelKey } from '@aliasvault/client/items/FieldTypeLabel';
import { fieldErrorMessage, itemNameErrorMessage, normalizeFieldValue, validateItemForm, type FieldErrors } from '@aliasvault/client/items/fieldRules/FieldValidation';
import { getItemTypeSections } from '@aliasvault/client/items/FieldSections';
import { usesWebsiteLogo, withFormFieldValues } from '@aliasvault/client/items/ItemLogoView';
import { prepareItemForDisplay } from '@aliasvault/client/items/ItemPreparation';
import { isUnknownItemType } from '@aliasvault/client/items/ItemTypeRegistry';
import { getRemovedByTypeChange, switchItemTypeFieldValues, type FormFieldValue } from '@aliasvault/client/items/ItemTypeSwitch';
import { isNotesFieldShownByDefault } from '@aliasvault/client/items/NotesField';
import { addableLoginIdentifier, DEFAULT_LOGIN_IDENTIFIERS, identifierOfMode, initialLoginIdentifiers, isLoginIdentifierField, loginIdentifierField, switchedLoginIdentifierValues, type LoginIdentifierMode, type LoginIdentifierState } from '@aliasvault/client/items/LoginIdentifierFields';
import * as RustCore from '@aliasvault/client/rust/RustCore';
import { FieldKey, ItemTypes, isItemType, getSystemFieldsForItemType, getMenuOptionalFields, getSectionOptionalFields, isFieldHighlighted, isFieldShownByDefault, getSystemField, fieldAppliesToType, FieldCategories, FieldTypes, itemTypeHasWebsiteUrl, itemTypeSupportsTotp, getFieldLabelKey } from '@aliasvault/models/vault';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, Keyboard, Platform, ScrollView, KeyboardAvoidingView, TouchableOpacity } from 'react-native';
import ContextMenu from 'react-native-context-menu-view';
import { toast } from 'sonner-native';

import { logoToDataUri, type DisplayItem } from '@/utils/DisplayItem';
import emitter, { type ItemChangedEvent } from '@/utils/EventEmitter';
import { HapticsUtility } from '@/utils/HapticsUtility';
import { itemRoute } from '@/utils/ItemRoute';
import { EngineOperations } from '@/utils/EngineOperations';
import { extractServiceNameFromUrl, sanitizeServiceUrl } from '@/utils/UrlUtility';

import { useColors } from '@/hooks/useColorScheme';
import { useItemLogo } from '@/hooks/useItemLogo';
import { useVaultMutate } from '@/hooks/useVaultMutate';

import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { AddFieldMenu, type OptionalSection } from '@/components/form/AddFieldMenu';
import { AdvancedPasswordField } from '@/components/form/AdvancedPasswordField';
import { CheckboxField } from '@/components/form/CheckboxField';
import { CustomFieldModal } from '@/components/form/CustomFieldModal';
import { CustomFieldsList, isSectionDefinition, type CustomFieldDefinition } from '@/components/form/CustomFieldsList';
import { DateField } from '@/components/form/DateField';
import { EmailDomainField, EMPTY_EMAIL_DOMAINS, type EmailDomains } from '@/components/form/EmailDomainField';
import { IdentityEmailSuggestions } from '@/components/form/IdentityEmailSuggestions';
import { LoginIdentifierSwitcher } from '@/components/form/LoginIdentifierSwitcher';
import { FormField } from '@/components/form/FormField';
import { FormSection } from '@/components/form/FormSection';
import { HiddenField } from '@/components/form/HiddenField';
import { ItemNameField, ItemNameFieldRef } from '@/components/form/ItemNameField';
import { MultiValueField } from '@/components/form/MultiValueField';
import { ResizableTextArea } from '@/components/form/ResizableTextArea';
import { SelectField } from '@/components/form/SelectField';
import { AttachmentUploader } from '@/components/items/details/AttachmentUploader';
import { TotpEditor } from '@/components/items/details/TotpEditor';
import { AutofillHiddenLabel, ItemAdvancedOptions, hasAdvancedOptions } from '@/components/items/ItemAdvancedOptions';
import { ItemLogoPicker } from '@/components/items/ItemLogoPicker';
import { ItemTypeSelector } from '@/components/items/ItemTypeSelector';
import { MoveItemsDialog } from '@/components/items/MoveItemsDialog';
import LoadingOverlay from '@/components/LoadingOverlay';
import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedText } from '@/components/themed/ThemedText';
import { RobustPressable } from '@/components/ui/RobustPressable';
import { UiIcon } from '@/components/ui/UiIcon';
import { useDb } from '@/context/DbContext';
import { useDisplayFormat } from '@/context/DisplayFormatContext';
import { useWebApi } from '@/context/WebApiContext';

import type { Folder } from '@aliasvault/client/database/repositories/FolderRepository';
import type { Identity } from '@aliasvault/models/identity';
import type { Attachment, Item, ItemField, Passkey, TotpCode, ItemType, FieldType, PasswordSettings } from '@aliasvault/models/vault';

// Default item type for new items
const DEFAULT_ITEM_TYPE: ItemType = ItemTypes.Login;

// Default values for new custom field section
const NEW_SECTION = { label: '', fieldType: FieldTypes.Section };

/**
 * Whether a custom field of the given type should be masked in the UI.
 */
const isMaskedFieldType = (fieldType: FieldType): boolean =>
  fieldType === FieldTypes.Password || fieldType === FieldTypes.Hidden;

type AddEditItemScreenProps = {
  /** The item to edit, absent when creating one. */
  editRef?: ItemRef;
};

/**
 * Add or edit an item screen.
 */
export default function AddEditItemScreen({ editRef }: AddEditItemScreenProps): React.ReactNode {
  const { itemUrl, itemName, itemType: itemTypeParam, folderId: folderIdParam, folderManifestId: folderManifestIdParam } = useLocalSearchParams<{
    itemUrl?: string;
    itemName?: string;
    itemType?: string;
    folderId?: string;
    folderManifestId?: string;
  }>();
  const router = useRouter();
  const colors = useColors();
  const dbContext = useDb();
  const { executeVaultMutation } = useVaultMutate();
  const navigation = useNavigation();
  const webApi = useWebApi();
  const { t } = useTranslation();
  const displayFormat = useDisplayFormat();

  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const itemNameRef = useRef<ItemNameFieldRef>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState('');
  const [isSaveDisabled, setIsSaveDisabled] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [attachments, setAttachments] = useState<Omit<Attachment, 'Blob'>[]>([]);
  const [originalAttachmentIds, setOriginalAttachmentIds] = useState<string[]>([]);
  const attachmentBlobsRef = useRef(new Map<string, Uint8Array>());
  const [totpCodes, setTotpCodes] = useState<TotpCode[]>([]);
  const [originalTotpCodeIds, setOriginalTotpCodeIds] = useState<string[]>([]);
  const totpShowAddFormRef = useRef<(() => void) | null>(null);
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const [passkeyIdsMarkedForDeletion, setPasskeyIdsMarkedForDeletion] = useState<string[]>([]);
  // The favicon bytes the editor resolved, kept out of React state; the item only carries them as a data URI.
  const pendingLogoBytesRef = useRef<Uint8Array | undefined>(undefined);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [removedOnSave, setRemovedOnSave] = useState<string[]>([]);
  const [pendingNavigationRepeat, setPendingNavigationRepeat] = useState<(() => void) | null>(null);
  const [item, setItem] = useState<DisplayItem | null>(null);
  const storedItemRef = useRef<Pick<Item, 'ItemType' | 'Fields' | 'HasTotp' | 'HasPasskey'> | null>(null);
  const [pendingMove, setPendingMove] = useState<PendingItemMove | null>(null);
  const [personalManifestId, setPersonalManifestId] = useState<string | null>(null);
  const [fieldValues, setFieldValues] = useState<Record<string, string | string[]>>({});
  const [customFields, setCustomFields] = useState<CustomFieldDefinition[]>([]);
  const [isAddingSection, setIsAddingSection] = useState(false);
  const [show2FA, setShow2FA] = useState(false);
  const [showAttachments, setShowAttachments] = useState(false);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [manuallyAddedFields, setManuallyAddedFields] = useState<Set<string>>(new Set());
  const [initiallyVisibleFields, setInitiallyVisibleFields] = useState<Set<string>>(new Set());
  const [notesShownByDefault, setNotesShownByDefault] = useState(false);
  const [identityEmails, setIdentityEmails] = useState<string[]>([]);
  const [loginIdentifiers, setLoginIdentifiers] = useState<LoginIdentifierState>(DEFAULT_LOGIN_IDENTIFIERS);
  // Bumped when a suggestion fills the email, so the email field detects its mode from the new value again.
  const [emailFieldKey, setEmailFieldKey] = useState(0);
  const aliasGeneratedRef = useRef(false);
  const typeSwitchStashRef = useRef<Record<string, FormFieldValue>>({});
  // Set when an existing item without alias identity values is switched to the alias type, so the identity gets generated
  const aliasRequestedByTypeChangeRef = useRef(false);
  const [lastGeneratedValues, setLastGeneratedValues] = useState<{
    username: string | null;
    password: string | null;
    email: string | null;
  }>({ username: null, password: null, email: null });

  const [passwordSettings, setPasswordSettings] = useState<PasswordSettings | undefined>(undefined);
  const [emailDomains, setEmailDomains] = useState<EmailDomains>(EMPTY_EMAIL_DOMAINS);
  const isEditMode = editRef !== undefined;

  /**
   * Get all applicable system fields for the current item type.
   */
  const applicableSystemFields = useMemo(() => {
    if (!item) {
      return [];
    }
    return getSystemFieldsForItemType(item.ItemType);
  }, [item]);

  /**
   * Optional system fields that the + menu offers for the current item type.
   */
  const optionalSystemFields = useMemo(() => {
    if (!item) {
      return [];
    }
    return getMenuOptionalFields(item.ItemType);
  }, [item]);

  /**
   * The notes field (notes.content) - handled separately.
   */
  const notesField = useMemo(() => {
    return applicableSystemFields.find(field => field.FieldKey === 'notes.content');
  }, [applicableSystemFields]);

  /**
   * Set of field keys that are currently visible.
   */
  const visibleFieldKeys = useMemo(() => {
    const keys = new Set<string>();
    // Add fields that are shown by default
    applicableSystemFields.forEach(field => {
      if (item && isFieldShownByDefault(field, item.ItemType)) {
        keys.add(field.FieldKey);
      }
    });
    // Add manually added fields
    manuallyAddedFields.forEach(key => keys.add(key));
    // Add fields that were initially visible
    initiallyVisibleFields.forEach(key => keys.add(key));
    if (notesShownByDefault) {
      keys.add(FieldKey.NotesContent);
    }
    // Add fields with current values
    Object.keys(fieldValues).forEach(key => {
      const value = fieldValues[key];
      if (value && (Array.isArray(value) ? value.length > 0 : value.toString().trim() !== '')) {
        keys.add(key);
      }
    });
    return keys;
  }, [item, applicableSystemFields, manuallyAddedFields, initiallyVisibleFields, notesShownByDefault, fieldValues]);

  /**
   * Check if a field should be shown.
   */
  const shouldShowField = useCallback((field: { FieldKey: string }) => {
    if (!item) {
      return false;
    }
    // The login identifier rules decide a login's username and email
    const identifier = loginIdentifierField(item.ItemType, field.FieldKey, loginIdentifiers);
    if (identifier) {
      return identifier.shown;
    }
    if (manuallyAddedFields.has(field.FieldKey)) {
      return true;
    }
    if (initiallyVisibleFields.has(field.FieldKey)) {
      return true;
    }
    if (field.FieldKey === FieldKey.NotesContent && notesShownByDefault) {
      return true;
    }
    const systemField = applicableSystemFields.find(f => f.FieldKey === field.FieldKey);
    if (!systemField) {
      return true; // Custom fields are always shown
    }
    return isFieldShownByDefault(systemField, item.ItemType);
  }, [item, applicableSystemFields, manuallyAddedFields, initiallyVisibleFields, notesShownByDefault, loginIdentifiers]);

  /**
   * Primary fields (like URL) that should be shown in the name block.
   */
  const primaryFields = useMemo(() => {
    return applicableSystemFields.filter(field => field.Category === FieldCategories.Primary);
  }, [applicableSystemFields]);

  /**
   * The field sections of the current item type.
   */
  const itemSections = useMemo(() => item ? getItemTypeSections(item.ItemType) : [], [item]);

  /**
   * Check if alias fields are shown by default for the current item type.
   */
  const aliasFieldsShownByDefault = useMemo(() => {
    if (!item) {
      return false;
    }
    const aliasField = applicableSystemFields.find(f => f.FieldKey === 'alias.first_name');
    return aliasField ? isFieldShownByDefault(aliasField, item.ItemType) : false;
  }, [item, applicableSystemFields]);

  const supportsTotp = item ? itemTypeSupportsTotp(item.ItemType) : false;

  /**
   * Handle field value change.
   */
  const handleFieldChange = useCallback((fieldKey: string, value: string | string[]) => {
    setFieldValues(prev => ({
      ...prev,
      [fieldKey]: value
    }));
    setHasUnsavedChanges(true);
  }, []);

  /**
   * Generate a random identity.
   */
  const generateRandomIdentity = useCallback(async (): Promise<Identity> => {
    const identityLanguage = await dbContext.sqliteClient!.settings.getEffectiveIdentityLanguage();
    const genderPreference = await dbContext.sqliteClient!.settings.getDefaultIdentityGender();
    const ageRange = await dbContext.sqliteClient!.settings.getDefaultIdentityAgeRange();

    return RustCore.generateIdentity({
      language: identityLanguage,
      gender: genderPreference,
      ageRange
    });
  }, [dbContext.sqliteClient]);

  /**
   * Generate a random alias and password.
   */
  const generateRandomAlias = useCallback(async (): Promise<void> => {
    const passwordSettings = await dbContext.sqliteClient!.settings.getPasswordSettings();
    const identity = await generateRandomIdentity();
    const password = await RustCore.generatePassword(passwordSettings);
    const defaultEmailDomain = await dbContext.sqliteClient!.getDefaultEmailDomain();
    const email = defaultEmailDomain ? `${identity.emailPrefix}@${defaultEmailDomain}` : identity.emailPrefix;

    // Check current values
    const currentUsername = (fieldValues['login.username'] as string) ?? '';
    const currentPassword = (fieldValues['login.password'] as string) ?? '';
    const currentEmail = (fieldValues['login.email'] as string) ?? '';

    const newValues: Record<string, string | string[]> = { ...fieldValues };

    // Only overwrite email if it's empty or matches the last generated value
    if (!currentEmail || currentEmail === lastGeneratedValues.email) {
      newValues['login.email'] = email;
    }

    // Always update alias identity fields
    newValues['alias.first_name'] = identity.firstName;
    newValues['alias.last_name'] = identity.lastName;
    newValues['alias.gender'] = identity.gender;
    newValues['alias.birthdate'] = identity.birthDate;

    // Only overwrite username if it's empty or matches the last generated value
    if (!currentUsername || currentUsername === lastGeneratedValues.username) {
      newValues['login.username'] = identity.nickName;
    }

    // Only overwrite password if it's empty or matches the last generated value
    if (!currentPassword || currentPassword === lastGeneratedValues.password) {
      newValues['login.password'] = password;
      setIsPasswordVisible(true);
    }

    setFieldValues(newValues);
    setHasUnsavedChanges(true);

    // Update tracking with new generated values
    setLastGeneratedValues({
      username: identity.nickName,
      password: password,
      email: email
    });
  }, [fieldValues, generateRandomIdentity, dbContext.sqliteClient, lastGeneratedValues]);

  /**
   * Generate a random username.
   */
  const generateRandomUsername = useCallback(async (): Promise<void> => {
    try {
      const firstName = (fieldValues['alias.first_name'] as string) ?? '';
      const lastName = (fieldValues['alias.last_name'] as string) ?? '';
      const birthDate = (fieldValues['alias.birthdate'] as string) ?? '';

      let username: string;

      if (!firstName && !lastName && !birthDate) {
        const randomIdentity = await generateRandomIdentity();
        username = randomIdentity.nickName;
      } else {
        username = await RustCore.generateIdentityUsername({ firstName, lastName, birthDate });
      }

      handleFieldChange('login.username', username);
      setLastGeneratedValues(prev => ({ ...prev, username }));
    } catch (error) {
      console.error('Error generating random username:', error);
    }
  }, [fieldValues, generateRandomIdentity, handleFieldChange]);

  /**
   * Generate an identity-based email alias (for Alias type email field).
   * Uses the current alias field values (first name, last name, birthdate) to derive the email prefix,
   * so the email stays consistent with the filled-in persona fields.
   */
  const handleGenerateAliasEmail = useCallback(async (domain?: string) => {
    const firstName = (fieldValues['alias.first_name'] as string) || '';
    const lastName = (fieldValues['alias.last_name'] as string) || '';

    let prefix: string;

    if (!firstName.trim() && !lastName.trim()) {
      // No alias identity fields filled in, fall back to random prefix.
      prefix = await RustCore.generateRandomEmailPrefix();
    } else {
      const birthDate = (fieldValues['alias.birthdate'] as string) || '';
      prefix = await RustCore.generateIdentityEmailPrefix({ firstName, lastName, birthDate });
    }

    const emailDomain = domain || await dbContext.sqliteClient!.getDefaultEmailDomain();
    const email = emailDomain ? `${prefix}@${emailDomain}` : prefix;

    handleFieldChange('login.email', email);
  }, [fieldValues, dbContext.sqliteClient, handleFieldChange]);

  /**
   * Generate a random-string email alias (for Login type email field).
   * Uses random characters instead of identity-based prefixes since Login type
   * has no persona fields to base the email on.
   */
  const handleGenerateRandomEmail = useCallback(async (domain?: string) => {
    const prefix = await RustCore.generateRandomEmailPrefix();

    const emailDomain = domain || await dbContext.sqliteClient!.getDefaultEmailDomain();
    const email = emailDomain ? `${prefix}@${emailDomain}` : prefix;

    handleFieldChange('login.email', email);
  }, [dbContext.sqliteClient, handleFieldChange]);

  /**
   * Update the logo preview in the editor when the resolved icon bytes change.
   */
  const handleLogoBytesChange = useCallback((data?: Uint8Array): void => {
    pendingLogoBytesRef.current = data;
    const logoDataUri = data ? logoToDataUri(data) : undefined;
    setItem(prev => (!prev || prev.LogoDataUri === logoDataUri) ? prev : { ...prev, LogoDataUri: logoDataUri });
  }, []);

  /*
   * The item's icon: a pick from the built-in catalog, or the website's own favicon extracted from the URL.
   */
  const { logoSelection, isFetchingLogo, resolvedFaviconSource, websiteSource, selectLogo, fetchLogoFromWebsite } = useItemLogo({
    url: fieldValues['login.url'],
    currentLogoKind: item?.LogoInfo?.Kind,
    isReady: item !== null,
    isExistingItem: isEditMode,
    onLogoBytesChange: handleLogoBytesChange
  });

  /**
   * Prevent accidental dismissal when there are unsaved changes.
   * Shows custom dialog on Android, stores pending action for later execution.
   */
  usePreventRemove(hasUnsavedChanges, ({ repeat }): void => {
    // Keep the blocked navigation so the discard confirm dialog can repeat it
    setPendingNavigationRepeat(() => repeat);
    setShowDiscardConfirm(true);
  });

  /**
   * Load an existing item from the database in edit mode.
   * Note: passwordSettings should already be loaded before this is called.
   */
  const loadExistingItem = useCallback(async (): Promise<void> => {
    try {
      const existingItem = editRef ? await dbContext.sqliteClient!.items.getById(editRef) : null;
      if (existingItem && isUnknownItemType(existingItem.ItemType)) {
        router.back();
        return;
      }
      if (existingItem) {
        setItem(existingItem);
        storedItemRef.current = existingItem;

        // Initialize field values from existing fields
        const initialValues: Record<string, string | string[]> = {};
        const fieldsWithValues = new Set<string>();

        existingItem.Fields.forEach((field) => {
          initialValues[field.FieldKey] = field.Value;
          fieldsWithValues.add(field.FieldKey);
        });

        // Custom fields in display order.
        const existingCustomFields: CustomFieldDefinition[] = prepareItemForDisplay(existingItem, t).Fields
          .filter(field => field.IsCustomField)
          .sort((a, b) => (a.DisplayOrder ?? 0) - (b.DisplayOrder ?? 0))
          .map(field => ({ tempId: field.FieldKey, label: field.Label, fieldType: field.FieldType, isHidden: field.IsHidden }));

        setFieldValues(initialValues);
        setCustomFields(existingCustomFields);
        setInitiallyVisibleFields(fieldsWithValues);
        setLoginIdentifiers(initialLoginIdentifiers((initialValues[FieldKey.LoginUsername] as string) ?? '', (initialValues[FieldKey.LoginEmail] as string) ?? ''));

        // Load attachments for this item
        const itemAttachments = await dbContext.sqliteClient!.items.getAttachmentsForItem(existingItem);
        // A saved attachment is only ever kept or removed on save, so its bytes are not needed here.
        setAttachments(itemAttachments.map(({ Blob: _blob, ...attachment }) => attachment));
        setOriginalAttachmentIds(itemAttachments.map(a => a.Id));
        if (itemAttachments.length > 0) {
          setShowAttachments(true);
        }
        setNotesShownByDefault(isNotesFieldShownByDefault(existingItem.ItemType, existingCustomFields.length > 0, itemAttachments.length > 0));

        // Load TOTP codes for this item
        const itemTotpCodes = await dbContext.sqliteClient!.items.getTotpCodesForItem(existingItem);
        setTotpCodes(itemTotpCodes);
        setOriginalTotpCodeIds(itemTotpCodes.map(tc => tc.Id));
        if (itemTotpCodes.length > 0) {
          setShow2FA(true);
        }

        // Load passkeys for this item
        const itemPasskeys = await dbContext.sqliteClient!.passkeys.getByItemId(existingItem);
        setPasskeys(itemPasskeys);
      }
    } catch (err) {
      console.error('Error loading item:', err);
      toast.error(t('common.error'), { description: t('common.errors.unknownErrorTryAgain') });
    }
  }, [editRef, dbContext.sqliteClient, router, t]);

  /**
   * On mount, load an existing item if we're in edit mode, or initialize new item.
   */
  useEffect(() => {
    /**
     * Initialize the component.
     * Offline mode is fully supported - items can be added/edited locally
     * and will sync when back online.
     */
    const initializeComponent = async (): Promise<void> => {
      // Load folders for folder selection
      try {
        const loadedFolders = await dbContext.sqliteClient!.folders.getAll();
        setFolders(loadedFolders);
        setPersonalManifestId(await dbContext.sqliteClient!.getPersonalManifestId());
      } catch (err) {
        console.error('Error loading folders:', err);
      }

      // Load the email domains before the item, so the email field starts in the right mode.
      try {
        setEmailDomains(await dbContext.getVaultMetadata() ?? EMPTY_EMAIL_DOMAINS);
      } catch (err) {
        console.error('Error loading email domains:', err);
      }

      // The emails of the two most used identities, which an empty login email field offers to fill in.
      try {
        setIdentityEmails(await dbContext.sqliteClient!.items.getMostUsedIdentityEmails(2));
      } catch (err) {
        console.error('Error loading identity emails:', err);
      }

      if (isEditMode) {
        // Load password settings BEFORE loading item so it's available when components render
        try {
          const settings = await dbContext.sqliteClient!.settings.getPasswordSettings();
          setPasswordSettings(settings);
        } catch (err) {
          console.error('Error loading password settings:', err);
        }
        loadExistingItem();
      } else {
        // Create mode
        try {
          const settings = await dbContext.sqliteClient!.settings.getPasswordSettings();
          setPasswordSettings(settings);
        } catch (err) {
          console.error('Error loading password settings:', err);
        }
        let serviceName = '';
        let decodedItemUrl = '';

        // Handle itemUrl param (URL passed from search or deep link).
        if (itemUrl) {
          decodedItemUrl = sanitizeServiceUrl(decodeURIComponent(itemUrl));
          serviceName = extractServiceNameFromUrl(decodedItemUrl);
        }

        // Handle itemName param (non-URL search query)
        if (itemName) {
          serviceName = decodeURIComponent(itemName);
        }

        // Determine effective type from URL param or default
        const effectiveType: ItemType = isItemType(itemTypeParam) ? itemTypeParam : DEFAULT_ITEM_TYPE;

        const startsInFolder = Boolean(folderIdParam && folderManifestIdParam);
        const newItem: Item = {
          Id: crypto.randomUUID(),
          ManifestId: manifestForItemIn(startsInFolder ? { ManifestId: folderManifestIdParam! } : null, await dbContext.sqliteClient!.getPersonalManifestId()),
          Name: serviceName,
          ItemType: effectiveType,
          FolderId: startsInFolder ? folderIdParam! : null,
          Fields: [],
          CreatedAt: new Date().toISOString(),
          UpdatedAt: new Date().toISOString()
        };

        setItem(newItem);
        setNotesShownByDefault(isNotesFieldShownByDefault(effectiveType, false, false));

        // Set URL in field values if provided and the type has a URL field
        if (decodedItemUrl && itemTypeHasWebsiteUrl(effectiveType)) {
          setFieldValues(prev => ({
            ...prev,
            'login.url': decodedItemUrl
          }));
        }

        // Focus the item name field after a short delay
        setTimeout(() => {
          itemNameRef.current?.focus();
        }, 100);
      }
    };

    initializeComponent();
  }, [isEditMode, itemUrl, itemName, itemTypeParam, folderIdParam, folderManifestIdParam, loadExistingItem, router, t, dbContext.sqliteClient, dbContext.getVaultMetadata]);

  /**
   * Auto-generate alias when alias fields are shown by default in create mode, or after an existing item was switched to the alias type.
   */
  useEffect(() => {
    if ((!isEditMode || aliasRequestedByTypeChangeRef.current) && aliasFieldsShownByDefault && item && dbContext?.sqliteClient && !aliasGeneratedRef.current) {
      aliasRequestedByTypeChangeRef.current = false;
      aliasGeneratedRef.current = true;
      void generateRandomAlias();
    }
  }, [isEditMode, aliasFieldsShownByDefault, item, dbContext?.sqliteClient, generateRandomAlias]);

  /**
   * Handle item type change. Fields the new type does not have are stashed, so switching back restores them.
   */
  const handleTypeChange = useCallback((newType: ItemType) => {
    if (!item) {
      return;
    }

    const oldType = item.ItemType;
    let nextValues = fieldValues;

    if (oldType !== newType) {
      const switched = switchItemTypeFieldValues(fieldValues, typeSwitchStashRef.current, newType);
      nextValues = switched.values;
      typeSwitchStashRef.current = switched.stash;
      setFieldValues(switched.values);

      /**
       * Whether a field key applies to the new type.
       */
      const applies = (fieldKey: string): boolean => {
        const systemField = getSystemField(fieldKey);
        return !systemField || fieldAppliesToType(systemField, newType);
      };
      setManuallyAddedFields(prev => new Set([...[...prev].filter(applies), ...switched.restored]));
      setInitiallyVisibleFields(prev => new Set([...prev].filter(applies)));
      setNotesShownByDefault(isNotesFieldShownByDefault(newType, customFields.length > 0, attachments.some(a => !a.IsDeleted)));
      setLoginIdentifiers(initialLoginIdentifiers((nextValues[FieldKey.LoginUsername] as string) ?? '', (nextValues[FieldKey.LoginEmail] as string) ?? ''));
    }

    // Reset alias generated flag, so empty alias fields will be filled (again) if they are shown by the new type
    const aliasFieldsEmpty = ['alias.first_name', 'alias.last_name', 'alias.gender', 'alias.birthdate'].every(key => !((nextValues[key] as string) ?? '').trim());
    aliasGeneratedRef.current = !aliasFieldsEmpty;
    aliasRequestedByTypeChangeRef.current = isEditMode && oldType !== newType && newType === ItemTypes.Alias && aliasFieldsEmpty;

    setItem({
      ...item,
      ItemType: newType,
      Fields: []
    });

    HapticsUtility.impact();
  }, [item, isEditMode, fieldValues, customFields.length, attachments]);

  /**
   * Handle adding an optional system field.
   */
  const handleAddOptionalField = useCallback((fieldKey: string): void => {
    if (item && isLoginIdentifierField(item.ItemType, fieldKey)) {
      setLoginIdentifiers(prev => ({ ...prev, both: true }));
    } else {
      setManuallyAddedFields(prev => new Set(prev).add(fieldKey));
    }
    setHasUnsavedChanges(true);
  }, [item]);

  /**
   * Show the login field the switcher picked, with the value that showed; Alias generates an address.
   */
  const handleSelectIdentifierMode = useCallback((mode: LoginIdentifierMode): void => {
    setLoginIdentifiers(prev => ({ ...prev, primary: identifierOfMode(mode), both: false }));
    setFieldValues(prev => {
      const username = (prev[FieldKey.LoginUsername] as string) ?? '';
      const values = switchedLoginIdentifierValues(loginIdentifiers, mode, username, (prev[FieldKey.LoginEmail] as string) ?? '');
      return { ...prev, [FieldKey.LoginUsername]: values.username, [FieldKey.LoginEmail]: values.email };
    });
    setHasUnsavedChanges(true);
    if (mode === 'alias') {
      void handleGenerateRandomEmail();
    }
  }, [handleGenerateRandomEmail, loginIdentifiers]);

  /**
   * Handle removing an optional field.
   */
  const handleRemoveOptionalField = useCallback((fieldKey: string): void => {
    setManuallyAddedFields(prev => {
      const newSet = new Set(prev);
      newSet.delete(fieldKey);
      return newSet;
    });
    setInitiallyVisibleFields(prev => {
      const newSet = new Set(prev);
      newSet.delete(fieldKey);
      return newSet;
    });
    setFieldValues(prev => {
      const newValues = { ...prev };
      delete newValues[fieldKey];
      return newValues;
    });
    if (fieldKey === FieldKey.NotesContent) {
      setNotesShownByDefault(false);
    }
    // A removed username or email leaves the other one
    if (item && isLoginIdentifierField(item.ItemType, fieldKey)) {
      setLoginIdentifiers(prev => ({ ...prev, both: false }));
    }
    setHasUnsavedChanges(true);
  }, [item]);

  /**
   * Add a custom field at the end of the given section.
   */
  const handleAddCustomFieldToSection = useCallback((sectionId: string, label: string, fieldType: FieldType) => {
    const newField: CustomFieldDefinition = { tempId: crypto.randomUUID(), label, fieldType, isHidden: isMaskedFieldType(fieldType) };
    setCustomFields(prev => {
      const sectionIndex = prev.findIndex(f => f.tempId === sectionId);
      return sectionIndex === -1 ? prev : insertIntoSection(prev, sectionIndex, newField, isSectionDefinition);
    });
    setHasUnsavedChanges(true);
  }, []);

  /**
   * Add a custom field section named `name` at the end.
   */
  const addSection = useCallback((name: string) => {
    setCustomFields(prev => [...prev, { tempId: crypto.randomUUID(), label: name, fieldType: FieldTypes.Section, isHidden: false }]);
    setHasUnsavedChanges(true);
  }, []);

  /**
   * Add a custom field section (from the "Add Field" menu): the first is named "Custom Fields", a further one is added once
   * the user names it.
   */
  const handleAddCustomFields = useCallback(() => {
    if (customFields.length > 0) {
      setIsAddingSection(true);
    } else {
      addSection(t('common.customFields'));
    }
  }, [t, customFields.length, addSection]);

  /**
   * Delete custom field handler.
   */
  const handleDeleteCustomField = useCallback((tempId: string) => {
    setCustomFields(prev => prev.filter(f => f.tempId !== tempId));
    setFieldValues(prev => {
      const newValues = { ...prev };
      delete newValues[tempId];
      return newValues;
    });
    setHasUnsavedChanges(true);
  }, []);

  /**
   * Update custom field handler. Both the label and the field type can be changed.
   */
  const handleUpdateCustomField = useCallback((tempId: string, label: string, fieldType: FieldType) => {
    setCustomFields(prev => prev.map(f =>
      f.tempId === tempId ? { ...f, label, fieldType, isHidden: isMaskedFieldType(fieldType) } : f
    ));
    setHasUnsavedChanges(true);
  }, []);

  /**
   * Handle custom fields reorder (drag-and-drop).
   */
  const handleCustomFieldsReorder = useCallback((reorderedFields: CustomFieldDefinition[]) => {
    setCustomFields(reorderedFields);
    setHasUnsavedChanges(true);
  }, []);

  /**
   * Show the 2FA section and auto-open add modal if no codes exist.
   */
  const handle2FAAdd = useCallback((): void => {
    setShow2FA(true);
    // Auto-open the add modal if there are no TOTP codes yet
    if (totpCodes.filter(tc => !tc.IsDeleted).length === 0) {
      // Defer to next tick to ensure the section is rendered first
      setTimeout(() => {
        totpShowAddFormRef.current?.();
      }, 100);
    }
  }, [totpCodes]);

  /**
   * Keep the bytes of a newly picked attachment until save.
   */
  const handleAttachmentRead = useCallback((attachmentId: string, bytes: Uint8Array): void => {
    attachmentBlobsRef.current.set(attachmentId, bytes);
  }, []);

  /**
   * Show the attachments section.
   */
  const handleAttachmentsAdd = useCallback((): void => {
    setShowAttachments(true);
  }, []);

  /**
   * Optional sections for AddFieldMenu.
   */
  const optionalSections = useMemo((): OptionalSection[] => {
    const sections: OptionalSection[] = [];
    if (supportsTotp) {
      // eslint-disable-next-line react-hooks/refs -- handle2FAAdd accesses totpShowAddFormRef only inside a setTimeout callback (event handler context), not during render
      sections.push({
        key: '2fa',
        isVisible: show2FA,
        onAdd: handle2FAAdd,
      });
    }
    sections.push({
      key: 'attachments',
      isVisible: showAttachments,
      onAdd: handleAttachmentsAdd,
    });
    sections.push({
      key: 'customFields',
      isVisible: false,
      onAdd: handleAddCustomFields,
    });
    return sections;
  }, [supportsTotp, show2FA, showAttachments, handle2FAAdd, handleAttachmentsAdd, handleAddCustomFields]);

  /**
   * Save the item.
   * Non-blocking for local saves. Only shows loading indicator when fetching favicon.
   */
  const saveItem = useCallback(async (): Promise<void> => {
    if (isSaveDisabled || !item) {
      return;
    }

    Keyboard.dismiss();
    const formFields = [
      ...applicableSystemFields.map(field => ({ key: field.FieldKey, fieldType: field.FieldType, value: fieldValues[field.FieldKey] })),
      ...customFields.filter(field => !isSectionDefinition(field)).map(field => ({ key: field.tempId, fieldType: field.fieldType, value: fieldValues[field.tempId] })),
    ];
    const errors = validateItemForm(item.Name, formFields, displayFormat.dateFormat, t);
    setFieldErrors(errors);
    const firstError = Object.values(errors)[0];
    if (firstError) {
      toast.error(firstError.message);
      if (itemNameErrorMessage(errors, item.Name)) {
        itemNameRef.current?.focus();
      }
      return;
    }

    setIsSaveDisabled(true);

    // Build the fields array from fieldValues
    const fields: ItemField[] = [];

    applicableSystemFields.forEach(systemField => {
      const value = normalizeFieldValue(systemField.FieldKey, systemField.FieldType, fieldValues[systemField.FieldKey], displayFormat.dateFormat);

      // Only include fields with non-empty values
      if (value && (Array.isArray(value) ? value.length > 0 : value.toString().trim() !== '')) {
        fields.push({
          FieldKey: systemField.FieldKey,
          Label: systemField.FieldKey,
          FieldType: systemField.FieldType,
          Value: value,
          IsHidden: systemField.IsHidden,
          DisplayOrder: systemField.DefaultDisplayOrder,
          IsCustomField: false,
          EnableHistory: systemField.EnableHistory
        });
      }
    });

    // Add custom fields in list order.
    customFields.forEach((customField, index) => {
      const value = isSectionDefinition(customField)
        ? fieldValues[customField.tempId] ?? ''
        : normalizeFieldValue(customField.tempId, customField.fieldType, fieldValues[customField.tempId] || '', displayFormat.dateFormat);

      fields.push({
        FieldKey: customField.tempId,
        Label: customField.label,
        FieldType: customField.fieldType,
        Value: value,
        IsHidden: customField.isHidden,
        DisplayOrder: index,
        IsCustomField: true,
        EnableHistory: false
      });
    });

    // Build the item to save
    let itemToSave: Item = {
      ...item,
      Id: editRef ? editRef.Id : crypto.randomUUID(),
      Name: item.Name,
      Fields: fields,
      UpdatedAt: new Date().toISOString()
    };

    // Save the logo to the item.
    if (usesWebsiteLogo(logoSelection) && dbContext.sqliteClient) {
      const faviconTarget = await FaviconService.resolveTarget(fieldValues['login.url']);
      if (faviconTarget && resolvedFaviconSource === faviconTarget.source) {
        itemToSave.Logo = pendingLogoBytesRef.current;
      } else if (faviconTarget && !(await dbContext.sqliteClient.logos.hasFaviconForSource(faviconTarget.source))) {
        // Only show the loading indicator when fetching the favicon.
        setIsSaving(true);
        setSaveStatus(t('vault.savingChangesToVault'));
        const result = await FaviconService.fetchFavicon(faviconTarget, dbContext.sqliteClient.logos, webApi, { ignoreStored: true });
        itemToSave.Logo = result.success ? result.imageData : undefined;
      }
    }

    // Only newly picked attachments are inserted, so only they need their bytes back.
    const attachmentsToSave = attachments.map(attachment => ({ ...attachment, Blob: attachmentBlobsRef.current.get(attachment.Id) ?? null }));

    /*
     * Execute mutation - local save + background sync (non-blocking).
     * Navigate immediately after local save; sync happens in background via ServerSyncIndicator.
     */
    try {
      let savedRef: ItemRef | null = null;
      await executeVaultMutation(async () => {
        if (editRef) {
          // Passkeys are deleted first, while they still sit in the manifest the item is in now.
          for (const passkeyId of passkeyIdsMarkedForDeletion) {
            await dbContext.sqliteClient!.passkeys.deleteById(passkeyId, editRef.ManifestId);
          }

          savedRef = await dbContext.sqliteClient!.items.update(editRef, itemToSave, originalAttachmentIds, attachmentsToSave, originalTotpCodeIds, totpCodes, logoSelection) ?? editRef;
        } else {
          savedRef = await dbContext.sqliteClient!.items.create(itemToSave, attachmentsToSave, totpCodes, logoSelection);
        }
      });
      const currentRef = savedRef as ItemRef | null;

      // Emit event to notify list and detail views to refresh
      emitter.emit('itemChanged', { previous: editRef ?? currentRef, current: currentRef ?? undefined } as ItemChangedEvent);
      setHasUnsavedChanges(false);
      setIsSaving(false);
      setIsSaveDisabled(false);

      // Haptic feedback for successful save
      HapticsUtility.notification(Haptics.NotificationFeedbackType.Success);

      // Navigate immediately - sync continues in background
      if (itemUrl && !isEditMode) {
        router.replace('/items/autofill-item-created');
      } else {
        router.dismiss();

        setTimeout(() => {
          if (isEditMode) {
            toast.success(t('items.toasts.itemUpdated'));
          } else {
            toast.success(t('items.toasts.itemCreated'));
            if (currentRef) {
              router.push(itemRoute(currentRef));
            }
          }
        }, 100);
      }
    } catch (error) {
      toast.error(t('common.error'), { description: error instanceof Error ? error.message : t('common.errors.unknownError') });
      console.error('Error saving item:', error);
      setIsSaving(false);
      setIsSaveDisabled(false);
    }
  }, [isEditMode, editRef, itemUrl, router, executeVaultMutation, dbContext.sqliteClient, webApi, isSaveDisabled, item, fieldValues, applicableSystemFields, displayFormat, customFields, t, originalAttachmentIds, attachments, originalTotpCodeIds, totpCodes, passkeyIdsMarkedForDeletion, logoSelection, resolvedFaviconSource]);

  /**
   * Save the item, asking first when its new folder changes who can see it.
   */
  const confirmMoveAndSave = useCallback(async (): Promise<void> => {
    const client = dbContext.sqliteClient;
    if (editRef && item && client) {
      const move = describeBulkMove([editRef], item.FolderId ? { Id: item.FolderId, ManifestId: item.ManifestId } : null, personalManifestId);
      if (move.crossing.length > 0) {
        const email = String(fieldValues[FieldKey.LoginEmail] ?? '').trim().toLowerCase();
        const emails = (await client.items.getLoginEmails(move.crossing)).filter(leaving => leaving.address === email);
        setPendingMove(pendingItemMove(move, emails, (await client.getVaultMetadata().catch(() => null))?.privateEmailDomains ?? []));
        return;
      }
    }
    await saveItem();
  }, [dbContext.sqliteClient, editRef, fieldValues, item, personalManifestId, saveItem]);

  /**
   * Move the item's alias along, then save the item in its new folder.
   */
  const saveMovedItem = async (move: PendingItemMove): Promise<void> => {
    const aliasError = await moveAliases(EngineOperations.transferEmailClaim, move, t);
    if (aliasError) {
      toast.error(aliasError);
      return;
    }
    await saveItem();
  };

  /**
   * Submit the form: asks first when the changed item type removes stored fields.
   */
  const onSubmit = useCallback((): void => {
    const removed = item ? getRemovedByTypeChange(storedItemRef.current, item.ItemType) : [];
    if (removed.length > 0) {
      setRemovedOnSave(removed);
      return;
    }
    void confirmMoveAndSave();
  }, [item, confirmMoveAndSave]);

  /**
   * Handle the delete button press.
   */
  const handleDelete = (): void => {
    if (!editRef) {
      return;
    }

    Keyboard.dismiss();
    setShowDeleteConfirm(true);
  };

  /**
   * Confirm and execute item deletion.
   */
  const confirmDelete = useCallback(async (): Promise<void> => {
    if (!editRef) {
      return;
    }

    await executeVaultMutation(async () => {
      await dbContext.sqliteClient!.items.trash(editRef);
    });

    emitter.emit('itemChanged', { previous: editRef } as ItemChangedEvent);

    // Haptic feedback for delete action (warning type for destructive action)
    HapticsUtility.notification(Haptics.NotificationFeedbackType.Warning);

    setTimeout(() => {
      toast.success(t('items.toasts.itemDeleted'));
    }, 200);

    setShowDeleteConfirm(false);
    router.back();
    router.back();
  }, [editRef, executeVaultMutation, dbContext.sqliteClient, t, router]);

  /**
   * Handle cancel button press.
   */
  const handleCancel = useCallback((): void => {
    if (hasUnsavedChanges) {
      setShowDiscardConfirm(true);
    } else {
      router.back();
    }
  }, [hasUnsavedChanges, router]);

  /**
   * Confirm discard and navigate back.
   */
  const confirmDiscard = useCallback((): void => {
    setHasUnsavedChanges(false);
    setShowDiscardConfirm(false);

    // Repeat the navigation blocked by usePreventRemove, or go back from the cancel button
    if (pendingNavigationRepeat) {
      pendingNavigationRepeat();
      setPendingNavigationRepeat(null);
    } else {
      router.back();
    }
  }, [router, pendingNavigationRepeat]);

  /**
   * Get testID for a field based on its field key.
   */
  const getFieldTestId = useCallback((fieldKey: string): string | undefined => {
    const testIdMap: Record<string, string> = {
      'login.url': 'service-url-input',
      'login.email': 'login-email-input',
      'login.username': 'login-username-input',
      'login.password': 'login-password-input',
    };
    return testIdMap[fieldKey];
  }, []);

  /**
   * Render a field input based on field type.
   */
  const renderFieldInput = useCallback((
    fieldKey: string,
    label: string,
    fieldType: FieldType,
    isHidden: boolean,
    isMultiValue: boolean,
    onRemove?: () => void
  ): React.ReactNode => {
    const value = fieldValues[fieldKey] || '';
    const testID = getFieldTestId(fieldKey);

    // Handle multi-value fields (like URL)
    if (isMultiValue) {
      const values = Array.isArray(value) ? value : value ? [value] : [];
      return (
        <MultiValueField
          label={label}
          values={values}
          onValuesChange={(newValues) => handleFieldChange(fieldKey, newValues)}
          testID={testID}
          addLabel={t(fieldTypeLabelKey(fieldType))}
        />
      );
    }

    const stringValue = Array.isArray(value) ? value[0] || '' : value;

    if (getSystemField(fieldKey)?.Options) {
      return <SelectField fieldKey={fieldKey} label={label} value={stringValue} onChange={(val) => handleFieldChange(fieldKey, val)} testID={testID} />;
    }

    switch (fieldType) {
      case FieldTypes.Date:
        return <DateField label={label} value={stringValue} onChange={(val) => handleFieldChange(fieldKey, val)} error={fieldErrorMessage(fieldErrors, fieldKey, stringValue)} testID={testID} />;

      case FieldTypes.Checkbox:
        return <CheckboxField label={label} value={stringValue} onChange={(val) => handleFieldChange(fieldKey, val)} testID={testID} />;

      case FieldTypes.Password:
        return (
          <AdvancedPasswordField
            value={stringValue}
            onChangeText={(val) => handleFieldChange(fieldKey, val)}
            label={label}
            showPassword={isPasswordVisible}
            onShowPasswordChange={setIsPasswordVisible}
            isNewCredential={!isEditMode}
            onRemove={onRemove}
            testID={testID}
            initialSettings={passwordSettings}
          />
        );

      case FieldTypes.Hidden:
        return (
          <HiddenField
            value={formatCardValue(fieldKey, stringValue)}
            onChangeText={(val) => handleFieldChange(fieldKey, formatCardInput(fieldKey, val))}
            label={label}
            keyboardType={fieldKey === 'card.number' || fieldKey === 'card.pin' || fieldKey === 'card.cvv' ? 'numeric' : 'default'}
            onRemove={onRemove}
            defaultShowValue={cardValueStartsRevealed(fieldKey, stringValue)}
            error={fieldErrorMessage(fieldErrors, fieldKey, stringValue)}
            testID={testID}
          />
        );

      case FieldTypes.Email: {
        // Only the login email can be an address on an AliasVault domain; other email fields are plain values
        if (fieldKey !== FieldKey.LoginEmail) {
          return (
            <FormField
              value={stringValue}
              onChangeText={(val) => handleFieldChange(fieldKey, val)}
              label={label}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              onRemove={onRemove}
              testID={testID}
            />
          );
        }
        // Default to email mode (free text) for Login items, alias mode (domain chooser) for Alias items
        const defaultEmailMode = item?.ItemType === ItemTypes.Login;
        return (
          <View>
            <EmailDomainField
              key={emailFieldKey}
              value={stringValue}
              onChange={(val) => handleFieldChange(fieldKey, val)}
              domains={emailDomains}
              label={label}
              onRemove={onRemove}
              testID={testID}
              defaultEmailMode={defaultEmailMode}
              onGenerateAlias={aliasFieldsShownByDefault ? handleGenerateAliasEmail : handleGenerateRandomEmail}
              onSelectUsername={item && loginIdentifierField(item.ItemType, fieldKey, loginIdentifiers)?.switcher ? (): void => handleSelectIdentifierMode('username') : undefined}
            />
            {item?.ItemType === ItemTypes.Login && !stringValue.trim() && (
              <IdentityEmailSuggestions emails={identityEmails} onSelect={(email) => {
                handleFieldChange(fieldKey, email);
                setEmailFieldKey(key => key + 1);
              }} />
            )}
          </View>
        );
      }

      case FieldTypes.TextArea:
        return (
          <ResizableTextArea
            value={stringValue}
            onChangeText={(val) => handleFieldChange(fieldKey, val)}
            label={label}
            onRemove={onRemove}
            testID={testID}
          />
        );

      default:
        // Use username field with regenerate button for login.username
        if (fieldKey === 'login.username') {
          // The one identifier field of a login carries the "Username / Email / Alias" switcher as its label
          const showsSwitcher = !!item && !!loginIdentifierField(item.ItemType, fieldKey, loginIdentifiers)?.switcher;
          return (
            <View>
              {showsSwitcher && (
                <View style={styles.identifierSwitcher}>
                  <LoginIdentifierSwitcher active="username" onSelect={handleSelectIdentifierMode} />
                </View>
              )}
              <FormField
                value={stringValue}
                onChangeText={(val) => handleFieldChange(fieldKey, val)}
                label={showsSwitcher ? '' : label}
                buttons={[{
                  icon: "refresh",
                  onPress: generateRandomUsername
                }]}
                onRemove={onRemove}
                testID={testID}
              />
            </View>
          );
        }
        return (
          <FormField
            value={stringValue}
            onChangeText={(val) => handleFieldChange(fieldKey, val)}
            label={label}
            keyboardType={fieldType === FieldTypes.Phone ? 'phone-pad' : 'default'}
            onRemove={onRemove}
            testID={testID}
          />
        );
    }
  }, [fieldValues, fieldErrors, handleFieldChange, isPasswordVisible, isEditMode, aliasFieldsShownByDefault, generateRandomUsername, handleGenerateAliasEmail, handleGenerateRandomEmail, t, getFieldTestId, item?.ItemType, emailDomains, passwordSettings, emailFieldKey, identityEmails, item, loginIdentifiers, handleSelectIdentifierMode]);

  const styles = StyleSheet.create({
    container: {
      flex: 1,
    },
    contentContainer: {
      paddingBottom: 40,
      paddingTop: 16,
    },
    deleteButton: {
      alignItems: 'center',
      backgroundColor: colors.errorBackground,
      borderColor: colors.errorBorder,
      borderRadius: 8,
      borderWidth: 1,
      padding: 10,
    },
    deleteButtonText: {
      color: colors.errorText,
      fontWeight: '600',
    },
    headerRightButton: {
      paddingHorizontal: 8,
    },
    identifierSwitcher: {
      marginBottom: 4,
    },
    headerRightButtonDisabled: {
      opacity: 0.5,
    },
    passkeyContainer: {
      backgroundColor: colors.background,
      borderColor: colors.accentBorder,
      borderRadius: 8,
      borderWidth: 1,
      marginBottom: 8,
      marginTop: 8,
      padding: 12,
    },
    passkeyDeletedContainer: {
      backgroundColor: colors.errorBackground,
      borderColor: colors.errorBorder,
    },
    passkeyHeader: {
      alignItems: 'flex-start',
      flexDirection: 'row',
    },
    passkeyHeaderRight: {
      flex: 1,
    },
    passkeyHelpText: {
      color: colors.textMuted,
      fontSize: 11,
      marginTop: 4,
    },
    passkeyIcon: {
      marginRight: 8,
      marginTop: 2,
    },
    passkeyMetadata: {
      color: colors.text,
      fontSize: 12,
    },
    passkeyMetadataLabel: {
      color: colors.textMuted,
      fontSize: 12,
    },
    passkeyTitleRow: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 4,
    },
    passkeyTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '600',
    },
    passkeyTitleDeleted: {
      color: colors.errorText,
    },
    sectionHeader: {
      alignItems: 'center',
      flex: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    sectionTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: '600',
    },
    sectionTitleWithBadge: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
    },
    addFieldBadge: {
      alignItems: 'center',
      borderColor: colors.accentBorder,
      borderRadius: 12,
      borderStyle: 'dashed',
      borderWidth: 1,
      flexDirection: 'row',
      gap: 2,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    addFieldBadgeIconOnly: {
      borderRadius: 8,
      height: 28,
      justifyContent: 'center',
      paddingHorizontal: 0,
      paddingVertical: 0,
      width: 28,
    },
    addFieldBadgeText: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: '500',
      lineHeight: 16,
    },
  });

  // Header button on Android. On iOS the cancel and save buttons are native bar button items (the toolbars below), which the iPhone Duo bar rail picks up.
  useEffect(() => {
    if (Platform.OS === 'ios') {
      return;
    }
    navigation.setOptions({
      /**
       * Show the save button
       */
      headerRight: () => (
        <TouchableOpacity
          onPress={onSubmit}
          style={[styles.headerRightButton, isSaveDisabled && styles.headerRightButtonDisabled]}
          disabled={isSaveDisabled}
          testID="save-button"
          accessibilityLabel="save-button"
        >
          <MaterialIcons name="save" size={24} color={colors.primary} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, onSubmit, colors.primary, styles.headerRightButton, styles.headerRightButtonDisabled, isSaveDisabled]);

  // Check for passkeys (in edit mode)
  const hasPasskey = useMemo(() => {
    return item?.HasPasskey ?? false;
  }, [item]);

  if (!item) {
    return null;
  }

  return (
    <>
      <Stack.Screen options={{ title: isEditMode ? t('items.editItem') : t('items.addItem') }} />
      {Platform.OS === 'ios' && (
        <>
          <Stack.Toolbar placement="left">
            <Stack.Toolbar.Button onPress={handleCancel}>{t('common.cancel')}</Stack.Toolbar.Button>
          </Stack.Toolbar>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button icon="checkmark" onPress={onSubmit} disabled={isSaveDisabled} accessibilityLabel="save-button">{t('common.save')}</Stack.Toolbar.Button>
          </Stack.Toolbar>
        </>
      )}
      {isSaving && (
        <LoadingOverlay status={saveStatus} />
      )}

      <ThemedContainer style={styles.container} testID="add-edit-screen">
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 30 : 80}
        >
          <ScrollView
            contentContainerStyle={styles.contentContainer}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Item Type Selector */}
            <ItemTypeSelector
              selectedType={item.ItemType}
              onTypeChange={handleTypeChange}
              actions={hasAdvancedOptions(item) ? (
                <ItemAdvancedOptions isHiddenFromAutofill={item.IsHiddenFromAutofill ?? false} onHiddenFromAutofillChange={(hidden) => setItem(prev => prev ? { ...prev, IsHiddenFromAutofill: hidden } : prev)} />
              ) : undefined}
              notice={hasAdvancedOptions(item) && item.IsHiddenFromAutofill ? <AutofillHiddenLabel /> : undefined}
            />

            {/* Item Name and Primary Fields Section */}
            <FormSection>
              <ItemNameField
                ref={itemNameRef}
                value={item.Name ?? ''}
                onChangeText={(value) => {
                  setItem(prev => prev ? { ...prev, Name: value } : prev);
                  setHasUnsavedChanges(true);
                }}
                error={itemNameErrorMessage(fieldErrors, item.Name)}
                folders={folders}
                selectedFolder={item.FolderId ? { Id: item.FolderId, ManifestId: item.ManifestId } : null}
                onFolderChange={(folder) => {
                  setItem(prev => prev ? { ...prev, FolderId: folder?.Id ?? null, ManifestId: manifestForItemIn(folder, personalManifestId) } : prev);
                  setHasUnsavedChanges(true);
                }}
                logoSlot={
                  <ItemLogoPicker
                    item={withFormFieldValues(item, fieldValues)}
                    pendingSelection={logoSelection}
                    faviconSource={resolvedFaviconSource}
                    websiteSource={websiteSource}
                    isFetching={isFetchingLogo}
                    onSelect={(selection) => {
                      selectLogo(selection);
                      setHasUnsavedChanges(true);
                    }}
                    onFetchFromWebsite={() => {
                      void fetchLogoFromWebsite();
                      setHasUnsavedChanges(true);
                    }}
                  />
                }
              />
              {/* Primary fields (like URL) */}
              {primaryFields.map(field => (
                <View key={field.FieldKey}>
                  {renderFieldInput(
                    field.FieldKey,
                    t(getFieldLabelKey(field.FieldKey), { defaultValue: t('items.serviceUrl') }),
                    field.FieldType,
                    field.IsHidden,
                    field.IsMultiValue
                  )}
                </View>
              ))}
            </FormSection>

            {/* Passkey Section - only in edit mode for items with passkeys */}
            {isEditMode && hasPasskey && passkeys.length > 0 && (
              <FormSection title={t('passkeys.passkey')}>
                {passkeys.map((passkey) => {
                  const isMarkedForDeletion = passkeyIdsMarkedForDeletion.includes(passkey.Id);
                  return (
                    <View key={passkey.Id} style={[styles.passkeyContainer, isMarkedForDeletion && styles.passkeyDeletedContainer]}>
                      <View style={styles.passkeyHeader}>
                        <UiIcon name="user-key-lucide" size={20} color={isMarkedForDeletion ? colors.errorText : colors.primary} style={styles.passkeyIcon} />
                        <View style={styles.passkeyHeaderRight}>
                          <View style={styles.passkeyTitleRow}>
                            <ThemedText style={[styles.passkeyTitle, isMarkedForDeletion && styles.passkeyTitleDeleted]}>
                              {isMarkedForDeletion ? t('passkeys.passkeyMarkedForDeletion') : t('passkeys.passkey')}
                            </ThemedText>
                            {isMarkedForDeletion ? (
                              <RobustPressable
                                onPress={() => setPasskeyIdsMarkedForDeletion(ids => ids.filter(id => id !== passkey.Id))}
                                style={{ padding: 4 }}
                              >
                                <MaterialIcons
                                  name="undo"
                                  size={18}
                                  color={colors.textMuted}
                                />
                              </RobustPressable>
                            ) : (
                              <RobustPressable
                                onPress={() => setPasskeyIdsMarkedForDeletion(ids => [...ids, passkey.Id])}
                                style={{
                                  padding: 6,
                                  borderRadius: 4,
                                  backgroundColor: colors.destructive + '15'
                                }}
                              >
                                <MaterialIcons
                                  name="delete"
                                  size={18}
                                  color={colors.destructive}
                                />
                              </RobustPressable>
                            )}
                          </View>
                          {!isMarkedForDeletion && !!passkey.RpId.trim() && (
                            <ThemedText style={styles.passkeyMetadata}>
                              <ThemedText style={styles.passkeyMetadataLabel}>{t('passkeys.site')}: </ThemedText>
                              {passkey.RpId}
                            </ThemedText>
                          )}
                          <ThemedText style={[styles.passkeyHelpText, isMarkedForDeletion && { color: colors.errorText }]}>
                            {isMarkedForDeletion ? t('passkeys.passkeyWillBeDeleted') : t('passkeys.helpText')}
                          </ThemedText>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </FormSection>
            )}

            {/* Field sections of the item type */}
            {itemSections.map(({ category, titleKey, fields }) => {
              const visibleFields = fields.filter(field => shouldShowField(field));

              /*
               * Optional fields of this section that are not shown: highlighted ones get a "+ label" pill, the others are in the section's "+" menu.
               * A login's username and email follow the login identifier rules: the missing one is in the "+" menu.
               */
              const addableIdentifier = addableLoginIdentifier(item.ItemType, loginIdentifiers);
              const sectionOptionalFields = getSectionOptionalFields(item.ItemType, category);
              const addableFields = fields.filter(field => (isLoginIdentifierField(item.ItemType, field.FieldKey) ? field.FieldKey === addableIdentifier : sectionOptionalFields.includes(field)) && !shouldShowField(field));
              const highlightedFields = addableFields.filter(field => isFieldHighlighted(field, item.ItemType));
              const menuFields = addableFields.filter(field => !highlightedFields.includes(field));

              // Don't render category section if no visible fields and no add button
              if (visibleFields.length === 0 && addableFields.length === 0) {
                return null;
              }

              return (
                <FormSection
                  key={category}
                  title={
                    <View style={styles.sectionHeader}>
                      <View style={styles.sectionTitleWithBadge}>
                        <ThemedText style={styles.sectionTitle}>
                          {t(titleKey)}
                        </ThemedText>
                        {highlightedFields.map(field => (
                          <RobustPressable
                            key={field.FieldKey}
                            onPress={() => handleAddOptionalField(field.FieldKey)}
                            style={styles.addFieldBadge}
                            testID={`add-field-${field.FieldKey}`}
                          >
                            <MaterialIcons name="add" size={14} color={colors.textMuted} />
                            <ThemedText style={styles.addFieldBadgeText}>
                              {t(getFieldLabelKey(field.FieldKey), { defaultValue: field.FieldKey })}
                            </ThemedText>
                          </RobustPressable>
                        ))}
                      </View>
                      <View style={styles.sectionTitleWithBadge}>
                        {/* Section "+" menu with the optional fields that are not highlighted */}
                        {menuFields.length > 0 && (
                          <ContextMenu dropdownMenuMode actions={menuFields.map(field => ({ title: t(getFieldLabelKey(field.FieldKey), { defaultValue: field.FieldKey }) }))} onPress={(event) => handleAddOptionalField(menuFields[event.nativeEvent.index].FieldKey)}>
                            <View style={[styles.addFieldBadge, styles.addFieldBadgeIconOnly]} accessible accessibilityRole="button" accessibilityLabel={t('itemTypes.addField')} testID={`add-field-menu-${category}`}>
                              <MaterialIcons name="add" size={18} color={colors.textMuted} />
                            </View>
                          </ContextMenu>
                        )}
                        {/* Section action: Regenerate button for Alias category */}
                        {category === FieldCategories.Alias && aliasFieldsShownByDefault && (
                          <RobustPressable onPress={generateRandomAlias} style={{ padding: 4 }}>
                            <MaterialIcons name="refresh" size={20} color={colors.textMuted} />
                          </RobustPressable>
                        )}
                      </View>
                    </View>
                  }
                >
                  {visibleFields.map(field => {
                    const canRemoveField = loginIdentifierField(item.ItemType, field.FieldKey, loginIdentifiers)?.removable ?? (manuallyAddedFields.has(field.FieldKey) && !isFieldShownByDefault(field, item.ItemType));

                    return (
                      <View key={field.FieldKey}>
                        {renderFieldInput(
                          field.FieldKey,
                          t(getFieldLabelKey(field.FieldKey), { defaultValue: field.FieldKey }),
                          field.FieldType,
                          field.IsHidden,
                          field.IsMultiValue,
                          canRemoveField ? (): void => handleRemoveOptionalField(field.FieldKey) : undefined
                        )}
                      </View>
                    );
                  })}
                </FormSection>
              );
            })}

            {/* Notes Section */}
            {notesField && visibleFieldKeys.has('notes.content') && (
              <FormSection
                title={t('common.notes')}
                actions={
                  <RobustPressable
                    onPress={() => handleRemoveOptionalField('notes.content')}
                    style={{ padding: 4 }}
                  >
                    <MaterialIcons name="close" size={18} color={colors.textMuted} />
                  </RobustPressable>
                }
              >
                {renderFieldInput(
                  notesField.FieldKey,
                  '', // No label - FormSection title is sufficient
                  notesField.FieldType,
                  notesField.IsHidden,
                  notesField.IsMultiValue
                )}
              </FormSection>
            )}

            {/* Custom fields, a card per section */}
            <CustomFieldsList
              customFields={customFields}
              fieldValues={fieldValues}
              fieldErrors={fieldErrors}
              onFieldsReorder={handleCustomFieldsReorder}
              onFieldValueChange={(tempId, value) => handleFieldChange(tempId, value)}
              onFieldUpdate={handleUpdateCustomField}
              onFieldDelete={handleDeleteCustomField}
              onFieldAddToSection={handleAddCustomFieldToSection}
            />
            <CustomFieldModal isOpen={isAddingSection} initialValues={NEW_SECTION} isNew onClose={() => setIsAddingSection(false)} onSubmit={addSection} />

            {/* 2FA TOTP Section */}
            {show2FA && supportsTotp && (
              <FormSection
                title={t('common.twoFactorAuthentication')}
                actions={
                  <RobustPressable onPress={() => totpShowAddFormRef.current?.()} style={{ padding: 4 }}>
                    <MaterialIcons name="add" size={20} color={colors.primary} />
                  </RobustPressable>
                }
              >
                <TotpEditor
                  totpCodes={totpCodes}
                  onTotpCodesChange={setTotpCodes}
                  originalTotpCodeIds={originalTotpCodeIds}
                  showAddFormRef={totpShowAddFormRef}
                  itemDisplayName={item?.Name || undefined}
                  itemUsername={(fieldValues['login.username'] as string) || (fieldValues['login.email'] as string) || undefined}
                />
              </FormSection>
            )}

            {/* Attachments Section */}
            {showAttachments && (
              <FormSection title={t('common.attachments')}>
                <AttachmentUploader
                  attachments={attachments}
                  onAttachmentsChange={setAttachments}
                  onAttachmentRead={handleAttachmentRead}
                />
              </FormSection>
            )}

            {/* Add Field Menu */}
            <AddFieldMenu
              optionalSystemFields={optionalSystemFields}
              visibleFieldKeys={visibleFieldKeys}
              optionalSections={optionalSections}
              callbacks={{
                onAddSystemField: handleAddOptionalField
              }}
            />

            {/* Delete Button (edit mode only) */}
            {isEditMode && (
              <View style={{ marginTop: 24 }}>
                <RobustPressable
                  style={styles.deleteButton}
                  onPress={handleDelete}
                  testID="delete-item-button"
                >
                  <ThemedText style={styles.deleteButtonText}>{t('items.deleteItem')}</ThemedText>
                </RobustPressable>
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </ThemedContainer>

      <ConfirmDialog
        isVisible={showDeleteConfirm}
        title={t('items.deleteItem')}
        message={t('items.deleteConfirm')}
        buttons={[
          { text: t('common.cancel'), style: 'cancel', onPress: () => setShowDeleteConfirm(false) },
          { text: t('common.delete'), style: 'destructive', onPress: confirmDelete },
        ]}
        onClose={() => setShowDeleteConfirm(false)}
      />

      <ConfirmDialog
        isVisible={showDiscardConfirm}
        title={t('items.unsavedChanges.title')}
        message={t('items.unsavedChanges.message')}
        buttons={[
          { text: t('common.cancel'), style: 'cancel', onPress: () => setShowDiscardConfirm(false) },
          { text: t('items.unsavedChanges.discard'), style: 'destructive', onPress: confirmDiscard },
        ]}
        onClose={() => setShowDiscardConfirm(false)}
      />

      <ConfirmDialog
        isVisible={removedOnSave.length > 0}
        title={t('items.addEdit.typeChangeRemovesFieldsTitle')}
        message={t('items.addEdit.typeChangeRemovesFields', { fields: removedOnSave.map(key => t(key)).join(', ') })}
        buttons={[
          { text: t('common.cancel'), style: 'cancel', onPress: () => setRemovedOnSave([]) },
          { text: t('common.confirm'), style: 'destructive', onPress: () => { setRemovedOnSave([]); void confirmMoveAndSave(); } },
        ]}
        onClose={() => setRemovedOnSave([])}
      />

      <MoveItemsDialog move={pendingMove} folders={folders} onConfirm={() => pendingMove && void saveMovedItem(pendingMove)} onClose={() => setPendingMove(null)} />
    </>
  );
}
