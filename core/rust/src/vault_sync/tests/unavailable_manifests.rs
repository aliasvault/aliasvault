//! A shared manifest that does not open is left out of the vault and reported, while the rest of the vault keeps
//! syncing. Every member can write to a shared manifest, so wrong or unsupported content in a shared manifest should not
//! lock the others out of their own personal vault.

use rusqlite::Connection;
use secrecy::ExposeSecret;
use serde_json::{json, Value};

use super::fake_server::Server;
use super::shared_manifests::{shared_manifest_names, Account};
use super::test_host::{request_json, TestHost};
use super::{insert_item, server_with_item, ITEM_A, ITEM_B, ITEM_C};
use crate::common::encoding::{base64_decode, base64_encode};
use crate::crypto;
use crate::vault_codec::{self, SCHEMA_VERSION};
use crate::vault_sync::keys::decrypt_manifest_vek;
use crate::vault_sync::state;

/// An account with "Server item" in its own vault and "Shared item" in the shared manifest "Family", synced on one device.
pub(super) struct Shared {
    pub account: Account,
    pub server: Server,
    pub host: TestHost,
    pub manifest_id: String,
}

impl Shared {
    pub fn new() -> Self {
        let account = Account::new();
        let server = server_with_item(&account.keys.vault_encryption_key);
        let mut host = account.device(&server);
        let created = account.create_shared_manifest(&mut host, "Family");
        let manifest_id = created["output"]["manifestId"].as_str().unwrap().to_string();
        host.edit(|db| {
            insert_item(db, ITEM_B, "Shared item");
            db.execute("UPDATE Items SET ManifestId = ? WHERE Id = ?", [manifest_id.as_str(), ITEM_B]).unwrap();
        });
        account.sync(&mut host, &["Main"]);
        host.requests.clear();
        Self { account, server, host, manifest_id }
    }

    /// A full sync that has to succeed; returns the unavailable manifests it reports.
    pub fn sync(&mut self) -> Vec<Value> {
        let result = sync(&self.account, &mut self.host, false);
        assert_eq!(result["success"], true, "{}", result);
        result["unavailableManifests"].as_array().unwrap().clone()
    }

    /// Change what the server holds for the shared manifest, as a member's next write.
    pub fn tamper(&self, change: impl FnOnce(&mut super::fake_server::ServerManifest)) {
        let mut server = self.server.borrow_mut();
        let manifest = server.manifests.get_mut(&self.manifest_id).unwrap();
        change(manifest);
        manifest.revision += 1;
    }

    /// Write `change`d content to the shared manifest, encrypted with its real key.
    pub fn write_content(&self, format_version: u32, change: impl FnOnce(&mut Value)) {
        let vek = self.vek();
        let aad = crypto::aad::manifest(&self.manifest_id);
        self.tamper(|manifest| {
            let packed = crypto::aes_gcm::decrypt(&base64_decode(manifest.blob.as_ref().unwrap()).unwrap(), &vek, &aad).unwrap();
            let vault_codec::UnpackedPayload::Readable(json) = vault_codec::unpack_payload(&packed).unwrap() else { panic!("readable") };
            let mut content: Value = serde_json::from_str(&json).unwrap();
            content["schemaVersion"] = json!(format_version);
            change(&mut content);
            let ciphertext = crypto::aes_gcm::encrypt(&vault_codec::pack_payload(&content.to_string()).unwrap(), &vek, &aad).unwrap();
            manifest.ciphertext_hash = Some(vault_codec::compute_ciphertext_hash(&ciphertext));
            manifest.blob = Some(base64_encode(&ciphertext));
        });
    }

    pub fn vek(&self) -> String {
        let server = self.server.borrow();
        let grant = server.manifests[&self.manifest_id].access["encryptedVek"].as_str().unwrap();
        decrypt_manifest_vek(grant, &self.manifest_id, &self.account.keys.account_private_key).unwrap().expose_secret().to_string()
    }

    /// What the server holds for the shared manifest: its content and revision.
    fn served(&self) -> (Option<String>, i64) {
        let server = self.server.borrow();
        let manifest = &server.manifests[&self.manifest_id];
        (manifest.blob.clone(), manifest.revision)
    }
}

fn sync(account: &Account, host: &mut TestHost, force_pull: bool) -> Value {
    let mut request = request_json("fullSync", &account.keys.vault_encryption_key, host.is_dirty, host.mutation_sequence);
    request["forcePull"] = json!(force_pull);
    account.run(host, request)
}

pub(super) fn rename(db: &Connection, item_id: &str, name: &str) {
    db.execute("UPDATE Items SET Name = ?, UpdatedAt = ? WHERE Id = ?", [name, &super::now(), item_id]).unwrap();
}

/// Leave a required column of the shared item empty: the content opens, but the database refuses the row.
fn break_rows(content: &mut Value) {
    content["tables"]["Items"][0]["CreatedAt"] = Value::Null;
}

#[test]
fn a_shared_manifest_that_does_not_open_leaves_the_rest_of_the_vault_working() {
    type Damage = fn(&Shared);
    let cases: [(&str, &str, Damage); 7] = [
        ("content under another key", "E-503", |s| s.tamper(|m| {
            let ciphertext = crypto::aes_gcm::encrypt(b"x", &crypto::aes_gcm::generate_key(), &[]).unwrap();
            m.ciphertext_hash = None;
            m.blob = Some(base64_encode(&ciphertext));
        })),
        ("a wrong content hash", "E-510", |s| s.tamper(|m| m.ciphertext_hash = Some("wrong".to_string()))),
        ("no content", "E-502", |s| s.tamper(|m| m.blob = None)),
        ("rows that do not load", "E-508", |s| s.write_content(SCHEMA_VERSION, break_rows)),
        ("no grant", "E-502", |s| s.tamper(|m| m.access["encryptedVek"] = Value::Null)),
        ("a grant for another key", "E-503", |s| s.tamper(|m| m.access["accountPublicKey"] = json!("other"))),
        ("a grant somebody else signed", "E-503", |s| s.tamper(|m| m.access["grantSignature"] = json!("forged"))),
    ];
    for (what, code, damage) in cases {
        let mut shared = Shared::new();
        damage(&shared);
        let expected = json!([{ "manifestId": shared.manifest_id, "name": "Family", "canAdminister": true, "updateRequired": false, "errorCode": code }]);

        assert_eq!(json!(shared.sync()), expected, "{}", what);
        assert_eq!(shared.host.item_names(), ["Server item"], "{}: the personal vault stays", what);
        assert!(shared_manifest_names(&shared.host).is_empty(), "{}: nothing can be stored in the unavailable manifest", what);

        // A new device gets in as well, and nothing is pulled again until the server changes.
        assert_eq!(shared.account.device(&shared.server).item_names(), ["Server item"], "{}", what);
        shared.host.requests.clear();
        assert_eq!(json!(shared.sync()), expected, "{}: still reported without a pull", what);
        assert_eq!(shared.host.request_log(), ["GET status"], "{}", what);
    }
}

#[test]
fn a_damaged_bucket_makes_only_its_shared_manifest_unavailable() {
    let mut shared = Shared::new();
    let ciphertext = crypto::aes_gcm::encrypt(b"x", &shared.vek(), &[]).unwrap();
    let bucket = super::fake_server::ServerBucket { blob: base64_encode(&ciphertext), ciphertext_hash: vault_codec::compute_ciphertext_hash(&ciphertext), revision: 9 };
    shared.server.borrow_mut().buckets.insert((shared.manifest_id.clone(), "stats".to_string()), bucket);

    assert_eq!(shared.sync().len(), 1);
    assert_eq!(shared.host.item_names(), ["Server item"]);
}

#[test]
fn local_changes_to_the_personal_vault_are_pushed_and_the_unavailable_manifest_is_never_written() {
    for (what, format_version) in [("newer format", SCHEMA_VERSION + 1), ("rows that do not load", SCHEMA_VERSION)] {
        let mut shared = Shared::new();
        shared.write_content(format_version, break_rows);
        let served = shared.served();

        // The first edit is merged by the pull that finds the damage, the second is pushed after it.
        shared.host.edit(|db| rename(db, ITEM_A, "Edited once"));
        assert_eq!(shared.sync().len(), 1, "{}", what);
        assert_eq!(shared.host.item_names(), ["Edited once"], "{}", what);
        let refused_by_the_database = shared.host.logs.iter().any(|line| line.contains("does not load") && line.contains("NOT NULL"));
        assert_eq!(refused_by_the_database, format_version == SCHEMA_VERSION, "{}", what);
        shared.host.edit(|db| {
            rename(db, ITEM_A, "Edited twice");
            insert_item(db, ITEM_C, "New item");
        });
        assert_eq!(shared.sync().len(), 1, "{}", what);

        assert!(!shared.host.is_dirty, "{}", what);
        assert_eq!(shared.account.device(&shared.server).item_names(), ["Edited twice", "New item"], "{}: another device gets the changes", what);
        assert_eq!(shared.served(), served, "{}: the shared manifest is as the member left it", what);
    }
}

#[test]
fn an_unavailable_manifest_returns_once_a_member_repairs_it() {
    let mut shared = Shared::new();
    let intact = shared.server.borrow().manifests[&shared.manifest_id].clone();
    shared.tamper(|m| m.ciphertext_hash = Some("wrong".to_string()));
    assert_eq!(shared.sync().len(), 1);

    shared.tamper(|m| m.ciphertext_hash = intact.ciphertext_hash.clone());
    assert!(shared.sync().is_empty());
    assert_eq!(shared.host.item_names(), ["Server item", "Shared item"]);
    assert_eq!(shared_manifest_names(&shared.host), ["Family"]);

    // It is written to again like before.
    shared.host.edit(|db| rename(db, ITEM_B, "Shared edit"));
    shared.sync();
    assert_eq!(shared.account.device(&shared.server).item_names(), ["Server item", "Shared edit"]);
}

#[test]
fn a_shared_manifest_in_a_newer_format_asks_for_an_update_and_returns_after_it() {
    let mut shared = Shared::new();
    let intact = shared.server.borrow().manifests[&shared.manifest_id].clone();
    shared.write_content(SCHEMA_VERSION + 1, |_| {});
    assert_eq!(json!(shared.sync()), json!([{ "manifestId": shared.manifest_id, "name": "Family", "canAdminister": true, "updateRequired": true, "errorCode": null }]));
    assert_eq!(shared.host.item_names(), ["Server item"]);

    // The app updates: the format the older build recorded is now one this build reads. The server's revision did not change.
    shared.server.borrow_mut().manifests.get_mut(&shared.manifest_id).unwrap().blob = intact.blob;
    shared.server.borrow_mut().manifests.get_mut(&shared.manifest_id).unwrap().ciphertext_hash = intact.ciphertext_hash;
    let key = shared.account.keys.vault_encryption_key.to_string();
    let records = crypto::aes_gcm::decrypt_text(shared.host.state[state::SHARED_MANIFESTS].as_str().unwrap(), &key, &[]).unwrap();
    let updated = records.replace(&format!("{{\"newerFormat\":{}}}", SCHEMA_VERSION + 1), &format!("{{\"newerFormat\":{}}}", SCHEMA_VERSION));
    assert_ne!(records, updated);
    shared.host.set_state(state::SHARED_MANIFESTS, json!(crypto::aes_gcm::encrypt_text(&updated, &key, &[]).unwrap()));

    assert!(shared.sync().is_empty());
    assert_eq!(shared.host.item_names(), ["Server item", "Shared item"]);
}

#[test]
fn a_newer_format_of_the_personal_manifest_still_ends_the_session() {
    let mut shared = Shared::new();
    let key = shared.account.keys.vault_encryption_key.to_string();
    {
        let mut server = shared.server.borrow_mut();
        let mut content = server.open_personal(&key);
        content["schemaVersion"] = json!(SCHEMA_VERSION + 1);
        let id = server.personal_manifest_id.clone();
        let ciphertext = crypto::aes_gcm::encrypt(&vault_codec::pack_payload(&content.to_string()).unwrap(), &key, &crypto::aad::manifest(&id)).unwrap();
        let personal = server.manifests.get_mut(&id).unwrap();
        personal.ciphertext_hash = Some(vault_codec::compute_ciphertext_hash(&ciphertext));
        personal.blob = Some(base64_encode(&ciphertext));
        personal.revision += 1;
    }
    let result = sync(&shared.account, &mut shared.host, false);
    assert_eq!(result["logoutReason"], "vaultVersionIncompatible", "{}", result);
}

#[test]
fn a_refused_grant_is_not_kept_so_a_key_rotation_cannot_sign_it() {
    let mut shared = Shared::new();
    let key = shared.account.keys.vault_encryption_key.to_string();
    let recorded = |host: &TestHost, manifest_id: &str| {
        let records: Value = serde_json::from_str(&crypto::aes_gcm::decrypt_text(host.state[state::SHARED_MANIFESTS].as_str().unwrap(), &key, &[]).unwrap()).unwrap();
        records[manifest_id]["encryptedVek"].clone()
    };
    let accepted = recorded(&shared.host, &shared.manifest_id);
    shared.tamper(|m| m.access["encryptedVek"] = json!("refused"));

    shared.sync();
    assert_eq!(recorded(&shared.host, &shared.manifest_id), accepted, "the device keeps the grant it accepted before");
    assert_eq!(recorded(&shared.account.device(&shared.server), &shared.manifest_id), "", "a device that never accepted one records none");
}

#[test]
fn a_manifest_no_longer_served_is_no_longer_reported() {
    let mut shared = Shared::new();
    shared.tamper(|m| m.blob = None);
    assert_eq!(shared.sync().len(), 1);
    shared.server.borrow_mut().manifests.remove(&shared.manifest_id);
    shared.server.borrow_mut().buckets.retain(|(manifest_id, _), _| *manifest_id != shared.manifest_id);
    assert!(shared.sync().is_empty(), "left or deleted");
}

#[test]
fn an_unavailable_manifest_is_still_reported_offline() {
    let mut shared = Shared::new();
    shared.write_content(SCHEMA_VERSION, break_rows);
    let reported = shared.sync();
    assert_eq!(reported.len(), 1);

    shared.host.edit(|db| rename(db, ITEM_A, "Renamed offline"));
    shared.server.borrow_mut().faults.drop_writes = true;
    let result = sync(&shared.account, &mut shared.host, false);

    assert_eq!(result["wasOffline"], true, "{}", result);
    assert_eq!(result["unavailableManifests"], json!(reported));
}
