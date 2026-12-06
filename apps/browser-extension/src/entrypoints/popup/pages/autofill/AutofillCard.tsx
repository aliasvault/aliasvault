import { ItemTypeIconSvgs } from '@aliasvault/models/icons';
import { ItemTypes } from '@aliasvault/models/vault';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';

import Button from '@/entrypoints/popup/components/Button';
import ItemTypeEmptyState from '@/entrypoints/popup/components/Items/ItemTypeEmptyState';
import { useApp } from '@/entrypoints/popup/context/AppContext';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useClickGuard } from '@/entrypoints/popup/hooks/useClickGuard';
import { BOLD_MARK, withBoldValue } from '@/entrypoints/popup/utils/BoldValue';
import { FROM_DEDICATED_WINDOW_STATE } from '@/entrypoints/popup/utils/routes';

import { LocalPreferencesService } from '@/utils/LocalPreferencesService';
import { sendMessage } from '@/utils/messaging/ExtensionMessaging';
import type { CardFillPrompt } from '@/utils/types/messaging/CardFill';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';

/**
 * Lets the user pick the card to fill into a payment form, in a window the page cannot cover or click through.
 * A locked vault goes to the unlock or login page first, which returns here afterwards; closing the window cancels.
 * Without cards it offers to add one, after which the add page returns here.
 */
const AutofillCard: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { isLoggedIn } = useApp();
  const { setIsInitialLoading } = useLoading();
  const { dbInitialized, dbAvailable } = useDb();
  const [prompt, setPrompt] = useState<CardFillPrompt | null>(null);
  const [loaded, setLoaded] = useState(false);
  const guard = useClickGuard();
  const firstCardRef = useRef<HTMLButtonElement>(null);
  const requestId = new URLSearchParams(location.search).get('requestId') ?? '';
  const isLocked = dbInitialized && !dbAvailable;

  useEffect(() => {
    if (!dbInitialized) {
      return;
    }

    if (isLocked) {
      void LocalPreferencesService.setPendingRedirectUrl(`${location.pathname}${location.search}`).then(() => navigate(isLoggedIn ? '/unlock' : '/login', { replace: true }));
      return;
    }

    sendMessage('AUTOFILL_CARD_GET_PROMPT', { requestId })
      .then(setPrompt)
      .catch(() => setPrompt(null))
      .finally(() => {
        setLoaded(true);
        setIsInitialLoading(false);
      });
  }, [requestId, dbInitialized, isLocked, isLoggedIn, location.pathname, location.search, navigate, setIsInitialLoading]);

  // Focus the last used card, so Enter fills it.
  useEffect(() => {
    firstCardRef.current?.focus();
  }, [prompt]);

  /**
   * Send the picked card (or null to cancel) to the background, which fills it and closes this window.
   */
  const answer = (item: ItemRef | null): void => {
    sendMessage('AUTOFILL_CARD_RESOLVE_PROMPT', { requestId, item })
      .then((response) => {
        if (!response.success) {
          // The request is gone (answered elsewhere, or the background restarted): nothing left to decide.
          window.close();
        }
      })
      .catch(() => window.close());
  };

  if (!loaded || isLocked) {
    return null;
  }

  if (!prompt) {
    return (
      <div className="space-y-6">
        <p className="text-sm text-gray-600 dark:text-gray-400 text-center">{t('common.errors.unknownErrorTryAgain')}</p>
        <Button variant="secondary" onClick={() => window.close()}>{t('common.close')}</Button>
      </div>
    );
  }

  // The window header (64px) and page padding (32px) are taken off, so only the card list scrolls and Cancel stays in view.
  return (
    <div className="flex flex-col gap-6 max-h-[calc(100vh-96px)]">
      <div className="text-center shrink-0">
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">{t('content.autofillCard')}</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 break-words">
          {withBoldValue(t('content.cardFill.chooseFor', { host: BOLD_MARK }), prompt.pageHost)}
        </p>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('content.cardFill.warning')}</p>
      </div>

      {prompt.frameHost && (
        <div className="shrink-0 p-3 rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10 text-sm text-gray-900 dark:text-white break-words">
          {withBoldValue(t('content.cardFill.frameNotice', { host: BOLD_MARK }), prompt.frameHost)}
        </div>
      )}

      <div className="space-y-2 min-h-0 overflow-y-auto p-0.5">
        {prompt.cards.length === 0 && (
          <ItemTypeEmptyState itemType={ItemTypes.CreditCard} onCreate={() => navigate(`/items/add?type=${ItemTypes.CreditCard}`, { state: FROM_DEDICATED_WINDOW_STATE })} />
        )}
        {prompt.cards.map((card, index) => (
          <button
            key={`${card.ManifestId}:${card.Id}`}
            ref={index === 0 ? firstCardRef : undefined}
            type="button"
            onClick={guard(() => answer({ Id: card.Id, ManifestId: card.ManifestId }))}
            className="w-full p-3 rounded-lg border border-gray-200 bg-gray-50 dark:border-gray-600 dark:bg-gray-800 flex items-center gap-3 text-left hover:border-primary-500 hover:bg-gray-100 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            {card.LogoSrc
              ? <img src={card.LogoSrc} alt="" className="w-8 h-8 flex-shrink-0 rounded-[17%]" />
              : <span className="block w-8 h-8 flex-shrink-0" dangerouslySetInnerHTML={{ __html: ItemTypeIconSvgs[card.TypeIcon] }} />}
            <span className="min-w-0">
              <span className="block font-medium text-gray-900 dark:text-white text-sm truncate">{card.Name}</span>
              {card.Details && <span className="block text-xs text-gray-600 dark:text-gray-400 truncate">{card.Details}</span>}
            </span>
          </button>
        ))}
      </div>

      <div className="shrink-0">
        <Button variant="secondary" onClick={() => answer(null)}>{t('common.cancel')}</Button>
      </div>
    </div>
  );
};

export default AutofillCard;
