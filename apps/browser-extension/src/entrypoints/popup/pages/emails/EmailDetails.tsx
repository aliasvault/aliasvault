import { isServerUnreachable } from '@aliasvault/client/api/errors/ExpectedFailure';
import { getEmailAttachmentBytes } from '@aliasvault/client/email/EmailAttachments';
import { decryptEmail, type DecryptedEmail } from '@aliasvault/client/email/EmailDecryption';
import { EML_MIME_TYPE, getEmailEmlBytes, getEmlFileName } from '@aliasvault/client/email/EmailExport';
import { sanitizeEmailHtml } from '@aliasvault/client/email/EmailHtmlSanitizer';
import { decodeEmailSource, type ParsedEmailAttachment } from '@aliasvault/client/rust/RustCore';
import { downloadBytes } from '@aliasvault/client/utilities/FileDownload';
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';

import { MenuHeading, MenuItem, MenuRadioItem, MenuSeparator } from '@/entrypoints/popup/components/ContextMenu';
import Modal from '@/entrypoints/popup/components/Dialogs/Modal';
import EllipsisMenu from '@/entrypoints/popup/components/EllipsisMenu';
import { AttachmentIcon } from '@/entrypoints/popup/components/Icons/AttachmentIcon';
import Icon from '@/entrypoints/popup/components/Icons/Icon';
import LoadingSpinner from '@/entrypoints/popup/components/LoadingSpinner';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useDateDisplay } from '@/entrypoints/popup/context/DisplayFormatContext';
import { useHeaderButtons } from '@/entrypoints/popup/context/HeaderButtonsContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useWebApi } from '@/entrypoints/popup/context/WebApiContext';
import { PopoutUtility } from '@/entrypoints/popup/utils/PopoutUtility';

import { logFailure } from '@/utils/Diagnostics';
import { itemRoute } from '@/utils/ItemRoute';

import { useMinDurationLoading } from '@/hooks/useMinDurationLoading';

import HeaderButton from '../../components/HeaderButton';
import { HeaderIconType } from '../../components/Icons/HeaderIcons';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';
import type { Email } from '@aliasvault/models/webapi';

/**
 * Email details page.
 */
const EmailDetails: React.FC = (): React.ReactElement => {
  const { t } = useTranslation();
  const dates = useDateDisplay();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Where the email was opened from (e.g. the owning item); set by the recent-emails list.
  const fromPath = searchParams.get('returnTo');
  const dbContext = useDb();
  const webApi = useWebApi();
  const [error, setError] = useState<string | null>(null);
  const [decrypted, setDecrypted] = useState<DecryptedEmail | null>(null);
  const [sourceText, setSourceText] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useMinDurationLoading(true, 150);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showMetadata, setShowMetadata] = useState(false);
  const [viewMode, setViewMode] = useState<'html' | 'plain' | 'source'>('html');
  const [credential, setCredential] = useState<{ item: ItemRef; name: string } | null>(null);
  const attachmentsRef = useRef<HTMLDivElement>(null);
  const { setIsInitialLoading } = useLoading();
  const { setHeaderButtons } = useHeaderButtons();

  const email = decrypted?.email ?? null;
  const htmlBody = decrypted?.htmlBody ?? null;
  const textBody = decrypted?.textBody ?? null;
  const parsedAttachments: ParsedEmailAttachment[] = decrypted?.attachments ?? [];
  const sourceBytes = decrypted?.sourceBytes ?? null;

  useEffect(() => {
    // For expanded windows, ensure we have proper history state for navigation.
    const isExpandedWindow = new URLSearchParams(window.location.search).get('expanded') === 'true';
    if (isExpandedWindow) {
      const parentPath = PopoutUtility.getReturnPath() ?? '/emails';
      window.history.replaceState({}, '', `popup.html#${parentPath}`);
      window.history.pushState({}, '', `popup.html#/emails/${id}`);
    }

    /**
     * Load the email.
     */
    const loadEmail = async () : Promise<void> => {
      try {
        setIsLoading(true);
        setError(null);

        if (!dbContext?.sqliteClient || !id) {
          return;
        }

        // Check if we are in offline mode
        if (dbContext.isOffline) {
          setError(t('emails.offlineMessage'));
          setIsLoading(false);
          setIsInitialLoading(false);
          return;
        }

        const response = await webApi.get<Email>(`Email/${id}`);
        const encryptionKeys = dbContext.sqliteClient.encryptionKeys.getAll();
        const decryptedEmail = await decryptEmail(response, encryptionKeys);

        setDecrypted(decryptedEmail);

        // Set initial view mode based on available content
        if (decryptedEmail.htmlBody) {
          setViewMode('html');
        } else if (decryptedEmail.textBody) {
          setViewMode('plain');
        } else if (decryptedEmail.sourceBytes) {
          setViewMode('source');
        }
      } catch (err) {
        if (isServerUnreachable(err)) {
          await dbContext.setIsOffline(true);
          setError(t('emails.offlineMessage'));
          return;
        }
        setError(err instanceof Error ? err.message : t('common.errors.unknownError'));
      } finally {
        setIsLoading(false);
        setIsInitialLoading(false);
      }
    };

    loadEmail();
  }, [id, dbContext, t, webApi, setIsLoading, setIsInitialLoading]);

  /*
   * Resolve the credential (item) that owns the recipient address for this email so we can
   * surface a deep link to it from the metadata panel, mirroring the web app's behaviour.
   */
  useEffect(() => {
    if (!email || !dbContext?.sqliteClient) {
      setCredential(null);
      return;
    }

    const address = `${email.toLocal}@${email.toDomain}`;
    const match = dbContext.sqliteClient.items.findIdByEmail(address);
    setCredential(match ? { item: { Id: match.Id, ManifestId: match.ManifestId }, name: match.Name ?? address } : null);
  }, [email, dbContext?.sqliteClient]);

  // Available view modes for the cycle button.
  const availableModes = useMemo<Array<'html' | 'plain' | 'source'>>(() => {
    if (!decrypted) {
      return [];
    }
    const modes: Array<'html' | 'plain' | 'source'> = [];
    if (decrypted.htmlBody) {
      modes.push('html');
    }
    if (decrypted.textBody) {
      modes.push('plain');
    }
    if (decrypted.sourceBytes) {
      modes.push('source');
    }
    return modes;
  }, [decrypted]);

  /**
   * Decode raw source if source view is opened
   */
  useEffect(() => {
    if (viewMode !== 'source' || sourceText !== null || !sourceBytes) {
      return;
    }

    decodeEmailSource(sourceBytes)
      .then(decoded => setSourceText(new TextDecoder().decode(decoded)))
      .catch(err => setError(err instanceof Error ? err.message : t('common.errors.unknownError')));
  }, [viewMode, sourceText, sourceBytes, t]);

  const sanitizedHtmlBody = useMemo(() => htmlBody ? sanitizeEmailHtml(htmlBody) : null, [htmlBody]);

  const formatLabels = useMemo<Record<'html' | 'plain' | 'source', string>>(() => ({
    html: t('emails.formatHtml'),
    plain: t('emails.formatPlain'),
    source: t('emails.formatSource'),
  }), [t]);

  /**
   * Handle deleting an email.
   */
  const handleDelete = useCallback(async () : Promise<void> => {
    try {
      await webApi.delete(`Email/${id}`);
      // Go back to wherever the email was opened from.
      if (window.history.length > 1) {
        navigate(-1);
      } else {
        navigate(fromPath ?? '/emails');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errors.unknownError'));
    }
  }, [id, webApi, navigate, fromPath, t]);

  /**
   * Open the email details in a new expanded popup.
   */
  const openInNewPopup = useCallback((): void => {
    // Carry the origin into the new window so its back/delete returns there.
    PopoutUtility.openInNewPopup(`/emails/${id}`, fromPath ?? undefined);
  }, [id, fromPath]);

  /**
   * Handle downloading an attachment contained in the message source.
   */
  const handleDownloadParsedAttachment = async (attachment: ParsedEmailAttachment, index: number): Promise<void> => {
    try {
      if (!sourceBytes) {
        setError(t('common.errors.unknownError'));
        return;
      }

      if (!dbContext?.sqliteClient || !email) {
        setError(t('common.errors.unknownError'));
        return;
      }

      const encryptionKeys = dbContext.sqliteClient.encryptionKeys.getAll();
      const bytes = await getEmailAttachmentBytes(webApi, email, encryptionKeys, sourceBytes, index, attachment.detached ? attachment.partIndex : null);
      downloadBytes(attachment.filename, bytes, attachment.mimeType);
    } catch (err) {
      logFailure('[Email] Downloading the attachment failed', err);
      setError(err instanceof Error ? err.message : t('common.errors.unknownError'));
    }
  };

  /**
   * Download the email as an .eml file.
   */
  const handleDownloadEml = useCallback(async (): Promise<void> => {
    if (!decrypted?.sourceBytes || !dbContext?.sqliteClient) {
      return;
    }
    try {
      const encryptionKeys = dbContext.sqliteClient.encryptionKeys.getAll();
      const bytes = await getEmailEmlBytes(webApi, decrypted.email, encryptionKeys, decrypted.sourceBytes, decrypted.attachments);
      downloadBytes(getEmlFileName(decrypted.email.subject), bytes, EML_MIME_TYPE);
    } catch (err) {
      logFailure('[Email] Downloading the email failed', err);
      setError(err instanceof Error ? err.message : t('common.errors.unknownError'));
    }
  }, [decrypted, dbContext?.sqliteClient, webApi, t]);

  // Header: open in a new window, and a menu with the email format, download and delete.
  useEffect((): (() => void) => {
    const headerButtonsJSX = (
      <div className="flex items-center gap-2">
        {!PopoutUtility.isPopup() && (
          <HeaderButton
            onClick={openInNewPopup}
            title={t('common.openInNewWindow')}
            iconType={HeaderIconType.EXPAND}
          />
        )}
        <EllipsisMenu id="email-details-menu" label={t('common.moreOptions')}>
          {availableModes.length > 1 && (
            <>
              <MenuHeading>{t('emails.formatSwitchTitle')}</MenuHeading>
              {availableModes.map((mode) => (
                <MenuRadioItem key={mode} checked={viewMode === mode} onClick={() => setViewMode(mode)}>{formatLabels[mode]}</MenuRadioItem>
              ))}
              <MenuSeparator />
            </>
          )}
          {sourceBytes && <MenuItem icon="download" standalone onClick={() => void handleDownloadEml()}>{t('common.download')}</MenuItem>}
          <MenuItem icon="trash" danger standalone onClick={() => setShowDeleteModal(true)}>{t('common.delete')}</MenuItem>
        </EllipsisMenu>
      </div>
    );

    setHeaderButtons(headerButtonsJSX);
    return () => {};
  }, [setHeaderButtons, openInNewPopup, t, availableModes, viewMode, formatLabels, sourceBytes, handleDownloadEml]);

  // Clear header buttons on unmount
  useEffect((): (() => void) => {
    return () => setHeaderButtons(null);
  }, [setHeaderButtons]);

  if (isLoading) {
    return (
      <div className="flex justify-center items-center p-8">
        <LoadingSpinner />
      </div>
    );
  }

  // Errors on a loaded email show inline so the email stays visible.
  if (error && !email) {
    return <div className="text-red-500">{t('common.error')}: {error}</div>;
  }

  if (!email) {
    return <div className="text-gray-500">{t('emails.emailNotFound')}</div>;
  }

  return (
    <div className="max-w-4xl mx-auto">
      <Modal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={() => {
          setShowDeleteModal(false);
          void handleDelete();
        }}
        title={t('emails.deleteEmail')}
        message={t('emails.deleteEmailConfirm')}
        confirmText={t('common.delete')}
        cancelText={t('common.cancel')}
        variant="danger"
      />

      {error && <p className="mb-4 text-sm text-red-500">{t('common.error')}: {error}</p>}

      <div>
        {/* Header */}
        <div>
          <div className="flex justify-between items-start gap-2">
            <div className="flex items-start gap-2 min-w-0">
              {/* Subject is truncated by default; expanding the (i) panel lets the full subject
                  wrap so users can read or copy long subjects without losing context. */}
              <h1 className={`text-lg font-bold text-gray-900 dark:text-white ${showMetadata ? 'break-words' : 'truncate'}`}>{email.subject}</h1>
              <button
                onClick={() => setShowMetadata(!showMetadata)}
                className={`p-1 rounded-full transition-colors flex-shrink-0 ${showMetadata ? 'bg-gray-200 dark:bg-gray-700 text-primary-600 dark:text-primary-400' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                title={showMetadata ? t('common.hideDetails') : t('common.showDetails')}
                aria-expanded={showMetadata}
              >
                <Icon name="information-circle" className="w-4 h-4" />
              </button>
            </div>
            {parsedAttachments.length > 0 && (
              <button
                onClick={() => attachmentsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="flex items-center gap-1 flex-shrink-0 px-2 py-1 rounded-full text-sm text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                title={t('common.attachments')}
              >
                <AttachmentIcon className="w-4 h-4" />
                <span>{parsedAttachments.length}</span>
              </button>
            )}
          </div>
          {showMetadata && (
            <div className="space-y-1 text-sm text-gray-600 dark:text-gray-400 mt-2">
              <p><span className="font-bold">{t('emails.fromColumn')}</span> <span title={email.fromLocal + "@" + email.fromDomain}>{email.fromDisplay}</span></p>
              <p><span className="font-bold">{t('emails.toColumn')}</span> <span title={email.toLocal + "@" + email.toDomain}>{email.toLocal}@{email.toDomain}</span></p>
              <p><span className="font-bold">{t('emails.dateColumn')}</span> {dates.dateTime(email.dateSystem)}</p>
              {credential && (
                <p>
                  <span className="font-bold">{t('emails.item')}</span>{' '}
                  <Link
                    to={itemRoute(credential.item)}
                    className="text-primary-600 hover:underline dark:text-primary-400"
                  >
                    {credential.name}
                  </Link>
                </p>
              )}
            </div>
          )}
        </div>

        {/* Email Body — always rendered on a white background with dark text so contrast doesn't break in dark mode. */}
        <div className="bg-white mt-4">
          {viewMode === 'html' && sanitizedHtmlBody ? (
            <iframe
              srcDoc={sanitizedHtmlBody}
              className="w-full min-h-[500px] border-0"
              title={t('emails.emailContent')}
              sandbox="allow-popups allow-popups-to-escape-sandbox"
            />
          ) : viewMode === 'plain' ? (
            <pre className="whitespace-pre-wrap text-gray-800 p-3 font-sans">
              {textBody ?? t('emails.emailNotFound')}
            </pre>
          ) : viewMode === 'source' ? (
            <pre className="whitespace-pre-wrap text-gray-800 p-3 font-mono text-xs leading-relaxed">
              {sourceText ?? t('common.loading')}
            </pre>
          ) : (
            <pre className="whitespace-pre-wrap text-gray-800 p-3">
              {textBody}
            </pre>
          )}
        </div>

        {/* Attachments */}
        {parsedAttachments.length > 0 && (
          <div ref={attachmentsRef} className="p-6 border-t border-gray-200 dark:border-gray-700">
            <h2 className="text-lg font-semibold mb-4 text-gray-900 dark:text-white">
              {t('common.attachments')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {parsedAttachments.map((attachment, index) => (
                <button
                  key={index}
                  onClick={() => handleDownloadParsedAttachment(attachment, index)}
                  className="flex items-center space-x-2 text-sm text-gray-600 dark:text-gray-400 hover:text-primary-600 dark:hover:text-primary-400 text-left"
                >
                  <Icon name="paper-clip" className="w-4 h-4" />
                  <span>
                    {attachment.filename} ({Math.ceil(attachment.size / 1024)} KB)
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default EmailDetails;