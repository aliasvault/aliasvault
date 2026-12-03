import { ItemTypes, type ItemType } from '@aliasvault/models/vault';
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import ItemTypePickerModal from '@/components/items/ItemTypePickerModal';
import QuickCreateDialog from '@/components/items/QuickCreateDialog';
import { createItemRoute, folderFromPath } from '@/utils/ItemRoute';

type QuickCreateContextType = {
  openQuickCreate: (type?: ItemType) => void;
  openTypePicker: () => void;
};

const QuickCreateContext = createContext<QuickCreateContextType | undefined>(undefined);

/**
 * Item quick create dialog and the list of all item types.
 */
export const QuickCreateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [openType, setOpenType] = useState<ItemType | null>(null);
  const [isTypePickerOpen, setIsTypePickerOpen] = useState(false);

  const openQuickCreate = useCallback((type?: ItemType): void => setOpenType(type ?? ItemTypes.Login), []);
  const closeQuickCreate = useCallback((): void => setOpenType(null), []);
  const openTypePicker = useCallback((): void => setIsTypePickerOpen(true), []);

  /**
   * Open the create page for the picked type, in the folder the user has currently open.
   */
  const pickType = (type: ItemType): void => {
    setIsTypePickerOpen(false);
    navigate(createItemRoute(type, folderFromPath(location.pathname)));
  };

  const value = useMemo(() => ({ openQuickCreate, openTypePicker }), [openQuickCreate, openTypePicker]);

  return (
    <QuickCreateContext.Provider value={value}>
      {children}
      {openType !== null && <QuickCreateDialog initialType={openType} onClose={closeQuickCreate} onMore={openTypePicker} />}
      {isTypePickerOpen && <ItemTypePickerModal onSelect={pickType} onClose={() => setIsTypePickerOpen(false)} />}
    </QuickCreateContext.Provider>
  );
};

/**
 * Access the quick create dialog.
 */
export const useQuickCreate = (): QuickCreateContextType => {
  const context = useContext(QuickCreateContext);
  if (!context) {
    throw new Error('useQuickCreate must be used within a QuickCreateProvider');
  }
  return context;
};
