import { scopedKey } from '@aliasvault/client/database/ItemRef';
import { getFolderPath, getItemsInFolderTree, truncateFolderPath } from '@aliasvault/client/items/FolderUtils';
import { applySearchFilter } from '@aliasvault/client/items/ItemFilters';
import { sortItems } from '@aliasvault/client/items/ItemSort';
import { FieldKey, type Item } from '@aliasvault/models/vault';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { matchPath, useLocation, useNavigate } from 'react-router-dom';

import ItemIcon from '@/components/items/ItemIcon';
import { getFieldValue } from '@/components/items/ItemListEntry';
import Icon from '@/components/shared/Icon';
import { useDb } from '@/context/DbContext';
import { useClickOutside } from '@/hooks/useClickOutside';
import { useKeyboardShortcut } from '@/hooks/useKeyboardShortcut';
import { itemRoute } from '@/utils/ItemRoute';

import type { FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';

const SEARCH_DEBOUNCE_MS = 100;
const MAX_RESULTS = 10;

/**
 * A search result with its folder path.
 */
type SearchResult = {
  item: Item;
  folderPath: string[];
};

/**
 * The vault search box in the top bar.
 */
const SearchWidget: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const dbContext = useDb();
  const [searchTerm, setSearchTerm] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [showPopup, setShowPopup] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [isLoading, setIsLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * Close the popup.
   */
  const close = useCallback((): void => setShowPopup(false), []);
  useClickOutside([containerRef], close, showPopup);

  /**
   * Focus the search field (g+s / g+f).
   */
  const focusSearchField = useCallback((): void => inputRef.current?.focus(), []);
  useKeyboardShortcut('gs', focusSearchField);
  useKeyboardShortcut('gf', focusSearchField);

  /**
   * The folder whose item list is open, which the search is limited to unless the user removes the filter.
   */
  const openFolder = useMemo((): { ref: FolderRef; name: string } | null => {
    const match = matchPath('/items/folder/:manifestId/:folderId', location.pathname);
    const ref = match?.params.manifestId && match.params.folderId ? { Id: match.params.folderId, ManifestId: match.params.manifestId } : null;
    const folder = ref ? dbContext.sqliteClient?.folders.getAll().find(f => f.Id === ref.Id && f.ManifestId === ref.ManifestId) : undefined;
    return ref && folder ? { ref, name: folder.Name } : null;
  }, [location.pathname, dbContext.sqliteClient]);
  const [searchWholeVault, setSearchWholeVault] = useState(false);

  /**
   * Reset the field and the scope on navigation.
   */
  useEffect(() => {
    setSearchTerm('');
    setResults([]);
    setSelectedIndex(-1);
    setShowPopup(false);
    setIsLoading(false);
    setSearchWholeVault(false);
  }, [location.pathname]);

  /**
   * Run the search, in the given folder and its subfolders or (null) in the whole vault.
   */
  const performSearch = useCallback((term: string, scope: FolderRef | null): void => {
    const sqliteClient = dbContext.sqliteClient;
    if (!sqliteClient || term.length < 2) {
      setResults([]);
      setSelectedIndex(-1);
      setIsLoading(false);
      return;
    }

    const allFolders = sqliteClient.folders.getAll();
    const allItems = sqliteClient.items.getAll();
    const scopedItems = scope ? getItemsInFolderTree(scope, allItems, allFolders) : allItems;
    const matches = applySearchFilter(sortItems(scopedItems, sqliteClient.settings.getCredentialsSortOrder()), term).slice(0, MAX_RESULTS);
    setResults(matches.map(item => ({ item, folderPath: item.FolderId ? getFolderPath({ Id: item.FolderId, ManifestId: item.ManifestId }, allFolders) : [] })));
    setSelectedIndex(matches.length > 0 ? 0 : -1);
    setIsLoading(false);
  }, [dbContext.sqliteClient]);

  const searchScope = openFolder && !searchWholeVault ? openFolder.ref : null;

  /**
   * Remove the folder scope and search the whole vault.
   */
  const removeSearchScope = (): void => {
    setSearchWholeVault(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    performSearch(searchTerm, null);
    inputRef.current?.focus();
  };

  /**
   * Handle typing: debounce the search.
   */
  const onSearchTermChanged = (value: string): void => {
    setSearchTerm(value);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    if (value.length < 2) {
      setResults([]);
      setSelectedIndex(-1);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    timerRef.current = setTimeout(() => performSearch(value, searchScope), SEARCH_DEBOUNCE_MS);
  };

  /**
   * Open an item.
   */
  const selectResult = (item: Item): void => {
    inputRef.current?.blur();
    navigate(itemRoute(item));
  };

  /**
   * Keyboard navigation through the results.
   */
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    switch (e.key) {
      case 'ArrowDown':
        setSelectedIndex(Math.min(selectedIndex + 1, results.length - 1));
        break;
      case 'ArrowUp':
        setSelectedIndex(Math.max(selectedIndex - 1, -1));
        break;
      case 'Enter':
        if (selectedIndex >= 0 && selectedIndex < results.length) {
          selectResult(results[selectedIndex].item);
        }
        break;
      case 'Backspace':
        // Not on key repeat, so holding Backspace to clear the term stops at the empty field.
        if (searchTerm === '' && searchScope && !e.repeat) {
          removeSearchScope();
        }
        break;
    }
  };

  /**
   * "First > ... > Last" for long paths.
   */
  const formatFolderPath = (path: string[]): string => truncateFolderPath(path, 3).join(' > ');

  const popupClass = 'absolute z-10 w-screen left-0 sm:left-auto sm:w-full mt-1 bg-white rounded-md shadow-lg dark:bg-gray-800 text-sm text-gray-600 dark:text-gray-400';

  return (
    <div className="relative" id="searchWidgetContainer" ref={containerRef}>
      <div className="flex items-center w-full h-9 bg-white border rounded-lg focus-within:ring-2 focus-within:ring-primary-500 dark:bg-gray-800 dark:border-gray-600">
        {openFolder && searchScope && (
          <span id="searchWidgetScope" title={t('items.search.onlyThisFolder')} className="ml-1.5 flex items-center gap-1 shrink-0 max-w-[10rem] pl-2 pr-1 py-0.5 rounded-md text-xs bg-primary-100 text-primary-800 dark:bg-primary-900/50 dark:text-primary-300">
            <Icon name="folder" className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{openFolder.name}</span>
            <button type="button" aria-label={t('common.remove')} title={t('common.remove')} onClick={removeSearchScope} className="shrink-0 p-0.5 rounded hover:bg-primary-200 dark:hover:bg-primary-900/60 focus:outline-none focus:ring-2 focus:ring-primary-500">
              <Icon name="x" className="w-3 h-3" />
            </button>
          </span>
        )}
        <input
          ref={inputRef}
          id="searchWidget"
          type="text"
          placeholder={t('items.searchPlaceholder')}
          autoComplete="off"
          className={`w-full min-w-0 h-full ${searchScope ? 'px-2' : 'px-4'} text-sm text-gray-700 bg-transparent rounded-lg focus:outline-none dark:text-gray-300`}
          value={searchTerm}
          onChange={(e) => onSearchTermChanged(e.target.value)}
          onFocus={() => setShowPopup(true)}
          onClick={() => setShowPopup(true)}
          onKeyDown={handleKeyDown} />
      </div>

      {showPopup && (
        <>
          <div className="absolute z-10 w-full mt-1 bg-white rounded-md shadow-lg dark:bg-gray-800 p-2 text-sm text-gray-600 dark:text-gray-400">
            {searchTerm.length === 0 ? (
              <p>{t('items.search.searchHelpText')}</p>
            ) : searchTerm.length === 1 ? (
              <p>{t('items.search.searchTooShortMessage')}</p>
            ) : (
              <p>{t('items.search.searchingForMessage', { search: searchTerm })}</p>
            )}
          </div>

          {searchTerm.length >= 2 && (
            isLoading ? (
              <div className={popupClass}>
                <div className="px-4 py-2 flex items-center">
                  <Icon name="spinner" className="animate-spin -ml-1 mr-3 h-4 w-4 text-gray-500" />
                  {t('items.search.searchingMessage')}
                </div>
              </div>
            ) : results.length > 0 ? (
              <div className={popupClass}>
                {results.map((result, index) => {
                  const email = getFieldValue(result.item, FieldKey.LoginEmail);
                  const username = getFieldValue(result.item, FieldKey.LoginUsername);
                  return (
                    <div key={scopedKey(result.item.ManifestId, result.item.Id)} className={`search-result ${index === selectedIndex ? 'bg-gray-100 dark:bg-gray-700' : ''} px-4 py-2 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center`} onClick={() => selectResult(result.item)}>
                      <ItemIcon item={result.item} altText={result.item.Name ?? ''} sizeClass="w-6 h-6" />
                      <div className="ml-2">
                        <div className="font-medium text-gray-900 dark:text-white">
                          {result.folderPath.length > 0 && (
                            <span className="text-gray-500 dark:text-gray-400 text-sm font-normal" title={result.folderPath.join(' > ')}>
                              {formatFolderPath(result.folderPath)} &gt;{' '}
                            </span>
                          )}
                          {result.item.Name}
                        </div>
                        {email ? (
                          <span className="text-gray-500">({email})</span>
                        ) : username ? (
                          <span className="text-gray-500">({username})</span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className={popupClass}>
                <div className="px-4 py-2">
                  {t('items.search.noResultsFoundMessage')}
                </div>
                {searchScope && (
                  <button type="button" id="searchWidgetSearchEverywhere" onClick={removeSearchScope} className="w-full text-left px-4 py-2 rounded-b-md text-primary-600 hover:bg-gray-100 focus:outline-none focus:bg-gray-100 dark:text-primary-400 dark:hover:bg-gray-700 dark:focus:bg-gray-700">
                    {t('items.search.searchEntireVault')}
                  </button>
                )}
              </div>
            )
          )}
        </>
      )}
    </div>
  );
};

export default SearchWidget;
