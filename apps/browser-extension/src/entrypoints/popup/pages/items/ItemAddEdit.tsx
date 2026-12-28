import { scopedKey } from '@aliasvault/client/database/ItemRef';
import { manifestForItemIn } from '@aliasvault/client/database/ItemRef';
import { moveAliases, pendingItemMove, type PendingItemMove } from '@aliasvault/client/email/AliasMove';
import { describeBulkMove } from '@aliasvault/client/items/BulkItemActions';
import { insertIntoSection } from '@aliasvault/client/items/CustomFieldSections';
import { FaviconService } from '@aliasvault/client/items/FaviconService';
import { cardValueStartsRevealed, formatCardInput, formatCardValue } from '@aliasvault/client/items/fieldRules/CreditCardRules';
import { fieldErrorMessage, itemNameErrorMessage, normalizeFieldValue, validateItemForm, type FieldErrors } from '@aliasvault/client/items/fieldRules/FieldValidation';
import { getItemTypeSections } from '@aliasvault/client/items/FieldSections';
import { fieldTypeLabelKey } from '@aliasvault/client/items/FieldTypeLabel';
import { usesWebsiteLogo, withFormFieldValues } from '@aliasvault/client/items/ItemLogoView';
import { prepareItemForDisplay } from '@aliasvault/client/items/ItemPreparation';
import { getItemTypeInfo, isUnknownItemType } from '@aliasvault/client/items/ItemTypeRegistry';
import { getRemovedByTypeChange, switchItemTypeFieldValues, type FormFieldValue } from '@aliasvault/client/items/ItemTypeSwitch';
import { addableLoginIdentifier, DEFAULT_LOGIN_IDENTIFIERS, identifierOfMode, initialLoginIdentifiers, isLoginIdentifierField, loginIdentifierField, switchedLoginIdentifierValues, type LoginIdentifierMode, type LoginIdentifierState } from '@aliasvault/client/items/LoginIdentifierFields';
import { isNotesFieldShownByDefault } from '@aliasvault/client/items/NotesField';
import * as RustCore from '@aliasvault/client/rust/RustCore';
import { FieldCategories, FieldKey, FieldTypes, ItemTypes, isItemType, getFieldValue, getSystemFieldsForItemType, getMenuOptionalFields, getSectionOptionalFields, isFieldHighlighted, isFieldShownByDefault, getSystemField, fieldAppliesToType, itemTypeHasWebsiteUrl, itemTypeSupportsLoginAutofill, itemTypeSupportsTotp, getFieldLabelKey } from '@aliasvault/models/vault';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import ContextMenu, { MenuItem } from '@/entrypoints/popup/components/ContextMenu';
import Modal from '@/entrypoints/popup/components/Dialogs/Modal';
import AddFieldButton from '@/entrypoints/popup/components/Forms/AddFieldButton';
import AddFieldMenu, { type OptionalSection } from '@/entrypoints/popup/components/Forms/AddFieldMenu';
import CheckboxField from '@/entrypoints/popup/components/Forms/CheckboxField';
import CustomFieldModal from '@/entrypoints/popup/components/Forms/CustomFieldModal';
import DateField from '@/entrypoints/popup/components/Forms/DateField';
import DraggableCustomFieldsList, { isSectionDefinition, type CustomFieldDefinition } from '@/entrypoints/popup/components/Forms/DraggableCustomFieldsList';
import EmailDomainField, { detectEmailMode, EMPTY_EMAIL_DOMAINS, type EmailDomains } from '@/entrypoints/popup/components/Forms/EmailDomainField';
import { FormInput } from '@/entrypoints/popup/components/Forms/FormInput';
import FormSection from '@/entrypoints/popup/components/Forms/FormSection';
import HiddenField from '@/entrypoints/popup/components/Forms/HiddenField';
import IdentityEmailSuggestions from '@/entrypoints/popup/components/Forms/IdentityEmailSuggestions';
import LoginIdentifierSwitcher from '@/entrypoints/popup/components/Forms/LoginIdentifierSwitcher';
import MultiValueField from '@/entrypoints/popup/components/Forms/MultiValueField';
import PasswordField from '@/entrypoints/popup/components/Forms/PasswordField';
import SelectField from '@/entrypoints/popup/components/Forms/SelectField';
import UsernameField from '@/entrypoints/popup/components/Forms/UsernameField';
import HeaderButton from '@/entrypoints/popup/components/HeaderButton';
import { HeaderIconType } from '@/entrypoints/popup/components/Icons/HeaderIcons';
import Icon from '@/entrypoints/popup/components/Icons/Icon';
import AttachmentUploader from '@/entrypoints/popup/components/Items/Details/AttachmentUploader';
import PasskeyEditor from '@/entrypoints/popup/components/Items/Details/PasskeyEditor';
import TotpEditor, { type TotpEditorState } from '@/entrypoints/popup/components/Items/Details/TotpEditor';
import ItemAdvancedOptions, { hasAdvancedOptions } from '@/entrypoints/popup/components/Items/ItemAdvancedOptions';
import ItemLogoPicker from '@/entrypoints/popup/components/Items/ItemLogoPicker';
import ItemNameInput from '@/entrypoints/popup/components/Items/ItemNameInput';
import ItemTypeSelector from '@/entrypoints/popup/components/Items/ItemTypeSelector';
import MoveItemsDialog from '@/entrypoints/popup/components/Items/MoveItemsDialog';
import LoadingSpinner from '@/entrypoints/popup/components/LoadingSpinner';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useDisplayFormat } from '@/entrypoints/popup/context/DisplayFormatContext';
import { useHeaderButtons } from '@/entrypoints/popup/context/HeaderButtonsContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useWebApi } from '@/entrypoints/popup/context/WebApiContext';
import useAliasGenerator from '@/entrypoints/popup/hooks/useAliasGenerator';
import useFormPersistence from '@/entrypoints/popup/hooks/useFormPersistence';
import useItemLogo from '@/entrypoints/popup/hooks/useItemLogo';
import useServiceDetection from '@/entrypoints/popup/hooks/useServiceDetection';
import { useVaultMutate } from '@/entrypoints/popup/hooks/useVaultMutate';
import { isFromDedicatedWindow } from '@/entrypoints/popup/utils/routes';

import { logExpected, logFailure } from '@/utils/Diagnostics';
import { itemRoute } from '@/utils/ItemRoute';
import { LocalPreferencesService } from '@/utils/LocalPreferencesService';
import { sendMessage } from '@/utils/messaging/ExtensionMessaging';
import { NavigationStateService } from '@/utils/NavigationStateService';

import type { Folder } from '@aliasvault/client/database/repositories/FolderRepository';
import type { Item, ItemField, ItemType, FieldType, Attachment, TotpCode, PasswordSettings } from '@aliasvault/models/vault';

import { browser } from '#imports';

// Default item type for new items
const DEFAULT_ITEM_TYPE: ItemType = ItemTypes.Login;

// Default values for new custom field section
const NEW_SECTION = { label: '', fieldType: FieldTypes.Section };

/**
 * Whether a new item of the type takes its name from the website the user is on.
 */
const autoDetectsName = (type: string): boolean => getItemTypeInfo(type)?.autoDetectName ?? false;

/**
 * Persisted form data type used for JSON serialization.
 * This is the data portion stored via useFormPersistence hook.
 */
type PersistedFormData = {
  item: Item | null;
  fieldValues: Record<string, string | string[]>;
  typeSwitchStash?: Record<string, FormFieldValue>;
  customFields: CustomFieldDefinition[];
  totpEditorState?: TotpEditorState;
  show2FA: boolean;
  showAttachments: boolean;
  manuallyAddedFields: string[];
  loginIdentifiers?: LoginIdentifierState;
  isLoginEmailInEmailMode?: boolean;
  passwordSettings?: PasswordSettings;
};

/**
 * Whether a custom field of the given type should be masked in the UI.
 */
const isMaskedFieldType = (fieldType: FieldType): boolean =>
  fieldType === FieldTypes.Password || fieldType === FieldTypes.Hidden;

/**
 * Add or edit item page with dynamic field support.
 * Shows all applicable system fields for the item type, not just fields with values.
 */
const ItemAddEdit: React.FC = () => {
  const { t } = useTranslation();
  const displayFormat = useDisplayFormat();
  const { id, manifestId } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const dbContext = useDb();
  const isEditMode = id !== undefined && id.length > 0 && manifestId !== undefined && manifestId.length > 0;

  // Get item type, title, and folder from URL parameters (for create mode)
  const itemTypeParam = searchParams.get('type');
  const itemTitleParam = searchParams.get('itemTitle');
  const folderManifestIdParam = searchParams.get('folderManifestId');
  const folderIdParam = folderManifestIdParam ? searchParams.get('folderId') : null;

  const sourceTabIdParam = searchParams.get('sourceTabId');
  const sourceFrameIdParam = searchParams.get('sourceFrameId');
  const fillBackElementIdentifier = searchParams.get('elementIdentifier');
  const prefillIdentityIdParam = searchParams.get('prefillIdentityId');
  const prefillIdentityManifestIdParam = searchParams.get('prefillIdentityManifestId');
  const loginIdentifierParam = searchParams.get('loginIdentifier');

  const { executeVaultMutationAsync } = useVaultMutate();
  const { setHeaderButtons, setBackButtonTitle } = useHeaderButtons();
  const { setIsInitialLoading } = useLoading();
  const { generateAlias, generateRandomEmailPrefix, resolveDefaultEmailDomain, lastGeneratedValues, setLastGeneratedValues } = useAliasGenerator();
  const { detectService } = useServiceDetection();
  const webApi = useWebApi();

  const [localLoading, setLocalLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [removedOnSave, setRemovedOnSave] = useState<string[]>([]);
  const [confirmSaveWithoutLogin, setConfirmSaveWithoutLogin] = useState(false);
  const [pendingMove, setPendingMove] = useState<PendingItemMove | null>(null);
  const [aliasError, setAliasError] = useState<string | null>(null);
  const [item, setItem] = useState<Item | null>(null);
  const storedItemRef = useRef<Item | null>(null);
  const [fieldValues, setFieldValues] = useState<Record<string, string | string[]>>({});
  const [typeSwitchStash, setTypeSwitchStash] = useState<Record<string, FormFieldValue>>({});
  const [customFields, setCustomFields] = useState<CustomFieldDefinition[]>([]);
  const [isAddingSection, setIsAddingSection] = useState(false);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [suggestedNames, setSuggestedNames] = useState<string[]>([]);
  const detectedNameRef = useRef('');
  const [showTypeDropdown, setShowTypeDropdown] = useState(false);
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);
  const [show2FA, setShow2FA] = useState(false);
  const [showAttachments, setShowAttachments] = useState(false);
  const aliasGeneratedRef = useRef(false);
  const aliasRequestedByTypeChangeRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [manuallyAddedFields, setManuallyAddedFields] = useState<Set<string>>(new Set());
  const [initiallyVisibleFields, setInitiallyVisibleFields] = useState<Set<string>>(new Set());
  const [notesShownByDefault, setNotesShownByDefault] = useState(false);
  const [identityEmails, setIdentityEmails] = useState<string[]>([]);
  const [loginIdentifiers, setLoginIdentifiers] = useState<LoginIdentifierState>(DEFAULT_LOGIN_IDENTIFIERS);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [originalAttachmentIds, setOriginalAttachmentIds] = useState<string[]>([]);
  const [passkeyIdsMarkedForDeletion, setPasskeyIdsMarkedForDeletion] = useState<string[]>([]);
  const [isLoginEmailInEmailMode, setIsLoginEmailInEmailMode] = useState(true);
  const [emailDomains, setEmailDomains] = useState<EmailDomains>(EMPTY_EMAIL_DOMAINS);
  const { getVaultMetadata } = dbContext;
  const [passwordSettings, setPasswordSettings] = useState<PasswordSettings | undefined>(undefined);
  const [skipFormRestore] = useState(false);
  const [totpCodes, setTotpCodes] = useState<TotpCode[]>([]);
  const [originalTotpCodeIds, setOriginalTotpCodeIds] = useState<string[]>([]);
  const [totpEditorState, setTotpEditorState] = useState<TotpEditorState>({
    isAddFormVisible: false,
    formData: { name: '', secretKey: '' }
  });

  /**
   * Memoized restore callback for form persistence.
   * Uses stable setter functions, so empty deps array is safe.
   */
  const handleFormRestore = useCallback((data: PersistedFormData) => {
    if (data.item) {
      setItem(data.item);
    }
    if (data.fieldValues) {
      setFieldValues(data.fieldValues);
    }
    if (data.typeSwitchStash) {
      setTypeSwitchStash(data.typeSwitchStash);
    }
    if (data.customFields) {
      setCustomFields(data.customFields);
    }
    if (data.totpEditorState) {
      setTotpEditorState(data.totpEditorState);
    }
    if (data.show2FA !== undefined) {
      setShow2FA(data.show2FA);
    }
    if (data.showAttachments !== undefined) {
      setShowAttachments(data.showAttachments);
    }
    if (data.loginIdentifiers) {
      setLoginIdentifiers(data.loginIdentifiers);
    }
    if (data.manuallyAddedFields) {
      setManuallyAddedFields(new Set(data.manuallyAddedFields));
    }
    if (data.isLoginEmailInEmailMode !== undefined) {
      setIsLoginEmailInEmailMode(data.isLoginEmailInEmailMode);
    }
    if (data.passwordSettings !== undefined) {
      setPasswordSettings(data.passwordSettings);
    }
  }, []);

  /**
   * Form persistence hook - handles saving/restoring form state to encrypted storage.
   * The hook auto-persists on state changes and clears on unmount.
   */
  const { loadPersistedValues, clearPersistedValues } = useFormPersistence<PersistedFormData>({
    formId: id && manifestId ? scopedKey(manifestId, id) : null,
    isLoading: localLoading,
    formData: {
      item,
      fieldValues,
      typeSwitchStash,
      customFields,
      totpEditorState,
      show2FA,
      showAttachments,
      manuallyAddedFields: Array.from(manuallyAddedFields),
      loginIdentifiers,
      isLoginEmailInEmailMode,
      passwordSettings,
    },
    onRestore: handleFormRestore,
    skipRestore: skipFormRestore,
  });

  const itemType = item?.ItemType;

  /**
   * Load the emails of the two most used identities, which an empty login email field offers to fill in.
   */
  useEffect(() => {
    if (!dbContext?.sqliteClient) {
      return;
    }
    try {
      setIdentityEmails(dbContext.sqliteClient.items.getMostUsedIdentityEmails(2));
    } catch (err) {
      logFailure('Error loading identity emails', err);
    }
  }, [dbContext?.sqliteClient]);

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
   * The notes field (notes.content) - handled separately for collapsible UI.
   */
  const notesField = useMemo(() => {
    return applicableSystemFields.find(field => field.FieldKey === 'notes.content');
  }, [applicableSystemFields]);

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
   * Set of field keys that are currently visible (shown by default, manually added, or have values).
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
    // Add fields that were initially visible (had values)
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
   * Check if a field should be shown for the current item type.
   * Returns true if field is shown by default, was manually added, or had initial value (edit mode).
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
    // Check if manually added
    if (manuallyAddedFields.has(field.FieldKey)) {
      return true;
    }
    // Check if field was initially visible (had value when loaded in edit mode)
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
   * Load item data if in edit mode, or initialize for create mode with service detection.
   */
  useEffect(() => {
    if (!dbContext?.sqliteClient || !id || !manifestId || !isEditMode) {
      // Create mode - initialize with defaults
      const effectiveType: ItemType = isItemType(itemTypeParam) ? itemTypeParam : DEFAULT_ITEM_TYPE;

      /**
       * Initialize create mode with service detection from URL params or active tab.
       */
      const initializeCreateMode = async (): Promise<void> => {
        // Use the service detection hook to get name, URL and alternative name suggestions
        const { serviceName, serviceUrl, suggestedNames: detectedSuggestedNames } = await detectService(itemTitleParam);
        setSuggestedNames(detectedSuggestedNames);
        detectedNameRef.current = serviceName;
        setEmailDomains(await getVaultMetadata() ?? EMPTY_EMAIL_DOMAINS);

        // A new item belongs in the manifest of the folder it starts in, or the personal one outside any folder.
        const startManifestId = manifestForItemIn(folderIdParam ? { ManifestId: folderManifestIdParam! } : null, dbContext?.sqliteClient?.getPersonalManifestId());

        // Create the new item with detected values
        const newItem: Item = {
          Id: crypto.randomUUID(),
          Name: autoDetectsName(effectiveType) ? serviceName : '',
          ItemType: effectiveType,
          FolderId: folderIdParam || null,
          ManifestId: startManifestId,
          Fields: [],
          CreatedAt: new Date().toISOString(),
          UpdatedAt: new Date().toISOString()
        };

        setItem(newItem);
        setNotesShownByDefault(isNotesFieldShownByDefault(effectiveType, false, false));

        /*
         * Initialize email field mode based on item type
         * Login type: email mode (free text), Alias type: alias mode (domain chooser)
         */
        setIsLoginEmailInEmailMode(effectiveType === ItemTypes.Login);

        // Set the detected URL in field values if we have one and the type has a URL field
        if (serviceUrl && itemTypeHasWebsiteUrl(effectiveType)) {
          setFieldValues(prev => ({
            ...prev,
            'login.url': serviceUrl
          }));
        }

        // Load folders
        if (dbContext?.sqliteClient) {
          const allFolders = dbContext.sqliteClient.folders.getAll();
          setFolders(allFolders);
        }

        // Check if we should skip form restoration (e.g., when opened from popout button)
        const skipFormRestore = await LocalPreferencesService.getSkipFormRestore();
        if (skipFormRestore) {
          // Clear the flag after using it
          await LocalPreferencesService.setSkipFormRestore(false);
        } else {
          // Load persisted form values normally
          await loadPersistedValues();

          // Also override the FolderId with the current URL param (if any).
          setItem(prev => prev ? {
            ...prev,
            FolderId: folderIdParam || null,
            ManifestId: startManifestId
          } : prev);
        }

        // A login created from a page field starts on the field the page asks for: a username or an email.
        const pageIdentifier = loginIdentifierParam === 'username' || loginIdentifierParam === 'email' ? loginIdentifierParam : null;
        if (effectiveType === ItemTypes.Login && pageIdentifier) {
          setLoginIdentifiers({ primary: pageIdentifier, both: false });
        }

        /*
         * A login created on a website where an identity was just filled starts with a generated password, and with that identity's
         * email unless the page asks for a username.
         */
        const sqliteClient = dbContext?.sqliteClient;
        if (effectiveType === ItemTypes.Login && prefillIdentityIdParam && prefillIdentityManifestIdParam && sqliteClient) {
          try {
            const identity = sqliteClient.items.getById({ Id: prefillIdentityIdParam, ManifestId: prefillIdentityManifestIdParam });
            if (identity?.ItemType === ItemTypes.Identity) {
              const email = pageIdentifier === 'username' ? undefined : getFieldValue(identity, FieldKey.IdentityEmail)?.trim();
              const password = await RustCore.generatePassword(sqliteClient.settings.getPasswordSettings());
              setFieldValues(prev => ({
                ...prev,
                ...(email && !prev[FieldKey.LoginEmail] ? { [FieldKey.LoginEmail]: email } : {}),
                ...(!prev[FieldKey.LoginPassword] ? { [FieldKey.LoginPassword]: password } : {}),
              }));
              if (email) {
                setLoginIdentifiers({ primary: 'email', both: false });
                setIsLoginEmailInEmailMode(true);
              }
              setShowPassword(true);
            }
          } catch (err) {
            logFailure('Error prefilling the login from the recently filled identity', err);
          }
        }

        setLocalLoading(false);
        setIsInitialLoading(false);
      };

      void initializeCreateMode();
      return;
    }

    /**
     * Initialize edit mode: load the saved item from the database, then overlay
     * any unsaved draft that was persisted when the popup was closed mid-edit.
     */
    const initializeEditMode = async (): Promise<void> => {
      const sqliteClient = dbContext?.sqliteClient;
      if (!sqliteClient) {
        return;
      }

      try {
        const result = sqliteClient.items.getById({ Id: id, ManifestId: manifestId });
        if (!result) {
          logExpected('[Item] The item to edit no longer exists');
          navigate('/items');
          return;
        }
        if (isUnknownItemType(result.ItemType)) {
          navigate(itemRoute(result), { replace: true });
          return;
        }

        setItem(result);
        storedItemRef.current = result;

        // Load folders
        const allFolders = sqliteClient.folders.getAll();
        setFolders(allFolders);

        // Initialize field values from existing fields
        const initialValues: Record<string, string | string[]> = {};
        const existingCustomFields: CustomFieldDefinition[] = [];
        const fieldsWithValues = new Set<string>();

        prepareItemForDisplay(result, t).Fields.forEach((field) => {
          initialValues[field.FieldKey] = field.Value;
          // Track fields that have values so they stay visible even if cleared
          fieldsWithValues.add(field.FieldKey);

          // Check if it's a custom field using the IsCustomField property
          if (field.IsCustomField) {
            existingCustomFields.push({
              tempId: field.FieldKey,
              label: field.Label,
              fieldType: field.FieldType,
              isHidden: field.IsHidden,
              displayOrder: field.DisplayOrder
            });
          }
        });

        setFieldValues(initialValues);

        // Decide the email field mode before the form shows, so it does not switch after the first render.
        const domains = await getVaultMetadata() ?? EMPTY_EMAIL_DOMAINS;
        setEmailDomains(domains);
        setIsLoginEmailInEmailMode(detectEmailMode((initialValues['login.email'] as string) ?? '', domains) ?? result.ItemType === ItemTypes.Login);

        // Sort custom fields by displayOrder when loading
        existingCustomFields.sort((a, b) => a.displayOrder - b.displayOrder);
        setCustomFields(existingCustomFields);
        setInitiallyVisibleFields(fieldsWithValues);
        setLoginIdentifiers(initialLoginIdentifiers((initialValues[FieldKey.LoginUsername] as string) ?? '', (initialValues[FieldKey.LoginEmail] as string) ?? ''));

        // Load TOTP codes for this item
        const itemTotpCodes = sqliteClient.items.getTotpCodesForItem(result);
        setTotpCodes(itemTotpCodes);
        setOriginalTotpCodeIds(itemTotpCodes.map((tc) => tc.Id));
        if (itemTotpCodes.length > 0) {
          setShow2FA(true);
        }

        // Load attachments for this item
        const itemAttachments = sqliteClient.items.getAttachmentsForItem(result);
        setAttachments(itemAttachments);
        setOriginalAttachmentIds(itemAttachments.map((a) => a.Id));
        if (itemAttachments.length > 0) {
          setShowAttachments(true);
        }
        setNotesShownByDefault(isNotesFieldShownByDefault(result.ItemType, existingCustomFields.length > 0, itemAttachments.length > 0));

        // Restore any unsaved draft for this item that was persisted when the popup closed mid-edit.
        const skipFormRestore = await LocalPreferencesService.getSkipFormRestore();
        if (skipFormRestore) {
          // Clear the flag after using it
          await LocalPreferencesService.setSkipFormRestore(false);
        } else {
          await loadPersistedValues();
        }

        setLocalLoading(false);
        setIsInitialLoading(false);
      } catch (err) {
        logFailure('Error loading item', err);
        setLocalLoading(false);
        setIsInitialLoading(false);
      }
    };

    void initializeEditMode();
  }, [dbContext?.sqliteClient, getVaultMetadata, id, manifestId, isEditMode, itemTypeParam, itemTitleParam, folderIdParam, folderManifestIdParam, prefillIdentityIdParam, prefillIdentityManifestIdParam, loginIdentifierParam, navigate, setIsInitialLoading, detectService, loadPersistedValues, t]);

  /**
   * Handle generating alias and populating fields.
   */
  const handleGenerateAlias = useCallback(async () => {
    const generatedData = await generateAlias();
    if (!generatedData) {
      return;
    }

    setFieldValues(prev => {
      const currentUsername = (prev['login.username'] as string) || '';
      const currentPassword = (prev['login.password'] as string) || '';
      const currentEmail = (prev['login.email'] as string) || '';

      const newValues: Record<string, string | string[]> = {
        ...prev,
        // Always update alias identity fields
        'alias.first_name': generatedData.firstName,
        'alias.last_name': generatedData.lastName,
        'alias.gender': generatedData.gender,
        'alias.birthdate': generatedData.birthdate
      };

      // Only overwrite email if it's empty or matches the last generated value
      if (!currentEmail || currentEmail === lastGeneratedValues.email) {
        newValues['login.email'] = generatedData.email;
      }

      // Only overwrite username if it's empty or matches the last generated value
      if (!currentUsername || currentUsername === lastGeneratedValues.username) {
        newValues['login.username'] = generatedData.username;
      }

      // Only overwrite password if it's empty or matches the last generated value
      if (!currentPassword || currentPassword === lastGeneratedValues.password) {
        newValues['login.password'] = generatedData.password;
      }

      return newValues;
    });

    // Show the generated password
    setShowPassword(true);
  }, [generateAlias, lastGeneratedValues]);

  /**
   * Generate an identity-based email alias (for Alias type email field).
   * Uses the current alias field values (first name, last name, birthdate) to derive the email prefix,
   * so the email stays consistent with the filled-in persona fields.
   */
  const handleGenerateAliasEmail = useCallback(async (domain?: string): Promise<void> => {
    if (!dbContext?.sqliteClient) {
      return;
    }

    const firstName = (fieldValues['alias.first_name'] as string) || '';
    const lastName = (fieldValues['alias.last_name'] as string) || '';

    let prefix: string;
    if (!firstName.trim() && !lastName.trim()) {
      // No alias identity fields filled in, fall back to random prefix.
      prefix = await generateRandomEmailPrefix();
    } else {
      const birthDate = (fieldValues['alias.birthdate'] as string) || '';
      prefix = await RustCore.generateIdentityEmailPrefix({ firstName, lastName, birthDate });
    }

    const emailDomain = domain || await resolveDefaultEmailDomain();
    const email = emailDomain ? `${prefix}@${emailDomain}` : prefix;

    setFieldValues(prev => ({
      ...prev,
      'login.email': email
    }));
  }, [dbContext?.sqliteClient, fieldValues, generateRandomEmailPrefix, resolveDefaultEmailDomain]);

  /**
   * Generate a random-string email alias (for Login type email field).
   * Uses random characters instead of identity-based prefixes since Login type
   * has no persona fields to base the email on.
   */
  const handleGenerateRandomEmail = useCallback(async (domain?: string): Promise<void> => {
    if (!dbContext?.sqliteClient) {
      return;
    }

    const prefix = await generateRandomEmailPrefix();
    const emailDomain = domain || await resolveDefaultEmailDomain();
    const email = emailDomain ? `${prefix}@${emailDomain}` : prefix;

    setFieldValues(prev => ({
      ...prev,
      'login.email': email
    }));
  }, [dbContext?.sqliteClient, generateRandomEmailPrefix, resolveDefaultEmailDomain]);

  /**
   * Generate a random username using the shared alias generator.
   * Reuses the same logic as full alias generation but only updates the username field.
   */
  const generateRandomUsername = useCallback(async () => {
    const previousGeneratedValues = lastGeneratedValues;
    const generatedData = await generateAlias();
    if (!generatedData) {
      return;
    }

    // Only update the username field
    setFieldValues(prev => ({
      ...prev,
      'login.username': generatedData.username
    }));

    setLastGeneratedValues({
      ...previousGeneratedValues,
      username: generatedData.username
    });
  }, [generateAlias, lastGeneratedValues, setLastGeneratedValues]);

  /**
   * Check if alias fields are shown by default for the current item type.
   * Uses alias.first_name as the indicator since email is now a login field.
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
   * Auto-generate alias when alias fields are shown by default in create mode, or after an existing item was switched to the alias type.
   */
  useEffect(() => {
    if ((!isEditMode || aliasRequestedByTypeChangeRef.current) && aliasFieldsShownByDefault && !localLoading && dbContext?.sqliteClient && !aliasGeneratedRef.current) {
      aliasRequestedByTypeChangeRef.current = false;
      aliasGeneratedRef.current = true;
      void handleGenerateAlias();
    }
  }, [isEditMode, aliasFieldsShownByDefault, localLoading, dbContext?.sqliteClient, handleGenerateAlias]);

  /**
   * Auto-focus the name input field when in add mode.
   */
  useEffect(() => {
    if (!isEditMode && !localLoading && nameInputRef.current) {
      nameInputRef.current.focus();
    }
  }, [isEditMode, localLoading]);

  /**
   * Handle field value change.
   */
  const handleFieldChange = useCallback((fieldKey: string, value: string | string[]) => {
    setFieldValues(prev => ({
      ...prev,
      [fieldKey]: value
    }));
  }, []);

  /**
   * Put icon bytes on the item so the editor previews exactly what saving will store.
   */
  const handleLogoBytesChange = useCallback((data?: Uint8Array) => {
    setItem(prev => (!prev || prev.Logo === data) ? prev : { ...prev, Logo: data });
  }, []);

  /*
   * The item's favicon: a pick from the built-in catalog, or the website's own favicon extracted from the URL.
   */
  const { logoSelection, isFetchingLogo, resolvedFaviconSource, websiteSource, selectLogo, fetchLogoFromWebsite } = useItemLogo({
    url: fieldValues['login.url'],
    currentLogoKind: item?.LogoInfo?.Kind,
    isReady: !localLoading && item !== null,
    isExistingItem: isEditMode,
    onLogoBytesChange: handleLogoBytesChange
  });

  /**
   * After creating a credential from a page's "create new item" flow, autofill the freshly
   * created item back into the originating frame and close this popup window. Returns true when the
   * fill-back path handled the post-save behaviour (so the caller should skip normal navigation).
   */
  const fillBackAndCloseWindow = useCallback(async (savedItem: Item): Promise<boolean> => {
    if (isEditMode || !sourceTabIdParam || !sourceFrameIdParam) {
      return false;
    }

    const tabId = Number(sourceTabIdParam);
    const frameId = Number(sourceFrameIdParam);
    if (!Number.isInteger(tabId) || !Number.isInteger(frameId)) {
      return false;
    }

    try {
      // Send only the item reference, to the frame the flow started in.
      await sendMessage('AUTOFILL_LOGIN_CREATED_ITEM', {
        item: { Id: savedItem.Id, ManifestId: savedItem.ManifestId },
        itemType: savedItem.ItemType,
        elementIdentifier: fillBackElementIdentifier ?? undefined
      }, { tabId, frameId });
    } catch (err) {
      logFailure('Error autofilling created item into page', err);
    }

    /*
     * Drop the navigation state persisted by this window (NavigationContext stored '/items/add') so the
     * next regular popup open starts fresh instead of restoring the completed create page.
     */
    try {
      await NavigationStateService.clearNavigationState();
    } catch (err) {
      logFailure('Error clearing persisted navigation state', err);
    }

    // Close this popup window (it was opened as a standalone window from the content script).
    try {
      const currentWindow = await browser.windows.getCurrent();
      if (currentWindow.id !== undefined) {
        await browser.windows.remove(currentWindow.id);
      } else {
        window.close();
      }
    } catch {
      window.close();
    }

    return true;
  }, [isEditMode, sourceTabIdParam, sourceFrameIdParam, fillBackElementIdentifier]);

  /**
   * Save the item.
   */
  const saveItem = useCallback(async () => {
    if (!item || isSaving) {
      return;
    }

    /*
     * Use flushSync to force React to render the loading state immediately.
     * This ensures the spinner shows before the blocking vault export begins.
     */
    flushSync(() => {
      setIsSaving(true);
    });

    /*
     * Additional yield to event loop to ensure DOM has updated.
     * This is critical for showing the loading animation before heavy synchronous work.
     */
    await new Promise(resolve => setTimeout(resolve, 10));

    try {
      // Build the fields array from fieldValues
      const fields: ItemField[] = [];

      /* Add system fields */
      applicableSystemFields.forEach(systemField => {
        const value = normalizeFieldValue(systemField.FieldKey, systemField.FieldType, fieldValues[systemField.FieldKey], displayFormat.dateFormat);

        // Only include fields with non-empty values
        if (value && (Array.isArray(value) ? value.length > 0 : value.trim() !== '')) {
          fields.push({
            FieldKey: systemField.FieldKey,
            Label: systemField.FieldKey, // UI translates via fieldLabels.*
            FieldType: systemField.FieldType,
            Value: value,
            IsHidden: systemField.IsHidden,
            DisplayOrder: systemField.DefaultDisplayOrder,
            IsCustomField: false,
            EnableHistory: systemField.EnableHistory
          });
        }
      });

      /*
       * Add custom fields.
       */
      customFields.forEach((customField, index) => {
        const isSection = isSectionDefinition(customField);
        const value = isSection ? fieldValues[customField.tempId] ?? '' : normalizeFieldValue(customField.tempId, customField.fieldType, fieldValues[customField.tempId] || '', displayFormat.dateFormat);

        fields.push({
          FieldKey: customField.tempId,
          Label: customField.label,
          FieldType: customField.fieldType,
          Value: value,
          IsHidden: isSection ? false : customField.isHidden,
          DisplayOrder: index,
          IsCustomField: true,
          EnableHistory: false // Custom fields don't have history enabled by default
        });
      });

      let updatedItem: Item = {
        ...item,
        /*
         * For create mode, always generate a fresh ID to prevent UNIQUE constraint
         * violations if form persistence restored a previously saved item's ID.
         */
        Id: isEditMode ? item.Id : crypto.randomUUID(),
        Fields: fields,
        UpdatedAt: new Date().toISOString()
      };

      /*
       * Fetch and attach favicon from URL if needed (handles deduplication internally).
       * Only call if we have a URL value to avoid unnecessary processing, and not when the editor
       * already resolved this URL's icon: if a preview fetched the icon and stored it in memory, we don't need to fetch it again.
       */
      const urlValue = fieldValues['login.url'];
      const usesAutomaticLogo = usesWebsiteLogo(logoSelection);
      const isLogoResolved = usesAutomaticLogo && resolvedFaviconSource === (await FaviconService.resolveTarget(urlValue))?.source;
      if (dbContext?.sqliteClient && urlValue && usesAutomaticLogo && !isLogoResolved) {
        updatedItem = await FaviconService.fetchAndAttachFavicon(updatedItem, urlValue, dbContext.sqliteClient.logos, webApi);
      } else if (!urlValue) {
        // Explicitly clear logo if no URL (Note items, etc.)
        updatedItem.Logo = undefined;
      }

      // Save to database and sync vault
      if (!dbContext?.sqliteClient) {
        throw new Error('Database not initialized');
      }

      /*
       * Use async mutation - saves locally and navigates immediately.
       * Sync happens in background, status shown via header indicator.
       */
      let savedItem: Item = updatedItem;
      await executeVaultMutationAsync(async () => {
        if (isEditMode && manifestId) {
          const saved = await dbContext.sqliteClient!.items.update({ Id: item.Id, ManifestId: manifestId }, updatedItem, originalAttachmentIds, attachments, originalTotpCodeIds, totpCodes, logoSelection);
          if (saved) {
            savedItem = { ...updatedItem, ManifestId: saved.ManifestId };
          }

          // Delete passkeys marked for deletion, in the manifest the item is in after the save
          for (const passkeyId of passkeyIdsMarkedForDeletion) {
            await dbContext.sqliteClient!.passkeys.deleteById(passkeyId, saved?.ManifestId ?? manifestId);
          }
        } else {
          const created = await dbContext.sqliteClient!.items.create(updatedItem, attachments, totpCodes, logoSelection);
          savedItem = { ...updatedItem, Id: created.Id, ManifestId: created.ManifestId };
        }
      });

      // Clear persisted form values after successful save
      await clearPersistedValues();

      /*
       * If this create was launched from a page's "create new item" flow, autofill the new
       * credential back into the originating tab and close this window instead of navigating.
       */
      if (await fillBackAndCloseWindow(savedItem)) {
        return;
      }

      // Created from a dedicated window (the card picker's "Add new card"): go back to it, where the new item is listed.
      if (!isEditMode && isFromDedicatedWindow(location.state)) {
        navigate(-1);
        return;
      }

      /*
       * Navigate after save:
       * - Edit mode and came from details: navigate(-1) so back from details goes to list (no duplicate details).
       * - Edit mode and did not come from details, or the save moved the item to another manifest: go to details with replace.
       * - Create mode: go to new item details with replace.
       */
      if (isEditMode && savedItem.ManifestId === manifestId && (location.state as { fromDetails?: boolean } | null)?.fromDetails) {
        navigate(-1);
      } else {
        navigate(itemRoute(savedItem), { replace: true });
      }
    } catch (err) {
      logFailure('Error saving item', err);
      setIsSaving(false);
    }
  }, [item, manifestId, isSaving, fieldValues, applicableSystemFields, displayFormat, customFields, dbContext, isEditMode, executeVaultMutationAsync, navigate, location.state, originalAttachmentIds, attachments, originalTotpCodeIds, totpCodes, passkeyIdsMarkedForDeletion, logoSelection, resolvedFaviconSource, webApi, clearPersistedValues, fillBackAndCloseWindow]);

  /**
   * Save the item, asking first when its new folder changes who can see it.
   */
  const confirmMoveAndSave = useCallback(async (): Promise<void> => {
    const client = dbContext?.sqliteClient;
    if (isEditMode && manifestId && item && client) {
      const move = describeBulkMove([{ Id: item.Id, ManifestId: manifestId }], item.FolderId ? { Id: item.FolderId, ManifestId: item.ManifestId } : null, client.getPersonalManifestId());
      if (move.crossing.length > 0) {
        const email = String(fieldValues[FieldKey.LoginEmail] ?? '').trim().toLowerCase();
        const emails = client.items.getLoginEmails(move.crossing).filter(leaving => leaving.address === email);
        setAliasError(null);
        setPendingMove(pendingItemMove(move, emails, (await dbContext.getVaultMetadata())?.privateEmailDomains ?? []));
        return;
      }
    }
    await saveItem();
  }, [dbContext, fieldValues, isEditMode, item, manifestId, saveItem]);

  /**
   * Move the item's alias along, then save the item in its new folder.
   */
  const saveMovedItem = async (move: PendingItemMove): Promise<void> => {
    setIsSaving(true);
    const error = await moveAliases(input => sendMessage('VAULT_TRANSFER_EMAIL_CLAIM', input), move, t);
    setIsSaving(false);
    setAliasError(error);
    if (!error) {
      setPendingMove(null);
      await saveItem();
    }
  };

  /**
   * Handle form submission: asks first when the changed item type removes stored fields.
   */
  const handleSave = useCallback((): void => {
    const formFields = [
      ...applicableSystemFields.map(field => ({ key: field.FieldKey, fieldType: field.FieldType, value: fieldValues[field.FieldKey] })),
      ...customFields.filter(field => !isSectionDefinition(field)).map(field => ({ key: field.tempId, fieldType: field.fieldType, value: fieldValues[field.tempId] })),
    ];
    const errors = validateItemForm(item?.Name, formFields, displayFormat.dateFormat, t);
    flushSync(() => setFieldErrors(errors));
    if (Object.keys(errors).length > 0) {
      document.querySelector('[aria-invalid="true"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const removed = item ? getRemovedByTypeChange(storedItemRef.current, item.ItemType) : [];
    if (removed.length > 0) {
      setRemovedOnSave(removed);
      return;
    }
    // Created from a page's autofill popup: without a login the item fills nothing and autofill leaves it out, so we ask user to confirm whether this was intended.
    const isCreatedFromPage = !isEditMode && sourceTabIdParam !== null && sourceFrameIdParam !== null;
    const hasLogin = [FieldKey.LoginUsername, FieldKey.LoginEmail, FieldKey.LoginPassword].some(key => String(fieldValues[key] ?? '').trim() !== '');
    if (item && isCreatedFromPage && itemTypeSupportsLoginAutofill(item.ItemType) && !hasLogin) {
      setConfirmSaveWithoutLogin(true);
      return;
    }
    void confirmMoveAndSave();
  }, [item, confirmMoveAndSave, applicableSystemFields, customFields, fieldValues, displayFormat, t, isEditMode, sourceTabIdParam, sourceFrameIdParam]);

  /**
   * Add a custom field at the end of the section with id `sectionId`.
   */
  const handleAddCustomField = useCallback((sectionId: string, label: string, fieldType: FieldType) => {
    const newField: CustomFieldDefinition = {
      tempId: crypto.randomUUID(),
      label,
      fieldType,
      isHidden: isMaskedFieldType(fieldType),
      displayOrder: 0 // Renumbered in list order on save
    };

    setCustomFields(prev => {
      const sectionIndex = prev.findIndex(f => f.tempId === sectionId);
      return sectionIndex === -1 ? prev : insertIntoSection(prev, sectionIndex, newField, isSectionDefinition);
    });
  }, []);

  /**
   * Add a custom field section named `name` at the end and scroll to it.
   */
  const addSection = useCallback((name: string) => {
    const tempId = crypto.randomUUID();
    setCustomFields(prev => [...prev, { tempId, label: name, fieldType: FieldTypes.Section, isHidden: false, displayOrder: 0 }]);
    requestAnimationFrame(() => document.querySelector(`[data-section-id="${tempId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }, []);

  /**
   * Add a custom field section (from the "+" menu): the first is named "Custom Fields", a further one is added once the user
   * names it.
   */
  const handleAddCustomFields = useCallback(() => {
    if (customFields.length > 0) {
      setIsAddingSection(true);
    } else {
      addSection(t('common.customFields'));
    }
  }, [t, customFields.length, addSection]);

  /**
   * Delete custom field handler; the editor deletes a section's fields along with it.
   */
  const handleDeleteCustomField = useCallback((tempId: string) => {
    setCustomFields(prev => prev.filter(f => f.tempId !== tempId));
    setFieldValues(prev => {
      const newValues = { ...prev };
      delete newValues[tempId];
      return newValues;
    });
  }, []);

  /**
   * Update custom field handler. Both the label and the field type can be changed.
   */
  const handleUpdateCustomField = useCallback((tempId: string, label: string, fieldType: FieldType) => {
    setCustomFields(prev => prev.map(f =>
      f.tempId === tempId ? { ...f, label, fieldType, isHidden: isMaskedFieldType(fieldType) } : f
    ));
  }, []);

  /**
   * Handle custom fields reorder (drag-and-drop).
   */
  const handleCustomFieldsReorder = useCallback((reorderedFields: CustomFieldDefinition[]) => {
    setCustomFields(reorderedFields);
  }, []);

  /**
   * Handle item type change from dropdown. Fields the new type does not have are stashed, so switching back restores them.
   */
  const handleTypeChange = useCallback((newType: ItemType) => {
    if (!item) {
      return;
    }

    const oldType = item.ItemType;
    let nextValues = fieldValues;

    if (oldType !== newType) {
      const switched = switchItemTypeFieldValues(fieldValues, typeSwitchStash, newType);
      nextValues = switched.values;
      setFieldValues(switched.values);
      setTypeSwitchStash(switched.stash);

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

    /*
     * Update email field mode based on new item type
     * Login type: email mode (free text), Alias type: alias mode (domain chooser)
     */
    setIsLoginEmailInEmailMode(newType === ItemTypes.Login);

    // A new item drops the name detected from the website for a type that does not take one, and gets it back when switched to one that does.
    let name = item.Name;
    const detectedName = detectedNameRef.current;
    if (!isEditMode && detectedName) {
      if (!autoDetectsName(newType) && name === detectedName) {
        name = '';
      } else if (autoDetectsName(newType) && !name) {
        name = detectedName;
      }
    }

    setItem({
      ...item,
      ItemType: newType,
      Name: name,
      Fields: isEditMode ? item.Fields : []
    });

    setShowTypeDropdown(false);
  }, [item, isEditMode, fieldValues, typeSwitchStash, customFields.length, attachments]);

  /**
   * Remove notes section - clears value and removes from manually added fields.
   */
  const handleRemoveNotesSection = useCallback(() => {
    setFieldValues(prev => ({
      ...prev,
      'notes.content': ''
    }));
    setManuallyAddedFields(prev => {
      const newSet = new Set(prev);
      newSet.delete('notes.content');
      return newSet;
    });
    setInitiallyVisibleFields(prev => {
      const newSet = new Set(prev);
      newSet.delete('notes.content');
      return newSet;
    });
    setNotesShownByDefault(false);
  }, []);

  /**
   * Handle adding 2FA section.
   * Also opens the TOTP add form directly since the user's intent is to add a code.
   */
  const handleAdd2FA = useCallback((): void => {
    setShow2FA(true);
    // Auto-open the add form since user intends to add a TOTP code
    setTotpEditorState({
      isAddFormVisible: true,
      formData: { name: '', secretKey: '' }
    });
  }, []);

  /**
   * Handle adding attachments section.
   */
  const handleAddAttachments = useCallback((): void => {
    setShowAttachments(true);
  }, []);

  /**
   * Handle adding an optional system field (e.g., email for Login type, notes).
   */
  const handleAddOptionalField = useCallback((fieldKey: string): void => {
    if (item && isLoginIdentifierField(item.ItemType, fieldKey)) {
      setLoginIdentifiers(prev => ({ ...prev, both: true }));
      return;
    }
    setManuallyAddedFields(prev => new Set(prev).add(fieldKey));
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
    setIsLoginEmailInEmailMode(mode !== 'alias');
    if (mode === 'alias') {
      void handleGenerateRandomEmail();
    }
  }, [handleGenerateRandomEmail, loginIdentifiers]);

  /**
   * Optional sections (non-field-based) for the AddFieldMenu.
   */
  const optionalSections = useMemo((): OptionalSection[] => {
    const sections: OptionalSection[] = [];
    if (supportsTotp) {
      sections.push({
        key: '2fa',
        isVisible: show2FA,
        onAdd: handleAdd2FA
      });
    }
    sections.push({
      key: 'attachments',
      isVisible: showAttachments,
      onAdd: handleAddAttachments
    });
    sections.push({
      key: 'customFields',
      isVisible: false,
      onAdd: handleAddCustomFields
    });
    return sections;
  }, [supportsTotp, show2FA, showAttachments, handleAdd2FA, handleAddAttachments, handleAddCustomFields]);

  /**
   * Handle removing an optional system field (e.g., email for Login type).
   * Only allowed for fields that were manually added (not shown by default).
   */
  const handleRemoveOptionalField = useCallback((fieldKey: string): void => {
    // Remove from manually added set
    setManuallyAddedFields(prev => {
      const newSet = new Set(prev);
      newSet.delete(fieldKey);
      return newSet;
    });
    // Clear the field value
    setFieldValues(prev => {
      const newValues = { ...prev };
      delete newValues[fieldKey];
      return newValues;
    });
    // A removed username or email leaves the other one
    if (item && isLoginIdentifierField(item.ItemType, fieldKey)) {
      setLoginIdentifiers(prev => ({ ...prev, both: false }));
    }
  }, [item]);

  // Set header buttons
  useEffect(() => {
    const headerButtonsJSX = (
      <div className="flex items-center gap-2">
        <HeaderButton
          id="save-credential"
          onClick={handleSave}
          title={isSaving ? t('common.saving') : t('items.saveItem')}
          iconType={HeaderIconType.SAVE}
          variant="primary"
          isLoading={isSaving}
          disabled={isSaving}
        />
      </div>
    );

    setHeaderButtons(headerButtonsJSX);

    return (): void => setHeaderButtons(null);
  }, [setHeaderButtons, t, handleSave, isSaving]);

  // Set back button title dynamically
  useEffect(() => {
    if (isEditMode) {
      // Edit mode: back button goes to item details
      setBackButtonTitle(t('items.itemDetails'));
    } else if (folderIdParam && dbContext?.sqliteClient) {
      // Create mode with folder: back button goes to folder
      const allFolders = dbContext.sqliteClient.folders.getAll();
      const folder = allFolders.find(f => f.Id === folderIdParam && f.ManifestId === folderManifestIdParam);
      if (folder) {
        setBackButtonTitle(folder.Name);
      } else {
        setBackButtonTitle(t('items.title'));
      }
    } else {
      // Create mode at root: back button goes to Items
      setBackButtonTitle(t('items.title'));
    }

    return (): void => setBackButtonTitle(null);
  }, [setBackButtonTitle, isEditMode, folderIdParam, folderManifestIdParam, dbContext?.sqliteClient, t]);

  /**
   * Render a field input based on field type.
   * @param onRemove - Optional callback to render an X button inside the input for removable fields
   */
  const renderFieldInput = useCallback((fieldKey: string, label: string, fieldType: FieldType, isHidden: boolean, isMultiValue: boolean, onRemove?: () => void): React.ReactNode => {
    const value = fieldValues[fieldKey] || '';

    if (isMultiValue) {
      const values = Array.isArray(value) ? value : value ? [value] : [];
      return <MultiValueField id={fieldKey} label={label} values={values} onChange={next => handleFieldChange(fieldKey, next)} addLabel={t(fieldTypeLabelKey(fieldType))} />;
    }

    // Single-value fields
    const stringValue = Array.isArray(value) ? value[0] || '' : value;

    /**
     * Wraps an input element with a remove button overlay for removable fields.
     * @param inputElement - The input element to wrap
     * @param hasLabel - Whether the input has a label (affects button positioning)
     * @returns The wrapped element with remove button, or the original element if not removable
     */
    const wrapWithRemoveButton = (inputElement: React.ReactNode, hasLabel: boolean = true): React.ReactNode => {
      if (!onRemove) {
        return inputElement;
      }
      return (
        <div className="relative">
          {inputElement}
          <button
            type="button"
            onClick={onRemove}
            className={`absolute right-2 ${hasLabel ? 'top-[38px]' : 'top-1/2'} -translate-y-1/2 w-6 h-6 flex items-center justify-center text-gray-300 hover:text-red-400 dark:text-gray-500 dark:hover:text-red-400 transition-colors`}
            title={t('common.delete')}
          >
            <Icon name="x" className="w-4 h-4" />
          </button>
        </div>
      );
    };

    if (getSystemField(fieldKey)?.Options) {
      return wrapWithRemoveButton(<SelectField id={fieldKey} fieldKey={fieldKey} label={label} value={stringValue} onChange={next => handleFieldChange(fieldKey, next)} />);
    }

    switch (fieldType) {
      case FieldTypes.Checkbox:
        return wrapWithRemoveButton(<CheckboxField id={fieldKey} label={label} value={stringValue} onChange={next => handleFieldChange(fieldKey, next)} />, false);

      case FieldTypes.Date:
        return wrapWithRemoveButton(<DateField id={fieldKey} label={label} value={stringValue} onChange={next => handleFieldChange(fieldKey, next)} error={fieldErrorMessage(fieldErrors, fieldKey, stringValue)} />);

      case FieldTypes.Password:
        return wrapWithRemoveButton(
          <PasswordField
            id={fieldKey}
            label={label}
            value={stringValue}
            onChange={(val) => handleFieldChange(fieldKey, val)}
            showPassword={showPassword}
            onShowPasswordChange={setShowPassword}
            initialSettings={passwordSettings}
            onSettingsChange={setPasswordSettings}
          />
        );

      case FieldTypes.Hidden:
        return wrapWithRemoveButton(
          <HiddenField
            id={fieldKey}
            label={label}
            value={formatCardValue(fieldKey, stringValue)}
            onChange={(val) => handleFieldChange(fieldKey, formatCardInput(fieldKey, val))}
            defaultShowValue={cardValueStartsRevealed(fieldKey, stringValue)}
            error={fieldErrorMessage(fieldErrors, fieldKey, stringValue)}
          />
        );

      case FieldTypes.TextArea:
        return wrapWithRemoveButton(
          <div>
            {label && (
              <label htmlFor={fieldKey} className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                {label}
              </label>
            )}
            <textarea
              id={fieldKey}
              value={stringValue}
              onChange={(e) => handleFieldChange(fieldKey, e.target.value)}
              rows={4}
              className={`w-full px-3 py-2 ${onRemove ? 'pr-10' : ''} border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:outline-none focus:ring-primary-500 focus:border-primary-500 dark:bg-gray-700 dark:text-white`}
            />
          </div>
        );

      case FieldTypes.Email:
        // An identity's email is a plain value; only the login email can be an address on an AliasVault domain.
        if (fieldKey !== FieldKey.LoginEmail) {
          return wrapWithRemoveButton(<FormInput id={fieldKey} label={label} value={stringValue} onChange={(value) => handleFieldChange(fieldKey, value)} type="text" />);
        }
        /*
         * Use EmailDomainField for email fields to provide domain chooser functionality.
         * EmailDomainField handles its own remove button in the label, so don't wrap it.
         */
        return (
          <div>
            <EmailDomainField
              id={fieldKey}
              value={stringValue}
              onChange={(value) => handleFieldChange(fieldKey, value)}
              domains={emailDomains}
              onRemove={onRemove}
              onGenerateAlias={aliasFieldsShownByDefault ? handleGenerateAliasEmail : handleGenerateRandomEmail}
              isEmailMode={isLoginEmailInEmailMode}
              onEmailModeChange={setIsLoginEmailInEmailMode}
              onSelectUsername={itemType && loginIdentifierField(itemType, fieldKey, loginIdentifiers)?.switcher ? (): void => handleSelectIdentifierMode('username') : undefined}
            />
            {itemType === ItemTypes.Login && !stringValue.trim() && (
              <IdentityEmailSuggestions emails={identityEmails} onSelect={(email) => {
                setIsLoginEmailInEmailMode(true);
                handleFieldChange(fieldKey, email);
              }} />
            )}
          </div>
        );

      default:
        // Use UsernameField with a regenerate button for login.username
        if (fieldKey === 'login.username') {
          return (
            <UsernameField
              id={fieldKey}
              label={label}
              value={stringValue}
              onChange={(value) => handleFieldChange(fieldKey, value)}
              onRegenerate={generateRandomUsername}
              onRemove={onRemove}
              labelElement={itemType && loginIdentifierField(itemType, fieldKey, loginIdentifiers)?.switcher ? <LoginIdentifierSwitcher active="username" onSelect={handleSelectIdentifierMode} /> : undefined}
            />
          );
        }
        return wrapWithRemoveButton(
          <FormInput
            id={fieldKey}
            label={label}
            value={stringValue}
            onChange={(value) => handleFieldChange(fieldKey, value)}
            type="text"
          />
        );
    }

  }, [fieldValues, fieldErrors, handleFieldChange, showPassword, t, handleGenerateAliasEmail, handleGenerateRandomEmail, aliasFieldsShownByDefault, generateRandomUsername, isLoginEmailInEmailMode, emailDomains, passwordSettings, itemType, identityEmails, loginIdentifiers, handleSelectIdentifierMode]);

  /**
   * Handle form submission via Enter key.
   */
  const handleFormSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    handleSave();
  }, [handleSave]);

  /**
   * Render section action buttons for alias category.
   */
  const renderSectionActions = useCallback((category: string) => {
    // Only show actions for Alias category when alias fields are shown by default
    if (category === FieldCategories.Alias && aliasFieldsShownByDefault) {
      return (
        <>
          {/* Regenerate button */}
          <button
            type="button"
            onClick={handleGenerateAlias}
            className="p-1.5 text-gray-400 hover:text-primary-500 focus:outline-none"
            title={t('common.generate')}
          >
            <Icon name="refresh" className='w-4 h-4' />
          </button>
        </>
      );
    }
    return null;
  }, [aliasFieldsShownByDefault, handleGenerateAlias, t]);

  if (localLoading || !item) {
    return (
      <div className="flex justify-center items-center p-8">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <form onSubmit={handleFormSubmit} className="space-y-4">
      <div>
        {/* Hidden submit button for native enter-press, grouped with the type selector so it adds no spacing above it. */}
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true">{t('items.saveItem')}</button>
        <ItemTypeSelector
          selectedType={item.ItemType}
          showDropdown={showTypeDropdown}
          onDropdownToggle={setShowTypeDropdown}
          onTypeChange={handleTypeChange}
          actionsMenuOpen={showAdvancedOptions}
          onActionsMenuClose={() => setShowAdvancedOptions(false)}
          actions={hasAdvancedOptions(item) ? (
            <ItemAdvancedOptions isOpen={showAdvancedOptions} onOpenChange={setShowAdvancedOptions} isHiddenFromAutofill={item.IsHiddenFromAutofill ?? false} onHiddenFromAutofillChange={(hidden) => setItem({ ...item, IsHiddenFromAutofill: hidden })} />
          ) : undefined}
        />
      </div>

      {/* Item Name and Primary fields block */}
      <FormSection>
        <ItemNameInput
          inputRef={nameInputRef}
          value={item.Name || ''}
          onChange={(name) => setItem({ ...item, Name: name })}
          error={itemNameErrorMessage(fieldErrors, item.Name)}
          folders={folders}
          selectedFolder={item.FolderId ? { Id: item.FolderId, ManifestId: item.ManifestId } : null}
          onFolderChange={(folder) => setItem({ ...item, FolderId: folder?.Id ?? null, ManifestId: manifestForItemIn(folder, dbContext?.sqliteClient?.getPersonalManifestId()) })}
          logoSlot={
            <ItemLogoPicker
              item={withFormFieldValues(item, fieldValues)}
              pendingSelection={logoSelection}
              faviconSource={resolvedFaviconSource}
              websiteSource={websiteSource}
              isFetching={isFetchingLogo}
              onSelect={selectLogo}
              onFetchFromWebsite={() => void fetchLogoFromWebsite()}
            />
          }
          suggestions={isEditMode || !autoDetectsName(item.ItemType) ? [] : suggestedNames.filter(name => name && name !== item.Name).slice(0, 3)}
        />
        {/* Primary fields (like URL) shown below name */}
        {primaryFields.map(field => (
          <div key={field.FieldKey}>
            {renderFieldInput(
              field.FieldKey,
              t(getFieldLabelKey(field.FieldKey), { defaultValue: field.FieldKey }),
              field.FieldType,
              field.IsHidden,
              field.IsMultiValue
            )}
          </div>
        ))}
      </FormSection>

      {/* Passkey Section - only show in edit mode for items with passkeys */}
      {isEditMode && item.HasPasskey && (
        <PasskeyEditor
          itemId={item.Id}
          manifestId={manifestId!}
          passkeyIdsMarkedForDeletion={passkeyIdsMarkedForDeletion}
          onPasskeyMarkedForDeletion={setPasskeyIdsMarkedForDeletion}
        />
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
        const sectionActions = renderSectionActions(category);

        // Don't render category section if no visible fields and no add button
        if (visibleFields.length === 0 && addableFields.length === 0) {
          return null;
        }

        return (
          <FormSection
            key={category}
            title={
              <div className="flex items-center gap-2">
                <span>{t(titleKey)}</span>
                {highlightedFields.map(field => (
                  <AddFieldButton key={field.FieldKey} label={t(getFieldLabelKey(field.FieldKey), { defaultValue: field.FieldKey })} onClick={() => handleAddOptionalField(field.FieldKey)} />
                ))}
              </div>
            }
            actions={sectionActions || menuFields.length > 0 ? (
              <>
                {sectionActions}
                {menuFields.length > 0 && (
                  <div className="font-normal">
                    <ContextMenu renderTrigger={(triggerProps) => (
                      <AddFieldButton title={t('itemTypes.addField')} onClick={triggerProps.onClick} isMenuOpen={triggerProps.isOpen} />
                    )}>
                      {menuFields.map(field => <MenuItem key={field.FieldKey} onClick={() => handleAddOptionalField(field.FieldKey)}>{t(getFieldLabelKey(field.FieldKey), { defaultValue: field.FieldKey })}</MenuItem>)}
                    </ContextMenu>
                  </div>
                )}
              </>
            ) : undefined}
          >
            {visibleFields.map(field => {
              // Check if this is an optional field that can be removed (manually added, not shown by default)
              const canRemoveField = loginIdentifierField(item.ItemType, field.FieldKey, loginIdentifiers)?.removable ?? (manuallyAddedFields.has(field.FieldKey) && !isFieldShownByDefault(field, item.ItemType));

              return (
                <React.Fragment key={field.FieldKey}>
                  {renderFieldInput(
                    field.FieldKey,
                    t(getFieldLabelKey(field.FieldKey), { defaultValue: field.FieldKey }),
                    field.FieldType,
                    field.IsHidden,
                    field.IsMultiValue,
                    canRemoveField ? (): void => handleRemoveOptionalField(field.FieldKey) : undefined
                  )}
                </React.Fragment>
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
            <button
              type="button"
              onClick={handleRemoveNotesSection}
              className="p-1.5 text-gray-400 hover:text-red-500 focus:outline-none"
              title={t('common.delete')}
            >
              <Icon name="x" className='w-4 h-4' />
            </button>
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

      {/* Custom fields, a card per section, with drag-and-drop reordering */}
      <DraggableCustomFieldsList
        customFields={customFields}
        fieldValues={fieldValues}
        onFieldsReorder={handleCustomFieldsReorder}
        onFieldValueChange={(tempId, value) => handleFieldChange(tempId, value)}
        fieldErrors={fieldErrors}
        onFieldUpdate={handleUpdateCustomField}
        onFieldDelete={handleDeleteCustomField}
        onFieldAdd={handleAddCustomField}
      />
      <CustomFieldModal isOpen={isAddingSection} initialValues={NEW_SECTION} isNew onClose={() => setIsAddingSection(false)} onSubmit={addSection} />

      {/* 2FA TOTP Section */}
      {show2FA && supportsTotp && (
        <TotpEditor
          totpCodes={totpCodes}
          onTotpCodesChange={setTotpCodes}
          originalTotpCodeIds={originalTotpCodeIds}
          isAddFormVisible={totpEditorState.isAddFormVisible}
          formData={totpEditorState.formData}
          onStateChange={setTotpEditorState}
          itemDisplayName={item?.Name || undefined}
          itemUsername={(fieldValues['login.username'] as string) || (fieldValues['login.email'] as string)}
        />
      )}

      {/* Attachments Section */}
      {showAttachments && (
        <AttachmentUploader
          attachments={attachments}
          onAttachmentsChange={setAttachments}
          itemId={isEditMode ? id : undefined}
          manifestId={isEditMode ? manifestId : undefined}
        />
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

      {/* Item type change confirmation */}
      <Modal
        isOpen={removedOnSave.length > 0}
        onClose={() => setRemovedOnSave([])}
        title={t('items.addEdit.typeChangeRemovesFieldsTitle')}
        message={t('items.addEdit.typeChangeRemovesFields', { fields: removedOnSave.map(key => t(key)).join(', ') })}
        confirmText={t('common.confirm')}
        cancelText={t('common.cancel')}
        onConfirm={() => {
          setRemovedOnSave([]);
          void confirmMoveAndSave();
        }}
        variant="danger"
      />

      {/* A new folder that changes who can see the item */}
      {pendingMove && (
        <MoveItemsDialog move={pendingMove} folders={folders} isWorking={isSaving} error={aliasError} onConfirm={() => void saveMovedItem(pendingMove)} onClose={() => setPendingMove(null)} />
      )}

      {/* Saving a login without a username, email or password from a page's autofill popup */}
      <Modal
        id="save-without-login"
        isOpen={confirmSaveWithoutLogin}
        onClose={() => setConfirmSaveWithoutLogin(false)}
        title={t('items.saveItem')}
        message={t('items.addEdit.saveWithoutLoginNotSuggested')}
        confirmText={t('common.save')}
        cancelText={t('common.cancel')}
        onConfirm={() => {
          setConfirmSaveWithoutLogin(false);
          void saveItem();
        }}
      />
    </form>
  );
};

export default ItemAddEdit;
