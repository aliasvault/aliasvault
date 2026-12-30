import { capabilityLimit, CapabilityKeys } from '@aliasvault/models/webapi';

import { AppErrorCode, formatErrorWithCode, isErrorCode } from '../api/errors/AppErrorCodes';

import type { Capabilities } from '../api/CapabilityService';
import type { UnavailableManifest } from '../sync/VaultSyncEngine';
import type { TranslationKey } from '@aliasvault/i18n';
import type { GroupInfo, GroupMemberInfo, GroupOverviewResponse, ReceivedManifestInvitation, SentManifestInvitation, SharedManifestInfo } from '@aliasvault/models/webapi';

/**
 * What the shared folders screen shows and offers, generic and used by multiple clients.
 */

/**
 * Maximum length of a shared manifest name in UTF-16 code units. Invitations carry the name RSA-OAEP encrypted, which fits at
 * most 190 UTF-8 bytes; one code unit takes at most 3 bytes, so 60 fits in any script.
 */
export const MAX_SHARED_FOLDER_NAME_LENGTH = 60;

/** The host's translation function. */
export type SharingTranslate = (key: TranslationKey, values?: Record<string, string>) => string;

/** The steps to share a folder, in order. */
export const SHARE_FOLDER_STEPS: readonly TranslationKey[] = [
  'sharing.shareFolderSteps.step1CreateFolder',
  'sharing.shareFolderSteps.step2InviteSomeone',
  'sharing.inviteWizardFingerprintHint',
  'sharing.pendingFingerprintTip',
];

/** The steps to join a folder somebody else shares, in order. */
export const JOIN_FOLDER_STEPS: readonly TranslationKey[] = [
  'sharing.joinFolderSteps.step1SendFingerprint',
  'sharing.joinFolderSteps.step2Accept',
];

/**
 * Why a shared folder is unavailable, with the error code to report when an update does not solve it.
 * @param manifest - the shared manifest that could not be opened.
 * @param t - the host's translation function.
 */
export function unavailableFolderMessage(manifest: Pick<UnavailableManifest, 'updateRequired' | 'errorCode'>, t: SharingTranslate): string {
  if (manifest.updateRequired) {
    return t('sharing.unavailableUpdateHint');
  }
  return formatErrorWithCode(t('sharing.unavailableHint'), manifest.errorCode && isErrorCode(manifest.errorCode) ? manifest.errorCode : AppErrorCode.UNKNOWN_ERROR);
}

/**
 * What the viewer can do about one member of a shared folder.
 */
export type MemberAccess = {
  isSelf: boolean;
  canLeave: boolean;
  canRevoke: boolean;
};

/**
 * Whether this account owns the group, which is what inviting, revoking, renaming and deleting take.
 * @param group - the group as served by the API.
 */
export function isGroupOwner(group: Pick<GroupInfo, 'role'>): boolean {
  return group.role === 'owner';
}

/** The digits in an account fingerprint (called "account verification number" in the apps), and in each of the groups it is shown and typed in. */
const ACCOUNT_FINGERPRINT_DIGITS = 20;
const ACCOUNT_FINGERPRINT_GROUP_DIGITS = 4;

/**
 * The five groups of four digits of an account fingerprint, or of what the user typed so far (later groups empty); other characters are dropped.
 * @param code - the fingerprint with any separators, or what the user typed so far.
 */
export function accountFingerprintGroups(code: string): string[] {
  const digits = code.replace(/\D/g, '');
  return Array.from({ length: ACCOUNT_FINGERPRINT_DIGITS / ACCOUNT_FINGERPRINT_GROUP_DIGITS }, (_, index) => digits.slice(index * ACCOUNT_FINGERPRINT_GROUP_DIGITS, (index + 1) * ACCOUNT_FINGERPRINT_GROUP_DIGITS));
}

/**
 * Whether an account fingerprint is typed in full.
 * @param code - what the user typed so far.
 */
export function isCompleteAccountFingerprint(code: string): boolean {
  return code.replace(/\D/g, '').length === ACCOUNT_FINGERPRINT_DIGITS;
}

/**
 * An account fingerprint as shown: its groups of four digits split by spaces.
 * @param code - the fingerprint with any separators, or what the user typed so far.
 */
export function formatAccountFingerprint(code: string): string {
  return accountFingerprintGroups(code).filter(group => group.length > 0).join(' ');
}

/**
 * The group the next typed digit goes into, or the last group once all are full.
 * @param groups - the groups from `accountFingerprintGroups`.
 */
export function activeAccountFingerprintGroup(groups: string[]): number {
  const next = groups.findIndex(group => group.length < ACCOUNT_FINGERPRINT_GROUP_DIGITS);
  return next === -1 ? groups.length - 1 : next;
}

/**
 * The account fingerprint input's new value after an edit. The input keeps its caret at the end, so a whole fingerprint
 * pasted after earlier digits replaces them instead of being cut off.
 * @param previous - the value before the edit.
 * @param typed - the input's text after the edit.
 */
export function enterAccountFingerprint(previous: string, typed: string): string {
  const previousDigits = previous.replace(/\D/g, '');
  const digits = typed.replace(/\D/g, '');
  return formatAccountFingerprint(digits.length - previousDigits.length >= ACCOUNT_FINGERPRINT_DIGITS ? digits.slice(previousDigits.length) : digits);
}

/**
 * One shared folder: a shared manifest with the group of people it is shared with.
 */
export type SharedFolder = { group: GroupInfo; manifest: SharedManifestInfo };

/**
 * What the sharing screen shows of an overview: the viewer's user id, the shared folders (each with its own group,
 * members sorted), the invitations waiting for an answer, and the people verified before.
 * @param overview - the overview as served by the API.
 */
export function sharingView(overview: GroupOverviewResponse | null): { myUserId: string; folders: SharedFolder[]; invitations: ReceivedManifestInvitation[]; verifiedPeople: GroupMemberInfo[] } {
  const folders = (overview?.groups ?? []).flatMap(group => {
    const sorted = { ...group, members: sortMembers(group.members) };
    return group.manifests.map(manifest => ({ group: sorted, manifest }));
  });
  return {
    myUserId: overview?.userId ?? '',
    folders,
    invitations: overview?.receivedInvitations ?? [],
    verifiedPeople: [...(overview?.verifiedPeople ?? [])].sort((a, b) => a.username.localeCompare(b.username, undefined, { sensitivity: 'base' })),
  };
}

/**
 * Members sorted with the owner first, then alphabetically by username.
 * @param members - the members as served by the API.
 */
function sortMembers<T extends Pick<GroupMemberInfo, 'role' | 'username'>>(members: T[]): T[] {
  return [...members].sort((a, b) => Number(isGroupOwner(b)) - Number(isGroupOwner(a)) || a.username.localeCompare(b.username, undefined, { sensitivity: 'base' }));
}

/**
 * Whether this account certified the inviter's key before, so the invitation asks for no account fingerprint.
 * @param invitation - the invitation as served by the API.
 */
export function isInviterVerified(invitation: Pick<ReceivedManifestInvitation, 'inviterCertification'>): boolean {
  return invitation.inviterCertification !== null;
}

/**
 * Whether the viewer holds a grant on the manifest. Inviting encrypts the manifest's key for somebody else, which
 * an owner without a grant of their own cannot do.
 * @param manifest - the shared manifest.
 * @param ownUserId - the viewer's user id.
 */
export function holdsManifestKey(manifest: Pick<SharedManifestInfo, 'memberUserIds'>, ownUserId: string): boolean {
  return manifest.memberUserIds.includes(ownUserId);
}

/**
 * The people verified before who are not in the folder and have no open invitation to it, so they can be invited.
 * @param folder - the shared folder.
 * @param verifiedPeople - the people verified before.
 */
export function invitablePeople(folder: SharedFolder, verifiedPeople: GroupMemberInfo[]): GroupMemberInfo[] {
  return verifiedPeople.filter(person => !folder.group.members.some(member => member.userId === person.userId) && !folder.manifest.pendingInvitations.some(invitation => invitation.inviteeUserId === person.userId));
}

/**
 * Whether anybody besides the viewer is in a shared folder or invited to it. Its owner can turn sharing off when nobody is.
 * @param folder - the shared folder.
 * @param ownUserId - the viewer's user id.
 */
export function hasOtherPeople(folder: SharedFolder, ownUserId: string): boolean {
  return folder.group.members.some(member => member.userId !== ownUserId) || folder.manifest.pendingInvitations.length > 0;
}

/**
 * The open invitations to a shared folder for people outside its group, who join it when they accept.
 * @param folder - the shared folder.
 */
export function pendingInvitees(folder: SharedFolder): SentManifestInvitation[] {
  return folder.manifest.pendingInvitations.filter(invitation => !folder.group.members.some(member => member.userId === invitation.inviteeUserId));
}

/**
 * How many people are in a shared folder or invited to it, this account included.
 * @param folder - the shared folder.
 */
export function peopleCount(folder: SharedFolder): number {
  return folder.group.members.length + pendingInvitees(folder).length;
}

/**
 * How many shared folders this account owns, which are the ones that count towards its limit.
 * @param folders - all shared folders this account is in.
 */
function ownedFolderCount(folders: SharedFolder[]): number {
  return folders.filter(({ group }) => isGroupOwner(group)).length;
}

/**
 * How much of the limit that inviting somebody counts towards is in use, empty when that limit is not known.
 * @param folder - the shared folder, limited in people, or null for a personal one, limited by the number of shared folders.
 * @param folders - all shared folders this account is in.
 * @param capabilities - the capabilities of this account.
 * @param t - the host's translation function.
 */
export function sharingUsageLine(folder: SharedFolder | null, folders: SharedFolder[], capabilities: Capabilities, t: SharingTranslate): string {
  const limit = capabilityLimit(capabilities, folder ? CapabilityKeys.FolderSharingMaxPeople : CapabilityKeys.FolderSharingMaxFolders);
  if (limit === null) {
    return '';
  }
  const usage = folder ? `${t('sharing.peopleTitle')} ${peopleCount(folder)}/${limit}` : `${t('sharing.sharedFolders')} ${ownedFolderCount(folders)}/${limit}`;
  return t('sharing.limitInUse', { usage });
}

/**
 * The message for the limit that keeps this account from inviting anybody (else) to a folder, or null when it can.
 * @param folder - the shared folder, or null for a personal one, which is shared on its first invitation.
 * @param folders - all shared folders this account is in.
 * @param capabilities - the capabilities of this account.
 * @param t - the host's translation function.
 */
export function inviteLimitMessage(folder: SharedFolder | null, folders: SharedFolder[], capabilities: Capabilities, t: SharingTranslate): string | null {
  const maxFolders = capabilityLimit(capabilities, CapabilityKeys.FolderSharingMaxFolders);
  const maxPeople = capabilityLimit(capabilities, CapabilityKeys.FolderSharingMaxPeople);

  if (!folder && maxFolders !== null && ownedFolderCount(folders) >= maxFolders) {
    return sharingErrorMessage('SHARED_FOLDER_LIMIT_REACHED', t);
  }
  if (maxPeople !== null && (folder ? peopleCount(folder) : 1) >= maxPeople) {
    return sharingErrorMessage('SHARED_PERSON_LIMIT_REACHED', t);
  }
  return null;
}

/**
 * The heading above the people of a shared folder with their number, and for its owner how many are allowed.
 * @param folder - the shared folder.
 * @param capabilities - the capabilities of this account.
 * @param t - the host's translation function.
 */
export function peopleHeading(folder: SharedFolder, capabilities: Capabilities, t: SharingTranslate): string {
  const maxPeople = capabilityLimit(capabilities, CapabilityKeys.FolderSharingMaxPeople);
  const maximum = isGroupOwner(folder.group) && maxPeople !== null ? `/${maxPeople}` : '';
  return `${t('sharing.peopleTitle')} (${peopleCount(folder)}${maximum})`;
}

/**
 * The label of a folder's share action, with the number of people once it is shared.
 * @param folder - the shared folder, or null for a personal one.
 * @param t - the host's translation function.
 */
export function folderShareLabel(folder: SharedFolder | null, t: SharingTranslate): string {
  return folder ? `${t('common.share')} (${peopleCount(folder)})` : t('common.share');
}

/**
 * What the viewer can do about one member: a member leaves, the owner takes another member's access away.
 * @param group - the group the manifest belongs to.
 * @param manifest - the shared manifest.
 * @param member - the member being described.
 * @param ownUserId - the viewer's user id.
 */
export function describeMemberAccess(group: Pick<GroupInfo, 'role'>, manifest: Pick<SharedManifestInfo, 'memberUserIds'>, member: Pick<GroupMemberInfo, 'userId'>, ownUserId: string): MemberAccess {
  const isSelf = member.userId === ownUserId;
  const hasAccess = manifest.memberUserIds.includes(member.userId);

  return {
    isSelf,
    canLeave: hasAccess && isSelf && !isGroupOwner(group),
    canRevoke: hasAccess && !isSelf && isGroupOwner(group),
  };
}

/**
 * The label of a member's role.
 * @param member - the member.
 * @param t - the host's translation function.
 */
export function roleLabel(member: Pick<GroupMemberInfo, 'role'>, t: SharingTranslate): string {
  return isGroupOwner(member) ? t('common.owner') : t('common.member');
}

/**
 * The label of somebody invited who has not accepted yet: the role they get, and that they are invited. Currently everybody is invited as a member.
 * @param t - the host's translation function.
 */
export function inviteeLabel(t: SharingTranslate): string {
  return `${roleLabel({ role: 'member' }, t)} · ${t('common.invited')}`;
}

/** The message for each sharing API error code. */
const SHARING_ERROR_KEYS: Partial<Record<string, TranslationKey>> = {
  ACCESS_ALREADY_GRANTED: 'sharing.errors.alreadyHasAccess',
  INVITATION_ALREADY_EXISTS: 'sharing.errors.alreadyHasAccess',
  ALIAS_LIMIT_REACHED: 'apiErrors.ALIAS_LIMIT_REACHED',
  SHARED_FOLDER_ALIAS_LIMIT_REACHED: 'apiErrors.SHARED_FOLDER_ALIAS_LIMIT_REACHED',
  ACCOUNT_FINGERPRINT_NOT_FOUND: 'sharing.errors.fingerprintIncorrect',
  RATE_LIMIT_EXCEEDED: 'common.errors.tooManyAttempts',
  ACCOUNT_FINGERPRINT_MISMATCH: 'sharing.errors.fingerprintIncorrect',
  ACCOUNT_FINGERPRINT_IS_OWN: 'sharing.errors.fingerprintIsOwn',
  ACCOUNT_LOCKED: 'apiErrors.ACCOUNT_LOCKED',
  SHARED_FOLDER_LIMIT_REACHED: 'sharing.errors.folderLimitReached',
  SHARED_PERSON_LIMIT_REACHED: 'sharing.errors.peopleLimitReached',
};

/**
 * The message that explains a sharing API error code.
 * @param apiErrorCode - the code the server answered with.
 * @param t - the host's translation function.
 * @returns The message, or null for a code this screen has no words for.
 */
export function sharingErrorMessage(apiErrorCode: string | null | undefined, t: SharingTranslate): string | null {
  if (!apiErrorCode) {
    return null;
  }
  const key = SHARING_ERROR_KEYS[apiErrorCode];
  return key ? t(key) : null;
}
