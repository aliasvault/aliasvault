import { useEffect, useState } from 'react';

import { StorageKeys } from '@/utils/constants/storageKeys';
import { DefaultPasswordManager } from '@/utils/DefaultPasswordManager';

import { storage } from '#imports';

/**
 * Whether the reminder to disable the browser's own autofill is shown; updates when it is turned on, off or dismissed.
 */
export const useDefaultPasswordManagerReminder = (): boolean => {
  const [isShown, setIsShown] = useState(false);

  useEffect(() => {
    let isMounted = true;

    /**
     * Read the current reminder state.
     */
    const refresh = (): void => {
      void DefaultPasswordManager.isReminderShown().then(shown => {
        if (isMounted) {
          setIsShown(shown);
        }
      });
    };

    refresh();
    const unwatch = storage.watch(StorageKeys.BROWSER_AUTOFILL_REMINDER_DISMISSED, refresh);
    return (): void => {
      isMounted = false;
      unwatch();
    };
  }, []);

  return isShown;
};
