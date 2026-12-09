import { isServerUnreachable } from '@aliasvault/client/api/errors/ExpectedFailure';
import { decryptSmsList } from '@aliasvault/client/sms/SmsDecryption';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import ConfirmDeleteModal from '@/entrypoints/popup/components/Dialogs/ConfirmDeleteModal';
import HeaderButton from '@/entrypoints/popup/components/HeaderButton';
import { HeaderIconType } from '@/entrypoints/popup/components/Icons/HeaderIcons';
import Icon from '@/entrypoints/popup/components/Icons/Icon';
import LoadingSpinner from '@/entrypoints/popup/components/LoadingSpinner';
import PageTitle from '@/entrypoints/popup/components/PageTitle';
import ReloadButton from '@/entrypoints/popup/components/ReloadButton';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useDateDisplay } from '@/entrypoints/popup/context/DisplayFormatContext';
import { useHeaderButtons } from '@/entrypoints/popup/context/HeaderButtonsContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useWebApi } from '@/entrypoints/popup/context/WebApiContext';
import { PopoutUtility } from '@/entrypoints/popup/utils/PopoutUtility';

import { logFailure } from '@/utils/Diagnostics';

import { useMinDurationLoading } from '@/hooks/useMinDurationLoading';

import type { PhoneNumber, SmsInboxResponse, SmsMessage } from '@aliasvault/models/webapi';

/** Messages per page. */
const PAGE_SIZE = 50;

/**
 * The SMS inbox: text messages received by the phone numbers the server admin assigned to the user's vault, decrypted
 * locally like email.
 */
const SmsList: React.FC = () => {
  const { t } = useTranslation();
  const dbContext = useDb();
  const dates = useDateDisplay();
  const webApi = useWebApi();
  const { setHeaderButtons } = useHeaderButtons();
  const { setIsInitialLoading } = useLoading();
  const [isLoading, setIsLoading] = useMinDurationLoading(true, 100);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [numbers, setNumbers] = useState<PhoneNumber[]>([]);
  const [messages, setMessages] = useState<SmsMessage[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<number | null>(null);

  /**
   * Fetch one page of messages and decrypt it with the vault's keys.
   */
  const fetchPage = useCallback(async (page: number): Promise<SmsInboxResponse | null> => {
    if (!dbContext?.sqliteClient) {
      return null;
    }
    const inbox = await webApi.get<SmsInboxResponse>(`Sms?page=${page}&pageSize=${PAGE_SIZE}`);
    const encryptionKeys = dbContext.sqliteClient.encryptionKeys.getAll();
    return { ...inbox, messages: await decryptSmsList(inbox.messages, inbox.publicKeys, encryptionKeys) };
  }, [dbContext, webApi]);

  /**
   * Load the numbers and the first page of messages.
   */
  const loadMessages = useCallback(async (): Promise<void> => {
    try {
      setIsLoading(true);
      setError(null);
      if (!dbContext?.sqliteClient || dbContext.isOffline) {
        return;
      }

      const [numbersResponse, inbox] = await Promise.all([webApi.get<PhoneNumber[]>('Sms/numbers'), fetchPage(1)]);
      setNumbers(numbersResponse);
      if (inbox) {
        setMessages(inbox.messages);
        setCurrentPage(inbox.currentPage);
        setTotalRecords(inbox.totalRecords);
      }
    } catch (err) {
      logFailure('[Sms] Loading the inbox failed', err);
      if (isServerUnreachable(err)) {
        await dbContext.setIsOffline(true);
        return;
      }
      setError(err instanceof Error ? err.message : t('common.errors.unknownError'));
    } finally {
      setIsLoading(false);
      setIsInitialLoading(false);
      setHasLoaded(true);
    }
  }, [dbContext, webApi, fetchPage, setIsLoading, setIsInitialLoading, t]);

  /**
   * Load the next page and append it.
   */
  const loadMoreMessages = useCallback(async (): Promise<void> => {
    if (isLoadingMore || dbContext.isOffline) {
      return;
    }
    try {
      setIsLoadingMore(true);
      const inbox = await fetchPage(currentPage + 1);
      if (inbox) {
        setMessages(list => [...list, ...inbox.messages]);
        setCurrentPage(inbox.currentPage);
        setTotalRecords(inbox.totalRecords);
      }
    } catch (err) {
      logFailure('[Sms] Loading more messages failed', err);
      setError(err instanceof Error ? err.message : t('common.errors.unknownError'));
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, dbContext, fetchPage, currentPage, t]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  useEffect((): (() => void) => {
    setHeaderButtons(!PopoutUtility.isPopup() ? (
      <HeaderButton onClick={() => PopoutUtility.openInNewPopup()} title={t('common.openInNewWindow')} iconType={HeaderIconType.EXPAND} />
    ) : null);
    return () => setHeaderButtons(null);
  }, [setHeaderButtons, t]);

  /**
   * Delete the message waiting for confirmation and drop it from the list.
   */
  const confirmDelete = async (): Promise<void> => {
    if (pendingDelete === null) {
      return;
    }
    const messageId = pendingDelete;
    setPendingDelete(null);
    try {
      await webApi.delete(`Sms/${messageId}`);
      setMessages(list => list.filter(message => message.id !== messageId));
      setTotalRecords(total => Math.max(0, total - 1));
    } catch (err) {
      logFailure('[Sms] Deleting a message failed', err);
      setError(err instanceof Error ? err.message : t('common.errors.unknownError'));
    }
  };

  const spinner = (
    <div className="flex justify-center items-center p-8">
      <LoadingSpinner />
    </div>
  );

  if (isLoading && !hasLoaded) {
    return spinner;
  }

  const header = (
    <div className="flex justify-between items-center min-h-8 mb-4">
      <PageTitle>{t('emails.sms.title')}</PageTitle>
      {!dbContext.isOffline && <ReloadButton onClick={loadMessages} />}
    </div>
  );

  if (dbContext.isOffline) {
    return (
      <div>
        {header}
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('emails.sms.offlineMessage')}</p>
      </div>
    );
  }

  return (
    <div>
      {header}
      {isLoading ? spinner : (
        <div>
          {error && <p className="mb-4 text-sm text-red-500">{t('common.error')}: {error}</p>}

          {numbers.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
              {numbers.map(number => (
                <span key={number.id} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-50 text-primary-900 border border-primary-200 dark:bg-primary-900/20 dark:text-primary-300 dark:border-primary-800">
                  <Icon name="device-mobile" className="w-4 h-4" />
                  <span className="font-mono">{number.number}</span>
                  {number.isShared && (
                    <span className="text-xs text-primary-700 dark:text-primary-400" title={t('emails.sms.sharedTooltip')}>· {t('emails.sms.shared')}</span>
                  )}
                </span>
              ))}
            </div>
          )}

          {numbers.length === 0 && messages.length === 0 && !error && (
            <p className="text-sm text-gray-500 dark:text-gray-400">{t('emails.sms.noNumbersMessage')}</p>
          )}
          {numbers.length > 0 && messages.length === 0 && !error && (
            <p className="text-sm text-gray-500 dark:text-gray-400">{t('emails.sms.noMessagesReceived')}</p>
          )}

          <div className="space-y-2">
            {messages.map(message => (
              <div key={message.id} className="flex items-start gap-3 p-4 rounded border bg-white border-gray-200 dark:bg-gray-800 dark:border-gray-600">
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-start gap-2 mb-1">
                    <span className="font-bold text-gray-900 dark:text-white truncate">{message.from}</span>
                    <span className="flex-shrink-0 text-sm text-gray-500 dark:text-gray-400" title={dates.dateTime(message.dateSystem)}>{dates.recent(message.dateSystem)}</span>
                  </div>
                  {numbers.length > 1 && (
                    <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">{t('emails.sms.toNumber', { number: message.to })}</div>
                  )}
                  <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap break-words select-text">{message.body}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingDelete(message.id)}
                  title={t('emails.sms.deleteMessage')}
                  className="flex-shrink-0 p-1 rounded text-gray-400 hover:text-red-600 hover:bg-gray-100 dark:hover:bg-gray-700 dark:hover:text-red-400">
                  <span className="sr-only">{t('emails.sms.deleteMessage')}</span>
                  <Icon name="trash" className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {totalRecords > messages.length && messages.length > 0 && (
            <div className="mt-4">
              <button
                onClick={() => void loadMoreMessages()}
                disabled={isLoadingMore}
                className="w-full px-4 py-2 text-sm font-medium text-primary-600 bg-primary-50 border border-primary-200 rounded-md hover:bg-primary-100 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed dark:text-primary-400 dark:bg-primary-900/20 dark:border-primary-800 dark:hover:bg-primary-900/30">
                {isLoadingMore ? t('common.loading') : t('emails.loadMore', { count: totalRecords - messages.length })}
              </button>
            </div>
          )}
        </div>
      )}

      <ConfirmDeleteModal
        isOpen={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => void confirmDelete()}
        title={t('emails.sms.deleteMessage')}
        message={t('emails.sms.deleteMessageConfirmation')}
        confirmText={t('common.delete')}
      />
    </div>
  );
};

export default SmsList;
