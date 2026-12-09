import { isServerUnreachable } from '@aliasvault/client/api/errors/ExpectedFailure';
import { decryptSmsList } from '@aliasvault/client/sms/SmsDecryption';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import SenderInitials from '@/components/email/SenderInitials';
import Icon from '@/components/shared/Icon';
import PageContent from '@/components/shared/PageContent';
import PageHeader from '@/components/shared/PageHeader';
import RefreshButton from '@/components/shared/RefreshButton';
import ResponsivePaginator from '@/components/shared/ResponsivePaginator';
import Text from '@/components/shared/Text';
import { useConfirmModal } from '@/context/ConfirmModalContext';
import { useDb } from '@/context/DbContext';
import { useDateDisplay } from '@/context/DisplayFormatContext';
import { useNotifications } from '@/context/NotificationContext';
import { useWebApi } from '@/context/WebApiContext';
import { useMinDurationLoading } from '@/hooks/useMinDurationLoading';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useVaultSync } from '@/hooks/useVaultSync';

import type { PhoneNumber, SmsInboxResponse, SmsMessage } from '@aliasvault/models/webapi';

/** Messages per page. */
const PAGE_SIZE = 50;

/** Poll interval for new messages while the tab is visible and the first page is shown. */
const ACTIVE_TAB_REFRESH_INTERVAL_MS = 5000;

/**
 * One page of the SMS inbox, decrypted.
 */
type InboxPage = {
  numbers: PhoneNumber[];
  messages: SmsMessage[];
  totalRecords: number;
};

/**
 * The SMS inbox: every text message received by the phone numbers the server admin assigned to the user's vault.
 * Messages are stored encrypted for the vault and decrypted here, like email.
 */
const SmsHome: React.FC = () => {
  const { t } = useTranslation();
  const dbContext = useDb();
  const webApi = useWebApi();
  const notifications = useNotifications();
  const dates = useDateDisplay();
  const { showConfirmation } = useConfirmModal();
  const { syncVault } = useVaultSync();
  usePageTitle(t('emails.sms.title'));

  const [isLoading, setIsLoading] = useMinDurationLoading(true, 200);
  const [numbers, setNumbers] = useState<PhoneNumber[]>([]);
  const [messages, setMessages] = useState<SmsMessage[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const isPageVisible = useRef(true);

  /**
   * Fetch the caller's numbers and one page of messages, and decrypt the messages with the vault's keys.
   */
  const loadFromServer = useCallback(async (page: number, reportErrors: boolean): Promise<InboxPage | null> => {
    if (!dbContext.sqliteClient) {
      return null;
    }

    try {
      const [numbersResponse, inbox] = await Promise.all([
        webApi.get<PhoneNumber[]>('Sms/numbers'),
        webApi.get<SmsInboxResponse>(`Sms?page=${page}&pageSize=${PAGE_SIZE}`),
      ]);
      const encryptionKeys = dbContext.sqliteClient.encryptionKeys.getAll();
      const decrypted = await decryptSmsList(inbox.messages, inbox.publicKeys, encryptionKeys);
      return { numbers: numbersResponse, messages: decrypted, totalRecords: inbox.totalRecords };
    } catch (error) {
      if (isServerUnreachable(error)) {
        await dbContext.setIsOffline(true);
        return null;
      }

      if (reportErrors) {
        notifications.addErrorMessage(error instanceof Error ? error.message : t('common.errors.unknownError'), true);
      }
      console.error('An error occurred while loading SMS messages from server', error);
      return null;
    }
  }, [dbContext, webApi, notifications, t]);

  /**
   * Load a page from scratch, showing the loading state.
   */
  const refreshData = useCallback(async (page: number = 1): Promise<void> => {
    setIsLoading(true);
    const result = await loadFromServer(page, true);
    if (result) {
      setNumbers(result.numbers);
      setMessages(result.messages);
      setTotalRecords(result.totalRecords);
      setCurrentPage(page);
    }
    setIsLoading(false);
  }, [loadFromServer, setIsLoading]);

  /**
   * The refresh button: sync first when offline, so a restored connection is picked up.
   */
  const onRefreshClick = useCallback(async (): Promise<void> => {
    if (dbContext.getIsOffline()) {
      await syncVault();
    }
    await refreshData(currentPage);
  }, [dbContext, refreshData, syncVault, currentPage]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  /**
   * Poll the first page for new messages while the tab is visible, without the loading state.
   */
  useEffect(() => {
    /**
     * Track whether the tab is visible, so a hidden tab does not poll.
     */
    const onVisibilityChange = (): void => {
      isPageVisible.current = document.visibilityState === 'visible';
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const interval = setInterval(() => {
      if (!isPageVisible.current || currentPage !== 1 || numbers.length === 0 || dbContext.getIsOffline()) {
        return;
      }
      void loadFromServer(1, false).then((result) => {
        if (result) {
          setNumbers(result.numbers);
          setMessages(result.messages);
          setTotalRecords(result.totalRecords);
        }
      });
    }, ACTIVE_TAB_REFRESH_INTERVAL_MS);

    return (): void => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [currentPage, numbers.length, dbContext, loadFromServer]);

  /**
   * Delete a message after confirmation.
   */
  const deleteMessage = useCallback(async (messageId: number): Promise<void> => {
    const confirmed = await showConfirmation(t('emails.sms.deleteMessage'), t('emails.sms.deleteMessageConfirmation'), t('common.confirm'), t('common.cancel'), 'danger');
    if (!confirmed) {
      return;
    }

    try {
      await webApi.delete(`Sms/${messageId}`);
      setMessages(list => list.filter(message => message.id !== messageId));
      setTotalRecords(total => Math.max(0, total - 1));
      notifications.addSuccessMessage(t('emails.sms.messageDeleted'), true);
    } catch (error) {
      notifications.addErrorMessage(error instanceof Error ? error.message : t('common.errors.unknownError'), true);
      console.error('An error occurred while deleting an SMS message at server', error);
    }
  }, [showConfirmation, webApi, notifications, t]);

  const showRecipient = numbers.length > 1;

  return (
    <>
      <PageHeader
        title={t('emails.sms.title')}
        description={t('emails.sms.pageDescription')}
        customActions={(
          <>
            {currentPage === 1 && numbers.length > 0 && (
              <div className="w-3 h-3 mr-2 rounded-full bg-primary-300 border-2 border-primary-100 animate-pulse" title={t('emails.sms.autoRefreshEnabledTooltip')}></div>
            )}
            <RefreshButton onClick={onRefreshClick} buttonText={t('common.refresh')} />
          </>
        )} />

      <PageContent>
        {isLoading ? (
          <div className="px-4 mt-6">
            <div className="bg-white border rounded-lg dark:bg-gray-800 dark:border-gray-700 overflow-hidden">
              <ul className="divide-y divide-gray-200 dark:divide-gray-600">
                {Array.from({ length: 3 }, (_, i) => (
                  <li key={i} className="p-4 animate-pulse">
                    <div className="h-4 w-1/4 mb-3 rounded bg-gray-200 dark:bg-gray-700" />
                    <div className="h-3 w-3/4 rounded bg-gray-200 dark:bg-gray-700" />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : dbContext.isOffline ? (
          <div className="p-4 mx-4 mt-4 bg-white border border-gray-200 rounded-lg shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="px-4 py-2 text-gray-400 rounded">
              <Text variant="muted">{t('emails.sms.offlineMessage')}</Text>
            </div>
          </div>
        ) : numbers.length === 0 && messages.length === 0 ? (
          <div className="p-4 mx-4 mt-4 bg-white border border-gray-200 rounded-lg shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="px-4 py-2 text-gray-400 rounded">
              <Text variant="muted">{t('emails.sms.noNumbersMessage')}</Text>
            </div>
          </div>
        ) : (
          <div className="px-4">
            {numbers.length > 0 && (
              <div className="mt-6 flex flex-wrap items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                <span>{t('emails.sms.yourNumbers')}</span>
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

            <div className="mt-4">
              <ResponsivePaginator currentPage={currentPage} pageSize={PAGE_SIZE} totalRecords={totalRecords} onPageChanged={(page) => void refreshData(page)} />
            </div>

            <div className="bg-white border rounded-lg dark:bg-gray-800 dark:border-gray-700 overflow-hidden mt-4">
              <ul className="divide-y divide-gray-200 dark:divide-gray-600">
                {messages.length === 0 ? (
                  <li className="p-4 text-center text-gray-500 dark:text-gray-300">
                    {t('emails.sms.noMessagesReceived')}
                  </li>
                ) : messages.map(message => (
                  <li key={message.id} className="flex gap-3 p-4">
                    {/[a-z]/i.test(message.from) ? (
                      <SenderInitials senderName={message.from} senderEmail={message.from} />
                    ) : (
                      <div title={message.from} className="flex-shrink-0 flex items-center justify-center w-[50px] h-[50px] rounded-full bg-gray-500 text-white">
                        <Icon name="device-mobile" className="w-6 h-6" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-semibold text-gray-900 dark:text-white truncate">{message.from}</span>
                        <span className="flex-shrink-0 text-xs text-gray-500 dark:text-gray-400" title={dates.dateTime(message.dateSystem)}>
                          {dates.recent(message.dateSystem)}
                        </span>
                      </div>
                      {showRecipient && (
                        <div className="text-xs text-gray-500 dark:text-gray-400">{t('emails.sms.toNumber', { number: message.to })}</div>
                      )}
                      <p className="mt-1 text-sm text-gray-700 dark:text-gray-200 whitespace-pre-wrap break-words">{message.body}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteMessage(message.id)}
                      title={t('emails.sms.deleteMessage')}
                      className="flex-shrink-0 self-start p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-gray-100 dark:hover:bg-gray-700 dark:hover:text-red-400 transition-colors">
                      <span className="sr-only">{t('emails.sms.deleteMessage')}</span>
                      <Icon name="trash" className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </PageContent>
    </>
  );
};

export default SmsHome;
