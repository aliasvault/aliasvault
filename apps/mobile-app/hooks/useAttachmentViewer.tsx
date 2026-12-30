import type { File } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { clearOldAttachments, createAttachmentDirectory, deleteDirectory, getFileForFilename } from '@/utils/FileUtility';

import { FilePreviewModal } from '@/components/common/FilePreviewModal';

const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'];
const TEXT_EXTENSIONS = ['txt', 'md', 'json', 'csv', 'log', 'xml', 'js', 'ts', 'tsx', 'jsx', 'html', 'css'];
const PREVIEWABLE_EXTENSIONS = new Set([...IMAGE_EXTENSIONS, ...TEXT_EXTENSIONS]);

const MIME_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  csv: 'text/csv',
  xml: 'application/xml',
  json: 'application/json',
  zip: 'application/zip',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  bmp: 'image/bmp',
  webp: 'image/webp',
};

const getExtension = (fileName: string): string => fileName.split('.').pop()?.toLowerCase() ?? '';

const resolveMimeType = (fileName: string, explicit?: string): string => {
  if (explicit && explicit !== 'application/octet-stream') {
    return explicit;
  }
  return MIME_TYPES[getExtension(fileName)] ?? explicit ?? 'application/octet-stream';
};

export type OpenAttachmentInput = {
  /** Display name (with extension) used for previews and share dialogs. */
  fileName: string;
  /** Optional MIME type hint (e.g. from the server). Falls back to extension-based lookup. */
  mimeType?: string;
  /** The decrypted contents, as bytes or base64. */
  data: Uint8Array | string;
};

type ModalState = {
  filePath: string;
  fileName: string;
  fileExtension: string;
  resolve: () => void;
};

/**
 * Hook that opens an attachment using the best-available viewer:
 *   1. In-app preview for images and text files.
 *   2. Android: ACTION_VIEW intent so the OS picks the default viewer (Photos, PDF reader, etc.).
 *   3. Fallback: share sheet (iOS for everything non-previewable, Android when no viewer is registered).
 * The decrypted file is deleted when the viewer closes. On Android another app may still read it, so there clearOldAttachments deletes it later.
 */
export const useAttachmentViewer = (): {
  openAttachment: (input: OpenAttachmentInput) => Promise<void>;
  viewerElement: React.ReactNode;
} => {
  const [modalState, setModalState] = useState<ModalState | null>(null);
  const modalResolveRef = useRef<(() => void) | null>(null);

  const closeModal = useCallback((): void => {
    setModalState(null);
    modalResolveRef.current?.();
    modalResolveRef.current = null;
  }, []);

  // A screen that goes away takes the preview with it, for example when the vault locks.
  useEffect(() => (): void => modalResolveRef.current?.(), []);

  /**
   * Show a file and return whether it can be deleted afterwards.
   */
  const showFile = useCallback(async (file: File, fileName: string, mimeType?: string): Promise<boolean> => {
    const filePath = file.uri;
    const extension = getExtension(fileName);
    const resolvedMime = resolveMimeType(fileName, mimeType);

    if (PREVIEWABLE_EXTENSIONS.has(extension)) {
      await new Promise<void>((resolve) => {
        modalResolveRef.current = resolve;
        setModalState({ filePath, fileName, fileExtension: extension, resolve });
      });
      return true;
    }

    if (Platform.OS === 'android') {
      try {
        await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
          data: file.contentUri,
          flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
          type: resolvedMime,
        });
        return false;
      } catch {
        // No app registered for this MIME type; fall through to the share sheet.
      }
    }

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(filePath, {
        mimeType: resolvedMime,
        dialogTitle: fileName,
      });
      return Platform.OS !== 'android';
    }
    return true;
  }, []);

  const openAttachment = useCallback(async ({ fileName, mimeType, data }: OpenAttachmentInput): Promise<void> => {
    clearOldAttachments();
    const directory = createAttachmentDirectory();
    let canDelete = true;
    try {
      const file = getFileForFilename(directory, fileName);
      file.create();
      await (typeof data === 'string' ? file.write(data, { encoding: 'base64' }) : file.write(data));
      canDelete = await showFile(file, fileName, mimeType);
    } finally {
      if (canDelete) {
        deleteDirectory(directory);
      }
    }
  }, [showFile]);

  const viewerElement = modalState ? (
    <FilePreviewModal
      visible={true}
      onClose={closeModal}
      fileName={modalState.fileName}
      filePath={modalState.filePath}
      fileExtension={modalState.fileExtension}
    />
  ) : null;

  return { openAttachment, viewerElement };
};
