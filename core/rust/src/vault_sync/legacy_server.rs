//! LEGACY: fallbacks for a server before 0.33.0, which has no `GET v2/KeyChain` or `GET v2/UnlockMethod` and serves the
//! key chain bundled with the master password's encrypted Account Key and derivation parameters at
//! `GET v2/VaultKey/Password`. TODO: remove this module once the minimum server is 0.33.0+, together with the call sites
//! labelled "remove with `legacy_server.rs`" in the other modules.

use serde::Deserialize;

use super::errors::{SyncError, SyncResult};
use super::http;
use super::session::Host;
use super::state::Ctx;
use super::types::{KeyChainResponse, UnlockKeyDerivationParams, UnlockMethod, UnlockMethods};
use super::unlock_methods;

/// `GET v2/VaultKey/Password`.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct VaultKeyGetResponse {
    #[serde(default)]
    vault_key: Option<VaultKeyResponse>,
}

/// The key chain with the master password's encrypted Account Key and derivation parameters.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct VaultKeyResponse {
    #[serde(default)]
    encrypted_account_key: String,
    #[serde(default)]
    algorithm: String,
    #[serde(default)]
    encrypted_account_private_key: Option<String>,
    #[serde(default)]
    account_public_key: Option<String>,
    #[serde(default)]
    signing_public_key: Option<String>,
    #[serde(default)]
    encrypted_signing_private_key: Option<String>,
    #[serde(default)]
    encrypted_vek: Option<String>,
    #[serde(default)]
    key_version: i64,
    #[serde(default)]
    salt: Option<String>,
    #[serde(default)]
    encryption_type: Option<String>,
    #[serde(default)]
    encryption_settings: Option<String>,
}

impl VaultKeyResponse {
    /// The account-wide key chain in this response.
    fn key_chain(&self) -> KeyChainResponse {
        KeyChainResponse {
            encrypted_vek: self.encrypted_vek.clone(),
            key_version: self.key_version,
            account_public_key: self.account_public_key.clone(),
            encrypted_account_private_key: self.encrypted_account_private_key.clone(),
            signing_public_key: self.signing_public_key.clone(),
            encrypted_signing_private_key: self.encrypted_signing_private_key.clone(),
        }
    }

    /// The master password's derivation parameters, when the server sent them.
    fn unlock_key_derivation_params(&self) -> Option<UnlockKeyDerivationParams> {
        Some(UnlockKeyDerivationParams { salt: self.salt.clone()?, encryption_type: self.encryption_type.clone()?, encryption_settings: self.encryption_settings.clone()? })
    }
}

/// `GET v2/VaultKey/Password`, `None` when the server holds none.
async fn fetch_vault_key(host: &Host) -> SyncResult<Option<VaultKeyResponse>> {
    match http::get::<VaultKeyGetResponse>(host, http::VAULT_KEY_PASSWORD_ENDPOINT, false).await {
        Ok(response) => Ok(response.vault_key),
        Err(SyncError::Http { status: 404, .. }) => Ok(None),
        Err(error) => Err(error),
    }
}

/// The key chain in `GET v2/VaultKey/Password`, `None` when the server holds none.
pub(super) async fn fetch_key_chain(host: &Host) -> SyncResult<Option<KeyChainResponse>> {
    Ok(fetch_vault_key(host).await?.map(|vault_key| vault_key.key_chain()))
}

/// Cache the master password from `GET v2/VaultKey/Password`; a legacy account without a key chain gets the login's
/// derivation parameters, and without any parameters the cache is kept.
pub(super) async fn refresh_unlock_methods(ctx: &mut Ctx) -> SyncResult<()> {
    let vault_key = fetch_vault_key(&ctx.host).await?;
    let Some(params) = vault_key.as_ref().and_then(|vault_key| vault_key.unlock_key_derivation_params()).or_else(|| ctx.request.unlock_key_derivation_params.clone()) else { return Ok(()) };
    let vault_key = vault_key.filter(|vault_key| vault_key.encrypted_vek.is_some());
    let password = UnlockMethod {
        method_type: unlock_methods::PASSWORD.to_string(),
        encrypted_account_key: vault_key.as_ref().map(|vault_key| vault_key.encrypted_account_key.clone()),
        encrypted_account_key_algorithm: vault_key.as_ref().map(|vault_key| vault_key.algorithm.clone()),
        unlock_key_derivation_params: Some(params),
        ..Default::default()
    };
    unlock_methods::store(&ctx.host, &UnlockMethods { methods: vec![password], ..Default::default() }).await
}
