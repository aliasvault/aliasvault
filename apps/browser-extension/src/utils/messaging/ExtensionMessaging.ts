/**
 * Shared messaging contract for the extension. Every message that crosses a
 * popup/background/content-script boundary is declared here and dispatched via
 * the `sendMessage` / `onMessage` exported here.
 */

import { defineExtensionMessaging } from '@webext-core/messaging';

/**
 * A TOTP code generated in the background for the in-page preview; the secret itself never leaves the background.
 */
export type TotpCodePreview = {
  Code: string;
  Period: number;
};

import type { TwoFactorPrompt } from '@/entrypoints/background/TwoFactorStateHandler';

import type { PendingLoginPrompt, PendingLoginPromptResponse, StagedLogin } from '@/utils/loginCapture';
import type { PendingPasskeyRequest, WebAuthnSettingsResponse, WebAuthnPublicKeyGetPayload, MatchingPasskeysResponse, WebAuthnAssertionResponse } from '@/utils/passkey/PasskeyTypes';
import type { AutofillSafetyCheckAnswer, AutofillSafetyCheckPrompt } from '@/utils/types/messaging/AutofillSafetyCheck';
import type { BackgroundAuthResult } from '@/utils/types/messaging/BackgroundAuthResult';
import type { BoolResponse } from '@/utils/types/messaging/BoolResponse';
import type { CardFillPrompt, CardFillResponse } from '@/utils/types/messaging/CardFill';
import type { ContentSettings } from '@/utils/types/messaging/ContentSettings';
import type { IdentityFillResponse } from '@/utils/types/messaging/IdentityFill';
import type { ItemsResponse } from '@/utils/types/messaging/ItemsResponse';
import type { SaveLoginResponse } from '@/utils/types/messaging/SaveLoginResponse';
import type { SyncVaultRequest } from '@/utils/types/messaging/SyncVaultRequest';
import type { VaultSyncPhase } from '@/utils/types/messaging/VaultSyncPhase';
import type { VaultSyncState } from '@/utils/types/messaging/VaultSyncState';

import type { MobileLoginResult } from '@aliasvault/client/auth/MobileLoginService';
import type { ItemUsageAction } from '@aliasvault/client/database';
import type { ItemRef } from '@aliasvault/client/database/ItemRef';
import type { FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';
import type { LoginIdentifier } from '@aliasvault/client/items/LoginIdentifierFields';
import type { MoveToPersonalResult, ShareFolderResult } from '@aliasvault/client/sharing/SharedFolderFlow';
import type { VaultMigrationKind } from '@aliasvault/client/sync/VaultManifestMigration';
import type { VaultMutationScope } from '@aliasvault/client/sync/VaultMutationScope';
import type { InviteToSharedManifestResult, LookupAccountFingerprintResult, MigrateManifestResult, SharedManifestResult, SyncVaultResult } from '@aliasvault/client/sync/VaultSync';
import type { AcceptSharedManifestInvitationInput, EmailClaimTransfer, GetLocalManifestMetadataOutput, GetSharingOverviewOutput, InviteToSharedManifestInput, LookupAccountFingerprintInput, UpdateSharedManifestInput } from '@aliasvault/client/sync/VaultSyncEngine';
import type { UnlockKeyDerivationParams } from '@aliasvault/models/metadata';
import type { Credential, ItemType } from '@aliasvault/models/vault';

/**
 * How the background stores an encrypted vault blob, sent along with its last chunk (see VaultBlobTransfer).
 */
export type VaultBlobStoreOptions = {
  markDirty?: boolean;
  expectedMutationSeq?: number;
  scopes?: VaultMutationScope[];
  sourceId?: string;
};

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Protocol map enumerating every message that flows through the extension's
 * runtime messaging system. Each entry maps a message name to a function
 * signature where the argument is the request payload and the return value is
 * the response shape (promises are unwrapped automatically by the library).
 */
export interface IExtensionMessageProtocol {
  AUTH_AWAIT_PENDING(): BackgroundAuthResult | null;
  AUTH_CLEAR_SESSION(): BoolResponse;
  AUTH_CLEAR_TWO_FACTOR_STATE(): void;
  AUTH_GET_ENCRYPTION_KEY(): string | null;
  AUTH_GET_STATUS(): { isLoggedIn: boolean; isVaultLocked: boolean; requiresLegacySqliteBlobMigration: boolean; requiresManifestMigration: boolean; error?: string };
  AUTH_GET_TWO_FACTOR_STATE(): TwoFactorPrompt | null;
  AUTH_GET_UNLOCK_KEY_DERIVATION_PARAMS(): UnlockKeyDerivationParams | null;
  AUTH_LOGIN(data: { username: string; password: string; rememberMe: boolean }): BackgroundAuthResult;
  AUTH_LOGIN_MOBILE(data: MobileLoginResult): BackgroundAuthResult;
  AUTH_LOGIN_TWO_FACTOR(data: { code: string }): BackgroundAuthResult;
  AUTH_STORE_ACCOUNT_KEY(data: string): BoolResponse;
  AUTH_STORE_UNLOCK_KEY_DERIVATION_PARAMS(data: UnlockKeyDerivationParams): BoolResponse;
  AUTH_UNLOCK_PASSWORD(data: { password: string }): BackgroundAuthResult;
  AUTH_UNLOCK_PIN(data: { pin: string }): BackgroundAuthResult;
  AUTOFILL_CARD_APPROVED(): void;
  AUTOFILL_CARD_GET_APPROVED(): CardFillResponse;
  AUTOFILL_CARD_GET_PROMPT(data: { requestId: string }): CardFillPrompt | null;
  AUTOFILL_CARD_REQUEST(): CardFillResponse;
  AUTOFILL_CARD_RESOLVE_PROMPT(data: { requestId: string; item: ItemRef | null }): BoolResponse;
  AUTOFILL_GET_SAFETY_CHECK(data: { requestId: string }): AutofillSafetyCheckPrompt | null;
  AUTOFILL_IDENTITY_GET_FILL(data: { itemId: string; manifestId: string; confirm?: boolean }): IdentityFillResponse;
  AUTOFILL_IDENTITY_GET_ITEMS(): ItemsResponse;
  AUTOFILL_IDENTITY_HAS_ITEMS(): boolean;
  AUTOFILL_LOGIN_CREATED_ITEM(data: { item: ItemRef; itemType: ItemType; elementIdentifier?: string }): BoolResponse;
  AUTOFILL_LOGIN_GET_CREDENTIAL(data: { itemId: string; manifestId: string; confirm?: boolean }): { success: boolean; credential?: Credential; confirmedByUser?: boolean; error?: string; cancelled?: boolean };
  AUTOFILL_LOGIN_GET_FILTERED_ITEMS(data: { pageTitle: string; matchingMode?: string; includeRecentlySelected?: boolean; onlyAliases?: boolean }): ItemsResponse;
  AUTOFILL_LOGIN_SEARCH_ITEMS(data: { searchTerm: string; onlyAliases?: boolean }): ItemsResponse;
  AUTOFILL_OPEN_POPUP(data: { elementIdentifier: string; popupType?: string }): BoolResponse;
  AUTOFILL_PASSKEY_ABORT(data: { requestId: string }): void;
  AUTOFILL_PASSKEY_CREATE(data: any): any;
  AUTOFILL_PASSKEY_DISMISS_LOCKED_POPUP(): void;
  AUTOFILL_PASSKEY_GET(data: any): any;
  AUTOFILL_PASSKEY_GET_ASSERTION(data: { passkeyId: string; manifestId: string; origin: string; publicKey: WebAuthnPublicKeyGetPayload }): WebAuthnAssertionResponse;
  AUTOFILL_PASSKEY_GET_MATCHING(data: { rpId: string; allowCredentialIds?: string[] }): MatchingPasskeysResponse;
  AUTOFILL_PASSKEY_GET_REQUEST(data: any): PendingPasskeyRequest | null;
  AUTOFILL_PASSKEY_GET_SETTINGS(data: any): WebAuthnSettingsResponse;
  AUTOFILL_PASSKEY_POPUP_RESPONSE(data: any): { success: boolean };
  AUTOFILL_RESOLVE_SAFETY_CHECK(data: { requestId: string; answer: AutofillSafetyCheckAnswer }): BoolResponse;
  AUTOFILL_TOTP_GENERATE_CODE(data: { itemId: string; manifestId: string; autofill?: boolean; confirm?: boolean }): { success: boolean; code?: string; error?: string; cancelled?: boolean };
  AUTOFILL_TOTP_GET_CODES(data: { items: ItemRef[] }): { success: boolean; codes?: Record<string, TotpCodePreview>; error?: string };
  AUTOFILL_TOTP_GET_ITEMS(data: { pageTitle: string; matchingMode?: string }): ItemsResponse;
  AUTOFILL_TOTP_SEARCH_ITEMS(data: { searchTerm: string }): ItemsResponse;
  AUTO_LOCK_RESET_TIMER(): void;
  AUTO_LOCK_SET_TIMEOUT(data: number): boolean;
  CLIPBOARD_CLEARED(data: Record<string, never>): void;
  CLIPBOARD_COPIED(): void;
  CLIPBOARD_COUNTDOWN(data: { remaining: number; total: number; id: number }): void;
  CLIPBOARD_GET_COUNTDOWN_STATE(): { remaining: number; total: number; id: number } | null;
  CLIPBOARD_SET_CLEAR_TIMEOUT(data: number): boolean;
  CONTENT_DISABLE_AUTOFILL_FOR_SITE(data: { temporary: boolean }): void;
  CONTENT_DISMISS_VAULT_LOCKED_POPUP(): void;
  CONTENT_GET_LANGUAGE(): string;
  CONTENT_GET_SETTINGS(): ContentSettings;
  CONTEXT_MENU_TOGGLE(data: any): BoolResponse;
  LOGIN_CAPTURE_DISMISS(data: { never: boolean }): void;
  LOGIN_CAPTURE_GET_PROMPT(): PendingLoginPromptResponse;
  LOGIN_CAPTURE_HIDE_PROMPT(): void;
  LOGIN_CAPTURE_REPORT_FORM_STATE(data: { loginFormPresent: boolean; documentLoadedAt: number }): PendingLoginPromptResponse;
  LOGIN_CAPTURE_SAVE(data: { serviceName: string }): SaveLoginResponse;
  LOGIN_CAPTURE_SHOW_PROMPT(data: PendingLoginPrompt): void;
  LOGIN_CAPTURE_STAGE(data: StagedLogin): void;
  POPUP_CLEAR_PERSISTED_FORM_VALUES(): void;
  POPUP_GET_PERSISTED_FORM_VALUES(): any | null;
  POPUP_HEARTBEAT(): void;
  POPUP_OPEN(): BoolResponse;
  POPUP_OPEN_CREATE_CREDENTIAL(data: { itemTitle?: string; currentUrl?: string; itemType: ItemType; loginIdentifier?: LoginIdentifier; elementIdentifier?: string; left?: number; top?: number }): BoolResponse;
  POPUP_OPEN_WITH_ITEM(data: { itemId: string; manifestId: string }): BoolResponse;
  POPUP_PERSIST_FORM_VALUES(data: any): void;
  SHARING_ACCEPT_INVITATION(data: AcceptSharedManifestInvitationInput): SharedManifestResult;
  SHARING_GET_OVERVIEW(): GetSharingOverviewOutput;
  SHARING_INVITE(data: InviteToSharedManifestInput): InviteToSharedManifestResult;
  SHARING_LOOKUP_FINGERPRINT(data: LookupAccountFingerprintInput): LookupAccountFingerprintResult;
  SHARING_SHARE_FOLDER(data: { folder: FolderRef; name: string }): ShareFolderResult;
  SHARING_MOVE_TO_PERSONAL_FOLDER(data: { manifestId: string; name: string }): MoveToPersonalResult;
  SHARING_UPDATE_MANIFEST_DETAILS(data: UpdateSharedManifestInput): SharedManifestResult;
  VAULT_CLEAR_DATA(): BoolResponse;
  VAULT_SYNC(data: SyncVaultRequest): SyncVaultResult;
  VAULT_GET_LOCAL_MANIFEST_METADATA(): GetLocalManifestMetadataOutput;
  VAULT_GET_MIGRATION_STATUS(): VaultMigrationKind;
  VAULT_GET_SYNC_STATE(): VaultSyncState;
  VAULT_LOCK(): BoolResponse;
  VAULT_MIGRATE_MANIFEST(): MigrateManifestResult;
  VAULT_RECORD_ITEM_USAGE(data: { itemId: string; manifestId: string; action: ItemUsageAction }): { success: boolean };
  VAULT_START_SYNC(): BoolResponse;
  VAULT_STORED(data: { sourceId?: string }): void;
  VAULT_STORE_ENCRYPTED(data: { transferId: string; index: number; chunk: string; commit?: VaultBlobStoreOptions }): { success: boolean; mutationSequence: number } | null;
  VAULT_SYNC_PHASE(data: { phase: VaultSyncPhase }): void;
  VAULT_TRANSFER_EMAIL_CLAIM(data: EmailClaimTransfer): SharedManifestResult;
  VAULT_UNLOCKED(): void;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export const { sendMessage, onMessage } = defineExtensionMessaging<IExtensionMessageProtocol>();
