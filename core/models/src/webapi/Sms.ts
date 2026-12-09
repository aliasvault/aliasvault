import type { EmailDecryptionKey } from "./EmailDecryptionKey";

/**
 * A phone number assigned to a vault the caller can open: their personal vault or a shared vault.
 */
export type PhoneNumber = {
    /** The ID of the number */
    id: string;

    /** The number in E.164 format, e.g. +15551234567 */
    number: string;

    /** When the number was assigned to the vault */
    assignedAt: string | null;

    /** The vault the number is assigned to, which its messages are encrypted for */
    vaultManifestId: string;

    /** Whether the number belongs to a shared vault, so every member receives its messages */
    isShared: boolean;
}

/**
 * An SMS message received by one of the caller's phone numbers. The sender and body are encrypted like an email's
 * fields, with a per-message symmetric key the decryption keys wrap.
 */
export type SmsMessage = {
    /** The ID of the message */
    id: number;

    /** The number that received the message, in E.164 format */
    to: string;

    /** The sender, a phone number or alphanumeric sender ID (encrypted) */
    from: string;

    /** The message text (encrypted) */
    body: string;

    /** When the server received the message */
    dateSystem: string;

    /** The encrypted copies of the message's symmetric key the caller can decrypt, in the same format as email. */
    decryptionKeys: EmailDecryptionKey[];
}

/**
 * One page of the SMS inbox: the newest messages across all of the caller's phone numbers.
 */
export type SmsInboxResponse = {
    currentPage: number;
    pageSize: number;
    totalRecords: number;
    publicKeys: string[];
    messages: SmsMessage[];
}
