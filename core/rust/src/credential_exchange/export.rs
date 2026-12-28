//! Exports the active items of the given manifests as a CXF 1.0 document.

use std::collections::{HashMap, HashSet};

use rusqlite::{Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use crate::common::encoding::base64url_encode;
use crate::common::error::{VaultError, VaultResult};
use crate::passkey::{guid_to_bytes, private_key_jwk_to_pkcs8};
use crate::vault_items::{get_all_active_items, get_totp_codes_for_item, VaultItem, VaultItemField};
use crate::vault_model::{id_key, ids_equal};

/// What a shared manifest without a known name is called.
const UNNAMED_SHARED_FOLDER: &str = "Shared folder";

/// What the host supplies for an export: who exports, the AliasVault account name and the manifests to export.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportOptions {
    pub exporter_rp_id: String,
    pub exporter_display_name: String,
    pub account_username: String,
    /// The manifests to export, the personal manifest first: its id is the account id of the document. Every other one is exported as a folder.
    pub manifest_ids: Vec<String>,
}

/// The CXF document as JSON, with what it holds.
#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub document: String,
    pub item_count: usize,
    pub passkey_count: usize,
    pub totp_count: usize,
    /// The exported items per item type, in the order the types first occur; together they make up `item_count`.
    pub item_type_counts: Vec<ItemTypeCount>,
}

/// How many exported items have an item type.
#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ItemTypeCount {
    pub item_type: String,
    pub count: usize,
}

/// A row's (manifest id, row id), both as comparison keys.
type DocumentKey = (String, String);

struct PasskeyRow {
    id: String,
    credential_id: Option<Vec<u8>>,
    rp_id: String,
    user_handle: Vec<u8>,
    private_key: String,
    prf_key: Option<Vec<u8>>,
    display_name: String,
    additional_data: Option<Vec<u8>>,
}

struct FolderRow {
    id: String,
    manifest_id: String,
    name: String,
    parent_folder_id: Option<String>,
}

#[derive(Default)]
struct ItemFields<'a> {
    username: Option<&'a str>,
    password: Option<&'a str>,
    email: Option<&'a str>,
    urls: Vec<&'a str>,
    notes: Option<&'a str>,
    card_number: Option<&'a str>,
    card_holder: Option<&'a str>,
    card_cvv: Option<&'a str>,
    card_pin: Option<&'a str>,
    card_expiry_month: Option<&'a str>,
    card_expiry_year: Option<&'a str>,
    wifi_ssid: Option<&'a str>,
    wifi_password: Option<&'a str>,
    wifi_hidden: Option<&'a str>,
    /// The name, gender and birth date of an alias, or of an identity.
    first_name: Option<&'a str>,
    middle_name: Option<&'a str>,
    last_name: Option<&'a str>,
    gender: Option<&'a str>,
    birthdate: Option<&'a str>,
    company: Option<&'a str>,
    identity_email: Option<&'a str>,
    phone: Option<&'a str>,
    address_line1: Option<&'a str>,
    address_line2: Option<&'a str>,
    postal_code: Option<&'a str>,
    city: Option<&'a str>,
    state: Option<&'a str>,
    country: Option<&'a str>,
    custom: Vec<&'a VaultItemField>,
}

/// The active items of the manifests in `options` as one CXF document with one account.
pub fn export_document(conn: &Connection, options: &ExportOptions) -> VaultResult<ExportResult> {
    let personal_manifest_id = options.manifest_ids.first().ok_or_else(|| VaultError::General("An export needs at least one manifest".to_string()))?;
    let in_scope = |manifest_id: &str| options.manifest_ids.iter().any(|id| ids_equal(id, manifest_id));
    let mut items: Vec<VaultItem> = get_all_active_items(conn, None, None)?.into_iter().filter(|item| in_scope(&item.manifest_id)).collect();
    let mut passkeys = passkeys_by_item(conn)?;
    let mut folders: Vec<FolderRow> = folders(conn)?.into_iter().filter(|folder| in_scope(&folder.manifest_id)).collect();
    for manifest_id in &options.manifest_ids[1..] {
        put_manifest_in_folder(conn, manifest_id, &mut folders, &mut items)?;
    }

    let item_ids = document_ids(&options.manifest_ids, items.iter().map(|item| (item.manifest_id.as_str(), item.id.as_str())))?;
    let folder_ids = document_ids(&options.manifest_ids, folders.iter().map(|folder| (folder.manifest_id.as_str(), folder.id.as_str())))?;

    let mut result = ExportResult::default();
    let mut exported_items = Vec::with_capacity(items.len());
    for item in &items {
        let key = (id_key(&item.manifest_id), id_key(&item.id));
        let totp_codes = get_totp_codes_for_item(conn, &item.id, &item.manifest_id)?;
        let item_passkeys = passkeys.remove(&key).unwrap_or_default();
        exported_items.push(export_item(item, &item_ids[&key], &totp_codes, &item_passkeys, &mut result)?);
        match result.item_type_counts.iter_mut().find(|counted| counted.item_type == item.item_type) {
            Some(counted) => counted.count += 1,
            None => result.item_type_counts.push(ItemTypeCount { item_type: item.item_type.clone(), count: 1 }),
        }
    }
    result.item_count = exported_items.len();

    let account_id = guid_to_bytes(personal_manifest_id)?;
    let account = json!({
        "id": base64url_encode(&account_id),
        "username": options.account_username,
        "email": options.account_username,
        "collections": collections(&folders, &items, &item_ids, &folder_ids),
        "items": exported_items,
    });
    let document = json!({
        "version": { "major": 1, "minor": 0 },
        "exporterRpId": options.exporter_rp_id,
        "exporterDisplayName": options.exporter_display_name,
        "timestamp": chrono::Utc::now().timestamp().max(0) as u64,
        "accounts": [account],
    });
    result.document = serde_json::to_string(&document)?;
    Ok(result)
}

fn export_item(item: &VaultItem, document_id: &str, totp_codes: &[crate::vault_items::VaultTotpCode], passkeys: &[PasskeyRow], result: &mut ExportResult) -> VaultResult<Value> {
    let fields = read_fields(item);
    let mut credentials: Vec<Value> = Vec::new();
    let mut custom_fields: Vec<Value> = Vec::new();

    let is_card = item.item_type.eq_ignore_ascii_case("CreditCard");
    let is_note = item.item_type.eq_ignore_ascii_case("Note");
    let is_identity = is_identity_item(item);
    let login_name = fields.username.or(fields.email);

    if !is_card && !is_note && (login_name.is_some() || fields.password.is_some()) {
        let mut basic_auth = Map::new();
        basic_auth.insert("type".into(), json!("basic-auth"));
        if let Some(username) = login_name {
            basic_auth.insert("username".into(), editable_field("string", username, None));
        }
        if let Some(password) = fields.password {
            basic_auth.insert("password".into(), editable_field("concealed-string", password, None));
        }
        credentials.push(Value::Object(basic_auth));
    }
    // The email only has a place of its own when the username already took the basic-auth slot.
    if let (Some(_), Some(email)) = (fields.username, fields.email) {
        custom_fields.push(editable_field("email", email, Some("Email")));
    }

    for passkey in passkeys {
        // A passkey whose stored key cannot be read is left out; the rest of its item is still exported.
        if let Ok(credential) = passkey_credential(passkey, login_name) {
            credentials.push(credential);
            result.passkey_count += 1;
        }
    }

    for totp in totp_codes {
        let secret: String = totp.secret_key.chars().filter(|c| !c.is_whitespace()).collect::<String>().to_uppercase();
        if secret.is_empty() {
            continue;
        }
        let mut credential = Map::new();
        credential.insert("type".into(), json!("totp"));
        credential.insert("secret".into(), json!(secret));
        credential.insert("period".into(), json!(totp.period));
        credential.insert("digits".into(), json!(totp.digits));
        credential.insert("algorithm".into(), json!(totp.algorithm.to_lowercase()));
        if let Some(username) = login_name {
            credential.insert("username".into(), json!(username));
        }
        let issuer = if totp.name.trim().is_empty() { item.name.clone().unwrap_or_default() } else { totp.name.clone() };
        if !issuer.is_empty() {
            credential.insert("issuer".into(), json!(issuer));
        }
        credentials.push(Value::Object(credential));
        result.totp_count += 1;
    }

    if let Some(notes) = fields.notes {
        credentials.push(json!({ "type": "note", "content": editable_field("string", notes, None) }));
    }

    if is_card {
        let mut card = Map::new();
        card.insert("type".into(), json!("credit-card"));
        insert_field(&mut card, "number", "concealed-string", fields.card_number);
        insert_field(&mut card, "fullName", "string", fields.card_holder);
        insert_field(&mut card, "verificationNumber", "concealed-string", fields.card_cvv);
        insert_field(&mut card, "pin", "concealed-string", fields.card_pin);
        if let Some(expiry) = year_month(fields.card_expiry_year, fields.card_expiry_month) {
            card.insert("expiryDate".into(), editable_field("year-month", &expiry, None));
        }
        if card.len() > 1 {
            credentials.push(Value::Object(card));
        }
    }

    if item.item_type.eq_ignore_ascii_case("Wifi") {
        let mut wifi = Map::new();
        wifi.insert("type".into(), json!("wifi"));
        insert_field(&mut wifi, "ssid", "string", fields.wifi_ssid);
        insert_field(&mut wifi, "passphrase", "concealed-string", fields.wifi_password);
        if fields.wifi_hidden.is_some_and(is_checked) {
            wifi.insert("hidden".into(), editable_field("boolean", "true", None));
        }
        if wifi.len() > 1 {
            credentials.push(Value::Object(wifi));
        }
    }

    if fields.first_name.is_some() || fields.middle_name.is_some() || fields.last_name.is_some() {
        let mut name = Map::new();
        name.insert("type".into(), json!("person-name"));
        insert_field(&mut name, "given", "string", fields.first_name);
        insert_field(&mut name, "given2", "string", fields.middle_name);
        insert_field(&mut name, "surname", "string", fields.last_name);
        credentials.push(Value::Object(name));
    }
    if is_identity {
        // The country is stored as its ISO code; the state is free text and goes out as-is, as other exporters send it.
        let street = [fields.address_line1, fields.address_line2].into_iter().flatten().collect::<Vec<_>>().join("\n");
        let mut address = Map::new();
        address.insert("type".into(), json!("address"));
        insert_field(&mut address, "streetAddress", "string", Some(street.as_str()).filter(|street| !street.is_empty()));
        insert_field(&mut address, "postalCode", "string", fields.postal_code);
        insert_field(&mut address, "city", "string", fields.city);
        insert_field(&mut address, "territory", "subdivision-code", fields.state);
        insert_field(&mut address, "country", "country-code", fields.country);
        insert_field(&mut address, "tel", "string", fields.phone);
        if address.len() > 1 {
            credentials.push(Value::Object(address));
        }
        // CXF has no email or company credential for a person.
        if let Some(email) = fields.identity_email {
            custom_fields.push(editable_field("email", email, Some("Email")));
        }
        if let Some(company) = fields.company {
            custom_fields.push(editable_field("string", company, Some("Company")));
        }
    }
    if let Some(birthdate) = fields.birthdate.and_then(birth_date_field) {
        custom_fields.push(birthdate);
    }
    if let Some(gender) = fields.gender {
        custom_fields.push(editable_field("string", gender, Some("Gender")));
    }

    // A custom field above the first section joins the fields above; every section becomes a custom-fields credential labelled with its name.
    let mut sections: Vec<(&str, Vec<Value>)> = Vec::new();
    for field in &fields.custom {
        if field.field_type.eq_ignore_ascii_case("Section") {
            sections.push((field.label.as_str(), Vec::new()));
            continue;
        }
        // An unchecked checkbox has no value but still exports, as false.
        let exported = if field.field_type.eq_ignore_ascii_case("Checkbox") {
            editable_field("boolean", if is_checked(&field.value) { "true" } else { "false" }, Some(&field.label))
        } else if field.value.is_empty() {
            continue;
        } else {
            match (custom_field_type(&field.field_type), calendar_date(&field.value)) {
                ("date", Some(date)) => editable_field("date", &date, Some(&field.label)),
                ("date", None) => editable_field("string", &field.value, Some(&field.label)),
                (field_type, _) => editable_field(field_type, &field.value, Some(&field.label)),
            }
        };
        match sections.last_mut() {
            Some((_, section_fields)) => section_fields.push(exported),
            None => custom_fields.push(exported),
        }
    }
    if !custom_fields.is_empty() {
        credentials.push(json!({ "type": "custom-fields", "fields": custom_fields }));
    }
    for (label, section_fields) in sections.into_iter().filter(|(_, section_fields)| !section_fields.is_empty()) {
        credentials.push(json!({ "type": "custom-fields", "label": label, "fields": section_fields }));
    }

    let mut exported = Map::new();
    exported.insert("id".into(), json!(document_id));
    if let Some(seconds) = unix_seconds(item.created_at_ms) {
        exported.insert("creationAt".into(), json!(seconds));
    }
    if let Some(seconds) = unix_seconds(item.updated_at_ms) {
        exported.insert("modifiedAt".into(), json!(seconds));
    }
    exported.insert("title".into(), json!(item_title(item, passkeys)));
    let urls: Vec<String> = fields.urls.iter().filter_map(|url| exported_url(url)).collect();
    if !urls.is_empty() {
        exported.insert("scope".into(), json!({ "urls": urls, "androidApps": [] }));
    }
    exported.insert("credentials".into(), Value::Array(credentials));
    Ok(Value::Object(exported))
}

fn passkey_credential(passkey: &PasskeyRow, login_name: Option<&str>) -> VaultResult<Value> {
    let key = private_key_jwk_to_pkcs8(&passkey.private_key)?;
    // LEGACY: a passkey created before 0.32.0 has no CredentialId until a pull or schema rebuild rewrites the local vault;
    // its credential id is the 16 bytes of its Id. TODO: remove once pre-0.32.0 clients are no longer supported.
    let credential_id = match &passkey.credential_id {
        Some(bytes) if !bytes.is_empty() => bytes.clone(),
        _ => guid_to_bytes(&passkey.id)?,
    };
    let mut credential = json!({
        "type": "passkey",
        "credentialId": base64url_encode(&credential_id),
        "rpId": passkey.rp_id,
        "username": login_name.unwrap_or(passkey.display_name.as_str()),
        "userDisplayName": passkey.display_name,
        "userHandle": base64url_encode(&passkey.user_handle),
        "key": base64url_encode(&key),
    });
    if let Some(extensions) = fido2_extensions(passkey) {
        credential["fido2Extensions"] = extensions;
    }
    Ok(credential)
}

fn fido2_extensions(passkey: &PasskeyRow) -> Option<Value> {
    let kept = passkey.additional_data.as_deref().and_then(|bytes| serde_json::from_slice::<Value>(bytes).ok());
    let mut extensions = match kept.and_then(|data| data.get("fido2Extensions").cloned()) {
        Some(Value::Object(map)) => map,
        _ => Map::new(),
    };
    if let Some(prf_key) = passkey.prf_key.as_deref().filter(|key| !key.is_empty()) {
        // The authenticator evaluates the PRF with one secret whether or not user verification was performed.
        let secret = base64url_encode(prf_key);
        extensions.insert("hmacCredentials".into(), json!({ "algorithm": "hmac-sha256", "credWithUV": secret, "credWithoutUV": secret }));
    }
    (!extensions.is_empty()).then_some(Value::Object(extensions))
}

/// The id each row gets in the document, keyed by (manifest id, row id). CXF knows a row by its id alone, so a row whose GUID an
/// earlier listed manifest already uses gets an id derived from its manifest id and its own id.
fn document_ids<'a>(manifest_ids: &[String], rows: impl Iterator<Item = (&'a str, &'a str)>) -> VaultResult<HashMap<DocumentKey, String>> {
    let mut rows: Vec<(&str, &str)> = rows.collect();
    rows.sort_by_key(|(manifest_id, _)| manifest_ids.iter().position(|id| ids_equal(id, manifest_id)));
    let mut taken = HashSet::new();
    let mut ids = HashMap::with_capacity(rows.len());
    for (manifest_id, id) in rows {
        let key = (id_key(manifest_id), id_key(id));
        let bytes = if taken.insert(key.1.clone()) { guid_to_bytes(id)?.to_vec() } else { Sha256::digest(format!("{}:{}", key.0, key.1))[..16].to_vec() };
        ids.insert(key, base64url_encode(&bytes));
    }
    Ok(ids)
}

fn collections(folders: &[FolderRow], items: &[VaultItem], item_ids: &HashMap<DocumentKey, String>, folder_ids: &HashMap<DocumentKey, String>) -> Vec<Value> {
    let mut items_by_folder: HashMap<DocumentKey, Vec<String>> = HashMap::new();
    for item in items {
        if let Some(folder_id) = &item.folder_id {
            let manifest_key = id_key(&item.manifest_id);
            items_by_folder.entry((manifest_key.clone(), id_key(folder_id))).or_default().push(item_ids[&(manifest_key, id_key(&item.id))].clone());
        }
    }
    let known: HashSet<DocumentKey> = folders.iter().map(|folder| (id_key(&folder.manifest_id), id_key(&folder.id))).collect();
    let roots: Vec<&FolderRow> = folders.iter().filter(|folder| folder.parent_folder_id.as_deref().is_none_or(|parent| !known.contains(&(id_key(&folder.manifest_id), id_key(parent))))).collect();
    let mut visited = HashSet::new();
    roots.iter().filter_map(|folder| collection(folder, folders, &items_by_folder, folder_ids, &mut visited)).collect()
}

fn collection(folder: &FolderRow, folders: &[FolderRow], items_by_folder: &HashMap<DocumentKey, Vec<String>>, folder_ids: &HashMap<DocumentKey, String>, visited: &mut HashSet<DocumentKey>) -> Option<Value> {
    let key = (id_key(&folder.manifest_id), id_key(&folder.id));
    if !visited.insert(key.clone()) {
        return None;
    }
    let children: Vec<Value> = folders
        .iter()
        .filter(|child| ids_equal(&child.manifest_id, &folder.manifest_id) && child.parent_folder_id.as_deref().is_some_and(|parent| ids_equal(parent, &folder.id)))
        .filter_map(|child| collection(child, folders, items_by_folder, folder_ids, visited))
        .collect();
    let linked: Vec<Value> = items_by_folder.get(&key).map(|ids| ids.iter().map(|id| json!({ "item": id })).collect()).unwrap_or_default();
    let mut value = Map::new();
    value.insert("id".into(), json!(folder_ids[&key]));
    value.insert("title".into(), json!(folder.name));
    value.insert("items".into(), Value::Array(linked));
    if !children.is_empty() {
        value.insert("subCollections".into(), Value::Array(children));
    }
    Some(Value::Object(value))
}

fn is_identity_item(item: &VaultItem) -> bool {
    item.item_type.eq_ignore_ascii_case("Identity")
}

/// A multi-value system field other than the URL keeps its first value. The name, gender and birth date come from the
/// identity fields of an identity and the alias fields of any other item.
fn read_fields(item: &VaultItem) -> ItemFields<'_> {
    let identity = is_identity_item(item);
    let mut fields = ItemFields::default();
    for field in &item.fields {
        if field.is_custom_field {
            fields.custom.push(field);
            continue;
        }
        let value = field.value.trim();
        if value.is_empty() {
            continue;
        }
        let slot = match field.field_key.to_lowercase().as_str() {
            "login.url" => {
                fields.urls.push(value);
                continue;
            }
            "login.username" => &mut fields.username,
            "login.password" => &mut fields.password,
            "login.email" => &mut fields.email,
            "notes.content" => &mut fields.notes,
            "card.number" => &mut fields.card_number,
            "card.cardholder_name" => &mut fields.card_holder,
            "card.cvv" => &mut fields.card_cvv,
            "card.pin" => &mut fields.card_pin,
            "card.expiry_month" => &mut fields.card_expiry_month,
            "card.expiry_year" => &mut fields.card_expiry_year,
            "wifi.ssid" => &mut fields.wifi_ssid,
            "wifi.password" => &mut fields.wifi_password,
            "wifi.hidden" => &mut fields.wifi_hidden,
            "alias.first_name" if !identity => &mut fields.first_name,
            "alias.last_name" if !identity => &mut fields.last_name,
            "alias.gender" if !identity => &mut fields.gender,
            "alias.birthdate" if !identity => &mut fields.birthdate,
            "identity.first_name" if identity => &mut fields.first_name,
            "identity.middle_name" if identity => &mut fields.middle_name,
            "identity.last_name" if identity => &mut fields.last_name,
            "identity.gender" if identity => &mut fields.gender,
            "identity.company" if identity => &mut fields.company,
            "identity.birthdate" if identity => &mut fields.birthdate,
            "identity.email" if identity => &mut fields.identity_email,
            "identity.phone" if identity => &mut fields.phone,
            "identity.address_line1" if identity => &mut fields.address_line1,
            "identity.address_line2" if identity => &mut fields.address_line2,
            "identity.postal_code" if identity => &mut fields.postal_code,
            "identity.city" if identity => &mut fields.city,
            "identity.state" if identity => &mut fields.state,
            "identity.country" if identity => &mut fields.country,
            _ => continue,
        };
        if slot.is_none() {
            *slot = Some(value);
        }
    }
    fields
}

/// The CXF field type of a custom field; a legacy type (Email, Number, Phone, URL) goes out as a string, like the apps show it.
fn custom_field_type(field_type: &str) -> &'static str {
    match field_type.to_lowercase().as_str() {
        "password" | "hidden" => "concealed-string",
        "date" => "date",
        _ => "string",
    }
}

/// Whether the value of a checkbox field is checked.
fn is_checked(value: &str) -> bool {
    value.trim().eq_ignore_ascii_case("true")
}

/// A stored birth date as a "Birth date" custom field: a `date` when it is a real date, else `string`, so a value an older
/// app took as free text is not sent as a malformed date. The 0001-01-01 older vaults store for no date is left out.
fn birth_date_field(value: &str) -> Option<Value> {
    if value.starts_with("0001-01-01") {
        return None;
    }
    Some(match calendar_date(value) {
        Some(date) => editable_field("date", &date, Some("Birth date")),
        None => editable_field("string", value, Some("Birth date")),
    })
}

/// The YYYY-MM-DD of a stored date, without the time older vaults put after it; None when it is not a real date.
fn calendar_date(value: &str) -> Option<String> {
    let value = value.trim();
    let date = value.get(..10)?;
    let rest = &value[10..];
    let shaped = date.bytes().enumerate().all(|(index, byte)| if index == 4 || index == 7 { byte == b'-' } else { byte.is_ascii_digit() });
    let time = rest.is_empty() || ((rest.starts_with(' ') || rest.starts_with('T')) && rest[1..].starts_with(|c: char| c.is_ascii_digit()));
    (shaped && time && chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d").is_ok()).then(|| date.to_string())
}

fn editable_field(field_type: &str, value: &str, label: Option<&str>) -> Value {
    let mut field = Map::new();
    field.insert("fieldType".into(), json!(field_type));
    field.insert("value".into(), json!(value));
    if let Some(label) = label {
        field.insert("label".into(), json!(label));
    }
    Value::Object(field)
}

fn insert_field(target: &mut Map<String, Value>, name: &str, field_type: &str, value: Option<&str>) {
    if let Some(value) = value {
        target.insert(name.into(), editable_field(field_type, value, None));
    }
}

/// "YYYY-MM" from the stored expiry year and month; a two-digit year is taken as 20YY.
fn year_month(year: Option<&str>, month: Option<&str>) -> Option<String> {
    let year: u32 = year?.trim().parse().ok()?;
    let month: u32 = month?.trim().parse().ok()?;
    if !(1..=12).contains(&month) {
        return None;
    }
    let year = if year < 100 { 2000 + year } else { year };
    Some(format!("{year:04}-{month:02}"))
}

/// The item title; an item without a name is titled after its passkey's relying party.
fn item_title(item: &VaultItem, passkeys: &[PasskeyRow]) -> String {
    match item.name.as_deref().map(str::trim).filter(|name| !name.is_empty()) {
        Some(name) => name.to_string(),
        None => passkeys.first().map(|passkey| passkey.rp_id.clone()).unwrap_or_else(|| "Untitled".to_string()),
    }
}

/// A stored URL as it is exported: trimmed and otherwise as-is; a blank value or one with whitespace is left out.
fn exported_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    (!trimmed.is_empty() && !trimmed.chars().any(char::is_whitespace)).then(|| trimmed.to_string())
}

fn unix_seconds(millis: i64) -> Option<u64> {
    (millis > 0).then_some((millis / 1000) as u64)
}

fn passkeys_by_item(conn: &Connection) -> VaultResult<HashMap<(String, String), Vec<PasskeyRow>>> {
    const SQL: &str = "
        SELECT ManifestId, ItemId, Id, CredentialId, RpId, UserHandle, PrivateKey, PrfKey, DisplayName, AdditionalData
        FROM Passkeys
        WHERE IsDeleted = 0
        ORDER BY CreatedAt DESC";
    let mut statement = conn.prepare_cached(SQL).map_err(sql_error)?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>("ManifestId")?,
                row.get::<_, String>("ItemId")?,
                PasskeyRow {
                    id: row.get("Id")?,
                    credential_id: blob(row, "CredentialId")?,
                    rp_id: row.get("RpId")?,
                    user_handle: blob(row, "UserHandle")?.unwrap_or_default(),
                    private_key: row.get("PrivateKey")?,
                    prf_key: blob(row, "PrfKey")?,
                    display_name: row.get::<_, Option<String>>("DisplayName")?.unwrap_or_default(),
                    additional_data: blob(row, "AdditionalData")?,
                },
            ))
        })
        .map_err(sql_error)?;
    let mut passkeys: HashMap<(String, String), Vec<PasskeyRow>> = HashMap::new();
    for row in rows {
        let (manifest_id, item_id, passkey) = row.map_err(sql_error)?;
        passkeys.entry((id_key(&manifest_id), id_key(&item_id))).or_default().push(passkey);
    }
    Ok(passkeys)
}

fn folders(conn: &Connection) -> VaultResult<Vec<FolderRow>> {
    const SQL: &str = "SELECT Id, ManifestId, Name, ParentFolderId FROM Folders WHERE IsDeleted = 0 ORDER BY Weight, Name";
    let mut statement = conn.prepare_cached(SQL).map_err(sql_error)?;
    let rows = statement
        .query_map([], |row| Ok(FolderRow { id: row.get("Id")?, manifest_id: row.get("ManifestId")?, name: row.get("Name")?, parent_folder_id: row.get("ParentFolderId")? }))
        .map_err(sql_error)?;
    rows.collect::<Result<_, _>>().map_err(sql_error)
}

/// Add a shared manifest to the export as a top-level folder with its name. In AliasVault's datamodel a manifest is not a folder: showing
/// it as one is a choice of the apps, which the export replicates.
// Other implementations: MultiManifestRendering.ts (core/client).
fn put_manifest_in_folder(conn: &Connection, manifest_id: &str, folders: &mut Vec<FolderRow>, items: &mut [VaultItem]) -> VaultResult<()> {
    let is_root = |folder: &FolderRow| ids_equal(&folder.id, manifest_id);
    for folder in folders.iter_mut().filter(|folder| ids_equal(&folder.manifest_id, manifest_id) && folder.parent_folder_id.is_none() && !is_root(folder)) {
        folder.parent_folder_id = Some(manifest_id.to_string());
    }
    for item in items.iter_mut().filter(|item| ids_equal(&item.manifest_id, manifest_id) && item.folder_id.is_none()) {
        item.folder_id = Some(manifest_id.to_string());
    }
    // A vault written by an earlier build can still store the folder.
    if !folders.iter().any(is_root) {
        let name: Option<String> = conn.query_row("SELECT Name FROM Manifests WHERE Id = ?1 COLLATE NOCASE", [manifest_id], |row| row.get(0)).optional().map_err(sql_error)?.flatten();
        folders.push(FolderRow { id: manifest_id.to_string(), manifest_id: manifest_id.to_string(), name: name.unwrap_or_else(|| UNNAMED_SHARED_FOLDER.to_string()), parent_folder_id: None });
    }
    Ok(())
}

/// A BLOB column's bytes, None for NULL or any other type.
fn blob(row: &Row<'_>, column: &str) -> rusqlite::Result<Option<Vec<u8>>> {
    Ok(match row.get_ref(column)? {
        rusqlite::types::ValueRef::Blob(bytes) => Some(bytes.to_vec()),
        _ => None,
    })
}

fn sql_error(error: rusqlite::Error) -> VaultError {
    crate::sqlite_host::sql_error(error)
}
