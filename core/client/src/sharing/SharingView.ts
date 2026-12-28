import { AppErrorCode, formatErrorWithCode, isErrorCode } from '../api/errors/AppErrorCodes';

import type { UnavailableManifest } from '../sync/VaultSyncEngine';
import type { GroupInfo, GroupMemberInfo, GroupOverviewResponse, ReceivedManifestInvitation, SentManifestInvitation, SharedManifestInfo } from '@aliasvault/models/webapi';

/**
 * What the shared folders screen shows and offers, generic and used by multiple clients.
 */

/**
 * Maximum length of a shared manifest name in UTF-16 code units. Invitations carry the name RSA-OAEP encrypted, which fits at
 * most 190 UTF-8 bytes; one code unit takes at most 3 bytes, so 60 fits in any script.
 */
export const MAX_SHARED_FOLDER_NAME_LENGTH = 60;

/** What every member of a shared folder may do, shown before inviting someone; there are no per-member permissions. */
const MEMBER_FULL_ACCESS = 'They get full access to everything in it, including its email aliases. Only invite people you trust.';

/**
 * The shared folders screen's text strings, in English only on purpose (temporary) as the UI is pending changes
 * so we don't let the translation platform see this yet until its finalized. TODO: move these strings to locale files.
 */
/* eslint-disable jsdoc/require-jsdoc */
export const sharingText = {
  peopleTitle: 'People with access',
  shareFolderHint: 'Invite people to share this folder with them. Everyone you invite can see, change and delete its items, read its emails and move its email aliases to their personal vault.',
  invitationPending: 'Invitation',
  unavailableHint: 'This shared folder could not be opened. Log out and log in again. If that does not help, contact support.',
  unavailableUpdateHint: 'Update AliasVault to open this shared folder.',
  sharedWithYou: (username: string, folder: string): string => `${username} shared “${folder}” with you`,
  sharedWithYouHint: 'Accept to add this folder to your vault.',
  yourFingerprintSettingsHint: "To share a folder, you and the other person need each other's account fingerprint.",
  folderSharingTitle: 'Folder sharing',
  folderSharingDescription: 'Share folders with other people and find your account fingerprint',
  folderSharingIntro: 'Sharing a folder allows you to share items within a folder (including email aliases) with other people.',
  shareFolderStepsTitle: 'Share a folder',
  shareFolderSteps: [
    'Create a folder in your vault, or open an existing one.',
    'Press the people icon at the top of the folder and choose Invite someone.',
    'Enter the account fingerprint of the person you want to invite. They find it on this page in their own app.',
    'Send them your account fingerprint (above), so they can accept your invitation.',
  ],
  joinFolderStepsTitle: 'Join a folder someone shares with you',
  joinFolderSteps: [
    'Send your account fingerprint (above) to the person who wants to share a folder with you.',
    'Their invitation appears in your vault. Open it and enter their account fingerprint to accept.',
  ],
  inviterFingerprintExplanation: (username: string): string => `To accept, ask ${username} for their account fingerprint and enter it below.`,
  invitePeople: 'Invite someone',
  pendingFingerprintTip: 'Send your account fingerprint to the people you invited, so they can accept:',
  nobodyElseInFolder: 'Nobody else has access to this shared folder. Invite someone, or turn off sharing to make it a personal folder again.',
  turnOffSharing: 'Turn off sharing',
  inviteWizardChooseTitle: 'Who do you want to invite?',
  inviteWizardNewPerson: 'Another person',
  removePerson: 'Remove from list',
  removePersonConfirm: (username: string): string => `Remove ${username} from this list? Folders you already share stay shared. To invite this person to another folder, you will need to re-enter their account fingerprint.`,
  inviteWizardFingerprintTitle: 'Enter the account fingerprint of the person you want to invite',
  inviteWizardFingerprintHint: 'Ask the person for their account fingerprint. They can find it in Settings > Folder sharing.',
  inviteWizardConfirmTitle: 'Confirm the invitation',
  inviteWizardConfirmShare: (username: string, folder: string): string => `You are about to share “${folder}” with ${username}. ${MEMBER_FULL_ACCESS}`,
  inviteWizardConfirmFolder: (username: string, folder: string): string => `You are about to invite ${username} to “${folder}”. ${MEMBER_FULL_ACCESS}`,
  acceptFullAccess: 'I understand that everyone in this folder gets full access: they can see, change, move and delete these items, and read new emails for their email aliases.',
  yourFingerprint: 'Account fingerprint',
  accept: 'Accept',
  decline: 'Decline',
  owner: 'Owner',
  member: 'Member',
  you: 'You',
  wizardStep: (step: number, total: number): string => `Step ${step} of ${total}`,
  wizardCreating: 'Creating the shared folder and sending the invitations...',
  sharedFolder: 'Shared folder',
  leftOutOfExport: 'Note: folders that others share with you are not included in your export. Only the owner of a shared folder can export it.',
  invited: 'Invited',
  revoke: 'Remove access',
  withdraw: 'Withdraw',
  invite: 'Invite',
  leaveSharedFolder: 'Leave folder',
  leaveSharedFolderConfirm: (folder: string): string => `Leave “${folder}”? You lose access to everything in it.`,
  invitationSent: (username: string): string => `Invitation sent to ${username}.`,
  revokeAccessConfirm: (username: string, folder: string): string => `Take ${username} out of “${folder}”? They lose access to everything in it.`,
  deleteSharedFolder: 'Delete folder',
  deleteSharedFolderConfirm: (folder: string): string => `Permanently delete “${folder}”? Everyone loses access to everything in it, and its email aliases stop receiving emails. This cannot be undone.`,
  revokeAccessPasswordPrompt: (username: string, folder: string): string => `Enter your master password to confirm taking ${username} out of “${folder}”.`,
  leaveSharedFolderPasswordPrompt: (folder: string): string => `Enter your master password to confirm leaving “${folder}”.`,
  deleteSharedFolderPasswordPrompt: (folder: string): string => `Enter your master password to confirm deleting “${folder}” for everyone.`,
  turnOffSharingPasswordPrompt: (folder: string): string => `Enter your master password to turn off sharing for “${folder}”. Everything in it moves to your personal vault.`,
  sharedFolderDeleted: 'The shared folder has been deleted.',
  aliasOwner: {
    inPersonalVault: 'This email alias belongs to your personal vault, which means other people in this folder cannot access it.',
    inSharedFolder: (folder: string): string => `This email alias belongs to the shared folder “${folder}”.`,
    moveAlongToShared: 'These email aliases will also move to the shared folder:',
    moveAlongToPersonal: 'Other people in the shared folder will lose access to the emails of these items. These email aliases will also move to your personal vault:',
    moreAliases: (count: number): string => `... and ${count} more`,
    moveAlongFailed: 'Nothing was moved, because the email aliases could not move along. Check your connection and try again.',
    moveHere: 'Move alias here',
    moveToSharedFolderConfirm: (email: string, folder: string): string => `From now on, new emails for ${email} go to the shared folder “${folder}”, where everyone with access to it can read them. Emails received before stay where they are.`,
    moveToPersonalVaultConfirm: (email: string): string => `From now on, new emails for ${email} go to your personal vault, where only you can read them. Other people in the shared folder can no longer read any emails of this alias.`,
  },
  errors: {
    createSharedFolderFailed: 'The shared folder could not be created. Please try again.',
    vaultUpgradeRequired: 'Your vault has to finish upgrading before you can share folders.',
    revokeAccessFailed: 'The access could not be changed. Please try again.',
    turnOffSharingFailed: 'Sharing could not be turned off. Please try again.',
    folderInUse: 'Somebody else is in this folder or invited to it. Remove them first.',
    inviteFailed: 'The invitation could not be sent. Please try again.',
    removePersonFailed: 'This person could not be removed from the list. Please try again.',
    userNotReady: 'That account has to finish upgrading AliasVault before a folder can be shared with it.',
    alreadyInvited: 'That person has already been invited.',
    folderLimitReached: 'You have reached the number of folders you can share. Folder sharing is in beta and limited for now.',
    personLimitReached: 'You have reached the number of people you can share folders with. Folder sharing is in beta and limited for now.',
    invitationGone: 'That invitation is no longer available.',
    invitationKeyOutdated: "This invitation is no longer valid because the shared folder's key has changed. Ask for a new invitation.",
    alreadyHasAccess: 'That person already has access to this folder.',
    lastMemberWithAccess: 'Somebody has to be able to open the shared folder. Give someone else access to it first.',
    deleteSharedFolderFailed: 'The shared folder could not be deleted. Please try again.',
    fingerprintNotFound: 'This account fingerprint is invalid. Check it and try again.',
    fingerprintRateLimited: 'Too many lookups. Please try again later.',
    fingerprintIsOwn: 'This is your own account fingerprint. Enter the one of the other person instead.',
    fingerprintMismatch: 'This account fingerprint is not correct. Ask the other person for their correct one.',
    inviterNotVerified: 'First enter the account fingerprint of the person who invited you.',
    memberNotVerified: 'First invite this person with their account fingerprint under Invite someone new.',
    aliasLimitReached: 'Nothing was moved, because the limit for email aliases is reached.',
    accountDeletionBlocked: 'You still share folders with other people, who may depend on them. Before you can delete your account, remove the other people from those folders and withdraw any open invitations, or delete the folders.',
  },
};
/* eslint-enable jsdoc/require-jsdoc */

/**
 * Why a shared folder is unavailable, with the error code to report when an update does not solve it.
 * @param manifest - the shared manifest that could not be opened.
 */
export function unavailableFolderMessage(manifest: Pick<UnavailableManifest, 'updateRequired' | 'errorCode'>): string {
  if (manifest.updateRequired) {
    return sharingText.unavailableUpdateHint;
  }
  return formatErrorWithCode(sharingText.unavailableHint, manifest.errorCode && isErrorCode(manifest.errorCode) ? manifest.errorCode : AppErrorCode.UNKNOWN_ERROR);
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

/**
 * `text` split around the first occurrence of `value`, so a screen can render `value` emphasized; `value` is empty when absent.
 * @param text - the full text.
 * @param value - the part to emphasize, such as a username.
 */
export function splitAround(text: string, value: string): [before: string, value: string, after: string] {
  const index = value ? text.indexOf(value) : -1;
  return index < 0 ? [text, '', ''] : [text.slice(0, index), value, text.slice(index + value.length)];
}

/** The digits in an account fingerprint, and in each of the groups it is shown and typed in. */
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

/** The order roles are listed in: the owner first, then members. */
const ROLE_ORDER: Record<GroupMemberInfo['role'], number> = { owner: 0, member: 1 };

/**
 * Members sorted by role (owner, members), then alphabetically by username within each role.
 * @param members - the members as served by the API.
 */
function sortMembers<T extends Pick<GroupMemberInfo, 'role' | 'username'>>(members: T[]): T[] {
  return [...members].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.username.localeCompare(b.username, undefined, { sensitivity: 'base' }));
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
    canLeave: hasAccess && isSelf && group.role === 'member',
    canRevoke: hasAccess && !isSelf && isGroupOwner(group),
  };
}

/**
 * The label of a member's role.
 * @param member - the member.
 */
export function roleLabel(member: Pick<GroupMemberInfo, 'role'>): string {
  switch (member.role) {
    case 'owner': return sharingText.owner;
    case 'member': return sharingText.member;
  }
}

/**
 * The message that explains a sharing API error code.
 * @param apiErrorCode - the code the server answered with.
 * @returns The message, or null for a code this screen has no words for.
 */
export function sharingErrorMessage(apiErrorCode: string | null | undefined): string | null {
  switch (apiErrorCode) {
    case 'INVITE_RECIPIENT_NOT_READY': return sharingText.errors.userNotReady;
    case 'ACCESS_ALREADY_GRANTED': return sharingText.errors.alreadyHasAccess;
    case 'INVITATION_ALREADY_EXISTS': return sharingText.errors.alreadyInvited;
    case 'SHARED_FOLDER_LIMIT_REACHED': return sharingText.errors.folderLimitReached;
    case 'SHARED_PERSON_LIMIT_REACHED': return sharingText.errors.personLimitReached;
    case 'ALIAS_LIMIT_REACHED': return sharingText.errors.aliasLimitReached;
    case 'INVITATION_NOT_FOUND': return sharingText.errors.invitationGone;
    case 'INVITATION_KEY_OUTDATED': return sharingText.errors.invitationKeyOutdated;
    case 'LAST_MANIFEST_GRANT_HOLDER': return sharingText.errors.lastMemberWithAccess;
    case 'SHARED_MANIFEST_IN_USE': return sharingText.errors.folderInUse;
    case 'ACCOUNT_FINGERPRINT_NOT_FOUND': return sharingText.errors.fingerprintNotFound;
    case 'RATE_LIMIT_EXCEEDED': return sharingText.errors.fingerprintRateLimited;
    case 'MEMBER_NOT_VERIFIED': return sharingText.errors.memberNotVerified;
    case 'INVITER_NOT_VERIFIED': return sharingText.errors.inviterNotVerified;
    case 'ACCOUNT_FINGERPRINT_MISMATCH': return sharingText.errors.fingerprintMismatch;
    case 'ACCOUNT_FINGERPRINT_IS_OWN': return sharingText.errors.fingerprintIsOwn;
    default: return null;
  }
}
