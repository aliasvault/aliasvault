//! Creating a shared manifest: the server gets it with its first content, so every device can open it from the start.

use serde_json::{json, Value};

use super::fake_server::Server;
use super::test_host::{query, request_json, TestHost};
use super::{active_delivery_keys, insert_item, insert_item_stats, server_with_item, ITEM_A, ITEM_B, PERSONAL_MANIFEST_ID};
use crate::crypto;
use crate::vault_sync::session::SyncSession;
use crate::vault_sync::state;

const DEVICE_ID: &str = "dddddddd-0000-4000-8000-000000000001";

/// An account with a key hierarchy, on any number of devices.
pub(super) struct Account {
    pub keys: crypto::AccountKeyHierarchy,
}

impl Account {
    pub fn new() -> Self {
        Self { keys: crypto::create_account_key_hierarchy(&crypto::aes_gcm::generate_key()).unwrap() }
    }

    /// A device logged in to this account that pulled the vault.
    pub fn device(&self, server: &Server) -> TestHost {
        let mut host = TestHost::logged_in(&self.keys.vault_encryption_key, server);
        let chain = &self.keys.account_keys;
        host.set_state(state::ENCRYPTED_ACCOUNT_KEY, json!(chain.encrypted_account_key));
        host.set_state(state::ENCRYPTED_VEK, json!(chain.encrypted_vek));
        host.set_state(state::ACCOUNT_PUBLIC_KEY, json!(chain.account_public_key));
        host.set_state(state::ENCRYPTED_ACCOUNT_PRIVATE_KEY, json!(chain.encrypted_account_private_key));
        host.set_state(state::ENCRYPTED_SIGNING_PRIVATE_KEY, json!(chain.encrypted_signing_private_key));
        self.sync(&mut host, &[]);
        host
    }

    pub fn run(&self, host: &mut TestHost, mut request: Value) -> Value {
        request["accountKey"] = json!(self.keys.account_key.as_str());
        request["accountPrivateKey"] = json!(self.keys.account_private_key.as_str());
        host.drive(&SyncSession::new(&request.to_string()).unwrap())
    }

    pub fn sync(&self, host: &mut TestHost, scopes: &[&str]) {
        let mut request = request_json("syncVault", &self.keys.vault_encryption_key, host.is_dirty, host.mutation_sequence);
        request["dirtyScopes"] = json!(scopes);
        let result = self.run(host, request);
        assert_eq!(result["success"], true, "{}", result);
    }

    pub fn create_shared_manifest(&self, host: &mut TestHost, name: &str) -> Value {
        let mut request = request_json("createSharedManifest", &self.keys.vault_encryption_key, host.is_dirty, host.mutation_sequence);
        request["input"] = json!({ "name": name });
        self.run(host, request)
    }
}

/// What each shared manifest in a device's vault is called.
pub(super) fn shared_manifest_names(host: &TestHost) -> Vec<String> {
    let rows = query(&host.local, "SELECT Name FROM Manifests WHERE Id <> ? ORDER BY Name", &[json!(PERSONAL_MANIFEST_ID)]).unwrap();
    rows.iter().map(|row| row["Name"].as_str().unwrap_or_default().to_string()).collect()
}

#[test]
fn a_new_shared_manifest_opens_on_every_device_before_the_creator_syncs() {
    let account = Account::new();
    let server = server_with_item(&account.keys.vault_encryption_key);
    let mut creator = account.device(&server);
    creator.requests.clear();

    let result = account.create_shared_manifest(&mut creator, "Family");
    assert_eq!(result["success"], true, "{}", result);
    let manifest_id = result["output"]["manifestId"].as_str().unwrap().to_string();
    assert_eq!(creator.request_log(), ["GET groups", "POST groups/manifests"]);
    assert!(!creator.is_dirty, "nothing is left to push");

    // Another device writes its stats while the creator has not synced since.
    let mut other = account.device(&server);
    assert_eq!(shared_manifest_names(&other), ["Family"]);
    assert_eq!(active_delivery_keys(&other.local, &manifest_id), active_delivery_keys(&creator.local, &manifest_id));
    other.edit(|db| insert_item_stats(db, ITEM_A, DEVICE_ID, 1));
    account.sync(&mut other, &["stats"]);
    assert_eq!(account.device(&server).item_names(), ["Server item"]);

    creator.edit(|db| {
        insert_item(db, ITEM_B, "Shared item");
        db.execute("UPDATE Items SET ManifestId = ? WHERE Id = ?", [manifest_id.as_str(), ITEM_B]).unwrap();
    });
    account.sync(&mut creator, &["Main"]);
    account.sync(&mut other, &[]);
    assert_eq!(other.item_names(), ["Server item", "Shared item"]);
    assert_eq!(query(&other.local, "SELECT Id FROM EncryptionKeys WHERE ManifestId = ?", &[json!(manifest_id)]).unwrap().len(), 1, "the creator keeps the key row it uploaded");
}

#[test]
fn manifest_metadata_is_read_from_the_last_pull_without_the_server() {
    let account = Account::new();
    let server = server_with_item(&account.keys.vault_encryption_key);
    let mut creator = account.device(&server);
    let read_metadata = |host: &mut TestHost| {
        host.requests.clear();
        let result = account.run(host, request_json("getLocalManifestMetadata", &account.keys.vault_encryption_key, false, 0));
        assert!(host.request_log().is_empty(), "nothing is asked from the server");
        result
    };
    assert_eq!(read_metadata(&mut creator)["output"], json!({ "manifests": { PERSONAL_MANIFEST_ID: { "isPersonal": true, "permissions": ["export"] } } }));

    let manifest_id = account.create_shared_manifest(&mut creator, "Family")["output"]["manifestId"].as_str().unwrap().to_string();
    assert_eq!(read_metadata(&mut creator)["output"]["manifests"][&manifest_id], json!({ "isPersonal": false, "permissions": ["administer", "export"] }));

    // Another device learns them from its pull, one this build does not know included.
    server.borrow_mut().manifests.get_mut(&manifest_id).unwrap().access["permissions"] = json!(["export", "future"]);
    let mut other = account.device(&server);
    assert_eq!(read_metadata(&mut other)["output"]["manifests"][&manifest_id]["permissions"], json!(["export", "future"]));

    other.set_state(state::SHARED_MANIFESTS, json!("unreadable"));
    assert_eq!(read_metadata(&mut other)["success"], false, "records that do not open are not reported as no folders");
}

#[test]
fn a_sync_right_after_creating_a_shared_manifest_has_nothing_to_do() {
    let account = Account::new();
    let server = server_with_item(&account.keys.vault_encryption_key);
    let mut creator = account.device(&server);
    account.create_shared_manifest(&mut creator, "Family");
    creator.requests.clear();

    account.sync(&mut creator, &[]);
    assert_eq!(creator.request_log(), ["GET status"]);
}

#[test]
fn a_shared_manifest_whose_create_response_was_lost_arrives_with_the_next_sync() {
    let account = Account::new();
    let server = server_with_item(&account.keys.vault_encryption_key);
    let mut creator = account.device(&server);

    let lossy = server.clone();
    creator.responders.insert(0, Box::new(move |method, path, body| {
        if path != "groups/manifests" {
            return None;
        }
        lossy.borrow_mut().respond(method, path, body);
        Some((502, json!({})))
    }));
    let result = account.create_shared_manifest(&mut creator, "Family");
    assert_eq!(result["success"], false, "{}", result);
    assert!(shared_manifest_names(&creator).is_empty(), "a failed create leaves the local vault as it was");
    assert!(!creator.is_dirty);

    account.sync(&mut creator, &[]);
    assert_eq!(shared_manifest_names(&creator), ["Family"]);
    assert_eq!(creator.item_names(), ["Server item"]);
}
