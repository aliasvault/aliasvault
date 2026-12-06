import { sendMessage } from '@/utils/messaging/ExtensionMessaging';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';

/**
 * Copy an item's current TOTP code to the clipboard (only when the user has the copy-on-fill
 * setting enabled, which is the default).
 *
 * @param item - The item being filled, named by its manifest and id.
 */
export async function copyTotpToClipboardIfEnabled(item: ItemRef): Promise<void> {
  try {
    if (!(await sendMessage('CONTENT_GET_SETTINGS')).autoCopyTotpOnAutofill) {
      return;
    }

    // Generate TOTP code via background
    const response = await sendMessage('AUTOFILL_TOTP_GENERATE_CODE', { itemId: item.Id, manifestId: item.ManifestId });

    if (!response.success || !response.code) {
      return;
    }

    await navigator.clipboard.writeText(response.code);

    // Notify background script that clipboard was copied to start countdown
    sendMessage('CLIPBOARD_COPIED').catch(() => {
      // Ignore errors as background script might not be ready
    });
  } catch {
    // Silently fail if the TOTP code is not available.
  }
}
