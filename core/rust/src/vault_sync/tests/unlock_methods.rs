//! The cached unlock methods: refreshed when the server's revision changes, kept when a refresh fails, and (LEGACY)
//! read from and replaced over the state a device cached before them.

use serde_json::json;

use super::fake_server::FakeServer;
use super::state;
use super::test_host::{password_method, request_json, TestHost};
use super::server_with_item;
use crate::crypto;
use crate::vault_sync::session::SyncSession;

/// A sync caches the unlock methods when the status reports a revision this device does not hold, and only then.
#[test]
fn a_sync_caches_the_unlock_methods_once_per_server_revision() {
    let vek = crypto::aes_gcm::generate_key();
    let server = server_with_item(&vek);
    let mut host = TestHost::logged_in(&vek, &server);

    assert_eq!(host.sync()["success"], true);
    assert_eq!(host.requests_to("UnlockMethod").len(), 1);
    assert_eq!(host.state[state::UNLOCK_METHODS]["methods"][0]["type"], "password");

    assert_eq!(host.sync()["success"], true);
    assert_eq!(host.requests_to("UnlockMethod").len(), 1, "an unchanged revision is not fetched again");

    server.borrow_mut().passkeys.push(json!({ "type": "passkey", "encryptedName": "encrypted-name", "credentialId": "cred-1", "relyingPartyId": "localhost", "encryptedAccountKey": "passkey-record" }));
    assert_eq!(host.run("statusCheck")["success"], true);
    assert_eq!(host.requests_to("UnlockMethod").len(), 2, "a status check picks up a passkey added on another device");
    assert_eq!(host.state[state::UNLOCK_METHODS]["methods"][1]["credentialId"], "cred-1");
    assert_eq!(host.state[state::UNLOCK_METHODS]["methods"][1]["relyingPartyId"], "localhost");
    assert_eq!(host.state[state::UNLOCK_METHODS]["methods"][1]["encryptedName"], "encrypted-name");
}

/// The unlock methods are a cache: a refresh that fails keeps the cached ones and does not fail the sync.
#[test]
fn a_failed_unlock_methods_refresh_keeps_the_cache() {
    let vek = crypto::aes_gcm::generate_key();
    let server = server_with_item(&vek);
    let mut host = TestHost::logged_in(&vek, &server);
    host.cache_password(Some("cached-record"), "salt", Some("old-revision"));
    host.responders.insert(0, Box::new(|method, path, _| if method == "GET" && path == "UnlockMethod" { Some((500, json!({}))) } else { None }));

    let result = host.sync();

    assert_eq!(result["success"], true, "{}", result);
    assert_eq!(host.cached_password_record().as_deref(), Some("cached-record"));
    assert_eq!(host.state[state::UNLOCK_METHODS]["revision"], "old-revision");
}

/// `refreshUnlockMethods` caches the server's list as-is, and reports a failure instead of keeping quiet.
#[test]
fn the_refresh_operation_caches_the_server_list_and_reports_failures() {
    let unlock_key = crypto::aes_gcm::generate_key();
    let hierarchy = crypto::create_account_key_hierarchy(&unlock_key).unwrap();
    let server = FakeServer::new();
    server.borrow_mut().set_vault_key(&hierarchy);
    let mut host = TestHost::new(&unlock_key);
    host.serve(&server);

    assert_eq!(host.run("refreshUnlockMethods")["success"], true);
    assert_eq!(host.state[state::UNLOCK_METHODS]["revision"], server.borrow().unlock_methods()["revision"]);
    assert_eq!(host.cached_password_record().as_ref(), Some(&hierarchy.account_keys.encrypted_account_key));

    server.borrow_mut().faults.unreachable = true;
    assert_eq!(host.run("refreshUnlockMethods")["success"], false);
    assert_eq!(host.cached_password_record().as_ref(), Some(&hierarchy.account_keys.encrypted_account_key), "a failed refresh keeps the cache");
}

/// LEGACY: a device that cached the master password's record and derivation parameters before the unlock method cache
/// still opens its chain offline with them; the first refresh replaces them. TODO: remove with `legacy_password`
/// (unlock_methods.rs).
#[test]
fn a_device_with_the_state_from_before_the_unlock_method_cache_keeps_working() {
    let unlock_key = crypto::aes_gcm::generate_key();
    let hierarchy = crypto::create_account_key_hierarchy(&unlock_key).unwrap();
    let mut host = TestHost::new(&unlock_key);
    host.set_state(state::ENCRYPTED_ACCOUNT_KEY, json!(hierarchy.account_keys.encrypted_account_key));
    host.set_state(state::UNLOCK_KEY_DERIVATION_PARAMS, json!({ "salt": "salt", "encryptionType": "Argon2Id", "encryptionSettings": "{}" }));
    host.set_state(state::ENCRYPTED_VEK, json!(hierarchy.account_keys.encrypted_vek));

    let result = host.resolve_vault_key(&unlock_key, password_method());
    assert_eq!(result["encryptionKey"], hierarchy.vault_encryption_key, "{}", result);

    let server = FakeServer::new();
    server.borrow_mut().set_vault_key(&hierarchy);
    host.serve(&server);
    assert_eq!(host.run("refreshUnlockMethods")["success"], true);
    assert_eq!(host.cached_password_record().as_ref(), Some(&hierarchy.account_keys.encrypted_account_key));
    assert!(!host.state.contains_key(state::ENCRYPTED_ACCOUNT_KEY) && !host.state.contains_key(state::UNLOCK_KEY_DERIVATION_PARAMS));
}

/// LEGACY: a server before 0.33.0 lists no unlock methods, so login caches the master password from its key chain
/// response, and a sync never asks for them; a legacy account without a key chain gets the login's derivation
/// parameters. TODO: remove once the minimum server is 0.33.0+.
#[test]
fn a_server_before_0_33_0_gets_the_password_from_the_chain_response() {
    let unlock_key = crypto::aes_gcm::generate_key();
    let hierarchy = crypto::create_account_key_hierarchy(&unlock_key).unwrap();
    let server = FakeServer::new();
    server.borrow_mut().set_vault_key(&hierarchy);
    server.borrow_mut().before_0_33_0 = true;
    server.borrow_mut().publish_contentless_personal(1);
    let mut host = TestHost::new(&unlock_key);
    host.serve(&server);

    let mut request = request_json("resolveVaultKey", "", false, 0);
    request["unlockKey"] = json!(*unlock_key);
    request["unlockMethod"] = password_method();
    request["unlockKeyDerivationParams"] = json!({ "salt": "login-salt", "encryptionType": "Argon2Id", "encryptionSettings": "{}" });
    let result = host.drive(&SyncSession::new(&request.to_string()).unwrap());

    assert_eq!(result["success"], true, "{}", result);
    assert_eq!(host.cached_password_record().as_ref(), Some(&hierarchy.account_keys.encrypted_account_key));
    assert_eq!(host.state[state::UNLOCK_METHODS]["methods"][0]["unlockKeyDerivationParams"]["salt"], "salt", "the server's parameters win");

    let requests_before = host.requests_to("UnlockMethod").len();
    host.sync_as(&hierarchy.vault_encryption_key);
    assert_eq!(host.requests_to("UnlockMethod").len(), requests_before, "a status without a revision asks for no unlock methods");

    let server = FakeServer::new();
    server.borrow_mut().before_0_33_0 = true;
    let mut host = TestHost::new(&unlock_key);
    host.serve(&server);
    let result = host.drive(&SyncSession::new(&request.to_string()).unwrap());
    assert_eq!(result["hasVaultKey"], false, "{}", result);
    assert_eq!(host.cached_password_record(), None);
    assert_eq!(host.state[state::UNLOCK_METHODS]["methods"][0]["unlockKeyDerivationParams"]["salt"], "login-salt", "a legacy account gets the login's parameters");
}

/// After a password change the host hands the new record and derivation parameters to the engine: the passkeys stay,
/// and the next sync passes the salt check against the server's new salt and replaces the cache with the server's.
#[test]
fn a_stored_password_survives_until_the_next_sync_replaces_the_cache() {
    let vek = crypto::aes_gcm::generate_key();
    let server = server_with_item(&vek);
    server.borrow_mut().srp_salt = "new-salt".to_string();
    let mut host = TestHost::logged_in(&vek, &server);
    host.cache_password(Some("old-record"), "old-salt", Some("r1"));
    let mut methods = host.state[state::UNLOCK_METHODS].clone();
    methods["methods"].as_array_mut().unwrap().push(json!({ "type": "passkey", "credentialId": "cred-1", "encryptedAccountKey": "passkey-record" }));
    host.set_state(state::UNLOCK_METHODS, methods);

    let mut request = request_json("storePasswordUnlockMethod", &vek, false, 0);
    request["encryptedAccountKey"] = json!("new-record");
    request["unlockKeyDerivationParams"] = json!({ "salt": "new-salt", "encryptionType": "Argon2Id", "encryptionSettings": "{}" });
    assert_eq!(host.drive(&SyncSession::new(&request.to_string()).unwrap())["success"], true);

    assert_eq!(host.cached_password_record().as_deref(), Some("new-record"));
    assert_eq!(host.state[state::UNLOCK_METHODS]["methods"][1]["credentialId"], "cred-1", "a password change keeps the passkeys");
    assert!(host.state[state::UNLOCK_METHODS]["revision"].is_null());

    let result = host.sync();
    assert_eq!(result["success"], true, "{}", result);
    assert_eq!(host.state[state::UNLOCK_METHODS]["revision"], server.borrow().unlock_methods()["revision"]);
}

/// A refresh never lowers the cached master password's key derivation settings, which the login check refuses weaker
/// settings against (E-107): a weaker, unreadable or missing master password keeps the cached one, a stronger one replaces it.
#[test]
fn a_refresh_never_weakens_the_cached_password_derivation_settings() {
    const STRONG: &str = r#"{"DegreeOfParallelism":1,"MemorySize":65536,"Iterations":5}"#;
    const WEAK: &str = r#"{"DegreeOfParallelism":1,"MemorySize":19456,"Iterations":2}"#;
    const STRONGER: &str = r#"{"DegreeOfParallelism":1,"MemorySize":131072,"Iterations":5}"#;
    let unlock_key = crypto::aes_gcm::generate_key();
    let hierarchy = crypto::create_account_key_hierarchy(&unlock_key).unwrap();
    let server = FakeServer::new();
    server.borrow_mut().set_vault_key(&hierarchy);
    let mut host = TestHost::new(&unlock_key);
    host.serve(&server);
    let password = |record: &str, settings: &str| json!({ "type": "password", "encryptedAccountKey": record, "unlockKeyDerivationParams": { "salt": "salt", "encryptionType": "Argon2IdHkdf", "encryptionSettings": settings } });
    let passkey = json!({ "type": "passkey", "credentialId": "cred-1", "encryptedAccountKey": "passkey-record" });
    host.set_state(state::UNLOCK_METHODS, json!({ "revision": "cached", "methods": [password("cached-record", STRONG)] }));

    let serve = |host: &mut TestHost, methods: serde_json::Value| {
        let response = json!({ "revision": "served", "passkeysAvailable": true, "methods": methods });
        host.responders.insert(0, Box::new(move |method, path, _| if method == "GET" && path == "UnlockMethod" { Some((200, response.clone())) } else { None }));
        assert_eq!(host.run("refreshUnlockMethods")["success"], true);
    };

    for (case, methods) in [("weaker", json!([password("served-record", WEAK), passkey])), ("unreadable", json!([password("served-record", "{}"), passkey])), ("missing", json!([passkey]))] {
        serve(&mut host, methods);
        assert_eq!(host.cached_password_record().as_deref(), Some("cached-record"), "{} settings keep the cached master password", case);
        assert_eq!(host.state[state::UNLOCK_METHODS]["methods"][0]["unlockKeyDerivationParams"]["encryptionSettings"], STRONG, "{}", case);
        assert_eq!(host.state[state::UNLOCK_METHODS]["methods"][1]["credentialId"], "cred-1", "{}: the other methods are still taken", case);
    }

    serve(&mut host, json!([password("served-record", STRONGER), passkey]));
    assert_eq!(host.cached_password_record().as_deref(), Some("served-record"), "stronger settings replace the cached master password");
}
