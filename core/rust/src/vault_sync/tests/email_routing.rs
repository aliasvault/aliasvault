use std::collections::HashMap;

use serde_json::{json, Value};

use super::fake_server::Server;
use super::shared_manifests::Account;
use super::test_host::{request_json, TestHost};
use super::{insert_item, server_with_item, ITEM_B, PERSONAL_MANIFEST_ID};
use crate::vault_codec::Manifest;
use crate::vault_sync::email_routing::*;
use crate::vault_sync::state;

const ALIAS: &str = "alias@private.io";

fn manifest(id: &str, items: Vec<Value>, fields: Vec<Value>) -> Manifest {
    let mut tables = HashMap::new();
    tables.insert("Items".to_string(), items.into_iter().map(|v| serde_json::from_value(v).unwrap()).collect());
    tables.insert("FieldValues".to_string(), fields.into_iter().map(|v| serde_json::from_value(v).unwrap()).collect());
    Manifest { schema_version: 1, blob_ref_key: String::new(), canonicalized_at: String::new(), manifest_id: id.to_string(), tables, extra: HashMap::new() }
}

#[test]
fn claims_private_addresses_of_live_items_once_per_manifest() {
    let m = manifest(
        "m1",
        vec![serde_json::json!({"Id": "i1", "IsDeleted": 0, "DeletedAt": null}), serde_json::json!({"Id": "i2", "IsDeleted": 0, "DeletedAt": "2026-01-01"})],
        vec![
            serde_json::json!({"ItemId": "i1", "FieldKey": "login.email", "Value": " A@Private.io ", "IsDeleted": 0, "IsDisabled": 1}),
            serde_json::json!({"ItemId": "i1", "FieldKey": "login.email", "Value": "a@private.io", "IsDeleted": 0, "IsDisabled": 0}),
            serde_json::json!({"ItemId": "i2", "FieldKey": "login.email", "Value": "gone@private.io", "IsDeleted": 0}),
            serde_json::json!({"ItemId": "i1", "FieldKey": "login.email", "Value": "x@public.com", "IsDeleted": 0}),
        ],
    );
    let routing = build_email_routing(&[m], &["private.io".to_string()], &HashMap::from([("m1".to_string(), 7)]));
    assert_eq!(routing.email_address_list.len(), 1);
    assert_eq!(routing.email_address_list[0].address, "a@private.io");
    assert!(!routing.email_address_list[0].paused);
    assert_eq!(routing.covered_manifest_ids, vec!["m1"]);
    assert_eq!(routing.base_revisions.len(), 1);
    assert_eq!(routing.base_revisions[0].revision, 7);
}

/// A device whose personal item carries an alias, a new shared manifest, and the confirmed move of that alias into it.
fn device_with_confirmed_move() -> (Account, Server, TestHost, String) {
    let account = Account::new();
    let server = server_with_item(&account.keys.vault_encryption_key);
    let mut device = account.device(&server);
    device.edit(|db| {
        insert_item(db, ITEM_B, "Shop");
        db.execute("INSERT INTO FieldValues (Id, ManifestId, ItemId, FieldKey, Value, Weight, CreatedAt, UpdatedAt, IsDeleted) VALUES ('eeeeeeee-0000-4000-8000-000000000001', ?1, ?2, 'login.email', ?3, 0, '2024-01-01 00:00:00.000', '2024-01-01 00:00:00.000', 0)", [PERSONAL_MANIFEST_ID, ITEM_B, ALIAS]).unwrap();
    });
    account.sync(&mut device, &["Main"]);
    server.borrow_mut().email_claims.insert(ALIAS.to_string(), PERSONAL_MANIFEST_ID.to_string());
    let shared = account.create_shared_manifest(&mut device, "Family")["output"]["manifestId"].as_str().unwrap().to_string();

    let mut request = request_json("transferEmailClaim", &account.keys.vault_encryption_key, device.is_dirty, device.mutation_sequence);
    request["privateEmailDomains"] = json!(["private.io"]);
    request["input"] = json!({ "manifestId": shared, "aliases": [{ "address": ALIAS, "sourceManifestId": PERSONAL_MANIFEST_ID }], "withItems": true });
    let result = account.run(&mut device, request);
    assert_eq!(result["success"], true, "{}", result);
    (account, server, device, shared)
}

fn move_shop(device: &mut TestHost, manifest_id: &str) {
    device.edit(|db| {
        db.execute("UPDATE Items SET ManifestId = ?1, UpdatedAt = '2099-01-01 00:00:00.000' WHERE Id = ?2 AND IsDeleted = 0", [manifest_id, ITEM_B]).unwrap();
    });
}

#[test]
fn a_confirmed_alias_move_waits_for_the_write_that_moves_its_item() {
    let (account, server, mut device, shared) = device_with_confirmed_move();
    assert_eq!(server.borrow().email_claims[ALIAS], PERSONAL_MANIFEST_ID, "nothing moves before the item does");
    assert!(!device.state[state::PENDING_ALIAS_MOVES].to_string().contains("private.io"), "addresses are not stored readable");

    // A write that does not move the item leaves the alias where it is, and the move keeps waiting.
    device.edit(|db| insert_item(db, "cccccccc-0000-4000-8000-000000000009", "Unrelated"));
    account.sync(&mut device, &["Main"]);
    assert_eq!(server.borrow().email_claims[ALIAS], PERSONAL_MANIFEST_ID);

    move_shop(&mut device, &shared);
    account.sync(&mut device, &["Main"]);
    assert_eq!(server.borrow().email_claims[ALIAS], shared);
    assert_eq!(device.last_vault_write()["manifests"].as_array().unwrap().len(), 2, "the item leaves one manifest and enters the other in the same write");

    // The move is spent: later writes carry none.
    device.edit(|db| insert_item(db, "cccccccc-0000-4000-8000-000000000008", "Another"));
    account.sync(&mut device, &["Main"]);
    assert!(device.last_vault_write()["emailRouting"].get("transfers").is_none());
}

#[test]
fn an_alias_move_the_server_no_longer_allows_does_not_block_the_vault() {
    let (account, server, mut device, shared) = device_with_confirmed_move();
    server.borrow_mut().faults.refuse_alias_moves = Some("ALIAS_LIMIT_REACHED");
    move_shop(&mut device, &shared);
    account.sync(&mut device, &["Main"]);
    assert!(device.vault_writes().iter().any(|write| write["emailRouting"].get("transfers").is_some()), "the move was tried first");
    assert!(!device.is_dirty, "the item is pushed");
    assert_eq!(server.borrow().email_claims[ALIAS], PERSONAL_MANIFEST_ID, "the alias keeps its owner");
}
