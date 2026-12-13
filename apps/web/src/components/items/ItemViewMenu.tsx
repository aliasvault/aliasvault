import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { MenuItem, MenuSeparator } from '@/components/shared/ContextMenu';
import EllipsisMenu from '@/components/shared/EllipsisMenu';
import { useItemActions } from '@/hooks/useItemActions';
import { useKeyboardShortcut } from '@/hooks/useKeyboardShortcut';
import { itemRoute } from '@/utils/ItemRoute';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';
import type { SelectedItem } from '@aliasvault/client/items/BulkItemActions';

type ItemViewMenuProps = {
  item: SelectedItem;
  itemName: string | null;
  onReload: () => void;
  onRefresh: () => Promise<void>;
};

/**
 * The ••• menu of the item view page with refresh, duplicate, move, merge and delete.
 */
const ItemViewMenu: React.FC<ItemViewMenuProps> = ({ item, itemName, onReload, onRefresh }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  /**
   * Reload when the action left the item where it is, else open it at its new place.
   */
  const showItem = (ref: ItemRef): void => {
    if (ref.Id === item.Id && ref.ManifestId === item.ManifestId) {
      onReload();
    } else {
      void navigate(itemRoute(ref), { replace: true });
    }
  };

  const actions = useItemActions(item, itemName, {
    /**
     * Open the copy.
     */
    onDuplicated: copy => void navigate(itemRoute(copy)),
    onMoved: showItem,
    onMerged: showItem,
  });
  useKeyboardShortcut('gd', actions.confirmDelete);
  useKeyboardShortcut('gr', () => void onRefresh());

  return (
    <>
      <EllipsisMenu id="item-view-menu" label={t('common.moreOptions')}>
        <MenuItem id="item-menu-refresh" icon="refresh" onClick={() => void onRefresh()}>{t('common.refresh')}</MenuItem>
        <MenuSeparator />
        {actions.menuItems}
      </EllipsisMenu>
      {actions.dialogs}
    </>
  );
};

export default ItemViewMenu;
