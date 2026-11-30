import { manifestForItemIn, type ItemRef } from '@aliasvault/client/database/ItemRef';
import { otpAuthDisplayName, type OtpAuthUri } from '@aliasvault/client/items/OtpAuthUri';
import { FieldKey, ItemTypes, createSystemField } from '@aliasvault/models/vault';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner-native';

import type { DisplayItem } from '@/utils/DisplayItem';
import emitter, { type ItemChangedEvent } from '@/utils/EventEmitter';
import { itemRoute } from '@/utils/ItemRoute';

import { useVaultMutate } from '@/hooks/useVaultMutate';

import { useDb } from '@/context/DbContext';
import { useDialog } from '@/context/DialogContext';

import type { Item, TotpCode } from '@aliasvault/models/vault';

/**
 * The Login item a 2FA code makes when it is not added to an existing one: named after the issuer, signing in with the account.
 */
export function newItemFor(code: OtpAuthUri): Item {
  return {
    Id: '',
    ManifestId: '',
    Name: code.issuer?.trim() || code.account,
    ItemType: ItemTypes.Login,
    Fields: code.account ? [createSystemField(code.account.includes('@') ? FieldKey.LoginEmail : FieldKey.LoginUsername, { value: code.account })] : [],
    CreatedAt: '',
    UpdatedAt: '',
  };
}

type TotpSetup = {
  /** The code as it will be stored, or null when there is no code to set up. */
  totpCode: TotpCode | null;
  /** The Login and Alias items the code can be added to. */
  items: DisplayItem[];
  isSaving: boolean;
  /** Save the code as a new item and show that item. */
  createAsNewItem: () => void;
  /** Ask, then add the code to an existing item and show that item. */
  confirmAddTo: (item: DisplayItem) => void;
};

/**
 * What the 2FA setup screens share: the code, the items it can be added to, and saving it.
 * @param code - The code of the setup link, or null when there is none
 */
export function useTotpSetup(code: OtpAuthUri | null): TotpSetup {
  const router = useRouter();
  const { t } = useTranslation();
  const dbContext = useDb();
  const { executeVaultMutation } = useVaultMutate();
  const { showConfirm } = useDialog();
  const [items, setItems] = useState<DisplayItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const totpCode = useMemo((): TotpCode | null => code && {
    Id: crypto.randomUUID(),
    Name: otpAuthDisplayName(code),
    SecretKey: code.secret.replace(/\s/g, '').replace(/=+$/, ''),
    Algorithm: code.algorithm,
    Digits: code.digits,
    Period: code.period,
    ItemId: '',
  }, [code]);

  /**
   * Load the Login and Alias items, the two types that carry a login.
   */
  useEffect(() => {
    if (!code || !dbContext.dbAvailable) {
      return;
    }

    (async (): Promise<void> => {
      try {
        setItems((await dbContext.sqliteClient!.items.getAll()).filter(item => item.ItemType === ItemTypes.Login || item.ItemType === ItemTypes.Alias));
      } catch (err) {
        console.error('Error loading items for 2FA setup:', err);
      }
    })();
  }, [code, dbContext.dbAvailable, dbContext.sqliteClient]);

  /**
   * Add the code to an existing item, or to a new Login item when none is given, then show that item.
   */
  const save = useCallback(async (item: DisplayItem | null): Promise<void> => {
    if (!code || !totpCode || isSaving) {
      return;
    }

    setIsSaving(true);
    const sqliteClient = dbContext.sqliteClient!;
    const newCode: TotpCode = { ...totpCode, ItemId: item?.Id ?? '' };

    /**
     * Close the setup screens and leave the item on top of the items home.
     */
    const showItem = (ref: ItemRef): void => {
      router.dismissTo('/(tabs)/items');
      router.push(itemRoute(ref));
    };

    // The screens show a loading overlay while the code is written, then the item opens.
    try {
      let savedRef: ItemRef | null = null;
      await executeVaultMutation(async () => {
        if (item) {
          // Only the new code is passed, so the item's other codes stay as they are.
          savedRef = await sqliteClient.items.update({ Id: item.Id, ManifestId: item.ManifestId }, { ...item, UpdatedAt: new Date().toISOString() }, [], [], [], [newCode]) ?? { Id: item.Id, ManifestId: item.ManifestId };
          return;
        }

        const now = new Date().toISOString();
        savedRef = await sqliteClient.items.create({ ...newItemFor(code), ManifestId: manifestForItemIn(null, await sqliteClient.getPersonalManifestId()), CreatedAt: now, UpdatedAt: now }, [], [newCode]);
      });

      const ref = savedRef as ItemRef | null;
      if (!ref) {
        setIsSaving(false);
        return;
      }
      emitter.emit('itemChanged', { previous: item ? ref : undefined, current: ref } as ItemChangedEvent);
      showItem(ref);
    } catch (err) {
      console.error('Error adding the 2FA code from a setup link:', err);
      toast.error(t('common.error'), { description: t('common.errors.unknownErrorTryAgain') });
      setIsSaving(false);
    }
  }, [code, dbContext.sqliteClient, executeVaultMutation, isSaving, router, t, totpCode]);

  const confirmAddTo = useCallback((item: DisplayItem): void => {
    showConfirm(t('totp.addCode'), t('totp.setup.confirmMessage', { code: totpCode?.Name ?? '', item: item.Name || t('items.untitled') }), t('common.confirm'), () => save(item));
  }, [save, showConfirm, t, totpCode]);

  const createAsNewItem = useCallback((): void => void save(null), [save]);

  return { totpCode, items, isSaving, createAsNewItem, confirmAddTo };
}
