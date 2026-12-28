//! Blobs (logos, attachments) are stored per manifest, each encrypted under a key of its own. Their bytes are
//! optional locally: a blob that is not loaded (not served, or not decrypting with the key) neither fails a pull or
//! a merge nor loses its reference on the next push.

use serde_json::{json, Value};

use super::fake_server::FakeServer;
use super::test_host::{open_schema_db, query, request_json, TestHost};
use super::unavailable_manifests::{rename, Shared};
use super::{insert_attachment, insert_delivery_key, insert_item, insert_logo, rename_item, synced, Synced, ITEM_A, ITEM_B, PERSONAL_MANIFEST_ID};
use crate::crypto;
use crate::vault_codec::{self, SCHEMA_VERSION};
use crate::vault_sync::blob_keys;

/// A server vault holding one item with a logo and an attachment.
fn vault_with_blobs(db: &rusqlite::Connection) {
    insert_item(db, ITEM_A, "Server item");
    insert_delivery_key(db);
    insert_logo(db, ITEM_A, &[1, 2, 3, 4]);
    insert_attachment(db, ITEM_A, Some(&[9u8; 64]));
}

/// The blob hashes the last vault write referenced, sorted.
fn written_hashes(host: &TestHost) -> Vec<String> {
    let mut hashes: Vec<String> = host.last_vault_write()["manifests"][0]["blobReferences"].as_array().unwrap().iter().map(|r| r["hash"].as_str().unwrap().to_string()).collect();
    hashes.sort();
    hashes
}

/// How a device can end up with a blob it holds a reference to but no bytes for.
#[derive(Clone, Copy, Debug)]
enum NotLoaded {
    /// The server never served the blob.
    Withheld,
    /// The server served it encrypted under a key this device does not hold.
    Undecryptable,
    /// A writer of the manifest stored other bytes at its address, under the right keys.
    Forged,
}

/// A device that pulled `vault_with_blobs` while none of its blobs loaded.
fn synced_without_blobs(how: NotLoaded) -> Synced {
    let vek = crypto::aes_gcm::generate_key();
    let blob_ref_key = vault_codec::generate_blob_ref_key();
    let db = open_schema_db();
    vault_with_blobs(&db);
    let server = FakeServer::new();
    match how {
        NotLoaded::Withheld => {
            server.borrow_mut().publish(&db, &vek, &blob_ref_key, 7);
            server.borrow_mut().faults.withhold_blobs = true;
        }
        NotLoaded::Undecryptable => server.borrow_mut().publish_with_blob_key(&db, &vek, &blob_ref_key, 7, &crypto::aes_gcm::generate_key()),
        NotLoaded::Forged => {
            server.borrow_mut().publish(&db, &vek, &blob_ref_key, 7);
            for (hash, stored) in server.borrow_mut().blobs.get_mut(PERSONAL_MANIFEST_ID).unwrap().iter_mut() {
                let forged = blob_keys::encrypt_blob(&[0xee; 16], &vek, PERSONAL_MANIFEST_ID, hash).unwrap();
                stored["encryptedDataBase64"] = json!(crate::common::encoding::base64_encode(&forged.encrypted_data));
                stored["encryptedBlobKey"] = json!(forged.encrypted_blob_key);
            }
        }
    }
    let mut host = TestHost::logged_in(&vek, &server);
    let pulled = host.sync();
    assert_eq!(pulled["success"], true, "a blob that does not load must not fail the pull ({:?}): {}", how, pulled);
    assert_eq!(host.item_names(), vec!["Server item"]);
    let not_loaded = query(&host.local, "SELECT Id FROM Attachments WHERE IsDeleted = 0 AND Blob IS NULL AND BlobHash IS NOT NULL", &[]).unwrap();
    assert_eq!(not_loaded.len(), 1, "the attachment row is there, not loaded, and knows its blob");
    Synced { server, host, db, vek: vek.to_string(), blob_ref_key }
}

#[test]
fn a_pulled_blob_opens_through_its_own_key() {
    let s = synced(vault_with_blobs);
    let loaded: Vec<Value> = query(&s.host.local, "SELECT hex(Blob) AS Bytes FROM Attachments WHERE IsDeleted = 0", &[]).unwrap().into_iter().map(|row| row["Bytes"].clone()).collect();
    assert_eq!(loaded, vec![json!("09".repeat(64))]);
}

#[test]
fn pushed_blobs_are_encrypted_under_their_own_key_and_stored_with_their_manifest() {
    let mut s = synced(|db| insert_item(db, ITEM_A, "Server item"));

    s.host.edit(|db| insert_logo(db, ITEM_A, &[1, 2, 3, 4]));
    let result = s.host.sync();

    assert_eq!(result["success"], true, "{}", result);
    let missing_checks = s.host.requests_to("vault/blobs/missing");
    assert_eq!(missing_checks.len(), 1);
    assert_eq!(missing_checks[0].body.as_ref().unwrap()["manifestId"], PERSONAL_MANIFEST_ID);
    let uploads = s.host.requests_to("vault/blobs");
    assert_eq!(uploads.len(), 1);
    let upload = uploads[0].body.as_ref().unwrap();
    assert_eq!(upload["manifestId"], PERSONAL_MANIFEST_ID);
    assert_eq!(upload["blobs"].as_array().unwrap().len(), 1);
    let hash = upload["blobs"][0]["hash"].as_str().unwrap();
    assert_eq!(s.server.borrow().stored_blob_hashes(), vec![hash.to_string()]);

    // The uploaded blob opens through its own key at its own address (the key scheme itself is `blob_keys`' to test).
    let uploaded: blob_keys::EncryptedBlob = serde_json::from_value(upload["blobs"][0].clone()).unwrap();
    assert_eq!(blob_keys::decrypt_blob(&uploaded, &s.vek, PERSONAL_MANIFEST_ID, &secrecy::SecretString::from(s.blob_ref_key.as_str()), hash).unwrap(), vec![1u8, 2, 3, 4]);
    s.server.borrow().assert_converged(&s.host);
}

#[test]
fn the_missing_blob_check_stays_within_the_servers_hash_cap() {
    let mut s = synced(|db| insert_item(db, ITEM_A, "Server item"));

    s.host.edit(|db| {
        for i in 0..1001u32 {
            db.execute("INSERT INTO Attachments (ManifestId, Id, ItemId, Filename, Blob, CreatedAt, UpdatedAt, IsDeleted) VALUES (?, ?, ?, 'f.bin', ?, ?, ?, 0)", rusqlite::params![PERSONAL_MANIFEST_ID, format!("cccccccc-0000-4000-8000-{:012}", i), ITEM_A, i.to_le_bytes().to_vec(), super::now(), super::now()]).unwrap();
        }
    });
    let result = s.host.sync();

    assert_eq!(result["success"], true, "{}", result);
    let checks: Vec<usize> = s.host.requests_to("vault/blobs/missing").iter().map(|r| r.body.as_ref().unwrap()["hashes"].as_array().unwrap().len()).collect();
    assert_eq!(checks, vec![1000, 1]);
    assert_eq!(s.server.borrow().stored_blob_hashes().len(), 1001);
}

#[test]
fn a_blob_that_did_not_load_keeps_its_reference_on_the_next_push() {
    for how in [NotLoaded::Withheld, NotLoaded::Undecryptable, NotLoaded::Forged] {
        let mut s = synced_without_blobs(how);
        let server_hashes = s.server.borrow().stored_blob_hashes();

        s.host.edit(|db| rename_item(db, "Renamed"));
        let pushed = s.host.sync();

        assert_eq!(pushed["success"], true, "{:?}: {}", how, pushed);
        assert_eq!(written_hashes(&s.host), server_hashes, "{:?}: a push may not drop the reference to a blob that is not loaded", how);
        assert!(s.host.requests_to("vault/blobs").is_empty(), "{:?}: there are no bytes to upload for a blob this device never loaded", how);
        s.server.borrow().assert_converged(&s.host);
    }
}

#[test]
fn a_merge_keeps_the_reference_to_a_blob_that_is_not_loaded() {
    let mut s = synced_without_blobs(NotLoaded::Withheld);
    let server_hashes = s.server.borrow().stored_blob_hashes();

    // A local edit, while the server moved on to revision 8 with another item added.
    s.host.edit(|db| rename_item(db, "Renamed locally"));
    insert_item(&s.db, ITEM_B, "Added elsewhere");
    s.publish(8);
    let merged = s.host.sync();

    assert_eq!(merged["success"], true, "{}", merged);
    assert_eq!(s.host.item_names(), vec!["Added elsewhere", "Renamed locally"], "the merge went through, it did not fall back to the server vault");
    assert_eq!(written_hashes(&s.host), server_hashes);
    s.server.borrow().assert_converged(&s.host);
}

#[test]
fn deleting_an_attachment_that_is_not_loaded_releases_its_reference() {
    let mut s = synced_without_blobs(NotLoaded::Withheld);

    s.host.edit(|db| db.execute("UPDATE Attachments SET IsDeleted = 1, Blob = NULL, UpdatedAt = '2099-01-01 00:00:00.000'", []).map(drop).unwrap());
    let pushed = s.host.sync();

    assert_eq!(pushed["success"], true, "{}", pushed);
    assert_eq!(written_hashes(&s.host).len(), 1, "only the logo's reference is left");
}

#[test]
fn a_save_that_changed_nothing_is_not_written_again() {
    let mut s = synced_without_blobs(NotLoaded::Withheld);

    // The local hash column may not read as a content change.
    s.host.edit(|_| {});
    let result = s.host.sync();

    assert_eq!(result["success"], true, "{}", result);
    assert!(s.host.vault_writes().is_empty(), "the manifest did not change, so it is not written again");
}

#[test]
fn an_attachment_row_that_references_no_blob_does_not_fail_the_pull() {
    // A row some client pushed without a blob (an empty file, a writer bug) is one attachment that cannot be opened,
    // not a vault that cannot be pulled any more.
    let s = synced(|db| {
        vault_with_blobs(db);
        db.execute("UPDATE Attachments SET Blob = NULL", []).unwrap();
    });

    let rows = query(&s.host.local, "SELECT Filename, Blob, BlobHash FROM Attachments WHERE IsDeleted = 0", &[]).unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!((&rows[0]["Blob"], &rows[0]["BlobHash"]), (&Value::Null, &Value::Null));
}

/// The bytes of the attachments in one manifest, as this device holds them.
fn attachment_bytes(shared: &Shared, manifest_id: &str) -> Vec<Value> {
    query(&shared.host.local, "SELECT hex(Blob) AS Bytes FROM Attachments WHERE ManifestId = ? AND Blob IS NOT NULL", &[json!(manifest_id)]).unwrap().into_iter().map(|row| row["Bytes"].clone()).collect()
}

/// A member writes a row to the shared manifest that references a personal attachment by its hash, on a server that goes along with it.
fn reference_personal_attachment_from_shared_manifest(shared: &Shared) {
    let reference = shared.server.borrow().personal().blob_references[0].clone();
    let marker = json!({ "__blobRef": reference["hash"], "__blobKind": "attachment" });
    let manifest_id = json!(shared.manifest_id);
    shared.write_content(SCHEMA_VERSION, |content| {
        content["tables"]["Attachments"] = json!([{ "ManifestId": manifest_id, "Id": "cccccccc-0000-4000-8000-000000000009", "ItemId": ITEM_B, "Filename": "f.bin", "Blob": marker, "CreatedAt": super::now(), "UpdatedAt": super::now(), "IsDeleted": 0 }]);
    });
    let mut server = shared.server.borrow_mut();
    server.blobs.entry(shared.manifest_id.clone()).or_default().insert(reference["hash"].as_str().unwrap().to_string(), json!({}));
    server.manifests.get_mut(&shared.manifest_id).unwrap().blob_references.push(reference);
}

#[test]
fn a_shared_manifest_never_gets_the_bytes_of_a_personal_attachment() {
    for path in ["pull", "merge", "schema rebuild"] {
        let mut shared = Shared::new();
        shared.host.edit(|db| insert_attachment(db, ITEM_A, Some(&[9u8; 64])));
        shared.sync();
        reference_personal_attachment_from_shared_manifest(&shared);

        if path == "merge" {
            shared.host.edit(|db| rename(db, ITEM_A, "Edited"));
        }
        shared.sync();
        if path == "schema rebuild" {
            shared.host.local.execute_batch("DELETE FROM __EFMigrationsHistory; INSERT INTO __EFMigrationsHistory (MigrationId, ProductVersion) VALUES ('20250101000000_2.0.0-Stale', '9.0.0');").unwrap();
            shared.host.store_local_as_blob();
            let request = request_json("migrateManifest", &shared.host.vault_key, false, shared.host.mutation_sequence);
            let rebuilt = shared.account.run(&mut shared.host, request);
            assert_eq!(rebuilt["pushed"], true, "{}", rebuilt);
        }
        assert!(attachment_bytes(&shared, &shared.manifest_id).is_empty(), "{}: the shared manifest got the personal bytes", path);

        // The next full push of the shared manifest has nothing to upload.
        shared.host.edit(|db| rename(db, ITEM_B, "Shared edit"));
        shared.sync();
        assert_eq!(shared.server.borrow().blobs[&shared.manifest_id].len(), 1, "{}: the personal attachment was uploaded to the shared manifest", path);
        assert_eq!(attachment_bytes(&shared, PERSONAL_MANIFEST_ID), [json!("09".repeat(64))], "{}: the attachment itself still opens", path);
    }
}

#[test]
fn a_blob_reference_outside_a_blob_column_gets_no_bytes() {
    let mut shared = Shared::new();
    shared.host.edit(|db| {
        insert_attachment(db, ITEM_B, Some(&[9u8; 64]));
        db.execute("UPDATE Attachments SET ManifestId = ?", [&shared.manifest_id]).unwrap();
    });
    shared.sync();
    shared.write_content(SCHEMA_VERSION, |content| content["tables"]["Items"][0]["Name"] = content["tables"]["Attachments"][0]["Blob"].clone());
    shared.sync();

    assert_eq!(attachment_bytes(&shared, &shared.manifest_id), [json!("09".repeat(64))]);
    let names = query(&shared.host.local, "SELECT Name FROM Items WHERE ManifestId = ?", &[json!(shared.manifest_id)]).unwrap();
    assert_eq!(names.iter().map(|row| &row["Name"]).collect::<Vec<_>>(), [&Value::Null]);
}
