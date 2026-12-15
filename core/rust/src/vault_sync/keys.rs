//! Key material during a sync: the account's key chain and the grants on shared manifests.

use std::collections::HashMap;

use secrecy::{ExposeSecret, SecretString};
use zeroize::Zeroizing;

use super::errors::{SyncError, SyncResult};
use super::http;
use super::legacy_sqlite_blob;
use super::legacy_server;
use super::session::Host;
use super::state::{self, Ctx};
use super::types::{KeyChainResponse, ManifestDto, SharedManifestDto, SyncRequest, ALGORITHM_RSA_OAEP_SHA256};
use super::unlock_methods;
use crate::common::error::{VaultError, VaultResult};
use crate::common::secret::from_zeroizing;
use crate::crypto;

/// Whether this device has the account's key chain cached.
pub(crate) async fn has_cached_key_chain(host: &Host) -> SyncResult<bool> {
    Ok(state::get::<String>(host, state::ENCRYPTED_VEK).await?.is_some())
}

/// `GET v2/KeyChain`: the account's key chain, `None` for a legacy account without one.
pub(super) async fn fetch_key_chain(host: &Host) -> SyncResult<Option<KeyChainResponse>> {
    let key_chain = match http::get::<KeyChainResponse>(host, http::KEY_CHAIN_ENDPOINT, false).await {
        Ok(key_chain) => Some(key_chain),
        // LEGACY: a server before 0.33.0 has no `KeyChain`. TODO: remove with `legacy_server.rs`.
        Err(SyncError::Http { status: 404, .. }) => legacy_server::fetch_key_chain(host).await?,
        Err(error) => return Err(error),
    };
    Ok(key_chain.filter(|key_chain| key_chain.encrypted_vek.is_some()))
}

/// Cache the server's key chain; a key the server does not hold is removed.
pub(super) async fn cache_key_chain(host: &Host, key_chain: &KeyChainResponse) -> SyncResult<()> {
    let fields = [
        (state::ENCRYPTED_VEK, &key_chain.encrypted_vek),
        (state::ACCOUNT_PUBLIC_KEY, &key_chain.account_public_key),
        (state::ENCRYPTED_ACCOUNT_PRIVATE_KEY, &key_chain.encrypted_account_private_key),
        (state::SIGNING_PUBLIC_KEY, &key_chain.signing_public_key),
        (state::ENCRYPTED_SIGNING_PRIVATE_KEY, &key_chain.encrypted_signing_private_key),
    ];
    for (key, value) in fields {
        match value {
            Some(value) => state::set(host, key, value).await?,
            None => state::remove(host, key).await?,
        }
    }
    Ok(())
}

/// Clear the cached key chain.
async fn clear_cached_chain(host: &Host) -> SyncResult<()> {
    cache_key_chain(host, &KeyChainResponse::default()).await
}

/// The key a key chain is opened with.
#[derive(Clone, Copy)]
pub(super) enum ChainKey<'a> {
    /// An unlock key with the Account Key encrypted for its unlock method.
    Unlock { unlock_key: &'a str, encrypted_account_key: &'a str },
    /// The Account Key itself, which a login approved on the mobile app hands over.
    Account(&'a str),
}

/// The keys of a key chain this session opened.
pub(super) struct OpenedChain {
    pub vek: SecretString,
    pub account_key: SecretString,
}

/// Open a key chain the server served.
pub(super) async fn open_server_chain(ctx: &mut Ctx, key_chain: &KeyChainResponse, key: ChainKey<'_>) -> SyncResult<OpenedChain> {
    if let ChainKey::Unlock { encrypted_account_key, .. } = key {
        unlock_methods::ensure_known_algorithm(&ctx.host, encrypted_account_key).await?;
    }
    let opened = open_chain(ctx, key, key_chain.encrypted_vek.as_deref().unwrap_or_default(), key_chain.encrypted_account_private_key.as_deref()).await?;
    if let (Some(public_key), Some(private_key)) = (&key_chain.account_public_key, &ctx.account_private_key) {
        ensure_own_key_pair(public_key, private_key.expose_secret())?;
        ctx.account_public_key = Some(public_key.clone());
    }
    Ok(opened)
}

/// Open the key chain cached on this device; `None` when this device holds none.
async fn open_cached_chain(ctx: &mut Ctx, key: ChainKey<'_>) -> SyncResult<Option<OpenedChain>> {
    let Some(encrypted_vek) = state::get::<String>(&ctx.host, state::ENCRYPTED_VEK).await? else { return Ok(None) };
    let encrypted_private_key = state::get::<String>(&ctx.host, state::ENCRYPTED_ACCOUNT_PRIVATE_KEY).await?;
    open_chain(ctx, key, &encrypted_vek, encrypted_private_key.as_deref()).await.map(Some)
}

/// Open a key chain from its encrypted parts.
async fn open_chain(ctx: &mut Ctx, key: ChainKey<'_>, encrypted_vek: &str, encrypted_private_key: Option<&str>) -> SyncResult<OpenedChain> {
    let mut opened = match key {
        ChainKey::Unlock { unlock_key, encrypted_account_key } => crypto::open_key_chain_with_unlock_key(unlock_key, encrypted_account_key, encrypted_vek, None)?,
        // An Account Key the chain rejects is stale (the keys changed since it was handed over), never a wrong password.
        ChainKey::Account(account_key) => crypto::open_key_chain_with_account_key(account_key, encrypted_vek, None).map_err(|error| match error {
            crypto::KeyChainError::AccountKeyRejected => SyncError::KeyOutOfSync,
            other => other.into(),
        })?,
    };
    let account_key = from_zeroizing(std::mem::take(&mut opened.account_key));
    ctx.account_key = Some(account_key.clone());
    if let Some(encrypted) = encrypted_private_key.filter(|e| !e.is_empty()) {
        match crypto::open_account_private_key(encrypted, account_key.expose_secret()) {
            Ok(private_key) => ctx.account_private_key = Some(SecretString::from(private_key.as_str())),
            Err(error) => ctx.warn(format!("[Keys] The account private key did not open; shared grants stay closed. {}", error)).await,
        }
    }
    Ok(OpenedChain { vek: from_zeroizing(std::mem::take(&mut opened.vault_encryption_key)), account_key })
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

/// The key a login hands to `resolveVaultKey`.
enum LoginKey {
    /// An unlock key (in `encryptionKey`) with its unlock method's encrypted Account Key. Without one it is the master
    /// password's: an online unlock sends none, and (LEGACY) neither does a login against a server before 0.33.0.
    Unlock { unlock_key: SecretString, encrypted_account_key: Option<String> },
    /// The Account Key itself (in `accountKey`), which a login approved on the mobile app hands over.
    Account(SecretString),
}

impl LoginKey {
    /// The key of the request: the unlock key when it has one, else the Account Key.
    fn of(request: &SyncRequest) -> SyncResult<Self> {
        match (&request.encryption_key, &request.account_key) {
            (Some(unlock_key), _) => Ok(LoginKey::Unlock { unlock_key: unlock_key.clone(), encrypted_account_key: request.encrypted_account_key.clone() }),
            (None, Some(account_key)) => Ok(LoginKey::Account(account_key.clone())),
            (None, None) => Err(SyncError::VaultLocked),
        }
    }

    /// The login's key itself.
    fn into_secret(self) -> SecretString {
        match self {
            LoginKey::Unlock { unlock_key, .. } => unlock_key,
            LoginKey::Account(account_key) => account_key,
        }
    }

    /// The encrypted Account Key an unlock key opens: the one the login handed over, else the master password's from the
    /// cached unlock methods; `None` for an Account Key.
    async fn encrypted_account_key(&self, host: &Host) -> SyncResult<Option<String>> {
        match self {
            LoginKey::Unlock { encrypted_account_key: Some(encrypted_account_key), .. } => Ok(Some(encrypted_account_key.clone())),
            LoginKey::Unlock { encrypted_account_key: None, .. } => Ok(unlock_methods::password(host).await?.and_then(|password| password.encrypted_account_key)),
            LoginKey::Account(_) => Ok(None),
        }
    }

    /// The key that opens the chain, given the encrypted Account Key from `encrypted_account_key`; `None` for an unlock key without one.
    fn chain_key<'a>(&'a self, encrypted_account_key: Option<&'a str>) -> Option<ChainKey<'a>> {
        match self {
            LoginKey::Unlock { unlock_key, .. } => encrypted_account_key.map(|encrypted_account_key| ChainKey::Unlock { unlock_key: unlock_key.expose_secret(), encrypted_account_key }),
            LoginKey::Account(account_key) => Some(ChainKey::Account(account_key.expose_secret())),
        }
    }
}

/// What a login's key resolved to.
pub(super) enum ResolvedKeys {
    /// The account's key chain opened.
    KeyChain(OpenedChain),
    /// LEGACY: a sqlite-blob account has no key chain, so the login's key is the vault key. TODO: remove with `legacy_sqlite_blob.rs`.
    Legacy(SecretString),
}

/// Open the account's key chain with the key of a login or an online unlock, and cache it with the unlock methods for
/// an offline unlock.
pub(super) async fn resolve_vault_key(ctx: &mut Ctx) -> SyncResult<ResolvedKeys> {
    let login_key = LoginKey::of(&ctx.request)?;
    match fetch_key_chain(&ctx.host).await {
        Ok(Some(key_chain)) => {
            // Refreshed before the chain opens: the master password's encrypted Account Key and each method's algorithm come from it.
            unlock_methods::refresh(ctx).await?;
            let encrypted_account_key = login_key.encrypted_account_key(&ctx.host).await?;
            // An unlock key without one: the server holds a key chain but lists no encrypted Account Key for the master password.
            let chain_key = login_key.chain_key(encrypted_account_key.as_deref()).ok_or(SyncError::KeyOutOfSync)?;
            let opened = open_server_chain(ctx, &key_chain, chain_key).await?;
            cache_key_chain(&ctx.host, &key_chain).await?;
            ctx.log("[Keys] Opened the account's key chain.").await;
            Ok(ResolvedKeys::KeyChain(opened))
        }
        Ok(None) => {
            // LEGACY: a sqlite-blob account has no key chain, so the login's key stays the vault key. TODO: remove once
            // every account has upgraded.
            clear_cached_chain(&ctx.host).await?;
            unlock_methods::refresh(ctx).await?;
            ctx.log("[Keys] The account has no key chain yet (legacy vault); the login's key is the vault key.").await;
            Ok(ResolvedKeys::Legacy(login_key.into_secret()))
        }
        Err(error @ (SyncError::Network(_) | SyncError::Timeout(_) | SyncError::Http { .. })) => {
            // Offline: open the chain this device cached. Without one only the server tells a key chain account from a
            // legacy one, so the error stands.
            ctx.warn(format!("[Keys] Could not fetch the key chain, opening the cached one: {}", error)).await;
            let encrypted_account_key = login_key.encrypted_account_key(&ctx.host).await?;
            let Some(chain_key) = login_key.chain_key(encrypted_account_key.as_deref()) else { return Err(error) };
            open_cached_chain(ctx, chain_key).await?.map(ResolvedKeys::KeyChain).ok_or(error)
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
    if !legacy_sqlite_blob::accept_hierarchy_created_elsewhere(ctx).await? {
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
 * Shared manifests: the grants this account holds.
 */

/// The shared-manifest key records, keyed by manifest id.
pub(crate) async fn shared_manifest_records(ctx: &Ctx) -> SyncResult<HashMap<String, SharedManifestDto>> {
    let Some(ciphertext) = state::get::<String>(&ctx.host, state::SHARED_MANIFESTS).await? else { return Ok(HashMap::new()) };
    let Some(key) = &ctx.encryption_key else { return Ok(HashMap::new()) };
    match crypto::aes_gcm::decrypt_text(&ciphertext, key.expose_secret(), &[]).and_then(|json| serde_json::from_str(&json).map_err(Into::into)) {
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

/// The VEK of every shared manifest this account holds a grant on, keyed by manifest id; decrypted once per run.
pub(crate) async fn open_shared_manifest_veks(ctx: &Ctx) -> SyncResult<HashMap<String, SecretString>> {
    if let Some(cached) = ctx.cached_shared_veks() {
        return Ok(cached);
    }
    let mut veks = HashMap::new();
    for record in shared_manifest_records(ctx).await?.values() {
        if let Some(vek) = open_shared_manifest_vek(ctx, record).await? {
            veks.insert(record.manifest_id.clone(), vek);
        }
    }
    ctx.cache_shared_veks(Some(veks.clone()));
    Ok(veks)
}

/// Whether the grant a manifest was served with is signed by this account itself; a grant signed by anyone else does not open.
pub(crate) fn grant_signed_by_self(dto: &ManifestDto, own_signing_public_key: &str, recipient_public_key: &str, algorithm: &str, encrypted_vek: &str) -> bool {
    let (Some(signer_user_id), Some(signature)) = (dto.grant_signer_user_id.as_deref(), dto.grant_signature.as_deref()) else { return false };
    let message = crypto::signing::grant_message(&dto.manifest_id, dto.key_version, signer_user_id, recipient_public_key, algorithm, encrypted_vek);
    crypto::signing::verify(own_signing_public_key, &message, signature)
}
