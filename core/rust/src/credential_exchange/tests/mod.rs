use p256::ecdsa::SigningKey;
use p256::elliptic_curve::Generate;
use rusqlite::{params, Connection};
use serde_json::Value;

use super::*;
use crate::common::encoding::{base64url_decode, base64url_encode};
use crate::passkey::pkcs8_to_jwk_pair;
use crate::sqlite_host::MemoryDatabase;

const PERSONAL: &str = "11111111-1111-4111-8111-111111111111";
const SHARED: &str = "22222222-2222-4222-8222-222222222222";
const LOGIN: &str = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CARD: &str = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const NOTE: &str = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ALIAS: &str = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const FOLDER: &str = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const SUBFOLDER: &str = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const PASSKEY: &str = "12345678-1234-4123-8123-123456789abc";
const DEFINITION: &str = "88888888-8888-4888-8888-888888888888";
const IDENTITY: &str = "99999999-9999-4999-8999-999999999999";
const T0: &str = "2026-01-01 10:00:00.000";
const T1: &str = "2026-01-02 10:00:00.000";

fn with_vault<R>(f: impl FnOnce(&Connection) -> R) -> R {
    let db = MemoryDatabase::with_latest_schema().unwrap();
    db.with_connection(|conn| Ok(f(conn))).unwrap()
}

fn insert_item(conn: &Connection, manifest_id: &str, id: &str, name: &str, item_type: &str, folder_id: Option<&str>) {
    conn.execute(
        "INSERT INTO Items (Id, ManifestId, Name, ItemType, FolderId, CreatedAt, UpdatedAt, IsDeleted) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0)",
        params![id, manifest_id, name, item_type, folder_id, T0, T1],
    )
    .unwrap();
}

fn insert_value(conn: &Connection, manifest_id: &str, item_id: &str, field_key: &str, value: &str, value_index: i64) {
    conn.execute(
        "INSERT INTO FieldValues (Id, ManifestId, ItemId, FieldKey, Value, Weight, ValueIndex, CreatedAt, UpdatedAt, IsDeleted) VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7, ?7, 0)",
        params![new_id(), manifest_id, item_id, field_key, value, value_index, T0],
    )
    .unwrap();
}

/// A custom field value of the personal manifest; fields are listed by weight.
fn insert_custom_value(conn: &Connection, item_id: &str, definition_id: &str, label: &str, field_type: &str, value: &str, weight: i64) {
    conn.execute(
        "INSERT OR IGNORE INTO FieldDefinitions (Id, ManifestId, Label, FieldType, IsMultiValue, IsHidden, EnableHistory, Weight, CreatedAt, UpdatedAt, IsDeleted) VALUES (?1, ?2, ?3, ?4, 0, 0, 0, 0, ?5, ?5, 0)",
        params![definition_id, PERSONAL, label, field_type, T0],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO FieldValues (Id, ManifestId, ItemId, FieldDefinitionId, Value, Weight, ValueIndex, CreatedAt, UpdatedAt, IsDeleted) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, ?7, 0)",
        params![new_id(), PERSONAL, item_id, definition_id, value, weight, T0],
    )
    .unwrap();
}

/// A passkey of the LOGIN item with the given private key; the optional columns are NULL unless given.
fn insert_passkey(conn: &Connection, private_key: &str, credential_id: Option<&[u8]>, prf_key: Option<&[u8]>, additional_data: Option<&[u8]>) {
    conn.execute(
        "INSERT INTO Passkeys (Id, ManifestId, ItemId, RpId, UserHandle, PublicKey, PrivateKey, PrfKey, DisplayName, CredentialId, AdditionalData, CreatedAt, UpdatedAt, IsDeleted) VALUES (?1, ?2, ?3, 'example.com', X'0102', '{}', ?4, ?5, 'Alice', ?6, ?7, ?8, ?8, 0)",
        params![PASSKEY, PERSONAL, LOGIN, private_key, prf_key, credential_id, additional_data, T0],
    )
    .unwrap();
}

fn new_id() -> String {
    crate::common::encoding::uuid_from_bytes(crate::common::rng::random_array(), 4)
}

fn p256_private_jwk() -> String {
    let key = SigningKey::try_generate().unwrap();
    let point = key.verifying_key().to_sec1_point(false);
    format!(
        "{{\"kty\":\"EC\",\"crv\":\"P-256\",\"x\":\"{}\",\"y\":\"{}\",\"d\":\"{}\"}}",
        base64url_encode(point.x().unwrap()),
        base64url_encode(point.y().unwrap()),
        base64url_encode(&key.to_bytes())
    )
}

fn options(manifest_id: &str) -> ExportOptions {
    ExportOptions {
        exporter_rp_id: "net.aliasvault.app".into(),
        exporter_display_name: "AliasVault".into(),
        account_username: "me@example.com".into(),
        manifest_ids: vec![manifest_id.to_string()],
    }
}

fn seed_vault(conn: &Connection) {
    conn.execute("INSERT INTO Folders (Id, ManifestId, Name, ParentFolderId, Weight, CreatedAt, UpdatedAt, IsDeleted) VALUES (?1, ?2, 'Work', NULL, 0, ?3, ?3, 0)", params![FOLDER, PERSONAL, T0]).unwrap();
    conn.execute("INSERT INTO Folders (Id, ManifestId, Name, ParentFolderId, Weight, CreatedAt, UpdatedAt, IsDeleted) VALUES (?1, ?2, 'Banking', ?3, 0, ?4, ?4, 0)", params![SUBFOLDER, PERSONAL, FOLDER, T0]).unwrap();

    insert_item(conn, PERSONAL, LOGIN, "Example", "Login", Some(SUBFOLDER));
    insert_value(conn, PERSONAL, LOGIN, "login.username", "alice", 0);
    insert_value(conn, PERSONAL, LOGIN, "login.password", "s3cret", 0);
    insert_value(conn, PERSONAL, LOGIN, "login.email", "alice@example.com", 0);
    insert_value(conn, PERSONAL, LOGIN, "login.url", "example.com", 0);
    insert_value(conn, PERSONAL, LOGIN, "login.url", "https://login.example.com/", 1);
    insert_value(conn, PERSONAL, LOGIN, "notes.content", "Some notes", 0);
    insert_custom_value(conn, LOGIN, DEFINITION, "Recovery code", "Hidden", "ABC-123", 100);
    conn.execute(
        "INSERT INTO TotpCodes (Id, ManifestId, ItemId, Name, SecretKey, Algorithm, Digits, Period, CreatedAt, UpdatedAt, IsDeleted) VALUES (?1, ?2, ?3, 'Example', 'jbsw y3dp ehpk3pxp', 'SHA256', 8, 60, ?4, ?4, 0)",
        params![new_id(), PERSONAL, LOGIN, T0],
    )
    .unwrap();
    insert_passkey(conn, &p256_private_jwk(), None, None, None);

    insert_item(conn, PERSONAL, CARD, "Visa", "CreditCard", None);
    insert_value(conn, PERSONAL, CARD, "card.number", "4111111111111111", 0);
    insert_value(conn, PERSONAL, CARD, "card.cardholder_name", "Alice Example", 0);
    insert_value(conn, PERSONAL, CARD, "card.cvv", "123", 0);
    insert_value(conn, PERSONAL, CARD, "card.expiry_month", "7", 0);
    insert_value(conn, PERSONAL, CARD, "card.expiry_year", "28", 0);

    insert_item(conn, PERSONAL, NOTE, "Wifi", "Note", None);
    insert_value(conn, PERSONAL, NOTE, "notes.content", "The password is on the router", 0);

    insert_item(conn, PERSONAL, ALIAS, "Shop alias", "Alias", None);
    insert_value(conn, PERSONAL, ALIAS, "login.email", "shop@alias.example", 0);
    insert_value(conn, PERSONAL, ALIAS, "login.password", "pw", 0);
    insert_value(conn, PERSONAL, ALIAS, "alias.first_name", "Ann", 0);
    insert_value(conn, PERSONAL, ALIAS, "alias.last_name", "Lee", 0);
    insert_value(conn, PERSONAL, ALIAS, "alias.birthdate", "1990-05-06", 0);

    // Not exported: a shared manifest item, a trashed item and an archived item.
    insert_item(conn, SHARED, "a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1", "Shared", "Login", None);
    insert_item(conn, PERSONAL, "b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2", "Trashed", "Login", None);
    conn.execute("UPDATE Items SET DeletedAt = ?1 WHERE Name = 'Trashed'", [T1]).unwrap();
    insert_item(conn, PERSONAL, "c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3", "Archived", "Login", None);
    conn.execute("UPDATE Items SET ArchivedAt = ?1 WHERE Name = 'Archived'", [T1]).unwrap();
}

/// Export with the given options and parse the document.
fn export(conn: &Connection, options: &ExportOptions) -> (ExportResult, Value) {
    let result = export_document(conn, options).unwrap();
    let document = serde_json::from_str(&result.document).unwrap();
    (result, document)
}

fn item<'a>(document: &'a Value, title: &str) -> &'a Value {
    document["accounts"][0]["items"].as_array().unwrap().iter().find(|item| item["title"] == title).unwrap_or_else(|| panic!("no item {title}"))
}

fn credential<'a>(item: &'a Value, kind: &str) -> &'a Value {
    item["credentials"].as_array().unwrap().iter().find(|c| c["type"] == kind).unwrap_or_else(|| panic!("no {kind} credential"))
}

#[test]
fn exports_the_personal_manifest_as_one_account() {
    with_vault(|conn| {
        seed_vault(conn);
        let (result, document) = export(conn, &options(PERSONAL));

        assert_eq!(document["version"], serde_json::json!({ "major": 1, "minor": 0 }));
        assert_eq!(document["exporterRpId"], "net.aliasvault.app");
        assert!(document["timestamp"].as_u64().unwrap() > 0);
        let account = &document["accounts"][0];
        assert_eq!(account["username"], "me@example.com");
        assert_eq!(account["email"], "me@example.com");
        assert_eq!(base64url_decode(account["id"].as_str().unwrap()).unwrap().len(), 16);

        let titles: Vec<&str> = account["items"].as_array().unwrap().iter().map(|item| item["title"].as_str().unwrap()).collect();
        assert_eq!(titles.len(), 4);
        for title in ["Example", "Visa", "Wifi", "Shop alias"] {
            assert!(titles.contains(&title), "{title} missing from {titles:?}");
        }
        assert_eq!((result.item_count, result.passkey_count, result.totp_count), (4, 1, 1));
        let mut type_counts: Vec<(&str, usize)> = result.item_type_counts.iter().map(|counted| (counted.item_type.as_str(), counted.count)).collect();
        type_counts.sort();
        assert_eq!(type_counts, [("Alias", 1), ("CreditCard", 1), ("Login", 1), ("Note", 1)]);
    });
}

#[test]
fn login_item_carries_basic_auth_passkey_totp_note_and_custom_fields() {
    with_vault(|conn| {
        seed_vault(conn);
        let (_, document) = export(conn, &options(PERSONAL));
        let login = item(&document, "Example");

        assert_eq!(login["creationAt"], 1_767_261_600);
        assert_eq!(login["modifiedAt"], 1_767_348_000);
        assert_eq!(login["scope"]["urls"], serde_json::json!(["example.com", "https://login.example.com/"]));
        assert_eq!(base64url_decode(login["id"].as_str().unwrap()).unwrap(), crate::passkey::guid_to_bytes(LOGIN).unwrap());

        let basic = credential(login, "basic-auth");
        assert_eq!(basic["username"]["value"], "alice");
        assert_eq!(basic["username"]["fieldType"], "string");
        assert_eq!(basic["password"]["value"], "s3cret");
        assert_eq!(basic["password"]["fieldType"], "concealed-string");

        let passkey = credential(login, "passkey");
        assert_eq!(passkey["rpId"], "example.com");
        assert_eq!(passkey["username"], "alice");
        assert_eq!(passkey["userDisplayName"], "Alice");
        assert_eq!(base64url_decode(passkey["userHandle"].as_str().unwrap()).unwrap(), vec![1, 2]);
        // No stored credential id: the row id's bytes are the WebAuthn credential id.
        assert_eq!(base64url_decode(passkey["credentialId"].as_str().unwrap()).unwrap(), crate::passkey::guid_to_bytes(PASSKEY).unwrap());
        let key = base64url_decode(passkey["key"].as_str().unwrap()).unwrap();
        assert!(pkcs8_to_jwk_pair(&key).is_ok(), "the exported key must be PKCS#8");
        assert!(passkey.get("fido2Extensions").is_none(), "a passkey without a PRF secret or kept extension data carries none");

        let totp = credential(login, "totp");
        assert_eq!(totp["secret"], "JBSWY3DPEHPK3PXP");
        assert_eq!(totp["algorithm"], "sha256");
        assert_eq!(totp["digits"], 8);
        assert_eq!(totp["period"], 60);
        assert_eq!(totp["issuer"], "Example");

        assert_eq!(credential(login, "note")["content"]["value"], "Some notes");

        let custom = credential(login, "custom-fields")["fields"].as_array().unwrap().clone();
        let labels: Vec<(&str, &str, &str)> = custom.iter().map(|f| (f["label"].as_str().unwrap(), f["fieldType"].as_str().unwrap(), f["value"].as_str().unwrap())).collect();
        assert_eq!(labels, vec![("Email", "email", "alice@example.com"), ("Recovery code", "concealed-string", "ABC-123")]);
    });
}

#[test]
fn card_note_and_alias_items_map_to_their_credential_types() {
    with_vault(|conn| {
        seed_vault(conn);
        let (_, document) = export(conn, &options(PERSONAL));

        let card = credential(item(&document, "Visa"), "credit-card");
        assert_eq!(card["number"]["value"], "4111111111111111");
        assert_eq!(card["fullName"]["value"], "Alice Example");
        assert_eq!(card["verificationNumber"]["value"], "123");
        assert_eq!(card["expiryDate"]["value"], "2028-07");
        assert_eq!(card["expiryDate"]["fieldType"], "year-month");
        assert!(item(&document, "Visa")["credentials"].as_array().unwrap().iter().all(|c| c["type"] != "basic-auth"));

        let note = item(&document, "Wifi");
        assert_eq!(note["credentials"].as_array().unwrap().len(), 1);
        assert_eq!(credential(note, "note")["content"]["value"], "The password is on the router");

        let alias = item(&document, "Shop alias");
        assert_eq!(credential(alias, "basic-auth")["username"]["value"], "shop@alias.example");
        let name = credential(alias, "person-name");
        assert_eq!((name["given"]["value"].as_str(), name["surname"]["value"].as_str()), (Some("Ann"), Some("Lee")));
        let custom = credential(alias, "custom-fields")["fields"].as_array().unwrap().clone();
        assert_eq!((custom[0]["label"].as_str(), custom[0]["fieldType"].as_str(), custom[0]["value"].as_str()), (Some("Birth date"), Some("date"), Some("1990-05-06")));
    });
}

/// The (label, fieldType, value) of each field of an item's custom-fields credential.
fn custom_fields(item: &Value) -> Vec<(String, String, String)> {
    credential(item, "custom-fields")["fields"].as_array().unwrap().iter().map(|field| (field["label"].as_str().unwrap().to_string(), field["fieldType"].as_str().unwrap().to_string(), field["value"].as_str().unwrap().to_string())).collect()
}

#[test]
fn identity_items_carry_a_person_name_an_address_and_their_other_fields_as_custom_fields() {
    with_vault(|conn| {
        insert_item(conn, PERSONAL, IDENTITY, "Me", "Identity", None);
        let values = [
            ("identity.first_name", "Jane"),
            ("identity.middle_name", "Marie"),
            ("identity.last_name", "van Doe"),
            ("identity.birthdate", "1990-02-03"),
            ("identity.gender", "Female"),
            ("identity.company", "Example Corp"),
            ("identity.email", "jane@example.com"),
            ("identity.phone", "+31201234567"),
            ("identity.address_line1", "Examplestreet 1"),
            ("identity.address_line2", "Apartment 2"),
            ("identity.postal_code", "1234 AB"),
            ("identity.city", "Exampletown"),
            ("identity.state", "Noord-Holland"),
            ("identity.country", "NL"),
            ("notes.content", "Identity note"),
            // An alias field an identity kept from a type switch does not go out.
            ("alias.first_name", "Old"),
        ];
        for (key, value) in values {
            insert_value(conn, PERSONAL, IDENTITY, key, value, 0);
        }
        insert_custom_value(conn, IDENTITY, DEFINITION, "Passport Number", "Text", "P123", 100);
        let (_, document) = export(conn, &options(PERSONAL));

        let identity = item(&document, "Me");
        let types: Vec<&str> = identity["credentials"].as_array().unwrap().iter().map(|c| c["type"].as_str().unwrap()).collect();
        assert_eq!(types, ["note", "person-name", "address", "custom-fields"]);
        let name = credential(identity, "person-name");
        assert_eq!((name["given"]["value"].as_str(), name["given2"]["value"].as_str(), name["surname"]["value"].as_str()), (Some("Jane"), Some("Marie"), Some("van Doe")));
        let address = credential(identity, "address");
        assert_eq!(address["streetAddress"]["value"], "Examplestreet 1\nApartment 2");
        assert_eq!(address["postalCode"]["value"], "1234 AB");
        assert_eq!(address["city"]["value"], "Exampletown");
        assert_eq!((address["territory"]["fieldType"].as_str(), address["territory"]["value"].as_str()), (Some("subdivision-code"), Some("Noord-Holland")));
        assert_eq!((address["country"]["fieldType"].as_str(), address["country"]["value"].as_str()), (Some("country-code"), Some("NL")));
        assert_eq!(address["tel"]["value"], "+31201234567");
        let expected = [("Email", "email", "jane@example.com"), ("Company", "string", "Example Corp"), ("Birth date", "date", "1990-02-03"), ("Gender", "string", "Female"), ("Passport Number", "string", "P123")];
        assert_eq!(custom_fields(identity), expected.map(|(label, field_type, value)| (label.to_string(), field_type.to_string(), value.to_string())));
    });
}

#[test]
fn wifi_items_carry_a_wifi_credential() {
    with_vault(|conn| {
        insert_item(conn, PERSONAL, IDENTITY, "Home network", "Wifi", None);
        insert_value(conn, PERSONAL, IDENTITY, "wifi.ssid", "HomeNet", 0);
        insert_value(conn, PERSONAL, IDENTITY, "wifi.password", "wifi-secret", 0);
        insert_value(conn, PERSONAL, IDENTITY, "wifi.hidden", "true", 0);
        let (result, document) = export(conn, &options(PERSONAL));

        assert_eq!(result.item_type_counts.iter().map(|counted| (counted.item_type.as_str(), counted.count)).collect::<Vec<_>>(), [("Wifi", 1)]);
        let wifi = credential(item(&document, "Home network"), "wifi");
        assert_eq!((wifi["ssid"]["fieldType"].as_str(), wifi["ssid"]["value"].as_str()), (Some("string"), Some("HomeNet")));
        assert_eq!((wifi["passphrase"]["fieldType"].as_str(), wifi["passphrase"]["value"].as_str()), (Some("concealed-string"), Some("wifi-secret")));
        assert_eq!((wifi["hidden"]["fieldType"].as_str(), wifi["hidden"]["value"].as_str()), (Some("boolean"), Some("true")));
    });
}

#[test]
fn an_identity_with_only_a_name_has_no_address_credential() {
    with_vault(|conn| {
        insert_item(conn, PERSONAL, IDENTITY, "Partner", "Identity", None);
        insert_value(conn, PERSONAL, IDENTITY, "identity.first_name", "Sam", 0);
        let (_, document) = export(conn, &options(PERSONAL));

        let types: Vec<&str> = item(&document, "Partner")["credentials"].as_array().unwrap().iter().map(|c| c["type"].as_str().unwrap()).collect();
        assert_eq!(types, ["person-name"]);
    });
}

#[test]
fn a_birth_date_or_date_field_that_is_no_real_date_goes_out_as_text() {
    with_vault(|conn| {
        let birth_dates = [("Legacy", "1990-05-06 00:00:00"), ("Unset", "0001-01-01 00:00:00"), ("Free text", "05/06/1990"), ("Impossible", "1990-02-30")];
        for (index, (name, birthdate)) in birth_dates.iter().enumerate() {
            let id = format!("{index}aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
            insert_item(conn, PERSONAL, &id, name, "Alias", None);
            insert_value(conn, PERSONAL, &id, "alias.first_name", "Ann", 0);
            insert_value(conn, PERSONAL, &id, "alias.birthdate", birthdate, 0);
        }
        insert_item(conn, PERSONAL, NOTE, "Dates", "Note", None);
        insert_custom_value(conn, NOTE, DEFINITION, "Renewal", "Date", "2024-01-31", 100);
        insert_custom_value(conn, NOTE, "77777777-7777-4777-8777-777777777777", "Expiry", "Date", "2023-02-30", 100);
        let (_, document) = export(conn, &options(PERSONAL));

        let birth_date = |name: &str| custom_fields(item(&document, name)).into_iter().find(|(label, _, _)| label == "Birth date").map(|(_, field_type, value)| (field_type, value));
        assert_eq!(birth_date("Legacy"), Some(("date".to_string(), "1990-05-06".to_string())));
        assert!(item(&document, "Unset")["credentials"].as_array().unwrap().iter().all(|c| c["type"] != "custom-fields"));
        assert_eq!(birth_date("Free text"), Some(("string".to_string(), "05/06/1990".to_string())));
        assert_eq!(birth_date("Impossible"), Some(("string".to_string(), "1990-02-30".to_string())));
        let dates = custom_fields(item(&document, "Dates"));
        assert!(dates.contains(&("Renewal".to_string(), "date".to_string(), "2024-01-31".to_string())));
        assert!(dates.contains(&("Expiry".to_string(), "string".to_string(), "2023-02-30".to_string())));
    });
}

#[test]
fn checkbox_custom_fields_go_out_as_booleans_unchecked_ones_as_false() {
    with_vault(|conn| {
        insert_item(conn, PERSONAL, NOTE, "Checkboxes", "Note", None);
        insert_custom_value(conn, NOTE, "18888888-8888-4888-8888-888888888888", "Checked", "Checkbox", "true", 0);
        insert_custom_value(conn, NOTE, "28888888-8888-4888-8888-888888888888", "Unchecked", "Checkbox", "", 1);
        let (_, document) = export(conn, &options(PERSONAL));

        let expected = [("Checked", "boolean", "true"), ("Unchecked", "boolean", "false")];
        assert_eq!(custom_fields(item(&document, "Checkboxes")), expected.map(|(label, field_type, value)| (label.to_string(), field_type.to_string(), value.to_string())));
    });
}

#[test]
fn every_custom_field_section_goes_out_as_a_custom_fields_credential_labelled_with_its_name() {
    with_vault(|conn| {
        insert_item(conn, PERSONAL, NOTE, "Sections", "Note", None);
        let ids: Vec<String> = (0..5).map(|index| format!("{index}7777777-7777-4777-8777-777777777777")).collect();
        insert_custom_value(conn, NOTE, &ids[0], "PIN", "Text", "1234", 0);
        insert_custom_value(conn, NOTE, &ids[1], "Bank", "Section", "", 1);
        insert_custom_value(conn, NOTE, &ids[2], "IBAN", "Text", "NL00BANK0123456789", 2);
        insert_custom_value(conn, NOTE, &ids[3], "Empty", "Section", "", 3);
        insert_custom_value(conn, NOTE, &ids[4], "Empty", "Section", "", 4);
        let (_, document) = export(conn, &options(PERSONAL));

        // The field above the first section goes out unlabelled, and a section without filled fields is left out.
        let groups: Vec<(Option<&str>, Vec<&str>)> = item(&document, "Sections")["credentials"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|c| c["type"] == "custom-fields")
            .map(|c| (c["label"].as_str(), c["fields"].as_array().unwrap().iter().map(|field| field["label"].as_str().unwrap()).collect()))
            .collect();
        assert_eq!(groups, vec![(None, vec!["PIN"]), (Some("Bank"), vec!["IBAN"])]);
    });
}

#[test]
fn folders_become_nested_collections_linking_their_items() {
    with_vault(|conn| {
        seed_vault(conn);
        let (_, document) = export(conn, &options(PERSONAL));

        let collections = document["accounts"][0]["collections"].as_array().unwrap();
        assert_eq!(collections.len(), 1);
        assert_eq!(collections[0]["title"], "Work");
        assert_eq!(collections[0]["items"].as_array().unwrap().len(), 0);
        let banking = &collections[0]["subCollections"][0];
        assert_eq!(banking["title"], "Banking");
        assert_eq!(banking["items"][0]["item"], item(&document, "Example")["id"]);
    });
}

#[test]
fn export_options_without_a_usable_manifest_are_rejected() {
    let json = r#"{"exporterRpId":"net.aliasvault.app","exporterDisplayName":"AliasVault","accountUsername":"me@example.com"}"#;
    assert!(serde_json::from_str::<ExportOptions>(json).is_err());
    with_vault(|conn| {
        assert!(export_document(conn, &options("not-a-guid")).is_err());
        assert!(export_document(conn, &ExportOptions { manifest_ids: vec![], ..options(PERSONAL) }).is_err());
    });
}

#[test]
fn every_listed_manifest_is_exported_into_the_one_account_with_unique_ids() {
    with_vault(|conn| {
        seed_vault(conn);
        // A second manifest may reuse an id of the first, here the id of the "Example" login.
        conn.execute("INSERT INTO Manifests (Id, Name) VALUES (?1, 'Family')", params![SHARED]).unwrap();
        conn.execute("INSERT INTO Folders (Id, ManifestId, Name, ParentFolderId, Weight, CreatedAt, UpdatedAt, IsDeleted) VALUES (?1, ?2, 'Bills', NULL, 0, ?3, ?3, 0)", params![FOLDER, SHARED, T0]).unwrap();
        insert_item(conn, SHARED, LOGIN, "Shared twin", "Login", None);
        let (result, document) = export(conn, &ExportOptions { manifest_ids: vec![PERSONAL.to_string(), SHARED.to_string()], ..options(PERSONAL) });

        assert_eq!(document["accounts"].as_array().unwrap().len(), 1);
        assert_eq!(result.item_count, 6);
        item(&document, "Shared");

        let items = document["accounts"][0]["items"].as_array().unwrap();
        let ids: std::collections::HashSet<&str> = items.iter().map(|item| item["id"].as_str().unwrap()).collect();
        assert_eq!(ids.len(), items.len());
        // The first listed manifest keeps the GUID; the folder of the second links its item by the new id.
        assert_eq!(base64url_decode(item(&document, "Example")["id"].as_str().unwrap()).unwrap(), crate::passkey::guid_to_bytes(LOGIN).unwrap());
        let shared_folder = document["accounts"][0]["collections"].as_array().unwrap().iter().find(|collection| collection["title"] == "Family").unwrap();
        assert_eq!(shared_folder["subCollections"][0]["title"], "Bills", "the top-level folders of the shared manifest are inside it");
        let linked: Vec<&Value> = shared_folder["items"].as_array().unwrap().iter().map(|link| &link["item"]).collect();
        assert!(linked.contains(&&item(&document, "Shared twin")["id"]) && linked.contains(&&item(&document, "Shared")["id"]));
    });
}

#[test]
fn a_passkey_with_an_unusable_key_is_left_out() {
    with_vault(|conn| {
        insert_item(conn, PERSONAL, LOGIN, "Broken", "Login", None);
        insert_passkey(conn, r#"{"kty":"EC"}"#, None, None, None);
        let (result, document) = export(conn, &options(PERSONAL));
        assert_eq!(result.passkey_count, 0);
        assert!(item(&document, "Broken")["credentials"].as_array().unwrap().is_empty());
    });
}

#[test]
fn a_stored_credential_id_wins_over_the_row_id() {
    with_vault(|conn| {
        insert_item(conn, PERSONAL, LOGIN, "Imported", "Login", None);
        insert_passkey(conn, &p256_private_jwk(), Some(&[10, 11, 12]), None, None);
        let (_, document) = export(conn, &options(PERSONAL));
        let passkey = credential(item(&document, "Imported"), "passkey");
        assert_eq!(base64url_decode(passkey["credentialId"].as_str().unwrap()).unwrap(), vec![10, 11, 12]);
        // An item without a username names the passkey after its display name.
        assert_eq!(passkey["username"], "Alice");
    });
}

#[test]
fn a_prf_secret_is_exported_as_hmac_credentials_next_to_the_extension_data_an_import_kept() {
    with_vault(|conn| {
        insert_item(conn, PERSONAL, LOGIN, "With PRF", "Login", None);
        insert_passkey(conn, &p256_private_jwk(), None, Some(&[7, 7]), Some(br#"{"fido2Extensions":{"credBlob":"AQID"}}"#));
        let (_, document) = export(conn, &options(PERSONAL));
        let extensions = &credential(item(&document, "With PRF"), "passkey")["fido2Extensions"];
        assert_eq!(extensions["hmacCredentials"], serde_json::json!({ "algorithm": "hmac-sha256", "credWithUV": "Bwc", "credWithoutUV": "Bwc" }));
        assert_eq!(extensions["credBlob"], "AQID");
    });
}
