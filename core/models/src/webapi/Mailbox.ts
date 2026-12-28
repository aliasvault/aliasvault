import type { MailboxEmail } from "./MailboxEmail";

/**
 * Mailbox response type for a single address.
 */
export type Mailbox = {
    address: string;
    subscribed: boolean;
    publicKeys: string[];
    mails: MailboxEmail[];

    /** The manifest that owns the alias. */
    ownerManifestId: string | null;
}
