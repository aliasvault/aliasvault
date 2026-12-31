import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { MenuView } from '@react-native-menu/menu';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';

import type { PasswordSettings, PasswordGeneratorType, DicewareCapitalization, DicewareSeparator, DicewareSalt } from '@aliasvault/models/vault';
import { getLanguageInfo, resolveDefaultLanguage } from '@aliasvault/i18n/languages';
import { MIN_WORD_COUNT, MAX_WORD_COUNT, DEFAULT_WORD_COUNT } from '@aliasvault/models/defaults';
import { sliderToLength, lengthToSlider, SLIDER_MIN, SLIDER_MAX } from '@aliasvault/client/utilities/PasswordLengthSlider';
import * as RustCore from '@aliasvault/client/rust/RustCore';

import { useColors } from '@/hooks/useColorScheme';

import { ThemedText } from '@/components/themed/ThemedText';
import { UiIcon } from '@/components/ui/UiIcon';

const CAPITALIZATION_OPTIONS: DicewareCapitalization[] = ['Lowercase', 'TitleCase', 'Uppercase'];
const SEPARATOR_OPTIONS: DicewareSeparator[] = ['Dash', 'Space', 'Underscore', 'Dot', 'None'];
const SALT_OPTIONS: DicewareSalt[] = ['None', 'Prefix', 'Sprinkle', 'Suffix'];

/** One option of a menu row: the stored value and its label. */
type MenuOption<T extends string> = { value: T; label: string };

interface IPasswordGeneratorPanelProps {
  initialSettings: PasswordSettings;
  onSettingsChange: (settings: PasswordSettings) => void;
  onPreviewChange?: (password: string) => void;
  /** The color of the cards; defaults to the raised modal surface. */
  raisedColor?: string;
}

/**
 * Shared password generator configuration panel (preview, type switcher, type options).
 */
export function PasswordGeneratorPanel({ initialSettings, onSettingsChange, onPreviewChange, raisedColor }: IPasswordGeneratorPanelProps): React.ReactNode {
  const colors = useColors();
  const cardColor = raisedColor ?? colors.modalSurfaceRaised;
  const { t, i18n } = useTranslation();

  const [settings, setSettings] = useState<PasswordSettings>(initialSettings);
  const settingsRef = useRef<PasswordSettings>(initialSettings);
  const [previewPassword, setPreviewPassword] = useState<string>('');
  const [dicewareLanguages, setDicewareLanguages] = useState<string[]>([]);
  const [lengthSlider, setLengthSlider] = useState<number>(lengthToSlider(initialSettings.Length));
  const seedRef = useRef<string>('');

  const isDiceware = settings.Type === 'diceware';
  const currentLanguage = (settings.Language && settings.Language.length > 0) ? settings.Language : resolveDefaultLanguage(i18n.language, dicewareLanguages);

  const generatePreview = useCallback(async (currentSettings: PasswordSettings, seed: string): Promise<void> => {
    try {
      const password = await RustCore.generatePasswordPreview(currentSettings, seed);
      setPreviewPassword(password);
      onPreviewChange?.(password);
    } catch (error) {
      console.error('Error generating preview password:', error);
    }
  }, [onPreviewChange]);

  // Initialize the seed + preview on mount, and load the available languages.
  useEffect(() => {
    seedRef.current = RustCore.generateSeed();
    void generatePreview(initialSettings, seedRef.current);
    let cancelled = false;
    void RustCore.getDicewareLanguages().then((languages) => {
      if (!cancelled) {
        setDicewareLanguages(languages);
      }
    });
    return (): void => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Apply a settings change: update local state, notify the parent, and regenerate the preview with
   * the stable seed so only the changed option affects the output.
   */
  const applyChange = useCallback((changed: Partial<PasswordSettings>): void => {
    const next = { ...settingsRef.current, ...changed };
    settingsRef.current = next;
    setSettings(next);
    onSettingsChange(next);
    void generatePreview(next, seedRef.current);
  }, [generatePreview, onSettingsChange]);

  /**
   * Draw a fresh seed and regenerate the preview (a genuinely new password).
   */
  const handleRefreshPreview = useCallback((): void => {
    seedRef.current = RustCore.generateSeed();
    void generatePreview(settings, seedRef.current);
  }, [generatePreview, settings]);

  const handleLengthSlider = useCallback((value: number): void => {
    setLengthSlider(value);
    applyChange({ Length: sliderToLength(value) });
  }, [applyChange]);

  const styles = useMemo(() => StyleSheet.create({
    card: {
      backgroundColor: cardColor,
      borderRadius: 10,
      marginBottom: 16,
      paddingHorizontal: 16,
    },
    chip: {
      backgroundColor: colors.modalSurface,
      borderColor: colors.accentBorder,
      borderRadius: 6,
      borderWidth: 1,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    chipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    chipText: {
      color: colors.text,
      fontSize: 14,
    },
    excludedDescription: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 18,
      marginTop: 8,
    },
    excludedInput: {
      backgroundColor: colors.modalSurface,
      borderColor: colors.accentBorder,
      borderRadius: 6,
      borderWidth: 1,
      color: colors.text,
      fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
      fontSize: 15,
      marginTop: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    excludedSection: {
      paddingBottom: 14,
      paddingTop: 10,
    },
    optionRow: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: 10,
    },
    previewContainer: {
      alignItems: 'center',
      backgroundColor: cardColor,
      borderColor: colors.accentBorder,
      borderRadius: 6,
      borderWidth: 1,
      flexDirection: 'row',
      marginBottom: 16,
    },
    previewText: {
      color: colors.text,
      flex: 1,
      fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
      fontSize: 14,
      padding: 12,
      textAlign: 'center',
    },
    refreshButton: {
      borderLeftColor: colors.accentBorder,
      borderLeftWidth: 1,
      padding: 10,
    },
    rowDivider: {
      borderTopColor: colors.accentBorder,
      borderTopWidth: StyleSheet.hairlineWidth,
    },
    sectionLabel: {
      color: colors.textMuted,
      fontSize: 13,
      marginBottom: 4,
    },
    slider: {
      height: 40,
      width: '100%',
    },
    sliderHeader: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 8,
    },
    sliderLabel: {
      color: colors.text,
      fontSize: 16,
    },
    sliderSection: {
      marginBottom: 8,
      paddingTop: 12,
    },
    sliderValue: {
      color: colors.primary,
      fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
      fontSize: 16,
      fontWeight: '600',
    },
    tab: {
      alignItems: 'center',
      borderRadius: 7,
      flex: 1,
      paddingVertical: 8,
    },
    tabActive: {
      backgroundColor: colors.primary,
    },
    tabRow: {
      backgroundColor: cardColor,
      borderRadius: 10,
      flexDirection: 'row',
      marginBottom: 16,
      padding: 4,
    },
    tabText: {
      color: colors.textMuted,
      fontSize: 15,
      fontWeight: '500',
    },
    tabTextActive: {
      color: colors.primarySurfaceText,
    },
    toggleRow: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: 10,
    },
    valuePill: {
      alignItems: 'center',
      backgroundColor: colors.modalSurface,
      borderColor: colors.accentBorder,
      borderRadius: 6,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    valuePillText: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '500',
    },
  }), [colors, cardColor]);

  /**
   * The options of a diceware setting, labelled in the UI language.
   */
  const dicewareOptions = <T extends string>(group: 'Capitalization' | 'Separator' | 'Salt', values: T[]): MenuOption<T>[] =>
    values.map(value => ({ value, label: value === 'None' ? t('common.none') : t(`items.diceware${group}Option.${value}`) }));

  // Until the wordlists are loaded, the menu holds only the current language so the pill already shows it.
  const languageOptions: MenuOption<string>[] = (dicewareLanguages.length > 0 ? dicewareLanguages : [currentLanguage]).map(code => ({ value: code, label: `${getLanguageInfo(code).flag} ${getLanguageInfo(code).label}` }));

  /**
   * A labelled row whose value pill opens a native menu of the options, with a check on the current one.
   */
  const renderMenuRow = <T extends string>(label: string, options: MenuOption<T>[], selected: string, onSelect: (value: T) => void, testID: string): React.ReactNode => {
    const current = options.find(option => option.value.toLowerCase() === selected.toLowerCase());
    return (
      <View style={[styles.optionRow, styles.rowDivider]}>
        <ThemedText style={styles.sliderLabel}>{label}</ThemedText>
        <MenuView actions={options.map((option, index) => ({ id: String(index), title: option.label, state: option === current ? 'on' : 'off' }))} onPressAction={({ nativeEvent }) => onSelect(options[Number(nativeEvent.event)].value)}>
          <View style={styles.valuePill} accessible accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{ text: current?.label }} testID={testID}>
            <ThemedText style={styles.valuePillText}>{current?.label}</ThemedText>
            <UiIcon name="chevron-down" size={14} color={colors.textMuted} />
          </View>
        </MenuView>
      </View>
    );
  };

  return (
    <View>
      {/* Type switcher (Basic | Passphrase). */}
      <View style={styles.tabRow}>
        {(['basic', 'diceware'] as PasswordGeneratorType[]).map((mode) => {
          const active = (settings.Type ?? 'basic') === mode;
          return (
            <TouchableOpacity
              key={mode}
              style={[styles.tab, active && styles.tabActive]}
              onPress={() => applyChange({ Type: mode })}
              activeOpacity={0.7}
            >
              <ThemedText style={[styles.tabText, active && styles.tabTextActive]}>
                {mode === 'basic' ? t('common.password') : t('items.passwordTypeDiceware')}
              </ThemedText>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Preview. */}
      <View style={styles.previewContainer}>
        {/* Wraps across lines so long generated passwords stay fully readable. */}
        <ThemedText style={styles.previewText} selectable>
          {previewPassword}
        </ThemedText>
        <TouchableOpacity style={styles.refreshButton} onPress={handleRefreshPreview} activeOpacity={0.7}>
          <Ionicons name="refresh" size={20} color={colors.primary} />
        </TouchableOpacity>
      </View>

      {!isDiceware ? (
        <View style={styles.card}>
          {/* Length slider. */}
          <View style={styles.sliderSection}>
            <View style={styles.sliderHeader}>
              <ThemedText style={styles.sliderLabel}>{t('items.passwordLength')}</ThemedText>
              <ThemedText style={styles.sliderValue}>{settings.Length}</ThemedText>
            </View>
            <Slider
              style={styles.slider}
              minimumValue={SLIDER_MIN}
              maximumValue={SLIDER_MAX}
              value={lengthSlider}
              onValueChange={handleLengthSlider}
              minimumTrackTintColor={colors.primary}
              maximumTrackTintColor={colors.accentBorder}
              thumbTintColor={colors.primary}
            />
          </View>

          {/* Character-class toggles. */}
          {([
            ['UseLowercase', t('items.includeLowercase')],
            ['UseUppercase', t('items.includeUppercase')],
            ['UseNumbers', t('items.includeNumbers')],
            ['UseSpecialChars', t('items.includeSpecialChars')],
            ['UseNonAmbiguousChars', t('items.avoidAmbiguousChars')],
          ] as [keyof PasswordSettings, string][]).map(([key, label]) => (
            <View key={key} style={[styles.toggleRow, styles.rowDivider]}>
              <ThemedText style={styles.sliderLabel}>{label}</ThemedText>
              <TouchableOpacity
                style={[styles.chip, settings[key] ? styles.chipActive : null]}
                onPress={() => applyChange({ [key]: !settings[key] } as Partial<PasswordSettings>)}
                activeOpacity={0.7}
              >
                <ThemedText style={styles.chipText}>
                  {settings[key] ? t('common.enabled') : t('common.disabled')}
                </ThemedText>
              </TouchableOpacity>
            </View>
          ))}

          {/* Excluded characters. */}
          <View style={[styles.excludedSection, styles.rowDivider]}>
            <ThemedText style={styles.sliderLabel}>{t('items.excludedCharsLabel')}</ThemedText>
            <TextInput
              style={styles.excludedInput}
              value={settings.ExcludedChars ?? ''}
              onChangeText={(text) => applyChange({ ExcludedChars: text })}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              testID="excluded-chars-input"
            />
            <ThemedText style={styles.excludedDescription}>{t('items.excludedCharsDescription')}</ThemedText>
          </View>
        </View>
      ) : (
        <View style={styles.card}>
          {/* Word count slider. */}
          <View style={styles.sliderSection}>
            <View style={styles.sliderHeader}>
              <ThemedText style={styles.sliderLabel}>{t('items.wordCount')}</ThemedText>
              <ThemedText style={styles.sliderValue}>{settings.WordCount ?? DEFAULT_WORD_COUNT}</ThemedText>
            </View>
            <Slider
              style={styles.slider}
              minimumValue={MIN_WORD_COUNT}
              maximumValue={MAX_WORD_COUNT}
              step={1}
              value={settings.WordCount ?? DEFAULT_WORD_COUNT}
              onValueChange={(value) => applyChange({ WordCount: Math.round(value) })}
              minimumTrackTintColor={colors.primary}
              maximumTrackTintColor={colors.accentBorder}
              thumbTintColor={colors.primary}
            />
          </View>

          {renderMenuRow(t('items.capitalization'), dicewareOptions('Capitalization', CAPITALIZATION_OPTIONS), settings.Capitalization ?? 'Lowercase', value => applyChange({ Capitalization: value }), 'diceware-capitalization')}
          {renderMenuRow(t('items.separator'), dicewareOptions('Separator', SEPARATOR_OPTIONS), settings.Separator ?? 'Dash', value => applyChange({ Separator: value }), 'diceware-separator')}
          {renderMenuRow(t('items.salt'), dicewareOptions('Salt', SALT_OPTIONS), settings.Salt ?? 'None', value => applyChange({ Salt: value }), 'diceware-salt')}
          {renderMenuRow(t('items.passphraseLanguage'), languageOptions, currentLanguage, value => applyChange({ Language: value }), 'diceware-language')}
        </View>
      )}
    </View>
  );
}
