import { TRASH_RETENTION_DEFAULT_DAYS } from '@aliasvault/models/vault';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import FormModal from '@/components/shared/FormModal';
import Icon from '@/components/shared/Icon';
import { useDb } from '@/context/DbContext';
import { useNotifications } from '@/context/NotificationContext';
import { useVaultMutate, VaultPushFailedError } from '@/hooks/useVaultMutate';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';

type DeleteItemModalProps = {
  isOpen: boolean;
  item: ItemRef;
  itemName: string | null;
  onClose: () => void;
  onDeleted?: () => void;
};

/**
 * Confirmation that moves an item to the trash.
 */
const DeleteItemModal: React.FC<DeleteItemModalProps> = ({ isOpen, item, itemName, onClose, onDeleted }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const dbContext = useDb();
  const notifications = useNotifications();
  const { executeVaultMutationAsync } = useVaultMutate();
  const [isDeleting, setIsDeleting] = useState(false);

  /**
   * Move the item to the trash.
   */
  const confirmDelete = async (): Promise<void> => {
    if (isDeleting || !dbContext.sqliteClient) {
      return;
    }
    setIsDeleting(true);
    try {
      await executeVaultMutationAsync(async () => {
        await dbContext.sqliteClient!.items.trash(item);
      });
      // Show the message now when staying on the page, else on the vault list.
      notifications.addSuccessMessage(t('items.delete.deleteSuccessMessage'), Boolean(onDeleted));
      onClose();
      if (onDeleted) {
        onDeleted();
      } else {
        navigate('/items');
      }
    } catch (error) {
      // Failed push (e.g. server not reachable), already reported by useVaultMutate.
      if (!(error instanceof VaultPushFailedError)) {
        throw error;
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <FormModal
      isOpen={isOpen}
      title={t('items.deleteItem')}
      iconBackgroundClass="bg-red-100 dark:bg-red-900/30"
      confirmText={t('items.delete.yesImSureButton')}
      cancelText={t('items.delete.noCancelButton')}
      confirmVariant="danger"
      isLoading={isDeleting}
      onConfirm={() => void confirmDelete()}
      onClose={() => !isDeleting && onClose()}
      icon={<Icon name="exclamation" className="h-6 w-6 text-red-600 dark:text-red-400" />}>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">{t('items.delete.deleteItemDescription', { days: TRASH_RETENTION_DEFAULT_DAYS })}</p>
      <div className="bg-gray-50 dark:bg-gray-700/50 rounded-md p-3">
        <p className="text-sm font-medium text-gray-900 dark:text-white break-all">{itemName ?? ''}</p>
      </div>
    </FormModal>
  );
};

export default DeleteItemModal;
