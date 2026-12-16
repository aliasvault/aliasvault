//! Key resolution at login, and the cross-device race where another device creates the key hierarchy.

use serde_json::{json, Value};

use super::fake_server::FakeServer;
use super::test_host::{open_schema_db, passkey_method, password_method, request_json, TestHost};
use super::{insert_item, legacy_device, server_with_item, state, ITEM_A, PERSONAL_MANIFEST_ID};
use crate::crypto;
use crate::vault_codec;
use crate::vault_sync::keys::{decrypt_manifest_invitation_name, encrypt_manifest_invitation_name};
use crate::vault_sync::session::SyncSession;
use crate::vault_sync::types::Command;
use secrecy::ExposeSecret;

/// Run `resolveVaultKey` with the Account Key itself, as a login approved on the mobile app hands it over.
fn resolve_vault_key_with_account_key(host: &mut TestHost, account_key: &str) -> Value {
    let mut request = request_json("resolveVaultKey", "", false, 0);
    request["accountKey"] = json!(account_key);
    host.drive(&SyncSession::new(&request.to_string()).unwrap())
}

/// A login approved on the mobile app hands over the Account Key: it opens the server's chain without an unlock key, and
/// the chain and the unlock methods are cached as with a password login.
#[test]
fn resolve_vault_key_opens_the_chain_with_an_account_key() {
    let unlock_key = crypto::aes_gcm::generate_key();
    let hierarchy = crypto::create_account_key_hierarchy(&unlock_key).unwrap();
    let server = FakeServer::new();
    server.borrow_mut().set_vault_key(&hierarchy);
    let mut host = TestHost::new(&hierarchy.account_key);
    host.serve(&server);

    let result = resolve_vault_key_with_account_key(&mut host, &hierarchy.account_key);

    assert_eq!(result["success"], true, "{}", result);
    assert_eq!(result["hasVaultKey"], true);
    assert_eq!(result["encryptionKey"], hierarchy.vault_encryption_key);
    assert_eq!(result["accountKey"], *hierarchy.account_key);
    assert_eq!(host.state[state::ENCRYPTED_VEK], hierarchy.account_keys.encrypted_vek);
    assert_eq!(host.cached_password_record().as_ref(), Some(&hierarchy.account_keys.encrypted_account_key));
}

/// An Account Key the server's chain rejects is stale (the keys changed since the mobile app stored it), never a wrong
/// password, so only a re-login recovers.
#[test]
fn resolve_vault_key_refuses_a_stale_account_key() {
    let hierarchy = crypto::create_account_key_hierarchy(&crypto::aes_gcm::generate_key()).unwrap();
    let server = FakeServer::new();
    server.borrow_mut().set_vault_key(&hierarchy);
    let stale_account_key = crypto::aes_gcm::generate_key();
    let mut host = TestHost::new(&stale_account_key);
    host.serve(&server);

    let result = resolve_vault_key_with_account_key(&mut host, &stale_account_key);

    assert_eq!(result["success"], false, "{}", result);
    assert_eq!(result["logoutReason"], "passwordChanged");
    assert!(!host.state.contains_key(state::ENCRYPTED_VEK), "a chain the key does not open is not cached");
}

/// LEGACY: a sqlite-blob account has no chain, so the Account Key the mobile app handed over is the vault key.
/// TODO: remove once every account has upgraded.
#[test]
fn resolve_vault_key_keeps_the_account_key_for_a_legacy_account() {
    let key = crypto::aes_gcm::generate_key();
    let mut host = TestHost::new(&key);
    host.serve(&FakeServer::new());

    let result = resolve_vault_key_with_account_key(&mut host, &key);

    assert_eq!(result["success"], true, "{}", result);
    assert_eq!(result["hasVaultKey"], false);
    assert_eq!(result["encryptionKey"], *key);
    assert!(result.get("accountKey").is_none());
}

/// Login: the host hands the password-derived key to `resolveVaultKey` and names the master password; the server's chain
/// opens with the password's encrypted Account Key from the unlock methods, is cached for offline unlock, and the VEK
/// comes back as the key to store.
#[test]
fn resolve_vault_key_opens_the_chain_from_the_server() {
    let unlock_key = crypto::aes_gcm::generate_key();
    let hierarchy = crypto::create_account_key_hierarchy(&unlock_key).unwrap();
    let server = FakeServer::new();
    server.borrow_mut().set_vault_key(&hierarchy);
    let mut host = TestHost::new(&unlock_key);
    host.serve(&server);

    let result = host.resolve_vault_key(&unlock_key, password_method());

    assert_eq!(result["success"], true, "{}", result);
    assert_eq!(result["hasVaultKey"], true);
    assert_eq!(result["encryptionKey"], hierarchy.vault_encryption_key);
    assert_eq!(result["accountKey"], *hierarchy.account_key);
    assert_eq!(host.state[state::ENCRYPTED_ACCOUNT_PRIVATE_KEY], hierarchy.account_keys.encrypted_account_private_key);
    assert_eq!(host.cached_password_record().as_ref(), Some(&hierarchy.account_keys.encrypted_account_key));
    assert_eq!(host.state[state::SIGNING_PUBLIC_KEY], hierarchy.account_keys.signing_public_key);
    assert_eq!(host.state[state::ENCRYPTED_SIGNING_PRIVATE_KEY], hierarchy.account_keys.encrypted_signing_private_key);
    assert!(host.store_calls.is_empty(), "resolving a key never touches the stored vault");

    // The operation takes the unlock key only: the Account Key itself is refused, never tried as a fallback.
    let account_key = crypto::decrypt_account_key_with_unlock_key(&hierarchy.account_keys.encrypted_account_key, &unlock_key).unwrap();
    let mut host = TestHost::new(&account_key);
    host.serve(&server);
    let result = host.resolve_vault_key(&account_key, password_method());
    assert_eq!(result["success"], false, "{}", result);
    assert_eq!(result["errorCode"], "E-206");
}

/// A passkey login names its passkey: the chain opens with the encrypted Account Key the server lists for that passkey,
/// and the cache keeps the master password's next to it.
#[test]
fn resolve_vault_key_opens_the_chain_with_the_named_unlock_method() {
    let hierarchy = crypto::create_account_key_hierarchy(&crypto::aes_gcm::generate_key()).unwrap();
    let passkey_unlock_key = crypto::aes_gcm::generate_key();
    let passkey_encrypted_account_key = crypto::encrypt_account_key_with_unlock_key(&hierarchy.account_key, &passkey_unlock_key).unwrap();
    let server = FakeServer::new();
    server.borrow_mut().set_vault_key(&hierarchy);
    server.borrow_mut().passkeys.push(json!({ "type": "passkey", "credentialId": "cred-1", "encryptedAccountKey": passkey_encrypted_account_key, "encryptedAccountKeyAlgorithm": "aes256-gcm" }));
    let mut host = TestHost::new(&passkey_unlock_key);
    host.serve(&server);

    let result = host.resolve_vault_key(&passkey_unlock_key, passkey_method("cred-1"));

    assert_eq!(result["success"], true, "{}", result);
    assert_eq!(result["encryptionKey"], hierarchy.vault_encryption_key);
    assert_eq!(host.cached_password_record().as_ref(), Some(&hierarchy.account_keys.encrypted_account_key));

    // The passkey's unlock key does not open the master password's encrypted Account Key.
    assert_eq!(host.resolve_vault_key(&passkey_unlock_key, password_method())["errorCode"], "E-206");

    // A passkey the server does not list has no encrypted Account Key to open: only a re-login recovers.
    let result = host.resolve_vault_key(&passkey_unlock_key, passkey_method("cred-2"));
    assert_eq!(result["logoutReason"], "passwordChanged", "{}", result);
}

/// An unlock key without the unlock method it belongs to is refused, never taken as the master password's.
#[test]
fn resolve_vault_key_refuses_an_unlock_key_without_its_unlock_method() {
    let unlock_key = crypto::aes_gcm::generate_key();
    let hierarchy = crypto::create_account_key_hierarchy(&unlock_key).unwrap();
    let server = FakeServer::new();
    server.borrow_mut().set_vault_key(&hierarchy);
    let mut host = TestHost::new(&unlock_key);
    host.serve(&server);

    let mut request = request_json("resolveVaultKey", "", false, 0);
    request["unlockKey"] = json!(*unlock_key);
    let result = host.drive(&SyncSession::new(&request.to_string()).unwrap());

    assert_eq!(result["success"], false, "{}", result);
    assert!(result.get("encryptionKey").is_none());

    // `encryptionKey` carries the vault key, so an unlock key there is never taken as the login's.
    let mut request = request_json("resolveVaultKey", &unlock_key, false, 0);
    request["unlockMethod"] = password_method();
    let result = host.drive(&SyncSession::new(&request.to_string()).unwrap());
    assert_eq!(result["success"], false, "{}", result);
    assert!(result.get("encryptionKey").is_none());
}

/// A legacy account has no chain: the password-derived key is the vault key and any stale cached chain is dropped. Its
/// password is still cached as an unlock method, without an encrypted Account Key, for the derivation parameters.
#[test]
fn resolve_vault_key_keeps_the_unlock_key_for_a_legacy_account() {
    let unlock_key = crypto::aes_gcm::generate_key();
    let mut host = TestHost::new(&unlock_key);
    host.serve(&FakeServer::new());
    host.set_state(state::ENCRYPTED_VEK, json!("stale"));

    let result = host.resolve_vault_key(&unlock_key, password_method());

    assert_eq!(result["success"], true, "{}", result);
    assert_eq!(result["hasVaultKey"], false);
    assert_eq!(result["encryptionKey"], *unlock_key);
    assert!(!host.state.contains_key(state::ENCRYPTED_VEK));
    assert_eq!(host.cached_password_record(), None);
    assert_eq!(host.state[state::UNLOCK_METHODS]["methods"][0]["unlockKeyDerivationParams"]["salt"], "salt");
}

/// Offline (a re-login after a forced logout), the cached chain opens with the named unlock method's cached encrypted Account Key.
#[test]
fn resolve_vault_key_opens_the_cached_chain_when_the_server_is_unreachable() {
    let unlock_key = crypto::aes_gcm::generate_key();
    let hierarchy = crypto::create_account_key_hierarchy(&unlock_key).unwrap();
    let passkey_unlock_key = crypto::aes_gcm::generate_key();
    let passkey_encrypted_account_key = crypto::encrypt_account_key_with_unlock_key(&hierarchy.account_key, &passkey_unlock_key).unwrap();
    let mut host = TestHost::new(&unlock_key);
    host.cache_password(Some(&hierarchy.account_keys.encrypted_account_key), "salt", Some("r1"));
    let mut methods = host.state[state::UNLOCK_METHODS].clone();
    methods["methods"].as_array_mut().unwrap().push(json!({ "type": "passkey", "credentialId": "cred-1", "encryptedAccountKey": passkey_encrypted_account_key }));
    host.set_state(state::UNLOCK_METHODS, methods);
    host.set_state(state::ENCRYPTED_VEK, json!(hierarchy.account_keys.encrypted_vek));

    let result = host.resolve_vault_key(&unlock_key, password_method());

    assert_eq!(result["success"], true, "{}", result);
    assert_eq!(result["hasVaultKey"], true);
    assert_eq!(result["encryptionKey"], hierarchy.vault_encryption_key);

    // A cached passkey opens the same cached chain with its own encrypted Account Key.
    assert_eq!(host.resolve_vault_key(&passkey_unlock_key, passkey_method("cred-1"))["encryptionKey"], hierarchy.vault_encryption_key);

    // The Account Key a login approved on the mobile app hands over opens the cached chain too.
    assert_eq!(resolve_vault_key_with_account_key(&mut host, &hierarchy.account_key)["encryptionKey"], hierarchy.vault_encryption_key);
}

/// Without a cached chain an unreachable server fails the login: only the server tells a key chain account from a legacy
/// one, and taking the login's key as the vault key would start a legacy session for a key chain account.
#[test]
fn resolve_vault_key_fails_when_the_server_is_unreachable_and_no_chain_is_cached() {
    let unlock_key = crypto::aes_gcm::generate_key();
    let hierarchy = crypto::create_account_key_hierarchy(&unlock_key).unwrap();
    let mut host = TestHost::new(&unlock_key);

    let result = host.resolve_vault_key(&unlock_key, password_method());

    assert_eq!(result["success"], false, "{}", result);
    assert!(result.get("encryptionKey").is_none());
    assert_eq!(resolve_vault_key_with_account_key(&mut host, &hierarchy.account_key)["success"], false);
}

/// A key that does not open the chain is a rejected unlock key (E-206); a chain whose VEK does not open under its
/// own account key is damage, not a wrong password (E-207); an unknown encryption algorithm asks for an app update.
#[test]
fn resolve_vault_key_tells_the_failure_modes_apart() {
    let unlock_key = crypto::aes_gcm::generate_key();
    let hierarchy = crypto::create_account_key_hierarchy(&unlock_key).unwrap();
    let server = FakeServer::new();
    server.borrow_mut().set_vault_key(&hierarchy);

    let wrong_key = crypto::aes_gcm::generate_key();
    let mut host = TestHost::new(&wrong_key);
    host.serve(&server);
    let result = host.resolve_vault_key(&wrong_key, password_method());
    assert_eq!(result["errorCode"], "E-206", "{}", result);
    assert!(result.get("encryptionKey").is_none());

    let mut damaged = hierarchy.clone();
    damaged.account_keys.encrypted_vek = crypto::encrypt_key(&crypto::aes_gcm::generate_key(), &crypto::aes_gcm::generate_key(), crypto::aad::PERSONAL_VEK).unwrap();
    server.borrow_mut().set_vault_key(&damaged);
    let mut host = TestHost::new(&unlock_key);
    host.serve(&server);
    assert_eq!(host.resolve_vault_key(&unlock_key, password_method())["errorCode"], "E-207");

    server.borrow_mut().set_vault_key(&hierarchy);
    server.borrow_mut().vault_key["algorithm"] = json!("future-x");
    let mut host = TestHost::new(&unlock_key);
    host.serve(&server);
    let result = host.resolve_vault_key(&unlock_key, password_method());
    assert_eq!(result["logoutReason"], "vaultVersionIncompatible", "{}", result);
    assert!(!host.state.contains_key(state::ENCRYPTED_VEK), "no key chain is cached that this build cannot open");
}

/// The cross-device race: this device logged in while the account was legacy (no cached chain, unlock key session), and
/// another device created the hierarchy since. The pull accepts it, and the stored vault reaches the host
/// together with the VEK it is now encrypted under.
#[test]
fn a_hierarchy_created_on_another_device_is_accepted_on_the_next_pull() {
    let unlock_key = crypto::aes_gcm::generate_key();
    let hierarchy = crypto::create_account_key_hierarchy(&unlock_key).unwrap();
    let vek = hierarchy.vault_encryption_key.clone();
    let server = server_with_item(&vek);
    server.borrow_mut().set_vault_key(&hierarchy);
    let mut host = TestHost::new(&unlock_key);
    host.serve(&server);

    let result = host.sync();

    assert_eq!(result["success"], true, "{}", result);
    assert_eq!(host.vault_key, vek, "the store carried the VEK, so the host switched to it before opening the blob");
    assert!(matches!(&host.store_calls[0], Command::VaultStore { encryption_key: Some(key), .. } if key.expose_secret() == vek));
    assert_eq!(host.item_names(), vec!["Server item"]);
    assert_eq!(host.cached_password_record().as_ref(), Some(&hierarchy.account_keys.encrypted_account_key));
    assert_eq!(host.state[state::ACCOUNT_PUBLIC_KEY], hierarchy.account_keys.account_public_key);
    assert_eq!(host.rekeyed_stores, 1, "the chain is cached before the vault is stored under the VEK");
}

/// The sync trusts the key it is given: a device with a cached chain is never probed, and an unlock key handed to it
/// is not silently upgraded. Resolving the key is the host's job.
#[test]
fn a_device_with_a_cached_chain_is_not_probed_and_its_session_key_is_left_alone() {
    let unlock_key = crypto::aes_gcm::generate_key();
    let hierarchy = crypto::create_account_key_hierarchy(&unlock_key).unwrap();
    let vek = hierarchy.vault_encryption_key.clone();
    let server = FakeServer::new();
    let db = open_schema_db();
    server.borrow_mut().publish(&db, &vek, &vault_codec::generate_manifest_salt(), 4);
    let mut host = TestHost::new(&vek);
    host.serve(&server);
    host.store_local_as_blob();
    host.cache_password(Some(&hierarchy.account_keys.encrypted_account_key), "salt", None);
    host.set_state(state::ENCRYPTED_VEK, json!(hierarchy.account_keys.encrypted_vek));
    host.set_state(state::SERVER_MANIFEST_REVISIONS, json!({ PERSONAL_MANIFEST_ID: 3 }));

    host.sync_as(&unlock_key);

    assert!(host.store_calls.iter().all(|c| matches!(c, Command::VaultStore { encryption_key: None, .. })), "no key swap reaches the host");
    assert!(host.requests_to("KeyChain").is_empty(), "a device with a cached chain is never probed");
}

/// A legacy account (unlock key session, no chain) is probed for a vault key only when the sync pulls or pushes,
/// and then once per run.
#[test]
fn a_legacy_account_is_probed_for_a_vault_key_only_when_it_pulls_or_pushes() {
    let unlock_key = crypto::aes_gcm::generate_key();
    let server = FakeServer::new();
    server.borrow_mut().publish_contentless_personal(3);
    let mut host = legacy_device(&unlock_key, &server, |_| {});

    let result = host.sync();
    assert_eq!(result["success"], true, "{}", result);
    assert!(host.requests_to("KeyChain").is_empty(), "clean and in sync: not probed");

    host.edit(|db| insert_item(db, ITEM_A, "Local item"));
    let result = host.sync();
    assert_eq!(result["success"], true, "{}", result);
    assert_eq!(host.requests_to("KeyChain").len(), 1, "dirty: probed once");
}

#[test]
fn manifest_invitation_name_is_bound_to_its_manifest() {
    let pair = crypto::generate_rsa_key_pair().unwrap();
    let ciphertext = encrypt_manifest_invitation_name("Family", "A", &pair.public_key).unwrap();
    assert_eq!(decrypt_manifest_invitation_name(&ciphertext, "a", &pair.private_key).unwrap(), "Family");
    assert!(decrypt_manifest_invitation_name(&ciphertext, "b", &pair.private_key).is_err());
}
