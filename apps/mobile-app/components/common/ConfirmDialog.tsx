import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';

/**
 * Button configuration for confirm dialog.
 */
export interface IConfirmDialogButton {
  /** Button label text. */
  text: string;
  /** Button style - determines appearance. */
  style?: 'default' | 'cancel' | 'destructive';
  /** Callback when button is pressed. Can be async. */
  onPress?: () => void | Promise<void>;
}

interface IConfirmDialogProps {
  /** Whether the dialog is visible. */
  isVisible: boolean;
  /** Dialog title. */
  title: string;
  /** Dialog message/description. */
  message: string;
  /** Array of buttons to display. */
  buttons: IConfirmDialogButton[];
  /** Callback when dialog is closed (via a button, back or a tap outside). */
  onClose: () => void;
}

/**
 * Show the native alert (a Material dialog on Android, at most three buttons); back or a tap outside runs the cancel button, or the only button.
 */
export function showNativeDialog(title: string, message: string, buttons: IConfirmDialogButton[], onClose?: () => void): void {
  /**
   * Run a button's action, then close.
   */
  const run = (button?: IConfirmDialogButton): void => {
    const result = button?.onPress?.();
    if (result instanceof Promise) {
      result.catch((error) => console.error('Dialog button action error:', error));
    }
    onClose?.();
  };

  const dismissButton = buttons.find(button => button.style === 'cancel') ?? (buttons.length === 1 ? buttons[0] : undefined);
  Alert.alert(title, message || undefined, buttons.map(button => ({ text: button.text, style: button.style, onPress: () => run(button) })), { cancelable: dismissButton !== undefined, onDismiss: () => run(dismissButton) });
}

/**
 * Native confirm dialog, shown once each time `isVisible` turns true.
 *
 * Usage:
 * ```tsx
 * <ConfirmDialog
 *   isVisible={showConfirm}
 *   title="Delete Item"
 *   message="Are you sure you want to delete this item?"
 *   buttons={[
 *     { text: 'Cancel', style: 'cancel', onPress: () => setShowConfirm(false) },
 *     { text: 'Delete', style: 'destructive', onPress: handleDelete },
 *   ]}
 *   onClose={() => setShowConfirm(false)}
 * />
 * ```
 */
export const ConfirmDialog: React.FC<IConfirmDialogProps> = ({ isVisible, title, message, buttons, onClose }) => {
  const isShownRef = useRef(false);

  useEffect(() => {
    if (!isVisible) {
      isShownRef.current = false;
      return;
    }
    if (!isShownRef.current) {
      isShownRef.current = true;
      showNativeDialog(title, message, buttons, onClose);
    }
  }, [isVisible, title, message, buttons, onClose]);

  return null;
};

export default ConfirmDialog;
