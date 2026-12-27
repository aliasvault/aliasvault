//! Key material during a sync: the account's key chain and the grants on shared manifests.

use std::collections::HashMap;

use secrecy::{ExposeSecret, SecretString};
use zeroize::Zeroizing;

use super::errors::{SyncError, SyncResult};
use super::http;
use super::legacy;
use super::session::Host;
use super::state::{self, Ctx};
use super::pull::open_manifest_name;
use super::types::{ManifestDto, SharedManifestDto, UnavailableManifest, UnavailableReason, VaultKeyGetResponse, VaultKeyResponse, ALGORITHM_AES256_GCM, ALGORITHM_RSA_OAEP_SHA256};
use crate::common::encoding::hex_decode;
use crate::common::error::{VaultError, VaultResult};
use crate::common::secret::from_zeroizing;
use crate::crypto;
use crate::vault_codec;

/// Whether this device has the account's key chain cached.
pub(crate) async fn has_cached_key_chain(host: &Host) -> SyncResult<bool> {
    Ok(state::get::<String>(host, state::ENCRYPTED_ACCOUNT_KEY).await?.is_some())
}

/// `GET v2/VaultKey/Password`: the account's vault key, `None` when the server holds none.
pub(super) async fn fetch_vault_key(host: &Host) -> SyncResult<Option<VaultKeyResponse>> {
    match http::get::<VaultKeyGetResponse>(host, http::VAULT_KEY_PASSWORD_ENDPOINT, false).await {
        Ok(response) => Ok(response.vault_key),
        Err(SyncError::Http { status: 404, .. }) => Ok(None),
        Err(error) => Err(error),
    }
}

/// Refuse an Account Key encrypted with an algorithm this build cannot open.
fn ensure_known_unlock_algorithm(vault_key: &VaultKeyResponse) -> SyncResult<()> {
    if vault_key.algorithm == ALGORITHM_AES256_GCM {
        return Ok(());
    }
    Err(SyncError::VaultVersionIncompatible(format!("the Account Key is encrypted with '{}', which this app cannot open; update the app", vault_key.algorithm)))
}

/// The state keys the key chain is cached under, paired by position with the server fields in `cache_vault_key_blobs`.
const CHAIN_STATE: [&str; 6] = [state::ENCRYPTED_ACCOUNT_KEY, state::ENCRYPTED_VEK, state::ACCOUNT_PUBLIC_KEY, state::ENCRYPTED_ACCOUNT_PRIVATE_KEY, state::SIGNING_PUBLIC_KEY, state::ENCRYPTED_SIGNING_PRIVATE_KEY];

/// Cache a server vault-key response's encrypted blobs; a half the server does not hold is removed.
pub(super) async fn cache_vault_key_blobs(host: &Host, vault_key: &VaultKeyResponse) -> SyncResult<()> {
    let values = [Some(&vault_key.encrypted_account_key), vault_key.encrypted_vek.as_ref(), vault_key.account_public_key.as_ref(), vault_key.encrypted_account_private_key.as_ref(), vault_key.signing_public_key.as_ref(), vault_key.encrypted_signing_private_key.as_ref()];
    for (key, value) in CHAIN_STATE.iter().zip(values) {
        match value {
            Some(value) => state::set(host, key, value).await?,
            None => state::remove(host, key).await?,
        }
    }
    Ok(())
}

/// Clear the cached key chain.
async fn clear_cached_chain(host: &Host) -> SyncResult<()> {
    for key in CHAIN_STATE {
        state::remove(host, key).await?;
    }
    Ok(())
}

/// Open a key chain with the unlock key, keep the Account Key and account private key on the session, and return the VEK.
async fn open_chain(ctx: &mut Ctx, encrypted_account_key: &str, encrypted_vek: &str, encrypted_private_key: Option<&str>, unlock_key: &str) -> SyncResult<SecretString> {
    let mut opened = crypto::open_key_chain_with_unlock_key(unlock_key, encrypted_account_key, encrypted_vek, None)?;
    let account_key = from_zeroizing(std::mem::take(&mut opened.account_key));
    ctx.account_key = Some(account_key.clone());
    if let Some(encrypted) = encrypted_private_key.filter(|e| !e.is_empty()) {
        match crypto::open_account_private_key(encrypted, account_key.expose_secret()) {
            Ok(private_key) => ctx.account_private_key = Some(SecretString::from(private_key.as_str())),
            Err(error) => ctx.warn(format!("[Keys] The cached account private key did not open; shared grants stay closed. {}", error)).await,
        }
    }
    Ok(from_zeroizing(std::mem::take(&mut opened.vault_encryption_key)))
}

/// Open the chain of a server vault-key response with `unlock_key`.
pub(super) async fn open_server_chain(ctx: &mut Ctx, vault_key: &VaultKeyResponse, unlock_key: &str) -> SyncResult<SecretString> {
    ensure_known_unlock_algorithm(vault_key)?;
    let vek = open_chain(ctx, &vault_key.encrypted_account_key, vault_key.encrypted_vek.as_deref().unwrap_or_default(), vault_key.encrypted_account_private_key.as_deref(), unlock_key).await?;
    if let (Some(public_key), Some(private_key)) = (&vault_key.account_public_key, &ctx.account_private_key) {
        ensure_own_key_pair(public_key, private_key.expose_secret())?;
        ctx.account_public_key = Some(public_key.clone());
    }
    Ok(vek)
}

/// Refuse a served account public key that is not the public half of the private key this session holds.
fn ensure_own_key_pair(public_key: &str, private_key: &str) -> SyncResult<()> {
    let pair = crypto::RsaKeyPair { public_key: public_key.to_string(), private_key: private_key.to_string() };
    crypto::rsa_oaep::validate_rsa_key_pair(&pair).map_err(|_| SyncError::AccountKeyMismatch)
}

/// This account's public key, checked against the private key this session holds; `None` when either is missing.
pub(crate) async fn own_account_public_key(ctx: &Ctx) -> SyncResult<Option<String>> {
    let public_key = match &ctx.account_public_key {
        Some(key) => key.clone(),
        None => match state::get::<String>(&ctx.host, state::ACCOUNT_PUBLIC_KEY).await? {
            Some(key) => key,
            None => return Ok(None),
        },
    };
    let Some(private_key) = &ctx.account_private_key else { return Ok(None) };
    ensure_own_key_pair(&public_key, private_key.expose_secret())?;
    Ok(Some(public_key))
}

/// Open the account's key chain at login with the session key, cache it, and make the VEK the session key; returns whether the account has a chain.
pub(crate) async fn resolve_vault_key(ctx: &mut Ctx) -> SyncResult<bool> {
    let unlock_key = ctx.encryption_key()?;
    ctx.vault_key_probed = true;
    match http::get::<VaultKeyGetResponse>(&ctx.host, http::VAULT_KEY_PASSWORD_ENDPOINT, false).await {
        Ok(VaultKeyGetResponse { vault_key: Some(vault_key) }) if vault_key.encrypted_vek.is_some() => {
            let vek = open_server_chain(ctx, &vault_key, unlock_key.expose_secret()).await?;
            ctx.set_encryption_key(vek);
            cache_vault_key_blobs(&ctx.host, &vault_key).await?;
            ctx.log("[Keys] Opened the account's key chain; the session key is the VEK.").await;
            Ok(true)
        }
        Ok(_) => {
            // LEGACY: a sqlite-blob account has no key chain, so the unlock key stays the vault key. TODO: remove once
            // every account has upgraded.
            clear_cached_chain(&ctx.host).await?;
            ctx.log("[Keys] The account has no key chain yet (legacy vault); the unlock key is the vault key.").await;
            Ok(false)
        }
        Err(error @ (SyncError::Network(_) | SyncError::Timeout(_) | SyncError::Http { .. })) => {
            ctx.warn(format!("[Keys] Could not fetch the key chain, opening the cached one: {}", error)).await;
            let (Some(encrypted_account_key), Some(encrypted_vek)) = (state::get::<String>(&ctx.host, state::ENCRYPTED_ACCOUNT_KEY).await?, state::get::<String>(&ctx.host, state::ENCRYPTED_VEK).await?) else { return Ok(false) };
            let encrypted_private_key = state::get::<String>(&ctx.host, state::ENCRYPTED_ACCOUNT_PRIVATE_KEY).await?;
            let vek = open_chain(ctx, &encrypted_account_key, &encrypted_vek, encrypted_private_key.as_deref(), unlock_key.expose_secret()).await?;
            ctx.set_encryption_key(vek);
            Ok(true)
        }
        Err(error) => Err(error),
    }
}

/// Whether this device holds the key chain, after accepting one another device created; `KeyOutOfSync` when the session key does not open it.
pub(crate) async fn ensure_key_chain_accepted(ctx: &mut Ctx) -> SyncResult<bool> {
    if has_cached_key_chain(&ctx.host).await? {
        return Ok(true);
    }
    // LEGACY: only an account upgraded on another device since this one logged in has no chain cached here.
    // This can be removed once all accounts are on 0.31.0+ manifest-v1 storage.
    if !legacy::accept_hierarchy_created_elsewhere(ctx).await? {
        return Err(SyncError::KeyOutOfSync);
    }
    has_cached_key_chain(&ctx.host).await
}

/// This account's signing public key, derived from the private key and never taken from what the server serves.
pub(crate) async fn own_signing_public_key(ctx: &mut Ctx) -> SyncResult<Option<String>> {
    match signing_private_key(ctx).await? {
        Some(private_key) => Ok(Some(crypto::signing::signing_public_key_of(private_key.expose_secret())?)),
        None => Ok(None),
    }
}

/// The account signing private key, opened once per run from the cached encrypted copy; `None` when it is missing or does not open.
pub(crate) async fn signing_private_key(ctx: &mut Ctx) -> SyncResult<Option<SecretString>> {
    if ctx.signing_private_key.is_some() {
        return Ok(ctx.signing_private_key.clone());
    }
    let (Some(account_key), Some(encrypted)) = (ctx.account_key.clone(), state::get::<String>(&ctx.host, state::ENCRYPTED_SIGNING_PRIVATE_KEY).await?) else { return Ok(None) };
    match crypto::open_account_signing_private_key(&encrypted, account_key.expose_secret()) {
        Ok(private_key) => ctx.signing_private_key = Some(from_zeroizing(private_key)),
        Err(error) => ctx.warn(format!("[Keys] The cached signing private key did not open; nothing can be signed this run. {}", error)).await,
    }
    Ok(ctx.signing_private_key.clone())
}

/*
 * The personal manifest's blob reference key (its `manifestSalt`), cached encrypted with the session key.
 */

/// Length of a blob reference key as stored in plain hex.
const PLAIN_BLOB_REF_KEY_LENGTH: usize = 64;

/// The cached blob reference key of the personal manifest, `None` when there is none yet. A stored value that does not
/// decrypt is treated as a critical error that we do not self-heal.
pub(crate) async fn personal_blob_ref_key(ctx: &Ctx, key: &str) -> SyncResult<Option<String>> {
    let Some(stored) = state::get::<String>(&ctx.host, state::VAULT_BLOB_REF_KEY).await? else { return Ok(None) };
    // LEGACY: builds before 0.33.0 stored the key as plain hex, so check if its plain and load it as such.
    // TODO: remove this plain check once every client has re-stored it on 0.33.0+.
    if stored.len() == PLAIN_BLOB_REF_KEY_LENGTH && hex_decode(&stored).is_some() {
        return Ok(Some(stored));
    }
    match crypto::aes_gcm::decrypt_text(&stored, key, crypto::aad::LOCAL_BLOB_REF_KEY) {
        Ok(blob_ref_key) => Ok(Some(blob_ref_key)),
        Err(error) => Err(SyncError::Other(format!("the stored blob reference key did not decrypt; the next pull stores it again. {}", error))),
    }
}

/// Persist the personal manifest's blob reference key, encrypted with `key`.
pub(crate) async fn set_personal_blob_ref_key(ctx: &Ctx, blob_ref_key: &str, key: &str) -> SyncResult<()> {
    let ciphertext = crypto::aes_gcm::encrypt_text(blob_ref_key, key, crypto::aad::LOCAL_BLOB_REF_KEY)?;
    state::set(&ctx.host, state::VAULT_BLOB_REF_KEY, &ciphertext).await
}

/// Re-encrypt the cached blob reference key under a new session key.
pub(crate) async fn re_encrypt_personal_blob_ref_key(ctx: &Ctx, new_key: &str) -> SyncResult<()> {
    let Some(current_key) = &ctx.encryption_key else { return Ok(()) };
    match personal_blob_ref_key(ctx, current_key.expose_secret()).await {
        Ok(Some(blob_ref_key)) => set_personal_blob_ref_key(ctx, &blob_ref_key, new_key).await,
        Ok(None) => Ok(()),
        Err(error) => {
            ctx.warn(format!("[Keys] Could not re-encrypt the blob reference key; it stays as stored. {}", error)).await;
            Ok(())
        }
    }
}

/*
 * Shared manifests: the grants this account holds.
 */

/// Open the stored shared-manifest key records.
pub(crate) fn decrypt_shared_manifest_records(ciphertext: &str, key: &SecretString) -> VaultResult<HashMap<String, SharedManifestDto>> {
    Ok(serde_json::from_str(&crypto::aes_gcm::decrypt_text(ciphertext, key.expose_secret(), &[])?)?)
}

/// The shared-manifest key records, keyed by manifest id.
pub(crate) async fn shared_manifest_records(ctx: &Ctx) -> SyncResult<HashMap<String, SharedManifestDto>> {
    let Some(ciphertext) = state::get::<String>(&ctx.host, state::SHARED_MANIFESTS).await? else { return Ok(HashMap::new()) };
    let Some(key) = &ctx.encryption_key else { return Ok(HashMap::new()) };
    match decrypt_shared_manifest_records(&ciphertext, key) {
        Ok(records) => Ok(records),
        Err(error) => {
            ctx.warn(format!("[Sharing] The stored shared-manifest key records did not decrypt (re-keyed vault?); treating them as absent. {}", error)).await;
            Ok(HashMap::new())
        }
    }
}

/// Persist the shared-manifest key records under `key`.
pub(crate) async fn set_shared_manifest_records(ctx: &Ctx, records: &HashMap<String, SharedManifestDto>, key: &str) -> SyncResult<()> {
    let ciphertext = crypto::aes_gcm::encrypt_text(&serde_json::to_string(records)?, key, &[])?;
    state::set(&ctx.host, state::SHARED_MANIFESTS, &ciphertext).await?;
    ctx.cache_shared_veks(None);
    Ok(())
}

/// Re-encrypt the records under a new vault encryption key.
pub(crate) async fn re_encrypt_shared_manifest_records(ctx: &Ctx, new_key: &str) -> SyncResult<()> {
    let records = shared_manifest_records(ctx).await?;
    if records.is_empty() {
        return Ok(());
    }
    set_shared_manifest_records(ctx, &records, new_key).await
}

/// The private key that opens a grant made out to `public_key`.
pub(crate) async fn resolve_grant_private_key(ctx: &Ctx, public_key: &str) -> SyncResult<Option<SecretString>> {
    if own_account_public_key(ctx).await?.as_deref() != Some(public_key) {
        return Ok(None);
    }
    Ok(ctx.account_private_key.clone())
}

/// Encrypt a manifest's VEK for one recipient key, bound to the manifest.
pub(crate) fn encrypt_manifest_vek(manifest_vek: &str, manifest_id: &str, recipient_public_key_jwk: &str) -> SyncResult<String> {
    Ok(crypto::rsa_oaep::encrypt(manifest_vek.as_bytes(), recipient_public_key_jwk, &crypto::aad::grant(manifest_id))?)
}

/// Decrypt a manifest's VEK from a grant made out to this private key for that manifest.
pub(crate) fn decrypt_manifest_vek(encrypted_vek: &str, manifest_id: &str, private_key_jwk: &str) -> SyncResult<SecretString> {
    let plaintext = Zeroizing::new(crypto::rsa_oaep::decrypt(encrypted_vek, private_key_jwk, &crypto::aad::grant(manifest_id))?);
    std::str::from_utf8(&plaintext).map(SecretString::from).map_err(|_| SyncError::Other("Decrypted manifest key is not valid text".to_string()))
}

/// Encrypt a shared manifest's name into an invitation for one recipient key, bound to the manifest.
pub(crate) fn encrypt_manifest_invitation_name(name: &str, manifest_id: &str, recipient_public_key_jwk: &str) -> VaultResult<String> {
    crypto::rsa_oaep::encrypt(name.as_bytes(), recipient_public_key_jwk, &crypto::aad::invitation_name(manifest_id))
}

/// Decrypt a shared manifest's name from an invitation made out to this private key.
pub(crate) fn decrypt_manifest_invitation_name(encrypted_name: &str, manifest_id: &str, private_key_jwk: &str) -> VaultResult<String> {
    let plaintext = crypto::rsa_oaep::decrypt(encrypted_name, private_key_jwk, &crypto::aad::invitation_name(manifest_id))?;
    String::from_utf8(plaintext).map_err(|_| VaultError::General("Decrypted invitation name is not valid text".to_string()))
}

/// Decrypt one shared manifest's VEK from the grant this account holds on it.
pub(crate) async fn open_shared_manifest_vek(ctx: &Ctx, record: &SharedManifestDto) -> SyncResult<Option<SecretString>> {
    if record.algorithm != ALGORITHM_RSA_OAEP_SHA256 {
        ctx.warn(format!("[Sharing] Manifest {} grants its key under an unsupported algorithm \"{}\" (newer server?); leaving it closed.", record.manifest_id, record.algorithm)).await;
        return Ok(None);
    }
    let Some(private_key) = resolve_grant_private_key(ctx, &record.account_public_key).await? else {
        ctx.warn(format!("[Sharing] This session holds no account private key that opens the grant on manifest {}; leaving it closed.", record.manifest_id)).await;
        return Ok(None);
    };
    match decrypt_manifest_vek(&record.encrypted_vek, &record.manifest_id, private_key.expose_secret()) {
        Ok(vek) => Ok(Some(vek)),
        Err(error) => {
            ctx.warn(format!("[Sharing] Failed to decrypt the key of manifest {}; leaving it closed. {}", record.manifest_id, error)).await;
            Ok(None)
        }
    }
}

/// Refuse a key for a shared manifest that is not the one this device already holds for it, at the same version.
pub(crate) async fn ensure_key_unchanged(ctx: &Ctx, held: &SharedManifestDto, key_version: i64, vek: &SecretString) -> SyncResult<()> {
    let held_vek = open_shared_manifest_vek(ctx, held).await?;
    if held.key_version == key_version && held_vek.is_some_and(|held_vek| held_vek.expose_secret() == vek.expose_secret()) {
        return Ok(());
    }
    Err(SyncError::ServerVaultUnreadable(format!("shared manifest {} comes with another key than the one this device holds, refusing it", held.manifest_id)))
}

/// Pin the keys the last pull brought in, now that the vault pulled with them is stored.
pub(crate) async fn pin_pending_keys(ctx: &Ctx) -> SyncResult<()> {
    let mut records = shared_manifest_records(ctx).await?;
    if !records.values().any(|record| record.pending) {
        return Ok(());
    }
    records.values_mut().for_each(|record| record.pending = false);
    set_shared_manifest_records(ctx, &records, ctx.encryption_key()?.expose_secret()).await
}

/// The VEK of every shared manifest in the vault, keyed by manifest id; decrypted once per run. An unavailable or
/// pending one is left out, which keeps it out of every write.
pub(crate) async fn open_shared_manifest_veks(ctx: &Ctx) -> SyncResult<HashMap<String, SecretString>> {
    if let Some(cached) = ctx.cached_shared_veks() {
        return Ok(cached);
    }
    let mut veks = HashMap::new();
    for record in shared_manifest_records(ctx).await?.values().filter(|record| record.unavailable.is_none() && !record.pending) {
        if let Some(vek) = open_shared_manifest_vek(ctx, record).await? {
            veks.insert(record.manifest_id.clone(), vek);
        }
    }
    ctx.cache_shared_veks(Some(veks.clone()));
    Ok(veks)
}

/// The shared manifests the last pull left out of the vault, for the host to show.
pub(crate) async fn unavailable_manifests(ctx: &Ctx) -> SyncResult<Vec<UnavailableManifest>> {
    let mut unavailable = Vec::new();
    for record in shared_manifest_records(ctx).await?.into_values() {
        let Some(reason) = record.unavailable else { continue };
        // A record without a grant is one whose grant was refused, so there is no key to open the name with.
        let vek = if record.encrypted_vek.is_empty() { None } else { open_shared_manifest_vek(ctx, &record).await? };
        let name = vek.zip(record.encrypted_name.as_ref()).and_then(|(vek, name)| open_manifest_name(name, &record.manifest_id, vek.expose_secret()));
        let error_code = match reason {
            UnavailableReason::Unreadable(code) => Some(code),
            UnavailableReason::NewerFormat(_) => None,
        };
        unavailable.push(UnavailableManifest { manifest_id: record.manifest_id, name, update_required: error_code.is_none(), error_code });
    }
    unavailable.sort_by(|a, b| a.manifest_id.cmp(&b.manifest_id));
    Ok(unavailable)
}

/// Whether a shared manifest that was left out for its newer format can be read now that the app is updated. Its revision
/// on the server did not change, so without this check nothing would pull it again.
pub(crate) async fn unavailable_manifest_became_readable(ctx: &Ctx) -> SyncResult<bool> {
    Ok(shared_manifest_records(ctx).await?.values().any(|record| matches!(record.unavailable, Some(UnavailableReason::NewerFormat(version)) if vault_codec::is_readable_schema_version(version))))
}

/// Whether the grant a manifest was served with is signed by this account itself; a grant signed by anyone else does not open.
pub(crate) fn grant_signed_by_self(dto: &ManifestDto, own_signing_public_key: &str, recipient_public_key: &str, algorithm: &str, encrypted_vek: &str) -> bool {
    let (Some(signer_user_id), Some(signature)) = (dto.grant_signer_user_id.as_deref(), dto.grant_signature.as_deref()) else { return false };
    let message = crypto::signing::grant_message(&dto.manifest_id, dto.key_version, signer_user_id, recipient_public_key, algorithm, encrypted_vek);
    crypto::signing::verify(own_signing_public_key, &message, signature)
}
