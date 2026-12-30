import { Directory, File, Paths } from 'expo-file-system';

/*
 * Sanitize filenames for attachments so they are accepted by mobile OS filesystems.
 * E.g. Android turns the URI into a java.net.URI, which rejects characters that are legal 
 * on disk but not in a URI path (square brackets, braces, pipes, quotes).
 */

const FALLBACK_FILENAME = 'attachment';

/**
 * Checks whether a character can stay in a single path segment.
 */
const isSafeFilenameChar = (char: string): boolean => {
  const code = char.charCodeAt(0);
  return code > 31 && code !== 127 && char !== '/' && char !== '\\';
};

/**
 * Reduces an untrusted filename to a single path segment.
 */
const sanitizeFilename = (filename: string): string => {
  const sanitized = Array.from(filename).map((char: string): string => isSafeFilenameChar(char) ? char : '_').join('').trim();
  return sanitized.length > 0 && !/^\.+$/.test(sanitized) ? sanitized : FALLBACK_FILENAME;
};

/**
 * Creates a file reference for an untrusted filename inside a directory, without creating it on disk.
 * @param directory The directory to place the file in.
 * @param filename The filename as provided by the attachment or the file picker.
 * @returns The file reference.
 */
export const getFileForFilename = (directory: Directory, filename: string): File => {
  const directoryUri = directory.uri.endsWith('/') ? directory.uri : `${directory.uri}/`;
  return new File(`${directoryUri}${encodeURIComponent(sanitizeFilename(filename))}`);
};

/**
 * The directory vault exports are written to before sharing.
 * @returns The export directory.
 */
export const getExportDirectory = (): Directory => new Directory(Paths.cache, 'Exports');

/**
 * The directory decrypted attachments are written to while a viewer shows them.
 */
const getAttachmentsDirectory = (): Directory => new Directory(Paths.cache, 'Attachments');

/** How long an attachment opened in another app is kept, since Android does not tell when that app is done with it. */
const ATTACHMENT_MAX_AGE_MS = 10 * 60 * 1000;

/**
 * Deletes a directory with everything in it, if it exists.
 */
export const deleteDirectory = (directory: Directory): void => {
  try {
    if (directory.exists) {
      directory.delete();
    }
  } catch (error) {
    console.error('Error deleting temp directory:', error);
  }
};

/**
 * Creates a directory for one opened attachment, named after the current time so clearOldAttachments knows its age.
 */
export const createAttachmentDirectory = (): Directory => {
  const directory = new Directory(getAttachmentsDirectory(), `${Date.now()}`);
  directory.create({ intermediates: true });
  return directory;
};

/**
 * Deletes the opened attachments that are older than the maximum age.
 */
export const clearOldAttachments = (): void => {
  try {
    const attachments = getAttachmentsDirectory();
    for (const entry of attachments.exists ? attachments.list() : []) {
      const age = Date.now() - Number(entry.name);
      const isRecent = age >= 0 && age < ATTACHMENT_MAX_AGE_MS;
      if (!isRecent) {
        entry.delete();
      }
    }
  } catch (error) {
    console.error('Error clearing old attachments:', error);
  }
};

/**
 * Cache folder where expo-sharing on iOS links a shared file under another extension. Check this name when updating that library.
 */
const IOS_SHARING_TEMP_DIRECTORY = 'expo-sharing-tmp';

/**
 * Cache folder of the androidx.credentials.providerevents library's temp file during an import from another app (Android). Check this name when updating that library.
 */
const ANDROID_IMPORT_TEMP_DIRECTORY = 'import_export_temp';

/**
 * Deletes all plaintext files of exports, imports and opened attachments, including the Documents folders older builds wrote to.
 */
export const clearTempDirectories = (): void => {
  deleteDirectory(getExportDirectory());
  deleteDirectory(getAttachmentsDirectory());
  deleteDirectory(new Directory(Paths.cache, IOS_SHARING_TEMP_DIRECTORY));
  deleteDirectory(new Directory(Paths.cache, ANDROID_IMPORT_TEMP_DIRECTORY));
  deleteDirectory(new Directory(Paths.document, 'Exports'));
  deleteDirectory(new Directory(Paths.document, 'Downloads'));
};
