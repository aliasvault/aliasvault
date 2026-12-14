import React, { createContext, useContext, useMemo, useEffect } from 'react';

import { showNativeDialog, type IConfirmDialogButton } from '@/components/common/ConfirmDialog';
import { dialogEventEmitter } from '@/events/DialogEventEmitter';
import i18n from '@/i18n';

interface DialogContextValue {
  /**
   * Show a simple alert with an OK button.
   */
  showAlert: (title: string, message: string, onOk?: () => void) => void;

  /**
   * Show a confirm dialog with Cancel and a custom action button.
   */
  showConfirm: (
    title: string,
    message: string,
    confirmText: string,
    onConfirm: () => void | Promise<void>,
    options?: {
      cancelText?: string;
      confirmStyle?: 'default' | 'destructive';
    }
  ) => void;

  /**
   * Show a custom dialog with any buttons (at most three).
   */
  showDialog: (title: string, message: string, buttons: IConfirmDialogButton[]) => void;
}

const DialogContext = createContext<DialogContextValue | null>(null);

/**
 * Hook to access the dialog service.
 *
 * Usage:
 * ```tsx
 * const { showAlert, showConfirm } = useDialog();
 *
 * // Simple alert
 * showAlert(t('common.error'), t('auth.errors.enterPassword'));
 *
 * // Confirm dialog
 * showConfirm(
 *   t('items.deleteItem'),
 *   t('items.deleteConfirm'),
 *   t('common.delete'),
 *   async () => { await deleteItem(); },
 *   { confirmStyle: 'destructive' }
 * );
 * ```
 */
export function useDialog(): DialogContextValue {
  const context = useContext(DialogContext);
  if (!context) {
    throw new Error('useDialog must be used within a DialogProvider');
  }
  return context;
}

interface DialogProviderProps {
  children: React.ReactNode;
}

/**
 * Provider of the dialog service: native alerts on both platforms (a Material dialog on Android).
 * Add this near the root of your app (e.g., in _layout.tsx).
 */
export function DialogProvider({ children }: DialogProviderProps): React.ReactNode {
  // Subscribe to dialog events from outside React (e.g., AuthContext logout)
  useEffect(() => dialogEventEmitter.subscribe((title, message) => {
    showNativeDialog(title, message, [{ text: i18n.t('common.ok'), style: 'default' }]);
  }), []);

  const contextValue = useMemo((): DialogContextValue => ({
    showAlert: (title, message, onOk): void => {
      showNativeDialog(title, message, [{ text: i18n.t('common.ok'), style: 'default', onPress: onOk }]);
    },
    showConfirm: (title, message, confirmText, onConfirm, options): void => {
      showNativeDialog(title, message, [
        { text: options?.cancelText ?? i18n.t('common.cancel'), style: 'cancel' },
        { text: confirmText, style: options?.confirmStyle ?? 'default', onPress: onConfirm },
      ]);
    },
    showDialog: (title, message, buttons): void => {
      showNativeDialog(title, message, buttons);
    },
  }), []);

  return (
    <DialogContext.Provider value={contextValue}>
      {children}
    </DialogContext.Provider>
  );
}

export default DialogProvider;
