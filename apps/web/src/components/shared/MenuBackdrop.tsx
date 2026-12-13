import React from 'react';

/**
 * Layer for the control that opened the menu and for the menu itself, so both stay sharp above the backdrop.
 */
export const ABOVE_MENU_BACKDROP = 'z-[41]';

type MenuBackdropProps = {
  onClose: () => void;
};

/**
 * Blurred backdrop behind an anchored menu that also covers the top menu and action bar; a press on it closes the menu.
 */
const MenuBackdrop: React.FC<MenuBackdropProps> = ({ onClose }) => (
  <div className="fixed inset-0 z-40 bg-gray-600/50 backdrop-blur-sm dark:bg-black/70" onClick={onClose} />
);

export default MenuBackdrop;
