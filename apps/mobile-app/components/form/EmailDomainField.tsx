import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

import { TaskSheet } from '@/components/common/TaskSheet';
import { LoginIdentifierSwitcher } from '@/components/form/LoginIdentifierSwitcher';
import { OptionListScreen, type OptionListSection } from '@/components/ui/OptionListScreen';
import { useDb } from '@/context/DbContext';

import type { TFunction } from 'i18next';

/**
 * The email domain lists the server published on the last sync.
 */
export type EmailDomains = {
  publicEmailDomains: string[];
  privateEmailDomains: string[];
  hiddenPrivateEmailDomains: string[];
};

export const EMPTY_EMAIL_DOMAINS: EmailDomains = { publicEmailDomains: [], privateEmailDomains: [], hiddenPrivateEmailDomains: [] };

/**
 * The domains new aliases can use as option list sections, private then public, without hidden domains and the disabled placeholder.
 */
export const emailDomainSections = (domains: EmailDomains, t: TFunction): OptionListSection[] => {
  /**
   * Whether a domain may be picked for new aliases.
   */
  const isOffered = (domain: string): boolean => domain !== '' && domain !== 'DISABLED.TLD' && !domains.hiddenPrivateEmailDomains.includes(domain);
  const sections: OptionListSection[] = [
    { title: t('items.privateEmailTitle'), description: t('items.privateEmailDescription'), options: domains.privateEmailDomains.filter(isOffered).map(domain => ({ value: domain, label: domain })) },
    { title: t('items.publicEmailTitle'), description: t('items.publicEmailDescription'), options: domains.publicEmailDomains.filter(isOffered).map(domain => ({ value: domain, label: domain })) },
  ];
  return sections.filter(section => section.options.length > 0);
};

/**
 * Whether the domain is one the server serves aliases for.
 */
const isAliasDomain = (domain: string, domains: EmailDomains): boolean =>
  domains.publicEmailDomains.includes(domain) || domains.privateEmailDomains.includes(domain) || domains.hiddenPrivateEmailDomains.includes(domain);

type EmailDomainFieldProps = {
  value: string;
  onChange: (value: string) => void;
  domains: EmailDomains;
  error?: string;
  required?: boolean;
  label: string;
  /** Optional callback for remove button - when provided, shows X button in label row */
  onRemove?: () => void;
  /** Optional testID for the text input */
  testID?: string;
  /** Optional: default to email mode (free text) instead of alias mode (domain chooser). Defaults to false. */
  defaultEmailMode?: boolean;
  /** Optional callback to generate an email alias, on the given domain when set (the domain the user picked) or else the default domain. */
  onGenerateAlias?: (domain?: string) => void;
  /** When set, the label row is the "Username / Email / Alias" switcher, and picking Username calls this. */
  onSelectUsername?: () => void;
}

/**
 * Email domain field component with domain chooser functionality for React Native.
 * Allows users to select from private/public domains or enter custom email addresses.
 */
export const EmailDomainField: React.FC<EmailDomainFieldProps> = ({
  value,
  onChange,
  domains,
  error,
  required = false,
  label,
  onRemove,
  testID,
  defaultEmailMode = false,
  onGenerateAlias,
  onSelectUsername
}) => {
  const { t } = useTranslation();
  const colors = useColors();
  const dbContext = useDb();
  const { publicEmailDomains, privateEmailDomains, hiddenPrivateEmailDomains } = domains;

  const [isCustomDomain, setIsCustomDomain] = useState(() => {
    const at = value.indexOf('@');
    return at >= 0 ? !isAliasDomain(value.substring(at + 1), domains) : defaultEmailMode;
  });
  const [localPart, setLocalPart] = useState('');
  const [selectedDomain, setSelectedDomain] = useState('');
  const [isModalVisible, setIsModalVisible] = useState(false);

  /**
   * Tracks whether the user explicitly toggled mode via buttons.
   * While true, the value useEffect skips auto-detection of isCustomDomain.
   */
  const modeToggledByUser = useRef(false);

  // Private domains that are available to the user to pick from
  const selectablePrivateEmailDomains = useMemo(() => {
    return privateEmailDomains.filter(domain => !hiddenPrivateEmailDomains.includes(domain));
  }, [privateEmailDomains, hiddenPrivateEmailDomains]);

  // Check if private domains are available and valid
  const showPrivateDomains = useMemo(() => {
    return selectablePrivateEmailDomains.length > 0 &&
           !(selectablePrivateEmailDomains.length === 1 && (selectablePrivateEmailDomains[0] === 'DISABLED.TLD' || selectablePrivateEmailDomains[0] === ''));
  }, [selectablePrivateEmailDomains]);

  // Track previous defaultEmailMode to detect prop changes (e.g., when item type changes)
  const prevDefaultEmailModeRef = useRef(defaultEmailMode);

  // When defaultEmailMode changes (e.g., item type switched from Login to Alias),
  // update the mode and load the user's configured default domain
  useEffect(() => {
    // Only act when defaultEmailMode actually changed
    if (prevDefaultEmailModeRef.current === defaultEmailMode) {
      return;
    }
    prevDefaultEmailModeRef.current = defaultEmailMode;

    // If switching to alias mode (defaultEmailMode = false) and we don't have a value with a domain
    if (!defaultEmailMode && (!value || !value.includes('@'))) {
      modeToggledByUser.current = false;
      setIsCustomDomain(false);

      // Load the user's configured default domain
      const loadDefaultDomain = async (): Promise<void> => {
        const userDefaultDomain = await dbContext.sqliteClient?.getDefaultEmailDomain();
        if (userDefaultDomain) {
          setSelectedDomain(userDefaultDomain);
        }
      };
      loadDefaultDomain();
    }
  }, [defaultEmailMode, value, dbContext.sqliteClient]);

  // Initialize state from value prop
  useEffect(() => {
    if (!value) {
      // Value is empty - clear local part but preserve selected domain
      setLocalPart('');
      // Only set default domain if none is selected yet (initial load)
      if (!selectedDomain) {
        // Load the user's configured default domain
        const loadDefaultDomain = async (): Promise<void> => {
          const userDefaultDomain = await dbContext.sqliteClient?.getDefaultEmailDomain();
          if (userDefaultDomain) {
            setSelectedDomain(userDefaultDomain);
          } else if (showPrivateDomains && selectablePrivateEmailDomains[0]) {
            setSelectedDomain(selectablePrivateEmailDomains[0]);
          } else if (publicEmailDomains[0]) {
            setSelectedDomain(publicEmailDomains[0]);
          }
        };
        loadDefaultDomain();
      }
      return;
    }

    if (value.includes('@')) {
      const [local, domain] = value.split('@');
      setLocalPart(local);
      setSelectedDomain(domain);

      /*
       * Auto-detect mode based on domain recognition, but only if the user
       * hasn't explicitly toggled mode via the Email/Alias buttons.
       */
      if (!modeToggledByUser.current) {
        setIsCustomDomain(!isAliasDomain(domain, domains));
      }
    } else {
      setLocalPart(value);
      // Don't reset isCustomDomain here - preserve the current mode

      // Set default domain if not already set
      if (!selectedDomain && !value.includes('@')) {
        // Load the user's configured default domain
        const loadDefaultDomain = async (): Promise<void> => {
          const userDefaultDomain = await dbContext.sqliteClient?.getDefaultEmailDomain();
          if (userDefaultDomain) {
            setSelectedDomain(userDefaultDomain);
          } else if (showPrivateDomains && selectablePrivateEmailDomains[0]) {
            setSelectedDomain(selectablePrivateEmailDomains[0]);
          } else if (publicEmailDomains[0]) {
            setSelectedDomain(publicEmailDomains[0]);
          }
        };
        loadDefaultDomain();
      }
    }
  }, [value, domains, publicEmailDomains, selectablePrivateEmailDomains, showPrivateDomains, selectedDomain, dbContext.sqliteClient]);

  // Handle local part changes
  const handleLocalPartChange = useCallback((newText: string) => {
    modeToggledByUser.current = false;

    // If in custom domain mode, always pass through the full value
    if (isCustomDomain) {
      onChange(newText);
      // Stay in custom domain mode - don't auto-switch back
      return;
    }

    // Check if new value contains '@' symbol, if so, switch to custom domain mode
    if (newText.includes('@')) {
      setIsCustomDomain(true);
      onChange(newText);
      return;
    }

    setLocalPart(newText);
    // If the local part is empty, treat the whole field as empty
    if (!newText || newText.trim() === '') {
      onChange('');
    } else if (selectedDomain) {
      onChange(`${newText}@${selectedDomain}`);
    }
  }, [isCustomDomain, selectedDomain, onChange]);

  // Select a domain from the modal
  const selectDomain = useCallback((domain: string) => {
    setSelectedDomain(domain);
    const cleanLocalPart = localPart.includes('@') ? localPart.split('@')[0] : localPart;
    // If the local part is empty, treat the whole field as empty
    if (!cleanLocalPart || cleanLocalPart.trim() === '') {
      onChange('');
    } else {
      onChange(`${cleanLocalPart}@${domain}`);
    }
    setIsCustomDomain(false);
    setIsModalVisible(false);
  }, [localPart, onChange]);

  // Toggle between custom domain and domain chooser
  const toggleCustomDomain = useCallback(async () => {
    modeToggledByUser.current = true;
    const newIsCustom = !isCustomDomain;
    setIsCustomDomain(newIsCustom);

    if (newIsCustom) {
      // Switching to custom domain mode (free text / normal email).
      // Clear the value so the user starts fresh with a regular email address.
      onChange('');
      setLocalPart('');
    } else {
      // Switching to domain chooser mode - clear old email-mode value.
      // Load the user's configured default domain
      const userDefaultDomain = await dbContext.sqliteClient?.getDefaultEmailDomain();
      const defaultDomain = userDefaultDomain ||
        (showPrivateDomains && selectablePrivateEmailDomains[0] ? selectablePrivateEmailDomains[0] : publicEmailDomains[0]);
      if (defaultDomain) {
        setSelectedDomain(defaultDomain);
      }
      setLocalPart('');
      onChange('');

      if (onGenerateAlias) {
        onGenerateAlias();
      }
    }
  }, [isCustomDomain, showPrivateDomains, publicEmailDomains, selectablePrivateEmailDomains, onChange, onGenerateAlias, dbContext.sqliteClient]);

  const styles = StyleSheet.create({
    domainAt: {
      color: colors.textMuted,
      fontSize: 16,
      marginRight: 2,
    },
    domainButton: {
      alignItems: 'center',
      backgroundColor: colors.accentBackground,
      borderBottomRightRadius: 8,
      borderColor: error ? colors.errorBorder : colors.accentBorder,
      borderLeftWidth: 0,
      borderTopRightRadius: 8,
      borderWidth: 1,
      flexDirection: 'row',
      justifyContent: 'center',
      paddingHorizontal: 12,
    },
    domainButtonNoRoundRight: {
      borderBottomRightRadius: 0,
      borderTopRightRadius: 0,
    },
    generateButton: {
      alignItems: 'center',
      backgroundColor: colors.accentBackground,
      borderBottomRightRadius: 8,
      borderColor: error ? colors.errorBorder : colors.accentBorder,
      borderLeftWidth: 0,
      borderTopRightRadius: 8,
      borderWidth: 1,
      justifyContent: 'center',
      paddingHorizontal: 10,
    },
    domainButtonText: {
      color: colors.text,
      fontSize: 16,
    },
    errorText: {
      color: colors.errorText,
      fontSize: 12,
      marginTop: 4,
    },
    inputContainer: {
      alignItems: 'stretch',
      flexDirection: 'row',
    },
    label: {
      color: colors.textMuted,
      fontSize: 12,
    },
    labelContainer: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 4,
    },
    switcherContainer: {
      alignItems: 'center',
      flexDirection: 'row',
    },
    switcherButton: {
      fontSize: 14,
      fontWeight: '600',
    },
    switcherButtonActive: {
      color: colors.primary,
      fontWeight: '600',
    },
    switcherButtonInactive: {
      color: colors.textMuted,
      fontWeight: '400',
      opacity: 0.5,
    },
    switcherSeparator: {
      color: colors.textMuted,
      fontSize: 14,
      marginHorizontal: 6,
    },
    removeButton: {
      padding: 4,
    },
    requiredAsterisk: {
      color: colors.errorText,
    },
    textInput: {
      backgroundColor: colors.background,
      borderBottomLeftRadius: 8,
      borderColor: error ? colors.errorBorder : colors.accentBorder,
      borderRadius: isCustomDomain ? 8 : 0,
      borderTopLeftRadius: 8,
      borderWidth: 1,
      color: colors.text,
      flex: 1,
      fontSize: 16,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
  });

  return (
    <View>
      <View style={styles.labelContainer}>
        {onSelectUsername ? (
          <LoginIdentifierSwitcher active={isCustomDomain ? 'email' : 'alias'} onSelect={(mode) => mode === 'username' ? onSelectUsername() : void toggleCustomDomain()} />
        ) : (
          <View style={styles.switcherContainer}>
            <TouchableOpacity
              onPress={isCustomDomain ? undefined : toggleCustomDomain}
              disabled={isCustomDomain}
            >
              <Text style={[
                styles.switcherButton,
                isCustomDomain ? styles.switcherButtonActive : styles.switcherButtonInactive
              ]}>
                {t('common.email')}
              </Text>
            </TouchableOpacity>
            <Text style={styles.switcherSeparator}>/</Text>
            <TouchableOpacity
              onPress={!isCustomDomain ? undefined : toggleCustomDomain}
              disabled={!isCustomDomain}
            >
              <Text style={[
                styles.switcherButton,
                !isCustomDomain ? styles.switcherButtonActive : styles.switcherButtonInactive
              ]}>
                {t('common.alias')}
              </Text>
            </TouchableOpacity>
            {required && <Text style={styles.requiredAsterisk}> *</Text>}
          </View>
        )}
        {onRemove && (
          <TouchableOpacity style={styles.removeButton} onPress={onRemove}>
            <MaterialIcons name="close" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.inputContainer}>
        <TextInput
          style={styles.textInput}
          value={isCustomDomain ? value : localPart}
          onChangeText={handleLocalPartChange}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          multiline={false}
          numberOfLines={1}
          testID={testID}
          accessibilityLabel={testID}
        />

        {!isCustomDomain && (
          <TouchableOpacity
            style={[styles.domainButton, onGenerateAlias ? styles.domainButtonNoRoundRight : null]}
            onPress={() => setIsModalVisible(true)}
          >
            <Text style={styles.domainAt}>@</Text>
            <Text style={styles.domainButtonText} numberOfLines={1}>
              {selectedDomain}
            </Text>
          </TouchableOpacity>
        )}

        {!isCustomDomain && onGenerateAlias && (
          <TouchableOpacity
            style={styles.generateButton}
            onPress={() => onGenerateAlias(selectedDomain || undefined)}
            accessibilityLabel={t('common.generate')}
          >
            <MaterialIcons name="refresh" size={20} color={colors.primary} />
          </TouchableOpacity>
        )}
      </View>

      {error && <Text style={styles.errorText}>{error}</Text>}

      <TaskSheet isOpen={isModalVisible && !isCustomDomain} onClose={() => setIsModalVisible(false)} title={t('items.selectEmailDomain')} testID="email-domain-sheet">
        <OptionListScreen inTaskSheet sections={emailDomainSections(domains, t)} selected={selectedDomain} onSelect={selectDomain} testID="email-domain" />
      </TaskSheet>
    </View>
  );
};
