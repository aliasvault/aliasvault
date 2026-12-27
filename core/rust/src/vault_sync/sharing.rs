//! The sharing operations that take vault keys or sign something: creating and updating a shared manifest, inviting to
//! one, accepting an invitation, loading the verified sharing overview, moving an email alias to another manifest and approving a
//! Login with Mobile request.

use std::collections::{BTreeMap, HashMap};

use secrecy::{ExposeSecret, SecretString};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::errors::{SyncError, SyncResult};
use super::state::{self, Ctx};
use super::frame::{FrameBody, FramePart};
use super::types::{Db, FailureFields, ManifestWrite, SharedManifestDto, ALGORITHM_RSA_OAEP_SHA256, MANIFEST_PERMISSION_ADMINISTER, MANIFEST_PERMISSION_EXPORT};
use super::{db, engine, http, keys, migration, pull, push};
use crate::crypto;
use crate::vault_codec;
use crate::vault_model::{id_key, ids_equal};

/// The role of the member who owns a group.
const ROLE_OWNER: &str = "owner";

/// The API error code for a recipient whose account has no keypair yet.
const INVITE_RECIPIENT_NOT_READY: &str = "INVITE_RECIPIENT_NOT_READY";

/// The API error code for a member whose signing key this account has not certified.
const MEMBER_NOT_VERIFIED: &str = "MEMBER_NOT_VERIFIED";

/// The API error code for an inviter whose signing key this account has not certified.
const INVITER_NOT_VERIFIED: &str = "INVITER_NOT_VERIFIED";

/// The refusal code for an account fingerprint that is not the fingerprint of the key the server served.
const ACCOUNT_FINGERPRINT_MISMATCH: &str = "ACCOUNT_FINGERPRINT_MISMATCH";

/// The refusal code for an account fingerprint that is this account's own.
const ACCOUNT_FINGERPRINT_IS_OWN: &str = "ACCOUNT_FINGERPRINT_IS_OWN";

/// The longest name an invitation can carry, the RSA-2048 OAEP-SHA256 plaintext limit.
const MAX_SHARED_MANIFEST_NAME_BYTES: usize = 190;

/// `GET v2/groups`.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GroupOverview {
    /// The caller's own user id.
    #[serde(default)]
    user_id: String,
    #[serde(default)]
    groups: Vec<GroupInfo>,
    #[serde(default)]
    received_invitations: Vec<ReceivedManifestInvitation>,
    /// The people whose current signing key the caller certified.
    #[serde(default)]
    verified_people: Vec<GroupMemberInfo>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReceivedManifestInvitation {
    id: String,
    manifest_id: String,
    inviter_user_id: String,
    #[serde(default)]
    inviter_username: String,
    #[serde(default)]
    key_version: i64,
    #[serde(default)]
    encrypted_vek: Option<String>,
    #[serde(default)]
    encrypted_name: Option<String>,
    #[serde(default)]
    encrypted_name_signature: Option<String>,
    #[serde(default)]
    grant_signature: Option<String>,
    /// The inviter's signing key as the server serves it; trusted only through `inviter_certification`.
    #[serde(default)]
    signer_public_key: Option<String>,
    #[serde(default)]
    recipient_account_public_key: Option<String>,
    #[serde(default)]
    algorithm: String,
    /// This account's certification of `signer_public_key`, if it made one.
    #[serde(default)]
    inviter_certification: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AccountFingerprintLookupRequest<'a> {
    code: &'a str,
}

/// `POST v2/groups/lookup`.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AccountFingerprintLookupResponse {
    user_id: String,
    #[serde(default)]
    username: String,
    signing_public_key: String,
    #[serde(default)]
    account_public_key_id: Option<String>,
    #[serde(default)]
    account_public_key: Option<String>,
    #[serde(default)]
    account_public_key_signature: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct CertifyKeyRequest<'a> {
    subject_user_id: &'a str,
    subject_username: &'a str,
    subject_signing_public_key: &'a str,
    signature: &'a str,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct EmailClaimTransferRequest<'a> {
    address: &'a str,
    source_manifest_id: &'a str,
    target_manifest_id: &'a str,
    claim_version: i64,
    signature: &'a str,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct MobileLoginSubmitRequest<'a> {
    request_id: &'a str,
    encrypted_account_key: &'a str,
    algorithm: &'a str,
    signature: &'a str,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AcceptInvitationRequest<'a> {
    #[serde(skip_serializing_if = "Option::is_none")]
    grant_signature: Option<&'a str>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GroupInfo {
    group_id: String,
    role: String,
    #[serde(default)]
    manifests: Vec<GroupManifestInfo>,
    #[serde(default)]
    members: Vec<GroupMemberInfo>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GroupManifestInfo {
    manifest_id: String,
    #[serde(default)]
    key_version: i64,
}

/// A group member or verified person, and the recipient a shared manifest's key is encrypted for.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GroupMemberInfo {
    user_id: String,
    #[serde(default)]
    username: String,
    #[serde(default)]
    account_public_key_id: Option<String>,
    #[serde(default)]
    account_public_key: Option<String>,
    #[serde(default)]
    account_public_key_signature: Option<String>,
    #[serde(default)]
    signing_public_key: Option<String>,
    /// This account's certification of `signing_public_key`, if it made one.
    #[serde(default)]
    key_certification: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct CreateSharedManifestRequest<'a> {
    /// The new manifest with its first content.
    manifest: ManifestWrite,
    self_encrypted_vek: &'a str,
    self_account_public_key: &'a str,
    algorithm: &'a str,
    self_grant_signature: &'a str,
    encrypted_name: Option<&'a str>,
}

impl FrameBody for CreateSharedManifestRequest<'_> {
    fn parts(&mut self) -> Vec<&mut FramePart> {
        vec![&mut self.manifest.ciphertext]
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateSharedManifestRequest<'a> {
    #[serde(skip_serializing_if = "Option::is_none")]
    encrypted_name: Option<&'a str>,
}

/// `POST v2/groups/manifests`.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateSharedManifestResponse {
    #[serde(default)]
    group_id: String,
    manifest_id: String,
    revision_number: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ManifestGrant {
    recipient_user_id: String,
    recipient_account_public_key_id: String,
    encrypted_vek: String,
    encrypted_name: Option<String>,
    encrypted_name_signature: Option<String>,
    signature: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct GrantManifestAccessRequest<'a> {
    user_id: &'a str,
    grant: ManifestGrant,
    algorithm: &'a str,
}

/// How a sharing operation ends when it does not succeed.
enum Refusal {
    /// The server (or the engine, seeing the same thing first) refused with an API error code.
    Api(String),
    /// The vault or the account's key hierarchy has to finish upgrading first.
    VaultUpgradeRequired,
}

/// The input of an operation that takes none.
#[derive(Deserialize)]
struct NoInput {}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateSharedManifestInput {
    name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateSharedManifestInput {
    group_id: String,
    manifest_id: String,
    #[serde(default)]
    name: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InviteToSharedManifestInput {
    group_id: String,
    manifest_id: String,
    /// The recipient's username as the app showed it.
    username: String,
    /// The recipient, when they were certified before.
    #[serde(default)]
    user_id: Option<String>,
    /// The recipient's account fingerprint as the user typed it, when they are certified now.
    #[serde(default)]
    account_fingerprint: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LookupAccountFingerprintInput {
    /// The group of the shared folder the account would be invited to, if it is shared already.
    #[serde(default)]
    group_id: Option<String>,
    account_fingerprint: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AcceptSharedManifestInvitationInput {
    invitation_id: String,
    /// The inviter's username as the app showed it.
    username: String,
    /// The inviter's account fingerprint as the user typed it, when they are not certified yet.
    #[serde(default)]
    account_fingerprint: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TransferEmailClaimInput {
    address: String,
    source_manifest_id: String,
    #[serde(rename = "manifestId")]
    target_manifest_id: String,
    /// The claim version the server reported for the alias, which the transfer signs.
    claim_version: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ApproveMobileLoginInput {
    request_id: String,
    /// The Account Key encrypted for the requesting client.
    encrypted_account_key: String,
    algorithm: String,
}

/// The output of an operation that reports nothing but success.
#[derive(Serialize)]
struct NoOutput {}

/// The shared manifest an operation created, renamed, joined or moved an alias to.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ManifestOutput {
    manifest_id: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InviteToSharedManifestOutput {
    manifest_id: String,
    /// The account that was invited.
    username: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LookupAccountFingerprintOutput {
    /// The account the fingerprint belongs to.
    username: String,
    /// Whether that account is already in the group.
    already_member: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SharingOverviewOutput {
    /// `GET v2/groups` with only the key certifications this account signed.
    overview: Value,
    /// The folder name of each received invitation that carries one signed by its inviter, by invitation id.
    invitation_names: BTreeMap<String, String>,
}

/// What the apps may know about a manifest; its keys are left out on purpose.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CachedManifestMetadata {
    is_personal: bool,
    /// See `MANIFEST_PERMISSION_*`.
    permissions: Vec<String>,
}

#[derive(Serialize)]
struct CachedManifestMetadataOutput {
    /// By manifest id.
    manifests: BTreeMap<String, CachedManifestMetadata>,
}

/// The result of a sharing operation as the host reads it: the operation's own output on success, else why it did not succeed.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SharingOperationResult<T: Serialize> {
    success: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    output: Option<T>,
    /// The vault (or the account's key hierarchy) has to finish upgrading before it can be shared.
    vault_upgrade_required: bool,
    /// A refusal carries only `api_error_code`.
    #[serde(flatten)]
    failure: FailureFields,
}

/// What a sharing operation came to before its result is built.
type Outcome<T> = SyncResult<Result<T, Refusal>>;

/// Declare the entry point of a sharing operation: read its input from the request, run it and build the host's result.
macro_rules! sharing_operation {
    ($(#[$doc:meta])* $entry:ident, $what:literal, $run:ident) => {
        $(#[$doc])*
        pub(crate) async fn $entry(ctx: &mut Ctx) -> Value {
            let outcome = match read_input(ctx) {
                Ok(input) => $run(ctx, input).await,
                Err(error) => Err(error),
            };
            finish(ctx, $what, outcome).await
        }
    };
}

sharing_operation!(
    /// Create a group's shared manifest.
    create_shared_manifest_operation, "create shared manifest", create_shared_manifest
);
sharing_operation!(
    /// Invite somebody to a shared manifest.
    invite_to_shared_manifest_operation, "invite to shared manifest", invite_to_shared_manifest
);
sharing_operation!(
    /// Change the details of a shared manifest this account owns.
    update_shared_manifest_operation, "update shared manifest", update_shared_manifest
);
sharing_operation!(
    /// Find the account behind an account fingerprint, before inviting it.
    lookup_account_fingerprint_operation, "look up account fingerprint", lookup_account_fingerprint
);
sharing_operation!(
    /// Fetch the sharing overview and validate every key certification the server returned; an invalid one is cleared locally, so that account is not shown as verified.
    sharing_overview_operation, "load the sharing overview", sharing_overview
);
sharing_operation!(
    /// Read what this device knows about each manifest of the account, without a server call.
    cached_manifest_metadata_operation, "read the manifest metadata", cached_manifest_metadata
);
sharing_operation!(
    /// Accept an invitation to a shared manifest.
    accept_shared_manifest_invitation_operation, "accept shared manifest invitation", accept_shared_manifest_invitation
);
sharing_operation!(
    /// Move an email alias to another manifest this account can open.
    transfer_email_claim_operation, "move email alias", transfer_email_claim
);
sharing_operation!(
    /// Approve a Login with Mobile request.
    approve_mobile_login_operation, "approve mobile login", approve_mobile_login
);

/// The operation's input, read from the request's `sharing` object.
fn read_input<T: DeserializeOwned>(ctx: &Ctx) -> SyncResult<T> {
    let sharing = ctx.request.sharing.clone().unwrap_or_else(|| Value::Object(Default::default()));
    serde_json::from_value(sharing).map_err(|error| SyncError::Other(format!("The input of the sharing operation is not valid: {}", error)))
}

/// Turn an operation's outcome into the result the host acts on.
async fn finish<T: Serialize>(ctx: &Ctx, what: &str, outcome: Outcome<T>) -> Value {
    let (output, vault_upgrade_required, failure) = match outcome {
        Ok(Ok(output)) => (Some(output), false, FailureFields::default()),
        Ok(Err(Refusal::Api(code))) => (None, false, refused(code)),
        Ok(Err(Refusal::VaultUpgradeRequired)) => (None, true, FailureFields::default()),
        Err(error) => {
            ctx.warn(format!("[Sharing] Could not {}: {}", what, error)).await;
            (None, false, error.api_error_code().map(refused).unwrap_or_else(|| FailureFields::from(&error)))
        }
    };
    serde_json::to_value(SharingOperationResult { success: output.is_some(), output, vault_upgrade_required, failure }).unwrap_or(Value::Null)
}

/// A failure that carries only an API error code.
fn refused(code: String) -> FailureFields {
    FailureFields { api_error_code: Some(code), ..Default::default() }
}

/// `GET v2/groups`: the caller's groups, open invitations and own user id.
async fn fetch_overview(ctx: &Ctx) -> SyncResult<GroupOverview> {
    let overview: GroupOverview = http::get(&ctx.host, "groups", false).await?;
    if overview.user_id.is_empty() {
        return Err(SyncError::Other("The server did not name this account's user id".to_string()));
    }
    Ok(overview)
}

/// The group with the given id, when this account owns it.
fn owned_group(overview: &GroupOverview, group_id: &str) -> SyncResult<GroupInfo> {
    overview
        .groups
        .iter()
        .find(|group| ids_equal(&group.group_id, group_id))
        .filter(|group| group.role == ROLE_OWNER)
        .cloned()
        .ok_or_else(|| SyncError::Other(format!("Group {} is not one this account owns", group_id)))
}

/// Refuse a name too long for an invitation to carry.
fn check_name_length(name: &str) -> SyncResult<()> {
    if name.len() > MAX_SHARED_MANIFEST_NAME_BYTES {
        return Err(SyncError::Other(format!("A shared manifest name may be at most {} bytes", MAX_SHARED_MANIFEST_NAME_BYTES)));
    }
    Ok(())
}

/*
 * Trust between two accounts rests on key certifications: after checking another account's signing key against the
 * account fingerprint that person gave them outside AliasVault, a user signs that the served key belongs to that
 * account under the username it carried then. A certification is only ever checked under the certifier's own signing
 * key, derived from their private key, so the server can hide one but not forge one. An owner certifies a member before
 * inviting them anywhere; a member certifies the owner before accepting anything from them. A grant opens only once
 * signed by its holder.
 *
 * The username is the only thing the user sees of the other account, so it is part of what is signed, and every
 * operation takes the username the app showed and refuses when the server names the account differently. An account
 * that changes its username is therefore no longer certified and has to be verified again by its account fingerprint.
 */

/// The account a key certification is about, as the server serves it.
#[derive(Clone, Copy)]
struct Subject<'a> {
    user_id: &'a str,
    username: &'a str,
    signing_public_key: &'a str,
}

/// Refuse to go on when the server names an account differently than the app showed it to the user.
fn check_shown_username(shown: &str, served: &str, user_id: &str) -> SyncResult<()> {
    if shown != served {
        return Err(SyncError::Other(format!("The server names account {} differently than the app showed it", user_id)));
    }
    Ok(())
}

/// This account as a signer: its user id and its signing keypair.
struct OwnIdentity {
    user_id: String,
    signing_key: SecretString,
    signing_public_key: String,
}

impl OwnIdentity {
    /// `None` until the account's key hierarchy has reached this device.
    async fn open(ctx: &mut Ctx, user_id: &str) -> SyncResult<Option<Self>> {
        let Some(signing_key) = keys::signing_private_key(ctx).await? else { return Ok(None) };
        let signing_public_key = crypto::signing::signing_public_key_of(signing_key.expose_secret())?;
        Ok(Some(OwnIdentity { user_id: user_id.to_string(), signing_key, signing_public_key }))
    }

    fn sign(&self, message: &[u8]) -> SyncResult<String> {
        Ok(crypto::signing::sign(self.signing_key.expose_secret(), message)?)
    }

    /// Whether `code` is this account's own account fingerprint.
    fn is_own_fingerprint(&self, code: &str) -> bool {
        crypto::signing::fingerprint_matches(&self.signing_public_key, code)
    }

    /// The message of this account's certification of `subject`.
    fn certification_message(&self, subject: Subject) -> Vec<u8> {
        crypto::signing::key_certification_message(&self.user_id, subject.user_id, subject.username, subject.signing_public_key)
    }

    /// Whether `certification` is this account's own signed statement that `subject`'s key belongs to it under its username.
    fn certified(&self, subject: Subject, certification: Option<&str>) -> bool {
        certification.is_some_and(|certification| crypto::signing::verify(&self.signing_public_key, &self.certification_message(subject), certification))
    }

    /// Make sure this account certified `subject`, before or now from `account_fingerprint`; refuse with `not_verified` otherwise.
    async fn ensure_certified(&self, ctx: &Ctx, subject: Subject<'_>, certification: Option<&str>, account_fingerprint: Option<&str>, not_verified: &str) -> SyncResult<Result<(), Refusal>> {
        if self.certified(subject, certification) {
            return Ok(Ok(()));
        }
        match account_fingerprint.map(str::trim).filter(|code| !code.is_empty()) {
            Some(code) => self.certify_with_fingerprint(ctx, subject, code).await,
            None => Ok(Err(Refusal::Api(not_verified.to_string()))),
        }
    }

    /// Check `subject`'s key against the typed account fingerprint and store this account's certification of it.
    async fn certify_with_fingerprint(&self, ctx: &Ctx, subject: Subject<'_>, code: &str) -> SyncResult<Result<(), Refusal>> {
        if self.is_own_fingerprint(code) {
            return Ok(Err(Refusal::Api(ACCOUNT_FINGERPRINT_IS_OWN.to_string())));
        }
        if !crypto::signing::fingerprint_matches(subject.signing_public_key, code) {
            return Ok(Err(Refusal::Api(ACCOUNT_FINGERPRINT_MISMATCH.to_string())));
        }
        let signature = self.sign(&self.certification_message(subject))?;
        http::post_no_content(&ctx.host, "groups/certifications", &CertifyKeyRequest { subject_user_id: subject.user_id, subject_username: subject.username, subject_signing_public_key: subject.signing_public_key, signature: &signature }).await?;
        ctx.log(format!("[Sharing] Certified the signing key of {} with their account fingerprint.", subject.user_id)).await;
        Ok(Ok(()))
    }
}

/// The key version a new shared manifest starts at.
const NEW_MANIFEST_KEY_VERSION: i64 = 0;

async fn create_shared_manifest(ctx: &mut Ctx, input: CreateSharedManifestInput) -> Outcome<ManifestOutput> {
    let key = ctx.encryption_key()?;
    let name = Some(input.name.trim()).filter(|name| !name.is_empty()).ok_or_else(|| SyncError::Other("A shared manifest needs a name".to_string()))?.to_string();
    check_name_length(&name)?;

    let overview = fetch_overview(ctx).await?;

    let Some(self_public_key) = keys::own_account_public_key(ctx).await? else { return Ok(Err(Refusal::VaultUpgradeRequired)) };
    let Some(me) = OwnIdentity::open(ctx, &overview.user_id).await? else { return Ok(Err(Refusal::VaultUpgradeRequired)) };
    if state::get::<String>(&ctx.host, state::VAULT_PERSONAL_MANIFEST_ID).await?.is_none() {
        return Ok(Err(Refusal::VaultUpgradeRequired));
    }
    if !ctx.has_local_vault().await? || migration::vault_requires_manifest_migration(ctx).await? {
        return Ok(Err(Refusal::VaultUpgradeRequired));
    }

    // Create the manifest's keys. The delivery keypair is the one incoming mail to the manifest's aliases is encrypted with.
    let manifest_id = db::new_id();
    let manifest_vek = crypto::aes_gcm::generate_key();
    let blob_ref_key = vault_codec::generate_blob_ref_key();
    let delivery_pair = crypto::generate_rsa_key_pair()?;
    let delivery_key = db::DeliveryKeyRow::new(&manifest_id, &delivery_pair.public_key, &delivery_pair.private_key);

    // Grant this account access; other members are invited separately.
    let self_encrypted_vek = keys::encrypt_manifest_vek(&manifest_vek, &manifest_id, &self_public_key)?;
    let self_grant_signature = me.sign(&crypto::signing::grant_message(&manifest_id, NEW_MANIFEST_KEY_VERSION, &me.user_id, &self_public_key, ALGORITHM_RSA_OAEP_SHA256, &self_encrypted_vek))?;

    // Create it on the server, together with its first content.
    let encrypted_name = pull::encrypt_manifest_name(&name, &manifest_id, &manifest_vek)?;
    let manifest = encrypt_first_content(ctx, &me, &manifest_id, &manifest_vek, &blob_ref_key, &delivery_key).await?;
    let mut request = CreateSharedManifestRequest { manifest, self_encrypted_vek: &self_encrypted_vek, self_account_public_key: &self_public_key, algorithm: ALGORITHM_RSA_OAEP_SHA256, self_grant_signature: &self_grant_signature, encrypted_name: Some(&encrypted_name) };
    let response: CreateSharedManifestResponse = http::post_frame(&ctx.host, "groups/manifests", &mut request).await?;
    if !ids_equal(&response.manifest_id, &manifest_id) {
        return Err(SyncError::Other(format!("The server created shared manifest {} instead of the requested {}, whose key and name are bound to the requested id", response.manifest_id, manifest_id)));
    }

    // Remember its key and revision on this device.
    let mut records = keys::shared_manifest_records(ctx).await?;
    records.insert(
        manifest_id.clone(),
        SharedManifestDto {
            manifest_id: manifest_id.clone(),
            encrypted_vek: self_encrypted_vek,
            account_public_key: self_public_key,
            algorithm: ALGORITHM_RSA_OAEP_SHA256.to_string(),
            blob_ref_key,
            encrypted_name: Some(encrypted_name),
            permissions: vec![MANIFEST_PERMISSION_ADMINISTER.to_string(), MANIFEST_PERMISSION_EXPORT.to_string()],
            key_version: NEW_MANIFEST_KEY_VERSION,
            unavailable: None,
            pending: false,
        },
    );
    keys::set_shared_manifest_records(ctx, &records, key.expose_secret()).await?;
    let mut revisions: HashMap<String, i64> = state::get(&ctx.host, state::SERVER_MANIFEST_REVISIONS).await?.unwrap_or_default();
    revisions.insert(manifest_id.clone(), response.revision_number);
    state::set(&ctx.host, state::SERVER_MANIFEST_REVISIONS, &revisions).await?;

    // Add the same content to the local vault, which leaves nothing to push.
    db::set_manifest_name(&ctx.host, &manifest_id, Some(&name)).await?;
    db::set_active_key_for_manifest(&ctx.host, &delivery_key).await?;
    ctx.persist_local_vault(false).await?;

    ctx.log(format!("[Sharing] Created shared manifest {} with group {}.", manifest_id, response.group_id)).await;
    Ok(Ok(ManifestOutput { manifest_id }))
}

/// The first content of a new shared manifest, encrypted for upload: no items yet, only its delivery key.
async fn encrypt_first_content(ctx: &Ctx, me: &OwnIdentity, manifest_id: &str, manifest_vek: &str, blob_ref_key: &str, delivery_key: &db::DeliveryKeyRow) -> SyncResult<ManifestWrite> {
    let content = pull::new_manifest_content(manifest_id, blob_ref_key.to_string(), vec![delivery_key.record()])?;
    let encrypted = push::encrypt_payload(ctx, &format!("New shared manifest {}", manifest_id), &serde_json::to_string(&content)?, manifest_vek, &crypto::aad::manifest(manifest_id)).await?;
    Ok(ManifestWrite {
        manifest_id: manifest_id.to_string(),
        ciphertext: encrypted.ciphertext.into(),
        manifest_ciphertext_hash: encrypted.hash,
        current_revision: 0,
        credentials_count: 0,
        blob_references: Vec::new(),
        delivery_public_key: Some(delivery_key.public_key.clone()),
        delivery_public_key_algorithm: Some(ALGORITHM_RSA_OAEP_SHA256.to_string()),
        delivery_public_key_signature: Some(me.sign(&crypto::signing::delivery_key_message(manifest_id, &delivery_key.public_key, 0))?),
    })
}

/// Rename a shared manifest.
async fn update_shared_manifest(ctx: &mut Ctx, input: UpdateSharedManifestInput) -> Outcome<ManifestOutput> {
    let key = ctx.encryption_key()?;
    let manifest_id = input.manifest_id;
    let name = input.name.as_deref().map(str::trim).filter(|name| !name.is_empty()).ok_or_else(|| SyncError::Other("The update changes nothing".to_string()))?.to_string();
    check_name_length(&name)?;

    let record = held_record(ctx, &manifest_id).await?.ok_or_else(|| SyncError::Other("This account holds no key for the shared manifest".to_string()))?;
    let manifest_vek = keys::open_shared_manifest_vek(ctx, &record).await?.ok_or_else(|| SyncError::Other("The key of the shared manifest did not open".to_string()))?;

    // The server decides who may change a shared manifest; it only ever sees the name encrypted.
    let encrypted_name = pull::encrypt_manifest_name(&name, &record.manifest_id, manifest_vek.expose_secret())?;
    http::post_no_content(&ctx.host, &format!("groups/{}/manifests/{}", input.group_id, record.manifest_id), &UpdateSharedManifestRequest { encrypted_name: Some(&encrypted_name) }).await?;

    let mut records = keys::shared_manifest_records(ctx).await?;
    if let Some(held) = records.get_mut(&record.manifest_id) {
        held.encrypted_name = Some(encrypted_name);
    }
    keys::set_shared_manifest_records(ctx, &records, key.expose_secret()).await?;

    // Show the new name right away; every other member fetches it on their next sync.
    if ctx.has_local_vault().await? {
        db::apply_manifest_names(&ctx.host, Db::Local, &HashMap::from([(id_key(&record.manifest_id), name)])).await?;
        ctx.persist_local_vault(false).await?;
    }

    ctx.log(format!("[Sharing] Updated shared manifest {}.", record.manifest_id)).await;
    Ok(Ok(ManifestOutput { manifest_id: record.manifest_id }))
}

async fn invite_to_shared_manifest(ctx: &mut Ctx, input: InviteToSharedManifestInput) -> Outcome<InviteToSharedManifestOutput> {
    ctx.encryption_key()?;

    let overview = fetch_overview(ctx).await?;
    let group = owned_group(&overview, &input.group_id)?;
    let manifest = group.manifests.iter().find(|candidate| ids_equal(&candidate.manifest_id, &input.manifest_id)).ok_or_else(|| SyncError::Other("The shared manifest does not belong to the group".to_string()))?;
    let Some(me) = OwnIdentity::open(ctx, &overview.user_id).await? else { return Ok(Err(Refusal::VaultUpgradeRequired)) };
    let username = input.username.as_str();

    // The recipient is an account found by a typed account fingerprint, certified with it now, or a member or verified person certified before.
    let recipient = match input.account_fingerprint.as_deref().map(str::trim).filter(|code| !code.is_empty()) {
        Some(code) => {
            if me.is_own_fingerprint(code) {
                return Ok(Err(Refusal::Api(ACCOUNT_FINGERPRINT_IS_OWN.to_string())));
            }
            let account: AccountFingerprintLookupResponse = http::post(&ctx.host, "groups/lookup", &AccountFingerprintLookupRequest { code }, false).await?;
            check_shown_username(username, &account.username, &account.user_id)?;
            if let Err(refusal) = me.certify_with_fingerprint(ctx, Subject { user_id: &account.user_id, username, signing_public_key: &account.signing_public_key }, code).await? {
                return Ok(Err(refusal));
            }
            GroupMemberInfo {
                user_id: account.user_id,
                username: account.username,
                account_public_key_id: account.account_public_key_id,
                account_public_key: account.account_public_key,
                account_public_key_signature: account.account_public_key_signature,
                signing_public_key: Some(account.signing_public_key),
                key_certification: None,
            }
        }
        None => {
            let user_id = input.user_id.clone().ok_or_else(|| SyncError::Other("The invitation names no recipient".to_string()))?;
            let member = group.members.iter().chain(overview.verified_people.iter()).find(|candidate| candidate.user_id == user_id).ok_or_else(|| SyncError::Other("The recipient is neither in the group nor verified".to_string()))?;
            check_shown_username(username, &member.username, &member.user_id)?;
            if member.signing_public_key.as_deref().is_some_and(|key| !me.certified(Subject { user_id: &member.user_id, username, signing_public_key: key }, member.key_certification.as_deref())) {
                return Ok(Err(Refusal::Api(MEMBER_NOT_VERIFIED.to_string())));
            }
            member.clone()
        }
    };
    let (Some(recipient_public_key), Some(recipient_public_key_id), Some(signature), Some(signing_public_key)) = (recipient.account_public_key.clone(), recipient.account_public_key_id.clone(), recipient.account_public_key_signature.as_deref(), recipient.signing_public_key.as_deref()) else {
        return Ok(Err(Refusal::Api(INVITE_RECIPIENT_NOT_READY.to_string())));
    };

    // Only encrypt the key for a public key its owner signed with their certified signing key.
    if !crypto::signing::verify(signing_public_key, &crypto::signing::account_public_key_message(&recipient_public_key), signature) {
        return Err(SyncError::Other(format!("The public key of {} carries no valid signature by their signing key", recipient.user_id)));
    }

    let mut record = held_record(ctx, &manifest.manifest_id).await?;
    if record.is_none() {
        ctx.warn(format!("[Sharing] No key record stored for shared manifest {}; pulling to re-record it before inviting.", manifest.manifest_id)).await;
        ctx.request.force_pull = true;
        engine::full_sync(ctx).await?;
        record = held_record(ctx, &manifest.manifest_id).await?;
    }
    let record = record.ok_or_else(|| SyncError::Other("This account holds no key for the shared manifest".to_string()))?;
    let manifest_vek = keys::open_shared_manifest_vek(ctx, &record).await?.ok_or_else(|| SyncError::Other("The key of the shared manifest did not open".to_string()))?;

    // The name travels encrypted in the invitation, so the recipient sees what they are invited to.
    let name = record.encrypted_name.as_deref().and_then(|ciphertext| pull::open_manifest_name(ciphertext, &manifest.manifest_id, manifest_vek.expose_secret())).filter(|name| name.len() <= MAX_SHARED_MANIFEST_NAME_BYTES);
    let encrypted_vek = keys::encrypt_manifest_vek(manifest_vek.expose_secret(), &manifest.manifest_id, &recipient_public_key)?;
    let encrypted_name = name.map(|name| keys::encrypt_manifest_invitation_name(&name, &manifest.manifest_id, &recipient_public_key)).transpose()?;
    let grant = ManifestGrant {
        recipient_user_id: recipient.user_id.clone(),
        recipient_account_public_key_id: recipient_public_key_id,
        signature: me.sign(&crypto::signing::grant_message(&manifest.manifest_id, manifest.key_version, &me.user_id, &recipient_public_key, ALGORITHM_RSA_OAEP_SHA256, &encrypted_vek))?,
        encrypted_name_signature: encrypted_name.as_deref().map(|name| me.sign(&crypto::signing::invitation_name_message(&manifest.manifest_id, &me.user_id, &recipient_public_key, name))).transpose()?,
        encrypted_vek,
        encrypted_name,
    };

    let request = GrantManifestAccessRequest { user_id: &recipient.user_id, grant, algorithm: ALGORITHM_RSA_OAEP_SHA256 };
    http::post_no_content(&ctx.host, &format!("groups/{}/manifests/{}/access", group.group_id, manifest.manifest_id), &request).await?;

    ctx.log(format!("[Sharing] Invited {} to shared manifest {} with its key encrypted for them.", recipient.user_id, manifest.manifest_id)).await;
    Ok(Ok(InviteToSharedManifestOutput { manifest_id: manifest.manifest_id.clone(), username: recipient.username }))
}

/// Look up the account behind an account fingerprint and check the fingerprint against the served key, without certifying
/// or inviting it; with a group, the result says whether the account is in it.
async fn lookup_account_fingerprint(ctx: &mut Ctx, input: LookupAccountFingerprintInput) -> Outcome<LookupAccountFingerprintOutput> {
    let code = Some(input.account_fingerprint.trim()).filter(|code| !code.is_empty()).ok_or_else(|| SyncError::Other("The lookup carries no account fingerprint".to_string()))?;

    let overview = fetch_overview(ctx).await?;
    let group = input.group_id.as_deref().map(|group_id| owned_group(&overview, group_id)).transpose()?;
    if OwnIdentity::open(ctx, &overview.user_id).await?.is_some_and(|me| me.is_own_fingerprint(code)) {
        return Ok(Err(Refusal::Api(ACCOUNT_FINGERPRINT_IS_OWN.to_string())));
    }
    let account: AccountFingerprintLookupResponse = http::post(&ctx.host, "groups/lookup", &AccountFingerprintLookupRequest { code }, false).await?;
    if !crypto::signing::fingerprint_matches(&account.signing_public_key, code) {
        return Ok(Err(Refusal::Api(ACCOUNT_FINGERPRINT_MISMATCH.to_string())));
    }

    let already_member = group.is_some_and(|group| group.members.iter().any(|member| member.user_id == account.user_id));
    Ok(Ok(LookupAccountFingerprintOutput { username: account.username, already_member }))
}

/// The personal and shared manifests of the account, as the last pull stored them.
async fn cached_manifest_metadata(ctx: &mut Ctx, _input: NoInput) -> Outcome<CachedManifestMetadataOutput> {
    let mut manifests = BTreeMap::new();
    if let Some(ciphertext) = state::get::<String>(&ctx.host, state::SHARED_MANIFESTS).await? {
        // Records that do not open are an error here: an empty answer would make an export leave out folders without a word.
        let records = keys::decrypt_shared_manifest_records(&ciphertext, &ctx.encryption_key()?)?;
        manifests.extend(records.into_values().map(|record| (id_key(&record.manifest_id), CachedManifestMetadata { is_personal: false, permissions: record.permissions })));
    }
    if let Some(personal_id) = state::get::<String>(&ctx.host, state::VAULT_PERSONAL_MANIFEST_ID).await? {
        // The server sends no permissions for the personal manifest: it cannot be shared, and its owner may always export it.
        manifests.insert(id_key(&personal_id), CachedManifestMetadata { is_personal: true, permissions: vec![MANIFEST_PERMISSION_EXPORT.to_string()] });
    }
    Ok(Ok(CachedManifestMetadataOutput { manifests }))
}

/// The sharing overview as the apps show it: the server's answer with every key certification this account did not
/// sign removed. Nothing counts as verified while the signing key is not on this device.
async fn sharing_overview(ctx: &mut Ctx, _input: NoInput) -> Outcome<SharingOverviewOutput> {
    let mut overview: Value = http::get(&ctx.host, "groups", false).await?;
    let own_user_id = overview["userId"].as_str().unwrap_or_default().to_string();
    let signing_public_key = match keys::signing_private_key(ctx).await? {
        Some(signing_key) => Some(crypto::signing::signing_public_key_of(signing_key.expose_secret())?),
        None => None,
    };
    prune_unverified_certifications(&mut overview, &own_user_id, signing_public_key.as_deref());
    let own_public_key = keys::own_account_public_key(ctx).await.ok().flatten();
    let private_key = ctx.account_private_key.clone();
    let invitation_names = match (own_public_key, private_key) {
        (Some(public_key), Some(private_key)) => open_invitation_names(&overview, &public_key, private_key.expose_secret()),
        _ => BTreeMap::new(),
    };
    Ok(Ok(SharingOverviewOutput { overview, invitation_names }))
}

/// The folder names of the received invitations in a served sharing overview, by invitation id. A name is left out
/// unless it is made out to `own_public_key`, signed by the key the invitation is served with and opens with `private_key_jwk`.
pub(super) fn open_invitation_names(overview: &Value, own_public_key: &str, private_key_jwk: &str) -> BTreeMap<String, String> {
    let mut names = BTreeMap::new();
    for invitation in overview["receivedInvitations"].as_array().map(Vec::as_slice).unwrap_or_default() {
        let field = |name: &str| invitation[name].as_str().unwrap_or_default();
        let (id, manifest_id, encrypted_name) = (field("id"), field("manifestId"), field("encryptedName"));
        if id.is_empty() || encrypted_name.is_empty() || field("algorithm") != ALGORITHM_RSA_OAEP_SHA256 || field("recipientAccountPublicKey") != own_public_key {
            continue;
        }
        let message = crypto::signing::invitation_name_message(manifest_id, field("inviterUserId"), own_public_key, encrypted_name);
        if !crypto::signing::verify(field("signerPublicKey"), &message, field("encryptedNameSignature")) {
            continue;
        }
        if let Ok(name) = keys::decrypt_manifest_invitation_name(encrypted_name, manifest_id, private_key_jwk) {
            names.insert(id.to_string(), name);
        }
    }
    names
}

/// Clear every key certification in a served sharing overview that is not `own_user_id`'s signature, under
/// `own_signing_public_key`, over the account, username and key it is served with, and drop the verified people left
/// without one.
pub(super) fn prune_unverified_certifications(overview: &mut Value, own_user_id: &str, own_signing_public_key: Option<&str>) {
    // Clear `entry[certification]` unless it verifies for the account the other fields of the entry name.
    let prune = |entry: &mut Value, user_id: &str, username: &str, signing_public_key: &str, certification: &str| {
        let field = |name: &str| entry[name].as_str().unwrap_or_default();
        let message = crypto::signing::key_certification_message(own_user_id, field(user_id), field(username), field(signing_public_key));
        if !own_signing_public_key.is_some_and(|own_key| crypto::signing::verify(own_key, &message, field(certification))) {
            entry[certification] = Value::Null;
        }
    };
    let entries = |list: &mut Value| list.as_array_mut().map(std::mem::take).unwrap_or_default();

    let mut groups = entries(&mut overview["groups"]);
    for group in &mut groups {
        let mut members = entries(&mut group["members"]);
        members.iter_mut().for_each(|member| prune(member, "userId", "username", "signingPublicKey", "keyCertification"));
        group["members"] = Value::Array(members);
    }
    overview["groups"] = Value::Array(groups);

    let mut people = entries(&mut overview["verifiedPeople"]);
    people.iter_mut().for_each(|person| prune(person, "userId", "username", "signingPublicKey", "keyCertification"));
    people.retain(|person| !person["keyCertification"].is_null());
    overview["verifiedPeople"] = Value::Array(people);

    let mut invitations = entries(&mut overview["receivedInvitations"]);
    invitations.iter_mut().for_each(|invitation| prune(invitation, "inviterUserId", "inviterUsername", "signerPublicKey", "inviterCertification"));
    overview["receivedInvitations"] = Value::Array(invitations);
}

/// Move an email alias to another manifest, signed with this account's own key so a stolen session token alone cannot redirect mail.
async fn transfer_email_claim(ctx: &mut Ctx, input: TransferEmailClaimInput) -> Outcome<ManifestOutput> {
    let address = Some(input.address.trim().to_lowercase()).filter(|address| !address.is_empty()).ok_or_else(|| SyncError::Other("The alias transfer names no address".to_string()))?;
    let TransferEmailClaimInput { source_manifest_id, target_manifest_id, claim_version, .. } = input;
    let Some(signing_key) = keys::signing_private_key(ctx).await? else { return Ok(Err(Refusal::VaultUpgradeRequired)) };

    let message = crypto::signing::email_claim_transfer_message(&address, &source_manifest_id, &target_manifest_id, claim_version);
    let signature = crypto::signing::sign(signing_key.expose_secret(), &message)?;
    let request = EmailClaimTransferRequest { address: &address, source_manifest_id: &source_manifest_id, target_manifest_id: &target_manifest_id, claim_version, signature: &signature };
    http::post_no_content(&ctx.host, "vault/email-claims/transfer", &request).await?;
    ctx.log(format!("[Sharing] Moved an email alias from manifest {} to manifest {}.", source_manifest_id, target_manifest_id)).await;
    Ok(Ok(ManifestOutput { manifest_id: target_manifest_id }))
}

/// Hand the Account Key, encrypted for the requesting client, to a Login with Mobile request, signed with this account's
/// own key so a stolen session token alone cannot approve a request.
async fn approve_mobile_login(ctx: &mut Ctx, input: ApproveMobileLoginInput) -> Outcome<NoOutput> {
    let (request_id, encrypted_account_key, algorithm) = (input.request_id.as_str(), input.encrypted_account_key.as_str(), input.algorithm.as_str());
    let Some(signing_key) = keys::signing_private_key(ctx).await? else { return Ok(Err(Refusal::VaultUpgradeRequired)) };

    let signature = crypto::signing::sign(signing_key.expose_secret(), &crypto::signing::mobile_login_approval_message(request_id, algorithm, encrypted_account_key))?;
    http::post_no_content(&ctx.host, "auth/mobile-login/submit", &MobileLoginSubmitRequest { request_id, encrypted_account_key, algorithm, signature: &signature }).await?;
    ctx.log("[Sharing] Approved a Login with Mobile request.").await;
    Ok(Ok(NoOutput {}))
}

/// Accept an invitation to a shared manifest: check that the certified inviter signed it and that the key inside opens for
/// this account, then sign the grant as this account's own.
async fn accept_shared_manifest_invitation(ctx: &mut Ctx, input: AcceptSharedManifestInvitationInput) -> Outcome<ManifestOutput> {
    ctx.encryption_key()?;

    let overview = fetch_overview(ctx).await?;
    let invitation = overview.received_invitations.iter().find(|candidate| ids_equal(&candidate.id, &input.invitation_id)).ok_or_else(|| SyncError::Other("The invitation is not open to this account".to_string()))?;
    let (Some(encrypted_vek), Some(recipient_public_key), Some(grant_signature), Some(signer_public_key)) = (invitation.encrypted_vek.as_deref(), invitation.recipient_account_public_key.as_deref(), invitation.grant_signature.as_deref(), invitation.signer_public_key.as_deref()) else {
        return Err(SyncError::Other("The invitation carries no complete grant".to_string()));
    };
    if invitation.algorithm != ALGORITHM_RSA_OAEP_SHA256 {
        return Err(SyncError::VaultVersionIncompatible(format!("the invitation grants its key under an unsupported algorithm \"{}\"; update the app", invitation.algorithm)));
    }
    let Some(me) = OwnIdentity::open(ctx, &overview.user_id).await? else { return Ok(Err(Refusal::VaultUpgradeRequired)) };
    let Some(own_public_key) = keys::own_account_public_key(ctx).await? else { return Ok(Err(Refusal::VaultUpgradeRequired)) };

    let inviter = Subject { user_id: &invitation.inviter_user_id, username: &input.username, signing_public_key: signer_public_key };
    check_shown_username(inviter.username, &invitation.inviter_username, inviter.user_id)?;
    if let Err(refusal) = me.ensure_certified(ctx, inviter, invitation.inviter_certification.as_deref(), input.account_fingerprint.as_deref(), INVITER_NOT_VERIFIED).await? {
        return Ok(Err(refusal));
    }

    // The grant and the name have to be signed by the certified inviter, made out to this account's key, and the key inside has to open.
    let grant_message = crypto::signing::grant_message(&invitation.manifest_id, invitation.key_version, &invitation.inviter_user_id, recipient_public_key, &invitation.algorithm, encrypted_vek);
    if !crypto::signing::verify(signer_public_key, &grant_message, grant_signature) {
        return Err(SyncError::Other(format!("The grant in invitation {} is not signed by the inviter", invitation.id)));
    }
    if let Some(encrypted_name) = invitation.encrypted_name.as_deref() {
        let name_is_signed = invitation.encrypted_name_signature.as_deref().is_some_and(|signature| crypto::signing::verify(signer_public_key, &crypto::signing::invitation_name_message(&invitation.manifest_id, &invitation.inviter_user_id, recipient_public_key, encrypted_name), signature));
        if !name_is_signed {
            return Err(SyncError::Other(format!("The name in invitation {} is not signed by the inviter", invitation.id)));
        }
    }
    if recipient_public_key != own_public_key {
        return Err(SyncError::Other(format!("Invitation {} is encrypted for a key that is not this account's", invitation.id)));
    }
    let private_key = ctx.account_private_key.clone().ok_or_else(|| SyncError::Other("This session holds no account private key".to_string()))?;
    let offered_vek = keys::decrypt_manifest_vek(encrypted_vek, &invitation.manifest_id, private_key.expose_secret()).map_err(|e| SyncError::Other(format!("The key in invitation {} does not open with this account's private key: {}", invitation.id, e)))?;

    // An invitation only adds a manifest: it never touches the personal one or replaces a key this device holds.
    if ids_equal(&invitation.manifest_id, &push::resolve_personal_manifest_id(ctx).await?) {
        return Err(SyncError::Other(format!("Invitation {} names this account's personal manifest", invitation.id)));
    }
    if let Some(held) = held_record(ctx, &invitation.manifest_id).await?.filter(SharedManifestDto::pins_key) {
        keys::ensure_key_unchanged(ctx, &held, invitation.key_version, &offered_vek).await?;
    }

    let own_grant_signature = me.sign(&crypto::signing::grant_message(&invitation.manifest_id, invitation.key_version, &me.user_id, recipient_public_key, &invitation.algorithm, encrypted_vek))?;
    http::post_no_content(&ctx.host, &format!("groups/invitations/{}/accept", invitation.id), &AcceptInvitationRequest { grant_signature: Some(&own_grant_signature) }).await?;
    ctx.log(format!("[Sharing] Accepted the invitation to shared manifest {} and signed its grant.", invitation.manifest_id)).await;
    Ok(Ok(ManifestOutput { manifest_id: invitation.manifest_id.clone() }))
}

/// The key record this account holds on a shared manifest.
async fn held_record(ctx: &Ctx, manifest_id: &str) -> SyncResult<Option<SharedManifestDto>> {
    Ok(keys::shared_manifest_records(ctx).await?.into_values().find(|record| ids_equal(&record.manifest_id, manifest_id)))
}
