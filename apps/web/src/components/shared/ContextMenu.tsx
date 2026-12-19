import { type UiIconName } from '@aliasvault/models/icons';
import React, { createContext, forwardRef, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';

import Icon from '@/components/shared/Icon';
import { useClickOutside } from '@/hooks/useClickOutside';

/**
 * What a parent can ask the menu to do.
 */
export type ContextMenuHandle = {
  /** Open the menu at a cursor position (right-click). */
  open: (x: number, y: number) => void;
};

/**
 * What a custom trigger button gets to render with.
 */
export type ContextMenuTriggerProps = {
  ref: React.RefObject<HTMLButtonElement | null>;
  isOpen: boolean;
  onClick: (e: React.MouseEvent) => void;
};

type ContextMenuProps = {
  children: React.ReactNode;
  /** The button that toggles the menu below it; leave out for a right-click only menu. */
  renderTrigger?: (props: ContextMenuTriggerProps) => React.ReactNode;
  widthClass?: string;
};

/** Distance kept between the menu and the window edge. */
const VIEWPORT_MARGIN_PX = 8;

/** Gap between a trigger button and the menu below or above it. */
const TRIGGER_GAP_PX = 4;

const MenuCloseContext = createContext<() => void>(() => {});

/**
 * Context menu, opened at the cursor on right-click or below its own trigger button; entries close it when picked.
 */
const ContextMenu = forwardRef<ContextMenuHandle, ContextMenuProps>(({ children, renderTrigger, widthClass = 'w-40' }, ref) => {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  /**
   * Close the menu.
   */
  const close = useCallback((): void => setIsOpen(false), []);

  useClickOutside([menuRef, triggerRef], close, isOpen);

  useImperativeHandle(ref, () => ({
    /**
     * Open the menu at a cursor position.
     */
    open: (x: number, y: number): void => {
      setPosition({ x, y });
      setIsOpen(true);
    },
  }), []);

  /*
   * The menu is fixed, so a scrolling or overflow-hidden ancestor (like a table) can't clip it. It opens at the cursor,
   * or right-aligned below its trigger (above when there is no room below), and is kept inside the window.
   */
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!isOpen || !menu) {
      return;
    }

    /**
     * Move the menu into place; reruns on scroll and resize so a trigger menu stays next to its button.
     */
    const place = (): void => {
      let x = position?.x ?? 0;
      let y = position?.y ?? 0;
      if (!position) {
        const trigger = triggerRef.current?.getBoundingClientRect();
        if (!trigger) {
          return;
        }
        x = trigger.right - menu.offsetWidth;
        y = trigger.bottom + TRIGGER_GAP_PX;
        const above = trigger.top - TRIGGER_GAP_PX - menu.offsetHeight;
        if (y + menu.offsetHeight > window.innerHeight - VIEWPORT_MARGIN_PX && above >= VIEWPORT_MARGIN_PX) {
          y = above;
        }
      }
      const left = Math.max(VIEWPORT_MARGIN_PX, Math.min(x, window.innerWidth - menu.offsetWidth - VIEWPORT_MARGIN_PX));
      const top = Math.max(VIEWPORT_MARGIN_PX, Math.min(y, window.innerHeight - menu.offsetHeight - VIEWPORT_MARGIN_PX));
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
    };

    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return (): void => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [isOpen, position]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    /**
     * Escape closes the menu.
     */
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        close();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return (): void => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, close]);

  /**
   * Toggle the menu from its trigger button.
   */
  const toggleFromTrigger = (e: React.MouseEvent): void => {
    e.stopPropagation();
    setPosition(null);
    setIsOpen(open => !open);
  };

  return (
    <div className="flex" onClick={(e) => e.stopPropagation()}>
      {renderTrigger?.({ ref: triggerRef, isOpen, onClick: toggleFromTrigger })}
      {isOpen && (
        <div ref={menuRef} role="menu" className={`fixed z-50 ${widthClass} overflow-hidden rounded-md bg-white shadow-lg ring-1 ring-black ring-opacity-5 dark:bg-gray-800 dark:shadow-xl dark:shadow-black/40 dark:ring-gray-600 dark:ring-opacity-100`}>
          <MenuCloseContext.Provider value={close}>
            {children}
          </MenuCloseContext.Provider>
        </div>
      )}
    </div>
  );
});

ContextMenu.displayName = 'ContextMenu';

const itemClass = 'w-full flex items-center gap-2 px-4 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700';

type MenuItemProps = {
  children: React.ReactNode;
  onClick: () => void;
  icon?: UiIconName;
  danger?: boolean;
  /** An entry outside any group, with a bit more padding to stand apart from the headed groups. */
  standalone?: boolean;
  disabled?: boolean;
  id?: string;
};

/**
 * A menu entry that closes the menu and runs its action.
 */
export const MenuItem: React.FC<MenuItemProps> = ({ children, onClick, icon, danger = false, standalone = false, disabled = false, id }) => {
  const close = useContext(MenuCloseContext);
  return (
    <button type="button" role="menuitem" id={id} disabled={disabled} onClick={() => {
      close(); onClick();
    }} className={`${itemClass} ${standalone ? 'py-2.5' : 'py-2'} ${danger ? 'text-red-600 dark:text-red-400' : 'text-gray-700 dark:text-gray-300'} disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent dark:disabled:hover:bg-transparent`}>
      {icon && <Icon name={icon} className="w-4 h-4" />}
      {children}
    </button>
  );
};

type MenuRadioItemProps = {
  children: React.ReactNode;
  checked: boolean;
  onClick: () => void;
};

/**
 * One option of a choice in a menu, with a check in front of the chosen one.
 */
export const MenuRadioItem: React.FC<MenuRadioItemProps> = ({ children, checked, onClick }) => {
  const close = useContext(MenuCloseContext);
  return (
    <button type="button" role="menuitemradio" aria-checked={checked} onClick={() => {
      close(); onClick();
    }} className={`${itemClass} py-2 ${checked ? 'text-primary-600 dark:text-primary-400' : 'text-gray-700 dark:text-gray-300'}`}>
      {checked ? <Icon name="check" className="w-4 h-4" /> : <span className="w-4" />}
      {children}
    </button>
  );
};

type MenuCheckboxItemProps = {
  children: React.ReactNode;
  checked: boolean;
  onClick: () => void;
  id?: string;
};

/**
 * An on/off option in a menu, with a check in front while it is on.
 */
export const MenuCheckboxItem: React.FC<MenuCheckboxItemProps> = ({ children, checked, onClick, id }) => {
  const close = useContext(MenuCloseContext);
  return (
    <button type="button" role="menuitemcheckbox" id={id} aria-checked={checked} onClick={() => {
      close(); onClick();
    }} className={`${itemClass} py-2 ${checked ? 'text-primary-600 dark:text-primary-400' : 'text-gray-700 dark:text-gray-300'}`}>
      {checked ? <Icon name="check" className="w-4 h-4" /> : <span className="w-4" />}
      {children}
    </button>
  );
};

/**
 * Small heading above a group of menu entries.
 */
export const MenuHeading: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="px-4 pt-2 pb-0.5 text-xs font-medium text-gray-500 dark:text-gray-400">{children}</div>
);

/**
 * Line between groups of menu entries.
 */
export const MenuSeparator: React.FC = () => <div role="separator" className="h-px bg-gray-200 dark:bg-gray-700" />;

export default ContextMenu;
