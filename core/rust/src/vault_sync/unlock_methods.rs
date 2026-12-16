//! The account's unlock methods, cached so a locked vault can be unlocked offline with any of them. Each method holds
//! the Account Key encrypted for it; the master password's also holds its key derivation parameters. The engine is the
//! only writer of state `unlockMethods`; hosts read it as-is.

use serde_json::Value;

use super::errors::{SyncError, SyncResult};
use super::http;
use super::legacy_server;
use super::session::Host;
use super::state::{self, Ctx};
use super::types::{StatusResponse, UnlockKeyDerivationParams, UnlockMethod, UnlockMethodRef, UnlockMethods, ALGORITHM_AES256_GCM};
use crate::crypto::tokens::SUPPORTED_ACCOUNT_KEY_ALGORITHMS;

/// The `UnlockMethodType` token of the master password.
pub(crate) const PASSWORD: &str = "password";

/// The cached unlock methods; `None` before the first refresh or when the cached value does not parse.
pub(crate) async fn cached(host: &Host) -> SyncResult<Option<UnlockMethods>> {
    Ok(state::get::<Value>(host, state::UNLOCK_METHODS).await?.and_then(|value| serde_json::from_value(value).ok()))
}

/// The cached master password method; `None` when this device holds none.
pub(crate) async fn password(host: &Host) -> SyncResult<Option<UnlockMethod>> {
    match cached(host).await? {
        Some(methods) => Ok(methods.methods.into_iter().find(|method| method.method_type == PASSWORD)),
        None => legacy_password(host).await,
    }
}

/// The cached unlock method `method` names; `None` when this device holds none.
pub(crate) async fn find(host: &Host, method: &UnlockMethodRef) -> SyncResult<Option<UnlockMethod>> {
    if method.method_type == PASSWORD {
        return password(host).await;
    }
    let methods = cached(host).await?.map(|methods| methods.methods).unwrap_or_default();
    Ok(methods.into_iter().find(|cached| cached.method_type == method.method_type && cached.credential_id == method.credential_id))
}

/// LEGACY: the master password's encrypted Account Key and derivation parameters as a device cached them before the
/// unlock method cache was added in 0.33.0. Read only until the device's first refresh, whose `store` removes them.
/// TODO: remove once every device has refreshed its unlock methods (0.33.0+), together with everything marked
/// "remove with Rust `legacy_password`":
/// - Rust: the two state keys in state.rs, their removal in `store`, the fallback in `update_password`, and the test in tests/unlock_methods.rs.
/// - core/client: the fallback in UnlockMethodCache.ts and the two old keys in StorageKeys.ts.
/// - iOS: the legacy state keys and their mapping in VaultSyncEngine.swift, the fallback in VaultStore+Crypto.swift, the cleanup in VaultStore+Cache.swift and the key in VaultConstants.swift.
/// - Android: the legacy state keys and their mapping in VaultSyncEngine.kt, the fallback in VaultCrypto.kt, `getKeyDerivationParams`/`removeKeyDerivationParams` in StorageProvider.kt and AndroidStorageProvider.kt, and the legacy tests in VaultCryptoPasswordUnlockMethodTest.kt.
async fn legacy_password(host: &Host) -> SyncResult<Option<UnlockMethod>> {
    let encrypted_account_key = state::get::<String>(host, state::ENCRYPTED_ACCOUNT_KEY).await?;
    let params = state::get::<Value>(host, state::UNLOCK_KEY_DERIVATION_PARAMS).await?.and_then(|value| serde_json::from_value::<UnlockKeyDerivationParams>(value).ok());
    if encrypted_account_key.is_none() && params.is_none() {
        return Ok(None);
    }
    let algorithm = encrypted_account_key.as_ref().map(|_| ALGORITHM_AES256_GCM.to_string());
    Ok(Some(UnlockMethod { method_type: PASSWORD.to_string(), encrypted_account_key, encrypted_account_key_algorithm: algorithm, unlock_key_derivation_params: params, ..Default::default() }))
}

/// Read the unlock methods from the server and cache them.
pub(crate) async fn refresh(ctx: &mut Ctx) -> SyncResult<()> {
    match http::get::<UnlockMethods>(&ctx.host, http::UNLOCK_METHODS_ENDPOINT, false).await {
        Ok(methods) => store(&ctx.host, &methods).await,
        // LEGACY: a server before 0.33.0 has no `UnlockMethod`. TODO: remove with `legacy_server.rs`.
        Err(SyncError::Http { status: 404, .. }) => legacy_server::refresh_unlock_methods(ctx).await,
        Err(error) => Err(error),
    }
}

/// Refuse an unlock method whose Account Key is encrypted with an algorithm this build cannot open, so the user is asked
/// to update the app instead of seeing a wrong password.
pub(crate) fn ensure_known_algorithm(method: &UnlockMethod) -> SyncResult<()> {
    match method.encrypted_account_key_algorithm.as_deref() {
        Some(algorithm) if !SUPPORTED_ACCOUNT_KEY_ALGORITHMS.contains(&algorithm) => Err(SyncError::VaultVersionIncompatible(format!("the Account Key is encrypted with '{}', which this app cannot open; update the app", algorithm))),
        // No algorithm given: opening the key decides.
        _ => Ok(()),
    }
}

/// Refresh the cache when the status reports a revision it does not hold. A failed refresh keeps the cache for the next
/// status check to try again.
pub(crate) async fn refresh_if_changed(ctx: &mut Ctx, status: &StatusResponse) -> SyncResult<()> {
    let Some(revision) = &status.unlock_methods_revision else { return Ok(()) };
    if cached(&ctx.host).await?.and_then(|methods| methods.revision).as_ref() == Some(revision) {
        return Ok(());
    }
    if let Err(error) = refresh(ctx).await {
        ctx.warn(format!("[UnlockMethods] Could not refresh the cached unlock methods: {}", error)).await;
    }
    Ok(())
}

/// Cache the master password's new encrypted Account Key, which this device just stored on the server.
pub(crate) async fn store_password_record(host: &Host, encrypted_account_key: &str) -> SyncResult<()> {
    update_password(host, true, |password| {
        password.encrypted_account_key = Some(encrypted_account_key.to_string());
        password.encrypted_account_key_algorithm = Some(ALGORITHM_AES256_GCM.to_string());
    })
    .await
}

/// Cache the master password's new encrypted Account Key and derivation parameters, which the host just stored on the server.
pub(crate) async fn store_password(host: &Host, encrypted_account_key: &str, params: UnlockKeyDerivationParams) -> SyncResult<()> {
    update_password(host, true, |password| {
        password.encrypted_account_key = Some(encrypted_account_key.to_string());
        password.encrypted_account_key_algorithm = Some(ALGORITHM_AES256_GCM.to_string());
        password.unlock_key_derivation_params = Some(params);
    })
    .await
}

/// Cache the master password after a key rotation. The server dropped every other method, as they encrypt the old Account Key.
pub(crate) async fn store_rotated_password(host: &Host, encrypted_account_key: &str, account_key_version: i64, params: UnlockKeyDerivationParams) -> SyncResult<()> {
    update_password(host, false, |password| {
        password.encrypted_account_key = Some(encrypted_account_key.to_string());
        password.encrypted_account_key_algorithm = Some(ALGORITHM_AES256_GCM.to_string());
        password.account_key_version = account_key_version;
        password.unlock_key_derivation_params = Some(params);
    })
    .await
}

/// Change the cached master password and clear the revision, so the next status check replaces the cache with the server's.
async fn update_password(host: &Host, keep_other_methods: bool, update: impl FnOnce(&mut UnlockMethod)) -> SyncResult<()> {
    let mut methods = match cached(host).await? {
        Some(methods) => methods,
        // LEGACY: a device that has not refreshed yet keeps its old password record. TODO: remove with `legacy_password`.
        None => UnlockMethods { methods: legacy_password(host).await?.into_iter().collect(), ..Default::default() },
    };
    if !keep_other_methods {
        methods.methods.retain(|method| method.method_type == PASSWORD);
    }
    if !methods.methods.iter().any(|method| method.method_type == PASSWORD) {
        methods.methods.insert(0, UnlockMethod { method_type: PASSWORD.to_string(), ..Default::default() });
    }
    if let Some(password) = methods.methods.iter_mut().find(|method| method.method_type == PASSWORD) {
        update(password);
    }
    methods.revision = None;
    store(host, &methods).await
}

/// Cache `methods`, replacing the LEGACY state that held the master password's record and derivation parameters.
pub(super) async fn store(host: &Host, methods: &UnlockMethods) -> SyncResult<()> {
    state::set(host, state::UNLOCK_METHODS, methods).await?;
    // LEGACY: the old keys `legacy_password` reads are now replaced. TODO: remove with `legacy_password`.
    state::remove(host, state::ENCRYPTED_ACCOUNT_KEY).await?;
    state::remove(host, state::UNLOCK_KEY_DERIVATION_PARAMS).await
}
