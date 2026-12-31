import * as RustCore from '@aliasvault/client/rust/RustCore';
import { useState, useEffect, useCallback, useRef } from 'react';

import { logFailure } from '@/utils/Diagnostics';

import type { PasswordSettings } from '@aliasvault/models/vault';

/**
 * Value returned by {@link usePasswordConfig}.
 */
export interface IPasswordConfig {
  settings: PasswordSettings;
  previewPassword: string;
  dicewareLanguages: string[];
  handleSettingChange: (key: keyof PasswordSettings, value: boolean | number | string) => void;
  handleRefreshPreview: () => void;
  reset: (settings: PasswordSettings) => void;
}

/**
 * Shared state + preview logic for the password generator UI.
 * 
 * @param initialSettings - The settings to start from.
 * @param onSettingsChange - Optional callback fired with the full settings on every change.
 * @returns The password config state and handlers.
 */
export function usePasswordConfig(
  initialSettings: PasswordSettings,
  onSettingsChange?: (settings: PasswordSettings) => void
): IPasswordConfig {
  const [settings, setSettings] = useState<PasswordSettings>(initialSettings);
  const [previewPassword, setPreviewPassword] = useState<string>('');
  const [dicewareLanguages, setDicewareLanguages] = useState<string[]>([]);
  const seedRef = useRef<string>('');

  const generatePreview = useCallback(async (currentSettings: PasswordSettings, currentSeed: string): Promise<void> => {
    try {
      const password = await RustCore.generatePasswordPreview(currentSettings, currentSeed);
      setPreviewPassword(password);
    } catch (error) {
      logFailure('Error generating preview password', error);
      setPreviewPassword('');
    }
  }, []);

  // Initialize the seed + preview once on mount.
  useEffect(() => {
    seedRef.current = RustCore.generateSeed();
    void generatePreview(initialSettings, seedRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load the available Diceware languages once.
  useEffect(() => {
    let cancelled = false;
    void RustCore.getDicewareLanguages().then((languages) => {
      if (!cancelled) {
        setDicewareLanguages(languages);
      }
    });
    return (): void => {
      cancelled = true;
    };
  }, []);

  const handleSettingChange = useCallback((key: keyof PasswordSettings, value: boolean | number | string) => {
    setSettings((prev): PasswordSettings => {
      const newSettings = { ...prev, [key]: value };
      // Reuse the stable seed so only the changed option affects the preview.
      void generatePreview(newSettings, seedRef.current);
      onSettingsChange?.(newSettings);
      return newSettings;
    });
  }, [generatePreview, onSettingsChange]);

  const handleRefreshPreview = useCallback(() => {
    seedRef.current = RustCore.generateSeed();
    setSettings((prev): PasswordSettings => {
      void generatePreview(prev, seedRef.current);
      return prev;
    });
  }, [generatePreview]);

  const reset = useCallback((newSettings: PasswordSettings) => {
    seedRef.current = RustCore.generateSeed();
    setSettings(newSettings);
    void generatePreview(newSettings, seedRef.current);
  }, [generatePreview]);

  return {
    settings,
    previewPassword,
    dicewareLanguages,
    handleSettingChange,
    handleRefreshPreview,
    reset
  };
}
