//! The schema triggers that carry an item across manifests, run against the real client schema.

use rusqlite::Connection;

use super::test_host::{column, open_schema_db};
use super::{ITEM_A, PERSONAL_MANIFEST_ID, SHARED_MANIFEST_ID};
use crate::vault_model::SYNCABLE_TABLES;

const T_CREATED: &str = "2024-01-01 00:00:00.000";
const T_MOVED: &str = "2024-02-01 00:00:00.000";
const T_MOVED_BACK: &str = "2024-03-01 00:00:00.000";
const TAG: &str = "77777777-0000-4000-8000-000000000001";
/// The definition of a custom field the item has a value for.
const DEFINITION: &str = "88888888-0000-4000-8000-000000000001";
/// The definition of a custom field only the item's history still names.
const HISTORY_DEFINITION: &str = "88888888-0000-4000-8000-000000000002";

/// A vault holding one personal item with a row in every child table, and the tag and field definitions those rows point at.
/// Foreign keys are on, like the apps' own connections.
fn vault_with_item() -> Connection {
    let db = open_schema_db();
    db.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
    let insert = |table: &str, columns: &str, values: &str| {
        db.execute(&format!("INSERT INTO {table} (ManifestId, {columns}, CreatedAt, UpdatedAt, IsDeleted) VALUES ('{PERSONAL_MANIFEST_ID}', {values}, '{T_CREATED}', '{T_CREATED}', 0)"), []).unwrap();
    };
    insert("Items", "Id, Name, ItemType", &format!("'{ITEM_A}', 'Bank', 'Login'"));
    insert("Tags", "Id, Name, Color, DisplayOrder", &format!("'{TAG}', 'Work', '#112233', 4"));
    for (id, label) in [(DEFINITION, "Branch"), (HISTORY_DEFINITION, "Old branch")] {
        insert("FieldDefinitions", "Id, FieldType, Label, IsMultiValue, IsHidden, EnableHistory, Weight", &format!("'{id}', 'Text', '{label}', 0, 1, 1, 3"));
    }
    insert("FieldValues", "Id, ItemId, FieldDefinitionId, Value, Weight", &format!("'eeeeeeee-0000-4000-8000-000000000001', '{ITEM_A}', '{DEFINITION}', 'secret', 0"));
    insert("FieldHistories", "Id, ItemId, FieldDefinitionId, ValueSnapshot, ChangedAt", &format!("'eeeeeeee-0000-4000-8000-000000000002', '{ITEM_A}', '{HISTORY_DEFINITION}', '[\"old\"]', '{T_CREATED}'"));
    insert("ItemTags", "ItemId, TagId", &format!("'{ITEM_A}', '{TAG}'"));
    insert("Attachments", "Id, ItemId, Filename, Blob", &format!("'eeeeeeee-0000-4000-8000-000000000003', '{ITEM_A}', 'scan.pdf', X'0102'"));
    insert("TotpCodes", "Id, ItemId, Name, SecretKey", &format!("'eeeeeeee-0000-4000-8000-000000000004', '{ITEM_A}', 'code', 'ABC'"));
    insert("Passkeys", "Id, ItemId, RpId, UserHandle, PublicKey, PrivateKey, DisplayName", &format!("'eeeeeeee-0000-4000-8000-000000000005', '{ITEM_A}', 'bank.com', X'01', 'public', 'private', 'Bank'"));
    db.execute("INSERT INTO ItemStats (ManifestId, Id, DeviceId, UseCount, AutofillCount, CopyCount, PasskeyAuthCount, CreatedAt, UpdatedAt, IsDeleted) VALUES (?1, ?2, 'device-1', 5, 0, 0, 0, ?3, ?3, 0)", (PERSONAL_MANIFEST_ID, ITEM_A, T_CREATED)).unwrap();
    db
}

fn move_item(db: &Connection, from: &str, to: &str, at: &str) {
    assert_eq!(db.execute("UPDATE Items SET ManifestId = ?1, UpdatedAt = ?2 WHERE Id = ?3 AND ManifestId = ?4", (to, at, ITEM_A, from)).unwrap(), 1);
}

/// `(IsDeleted, UpdatedAt)` of the item row in `manifest`, when it has one.
fn item_in(db: &Connection, manifest: &str) -> Option<(i64, String)> {
    db.query_row("SELECT IsDeleted, UpdatedAt FROM Items WHERE ManifestId = ?1 AND Id = ?2", (manifest, ITEM_A), |row| Ok((row.get(0)?, row.get(1)?))).ok()
}

/// Assert that every child table holds `expected` rows of the item in `manifest`.
fn assert_child_rows(db: &Connection, manifest: &str, expected: i64) {
    for table in SYNCABLE_TABLES.iter().filter(|table| table.item_child) {
        let count: i64 = db.query_row(&format!("SELECT COUNT(*) FROM {} WHERE ManifestId = ?1 AND {} = ?2", table.name, table.item_ref_column()), (manifest, ITEM_A), |row| row.get(0)).unwrap();
        assert_eq!(count, expected, "{} rows of the item in manifest {}", table.name, manifest);
    }
}

/// `Name|UpdatedAt|IsDeleted` of the tag, and `Label|UpdatedAt|IsDeleted` of the field definitions, in `manifest`.
fn referenced_in(db: &Connection, manifest: &str) -> Vec<String> {
    column(db, &format!("SELECT Name || '|' || UpdatedAt || '|' || IsDeleted FROM Tags WHERE ManifestId = '{manifest}' UNION ALL SELECT Label || '|' || UpdatedAt || '|' || IsDeleted FROM FieldDefinitions WHERE ManifestId = '{manifest}'"))
}

#[test]
fn moving_an_item_leaves_a_tombstone_in_the_manifest_it_left_and_can_move_back() {
    // Without the tombstone the merge, a union per manifest, keeps the server's copy in the source manifest and the item ends up in both.
    let db = vault_with_item();
    move_item(&db, PERSONAL_MANIFEST_ID, SHARED_MANIFEST_ID, T_MOVED);

    assert_eq!(item_in(&db, SHARED_MANIFEST_ID), Some((0, T_MOVED.to_string())));
    assert_child_rows(&db, SHARED_MANIFEST_ID, 1);
    assert_eq!(item_in(&db, PERSONAL_MANIFEST_ID), Some((1, T_MOVED.to_string())), "a tombstone stamped with the move stays behind");
    assert_child_rows(&db, PERSONAL_MANIFEST_ID, 0);

    // The tombstone holds the primary key the item returns to, so the move back clears it first.
    move_item(&db, SHARED_MANIFEST_ID, PERSONAL_MANIFEST_ID, T_MOVED_BACK);
    assert_eq!(item_in(&db, PERSONAL_MANIFEST_ID), Some((0, T_MOVED_BACK.to_string())));
    assert_child_rows(&db, PERSONAL_MANIFEST_ID, 1);
    assert_child_rows(&db, SHARED_MANIFEST_ID, 0);
    assert_eq!(item_in(&db, SHARED_MANIFEST_ID), Some((1, T_MOVED_BACK.to_string())), "and the shared manifest now holds the tombstone");
}

#[test]
fn a_live_item_with_the_same_id_in_the_destination_is_never_cleared() {
    // Two manifests holding the same item id is a supported state; only a tombstone gives way to a move.
    let db = vault_with_item();
    db.execute("INSERT INTO Items (ManifestId, Id, Name, ItemType, CreatedAt, UpdatedAt, IsDeleted) VALUES (?1, ?2, 'Theirs', 'Login', ?3, ?3, 0)", (SHARED_MANIFEST_ID, ITEM_A, T_CREATED)).unwrap();
    let moved = db.execute("UPDATE Items SET ManifestId = ?1 WHERE Id = ?2 AND ManifestId = ?3", (SHARED_MANIFEST_ID, ITEM_A, PERSONAL_MANIFEST_ID));
    assert!(moved.is_err(), "the move is refused rather than overwriting the other item");
    assert_eq!(item_in(&db, SHARED_MANIFEST_ID).map(|(deleted, _)| deleted), Some(0));
}

#[test]
fn a_live_copy_in_the_destination_is_kept_and_a_deleted_one_is_revived() {
    let db = vault_with_item();
    move_item(&db, PERSONAL_MANIFEST_ID, SHARED_MANIFEST_ID, T_MOVED);
    move_item(&db, SHARED_MANIFEST_ID, PERSONAL_MANIFEST_ID, T_MOVED_BACK);

    // Meanwhile the shared manifest renamed one definition and deleted the tag and the other definition.
    db.execute("UPDATE FieldDefinitions SET Label = 'Renamed' WHERE ManifestId = ?1 AND Id = ?2", (SHARED_MANIFEST_ID, DEFINITION)).unwrap();
    db.execute("UPDATE FieldDefinitions SET Label = 'Gone', IsDeleted = 1 WHERE ManifestId = ?1 AND Id = ?2", (SHARED_MANIFEST_ID, HISTORY_DEFINITION)).unwrap();
    db.execute("UPDATE Tags SET Name = 'Gone', IsDeleted = 1 WHERE ManifestId = ?1", [SHARED_MANIFEST_ID]).unwrap();
    let again = "2024-04-01 00:00:00.000";
    move_item(&db, PERSONAL_MANIFEST_ID, SHARED_MANIFEST_ID, again);

    assert_eq!(referenced_in(&db, SHARED_MANIFEST_ID), [format!("Old branch|{again}|0"), format!("Renamed|{T_MOVED}|0"), format!("Work|{again}|0")]);
}
