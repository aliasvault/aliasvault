import { decryptSmsList } from '@aliasvault/client/sms/SmsDecryption';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useNavigation } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Animated, Platform, RefreshControl, StyleSheet, TouchableOpacity, View, type FlatList } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toast } from 'sonner-native';

import emitter from '@/utils/EventEmitter';
import { HapticsUtility } from '@/utils/HapticsUtility';
import { isServerUnreachable } from '@/utils/ServerReachability';

import { useColors } from '@/hooks/useColorScheme';
import { useMinDurationLoading } from '@/hooks/useMinDurationLoading';
import { useVaultSync } from '@/hooks/useVaultSync';

import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedText } from '@/components/themed/ThemedText';
import { CollapsibleHeader, useCollapsibleHeaderHeight, useCollapsibleHeaderScroll } from '@/components/ui/CollapsibleHeader';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { TitleContainer } from '@/components/ui/TitleContainer';
import { useDb } from '@/context/DbContext';
import { useDialog } from '@/context/DialogContext';
import { useDateDisplay } from '@/context/DisplayFormatContext';
import { useWebApi } from '@/context/WebApiContext';

import type { PhoneNumber, SmsInboxResponse, SmsMessage } from '@aliasvault/models/webapi';

/** Messages per page. */
const PAGE_SIZE = 50;

/**
 * The list key of a message.
 */
const messageKey = (message: SmsMessage): string => String(message.id);

/**
 * The SMS inbox: text messages received by the phone numbers the server admin assigned to the user's vault, decrypted
 * on the device like email.
 */
export default function SmsScreen(): React.ReactNode {
  const { t } = useTranslation();
  const dbContext = useDb();
  const webApi = useWebApi();
  const colors = useColors();
  const dates = useDateDisplay();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { syncVault } = useVaultSync();
  const { showConfirm } = useDialog();
  const { scroll: headerScroll, onScroll: onHeaderScroll } = useCollapsibleHeaderScroll();
  const headerHeight = useCollapsibleHeaderHeight();
  const flatListRef = useRef<FlatList<SmsMessage>>(null);
  const [isLoading, setIsLoading] = useMinDurationLoading(true, 200);
  const [isRefreshing, setIsRefreshing] = useMinDurationLoading(false, 200);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [numbers, setNumbers] = useState<PhoneNumber[]>([]);
  const [messages, setMessages] = useState<SmsMessage[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);

  /**
   * Fetch one page of messages and decrypt it with the vault's keys.
   */
  const fetchPage = useCallback(async (page: number): Promise<SmsInboxResponse | null> => {
    if (!dbContext.sqliteClient) {
      return null;
    }
    const inbox = await webApi.get<SmsInboxResponse>(`Sms?page=${page}&pageSize=${PAGE_SIZE}`);
    const encryptionKeys = await dbContext.sqliteClient.encryptionKeys.getAll();
    return { ...inbox, messages: await decryptSmsList(inbox.messages, inbox.publicKeys, encryptionKeys) };
  }, [dbContext, webApi]);

  /**
   * Load the numbers and the first page of messages.
   */
  const loadMessages = useCallback(async (): Promise<void> => {
    setError(null);
    if (!dbContext.sqliteClient || dbContext.isOffline) {
      setIsLoading(false);
      return;
    }

    try {
      const [numbersResponse, inbox] = await Promise.all([webApi.get<PhoneNumber[]>('Sms/numbers'), fetchPage(1)]);
      setNumbers(numbersResponse);
      if (inbox) {
        setMessages(inbox.messages);
        setCurrentPage(inbox.currentPage);
        setTotalRecords(inbox.totalRecords);
      }
    } catch (err) {
      if (await isServerUnreachable()) {
        await dbContext.setIsOffline(true);
        return;
      }
      console.error('Failed to load SMS messages:', err);
      setError(err instanceof Error ? err.message : t('common.errors.unknownError'));
    } finally {
      setIsLoading(false);
    }
  }, [dbContext, webApi, fetchPage, setIsLoading, t]);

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
      console.error('Failed to load more SMS messages:', err);
      toast.error(t('common.errors.unknownError'));
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, dbContext.isOffline, fetchPage, currentPage, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loadMessages is async; setState only fires after data is fetched
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    const sub = emitter.addListener('tabPress', (routeName: string) => {
      if (routeName === 'sms' && navigation.isFocused()) {
        flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
      }
    });
    return (): void => sub.remove();
  }, [navigation]);

  /**
   * Reload on pull to refresh; when offline, sync first so a restored connection is picked up.
   */
  const onRefresh = useCallback(async (): Promise<void> => {
    HapticsUtility.impact();
    setIsRefreshing(true);
    if (dbContext.isOffline) {
      await syncVault();
    }
    await loadMessages();
    setIsRefreshing(false);
  }, [dbContext.isOffline, syncVault, loadMessages, setIsRefreshing]);

  /**
   * Ask to delete a message, then delete it and drop it from the list.
   */
  const deleteMessage = useCallback((messageId: number): void => {
    showConfirm(t('emails.sms.deleteMessage'), t('emails.sms.deleteMessageConfirmation'), t('common.delete'), async () => {
      try {
        await webApi.delete(`Sms/${messageId}`);
        setMessages(list => list.filter(message => message.id !== messageId));
        setTotalRecords(total => Math.max(0, total - 1));
        toast.success(t('emails.sms.messageDeleted'));
      } catch (err) {
        console.error('Failed to delete SMS message:', err);
        toast.error(t('common.errors.unknownError'));
      }
    }, { confirmStyle: 'destructive' });
  }, [showConfirm, webApi, t]);

  const styles = StyleSheet.create({
    body: {
      color: colors.text,
      fontSize: 15,
      opacity: 0.9,
    },
    card: {
      backgroundColor: colors.accentBackground,
      borderRadius: 8,
      flexDirection: 'row',
      marginBottom: 8,
      padding: 12,
    },
    cardContent: {
      flex: 1,
      marginRight: 8,
    },
    centerContainer: {
      alignItems: 'center',
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: 16,
    },
    container: {
      paddingHorizontal: 0,
    },
    contentContainer: {
      flexGrow: 1,
      paddingBottom: Platform.OS === 'ios' ? insets.bottom + 16 : 10,
      paddingHorizontal: 14,
      paddingTop: Platform.OS === 'ios' ? headerHeight + 12 : 16,
    },
    date: {
      color: colors.textMuted,
      fontSize: 12,
      opacity: 0.6,
    },
    emptyText: {
      color: colors.textMuted,
      opacity: 0.7,
      textAlign: 'center',
    },
    errorText: {
      color: colors.errorText,
      paddingVertical: 16,
      textAlign: 'center',
    },
    header: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 4,
    },
    loadMoreButton: {
      alignItems: 'center',
      backgroundColor: colors.primary,
      borderRadius: 8,
      flexDirection: 'row',
      justifyContent: 'center',
      paddingVertical: 12,
    },
    loadMoreText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontWeight: '600',
    },
    numberChip: {
      alignItems: 'center',
      backgroundColor: colors.accentBackground,
      borderRadius: 16,
      flexDirection: 'row',
      marginBottom: 8,
      marginRight: 8,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    numberText: {
      color: colors.text,
      fontSize: 13,
      marginLeft: 4,
    },
    sharedText: {
      color: colors.primary,
      fontSize: 12,
      marginLeft: 4,
    },
    numbers: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginBottom: 8,
    },
    recipient: {
      color: colors.textMuted,
      fontSize: 12,
      marginBottom: 4,
    },
    sender: {
      color: colors.text,
      flex: 1,
      fontSize: 16,
      fontWeight: 'bold',
      marginRight: 8,
    },
  });

  const isOnline = !dbContext.isOffline;

  const listHeader = (
    <View>
      <TitleContainer title={t('emails.sms.title')} />
      {isOnline && !isLoading && numbers.length > 0 && (
        <View style={styles.numbers}>
          {numbers.map(number => (
            <View key={number.id} style={styles.numberChip}>
              <MaterialIcons name="smartphone" size={14} color={colors.primary} />
              <ThemedText style={styles.numberText}>{number.number}</ThemedText>
              {number.isShared && <ThemedText style={styles.sharedText} accessibilityLabel={t('emails.sms.sharedTooltip')}>· {t('emails.sms.shared')}</ThemedText>}
            </View>
          ))}
        </View>
      )}
      {isOnline && error && <ThemedText style={styles.errorText}>{t('common.error')}: {error}</ThemedText>}
    </View>
  );

  /**
   * What the list shows without messages: the loading skeleton, or the offline, no number or empty message.
   */
  const renderEmpty = (): React.ReactElement | null => {
    if (isLoading) {
      return <SkeletonLoader count={3} height={90} parts={3} />;
    }
    if (error && isOnline) {
      return null;
    }
    let message = t('emails.sms.noMessagesReceived');
    if (!isOnline) {
      message = t('emails.sms.offlineMessage');
    } else if (numbers.length === 0) {
      message = t('emails.sms.noNumbersMessage');
    }
    return (
      <View style={styles.centerContainer}>
        <ThemedText style={styles.emptyText}>{message}</ThemedText>
      </View>
    );
  };

  const loadMoreButton = isOnline && !isLoading && totalRecords > messages.length && messages.length > 0 ? (
    <TouchableOpacity style={[styles.loadMoreButton, isLoadingMore && { opacity: 0.5 }]} onPress={loadMoreMessages} disabled={isLoadingMore} activeOpacity={0.7}>
      {isLoadingMore && <ActivityIndicator size="small" color="#FFFFFF" style={{ marginRight: 8 }} />}
      <ThemedText style={styles.loadMoreText}>{isLoadingMore ? t('common.loading') : t('emails.loadMore', { count: totalRecords - messages.length })}</ThemedText>
    </TouchableOpacity>
  ) : null;

  return (
    <ThemedContainer style={styles.container} testID="sms-screen">
      <CollapsibleHeader title={t('emails.sms.title')} scroll={headerScroll} showNavigationHeader={true} />
      <Animated.FlatList
        ref={flatListRef}
        data={isOnline && !isLoading ? messages : []}
        keyExtractor={messageKey}
        renderItem={({ item: message }) => (
          <View style={styles.card}>
            <View style={styles.cardContent}>
              <View style={styles.header}>
                <ThemedText style={styles.sender} numberOfLines={1}>{message.from}</ThemedText>
                <ThemedText style={styles.date}>{dates.recent(message.dateSystem)}</ThemedText>
              </View>
              {numbers.length > 1 && <ThemedText style={styles.recipient}>{t('emails.sms.toNumber', { number: message.to })}</ThemedText>}
              <ThemedText style={styles.body} selectable>{message.body}</ThemedText>
            </View>
            <TouchableOpacity onPress={() => deleteMessage(message.id)} accessibilityLabel={t('emails.sms.deleteMessage')} hitSlop={8}>
              <MaterialIcons name="delete-outline" size={20} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        )}
        onScroll={onHeaderScroll}
        scrollEventThrottle={16}
        contentContainerStyle={styles.contentContainer}
        alwaysBounceVertical={true}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={renderEmpty() ?? undefined}
        ListFooterComponent={loadMoreButton ?? undefined}
        refreshControl={(
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
            progressViewOffset={Platform.OS === 'ios' ? insets.top : undefined}
          />
        )}
      />
    </ThemedContainer>
  );
}
