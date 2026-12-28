//! The vault's SQLite: the local vault through the host, the staging database in-process.

use std::collections::HashMap;

use serde_json::{json, Map, Value};

use super::errors::{SyncError, SyncResult};
use super::legacy;
use super::session::Host;
use super::types::{Ack, Command, Db, DbRows, LogLevel};
use crate::common::encoding::uuid_from_bytes;
use crate::common::timestamp::{now_iso_utc, now_vault_datetime};
use crate::sqlite_host::{MemoryDatabase, SqlStatement};
use crate::vault_codec::row::{blob_ref_of, inline_bytes, str_col};
use crate::vault_codec::{blob_spec_for, is_skip_table, manifest_scoped_tables, CodecRecord, CodecTableData, MaterializedTables};
use crate::vault_model::{id_key, ids_equal, MANIFEST_ID_COL, UNSTAMPED_MANIFEST_ID};

pub(crate) type Row = Map<String, Value>;

/// The blob bytes at hand, per manifest: a row only gets the bytes of a blob its own manifest holds, so a shared
/// manifest that references a personal blob by its hash gets nothing.
#[derive(Debug, Clone, Default)]
pub(crate) struct LoadedBlobs(HashMap<(String, String), Vec<u8>>);

impl LoadedBlobs {
    /// Add a manifest's blob, keeping the bytes already there.
    pub fn add(&mut self, manifest_id: &str, hash: &str, bytes: Vec<u8>) {
        self.0.entry((id_key(manifest_id), hash.to_string())).or_insert(bytes);
    }

    pub fn get(&self, manifest_id: &str, hash: &str) -> Option<&Vec<u8>> {
        self.0.get(&(id_key(manifest_id), hash.to_string()))
    }

    pub fn len(&self) -> usize {
        self.0.len()
    }
}

/// Rows per `dbExec` batch when bulk-loading a materialized vault.
const INSERT_BATCH_ROWS: usize = 400;

const TABLE_COLUMNS: &str = "SELECT m.name AS TableName, p.name AS ColumnName FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type = 'table' ORDER BY m.name, p.cid";

pub(crate) async fn query(host: &Host, db: Db, sql: &str, params: Vec<Value>) -> SyncResult<Vec<Row>> {
    match db {
        Db::Local => Ok(host.call::<DbRows>(Command::DbQuery { sql: sql.to_string(), params }).await?.rows),
        Db::Staging => host.with_staging(|staging| staging.query(sql, &params)),
    }
}

pub(crate) async fn exec(host: &Host, db: Db, statements: Vec<SqlStatement>) -> SyncResult<()> {
    if statements.is_empty() {
        return Ok(());
    }
    match db {
        Db::Local => host.call::<Ack>(Command::DbExec { statements }).await.map(|_| ()),
        Db::Staging => host.with_staging(|staging| staging.exec(&statements)),
    }
}

/// Serialize a database to SQLite bytes.
pub(crate) async fn export(host: &Host, db: Db) -> SyncResult<Vec<u8>> {
    match db {
        Db::Local => {
            let (_, bytes) = host.call_with_bytes::<Ack>(Command::DbExport, None).await?;
            bytes.ok_or_else(|| SyncError::Other("host returned no database bytes".to_string()))
        }
        Db::Staging => host.with_staging(MemoryDatabase::export),
    }
}

/// A cell as text: strings as they are, null as empty, anything else in its JSON form.
pub(crate) fn value_string(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

/// A row's cell as text, empty when absent.
fn cell_string(row: &Row, column: &str) -> String {
    row.get(column).map(value_string).unwrap_or_default()
}

/// The names of every user table.
async fn list_user_tables(host: &Host, db: Db) -> SyncResult<Vec<String>> {
    let rows = query(host, db, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name", vec![]).await?;
    Ok(rows.iter().filter_map(|row| row.get("name").and_then(Value::as_str).map(str::to_string)).collect())
}

/// Every user table with its rows, the shape canonicalize takes.
pub(crate) async fn read_tables(host: &Host, db: Db) -> SyncResult<Vec<CodecTableData>> {
    let mut tables = Vec::new();
    // Bookkeeping tables never reach a manifest, so their rows are not read either.
    for name in list_user_tables(host, db).await?.into_iter().filter(|name| !is_skip_table(name)) {
        let rows = query(host, db, &format!("SELECT * FROM \"{}\"", name), vec![]).await?;
        tables.push(CodecTableData { name, records: rows.into_iter().map(row_to_record).collect() });
    }
    Ok(tables)
}

/// The named tables that exist, keyed by name.
pub(crate) async fn read_named_tables(host: &Host, db: Db, names: &[String]) -> SyncResult<HashMap<String, Vec<CodecRecord>>> {
    let existing = list_user_tables(host, db).await?;
    let mut out = HashMap::new();
    for name in names {
        if !existing.contains(name) {
            continue;
        }
        let rows = query(host, db, &format!("SELECT * FROM \"{}\"", name), vec![]).await?;
        out.insert(name.clone(), rows.into_iter().map(row_to_record).collect());
    }
    Ok(out)
}

fn row_to_record(row: Row) -> CodecRecord {
    row.into_iter().collect()
}

/// The column set of every table in a database, as materialize needs it.
pub(crate) async fn schema_columns(host: &Host, db: Db) -> SyncResult<HashMap<String, Vec<String>>> {
    let mut out: HashMap<String, Vec<String>> = HashMap::new();
    for row in query(host, db, TABLE_COLUMNS, vec![]).await? {
        let (Some(table), Some(column)) = (row.get("TableName").and_then(Value::as_str), row.get("ColumnName").and_then(Value::as_str)) else { continue };
        out.entry(table.to_string()).or_default().push(column.to_string());
    }
    Ok(out)
}

/// The latest EF migration id a database is stamped with, empty when unstamped.
pub(crate) async fn latest_migration_id(host: &Host, db: Db) -> SyncResult<String> {
    let has_table = !query(host, db, "SELECT name FROM sqlite_master WHERE type='table' AND name='__EFMigrationsHistory'", vec![]).await?.is_empty();
    if !has_table {
        return Ok(String::new());
    }
    let rows = query(host, db, "SELECT MigrationId FROM __EFMigrationsHistory ORDER BY MigrationId DESC LIMIT 1", vec![]).await?;
    Ok(rows.first().and_then(|row| row.get("MigrationId")).and_then(Value::as_str).unwrap_or("").to_string())
}

/// Where the local vault's schema stands against the current one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum SchemaState {
    /// LEGACY: still on the frozen sqlite-blob upgrade chain (a pre-2.0.0 vault), which the host walks first.
    LegacyChain,
    /// Predates the current full schema; the manifest migration rebuilds it locally.
    Stale,
    Current,
}

/// Where the local vault's schema stands against `current_migration_id`.
pub(crate) async fn schema_state(host: &Host, current_migration_id: &str) -> SyncResult<SchemaState> {
    let local = latest_migration_id(host, Db::Local).await?;
    if local.is_empty() {
        return Err(SyncError::Other("No migrations found in the database.".to_string()));
    }
    // LEGACY: a pre-2.0.0 stamp still walks the frozen sqlite-blob chain. TODO: remove with `legacy.rs`.
    if legacy::stamp_predates_manifest_schema(&local)? {
        return Ok(SchemaState::LegacyChain);
    }
    Ok(if !current_migration_id.is_empty() && local.as_str() < current_migration_id { SchemaState::Stale } else { SchemaState::Current })
}

/// Whether a table has a column.
async fn has_column(host: &Host, db: Db, table: &str, column: &str) -> SyncResult<bool> {
    Ok(!query(host, db, "SELECT name FROM pragma_table_info(?) WHERE name = ?", vec![json!(table), json!(column)]).await?.is_empty())
}

/// Every manifest id the rows of this vault name; the caller compares them with the writable set.
pub(crate) async fn manifest_ids_in_vault(host: &Host, db: Db) -> SyncResult<Vec<String>> {
    // Table names come from the registry, never from the database; a vault on an older schema lacks some.
    let columns = schema_columns(host, db).await?;
    let selects: Vec<String> = manifest_scoped_tables()
        .into_iter()
        .filter(|table| columns.get(*table).is_some_and(|names| names.iter().any(|name| name == MANIFEST_ID_COL)))
        .map(|table| format!("SELECT {} FROM \"{}\"", MANIFEST_ID_COL, table))
        .collect();
    if selects.is_empty() {
        return Ok(Vec::new());
    }

    let rows = query(host, db, &format!("{} ORDER BY 1", selects.join(" UNION ")), vec![]).await?;
    let mut ids: Vec<String> = Vec::new();
    for id in rows.iter().filter_map(|row| row.get(MANIFEST_ID_COL).and_then(Value::as_str)) {
        if !id.is_empty() && !ids_equal(id, UNSTAMPED_MANIFEST_ID) && !ids.iter().any(|known| known == id) {
            ids.push(id.to_string());
        }
    }
    Ok(ids)
}

/// Load materialized tables into the fresh staging database, re-embedding blob bytes, and check its foreign keys.
pub(crate) async fn insert_materialized(host: &Host, materialized: &MaterializedTables, schema_columns: &HashMap<String, Vec<String>>, blobs: &LoadedBlobs) -> SyncResult<()> {
    for table in &materialized.tables {
        if table.records.is_empty() {
            continue;
        }
        if !schema_columns.contains_key(&table.name) {
            host.log(LogLevel::Warn, format!("[Pull] Skipping table \"{}\" ({} rows), not present in the schema.", table.name, table.records.len())).await;
            continue;
        }

        let blob_column = blob_spec_for(&table.name).map(|spec| spec.column);
        let mut batch = Vec::with_capacity(INSERT_BATCH_ROWS);
        for row in &table.records {
            let mut columns: Vec<&String> = row.keys().collect();
            columns.sort();
            let blob_bytes = |column: &str, hash: &str| blobs.get(str_col(row, MANIFEST_ID_COL)?, hash).filter(|_| blob_column == Some(column));
            let params: Vec<Value> = columns.iter().map(|column| bind_value(&row[*column], |hash| blob_bytes(column, hash))).collect();
            let quoted: Vec<String> = columns.iter().map(|column| format!("\"{}\"", column)).collect();
            let placeholders = vec!["?"; columns.len()].join(", ");
            batch.push(SqlStatement { sql: format!("INSERT INTO \"{}\" ({}) VALUES ({})", table.name, quoted.join(", "), placeholders), params });
            if batch.len() >= INSERT_BATCH_ROWS {
                exec(host, Db::Staging, std::mem::take(&mut batch)).await.map_err(|e| rows_rejected(&table.name, e))?;
            }
        }
        exec(host, Db::Staging, batch).await.map_err(|e| rows_rejected(&table.name, e))?;
    }

    let violations = query(host, Db::Staging, "PRAGMA foreign_key_check", vec![]).await?;
    if !violations.is_empty() {
        let sample: Vec<String> = violations.iter().take(5).map(|v| format!("{} row {} > missing parent in {}", cell_string(v, "table"), cell_string(v, "rowid"), cell_string(v, "parent"))).collect();
        return Err(SyncError::VaultDataRejected(format!("foreign key check fails ({} violations): {}", violations.len(), sample.join("; "))));
    }
    Ok(())
}

/// A failed insert into the fresh staging database is a row the schema refuses (the vault data), not a storage failure.
fn rows_rejected(table: &str, error: SyncError) -> SyncError {
    match error {
        SyncError::Staging(message) => SyncError::VaultDataRejected(format!("table {}: {}", table, message)),
        other => other,
    }
}

/// A materialized cell as a bind parameter: blob markers bind as their bytes (NULL when there are none), anything else as-is.
fn bind_value<'a>(value: &Value, blob_bytes: impl Fn(&str) -> Option<&'a Vec<u8>>) -> Value {
    match blob_ref_of(value) {
        Some((hash, _)) => blob_bytes(hash).map(|bytes| inline_bytes(bytes)).unwrap_or(Value::Null),
        None => value.clone(),
    }
}

/// A random lowercase UUID v4.
pub(crate) fn new_id() -> String {
    uuid_from_bytes(crate::common::rng::random_array(), 4)
}

const GET_ACTIVE_PUBLIC_KEY_FOR_MANIFEST: &str = "SELECT x.PublicKey FROM EncryptionKeys x WHERE x.ManifestId = ? AND x.IsPrimary = 1 AND x.IsDeleted = 0 LIMIT 1";
const DEMOTE_KEYS_FOR_MANIFEST: &str = "UPDATE EncryptionKeys SET IsPrimary = 0, UpdatedAt = ? WHERE ManifestId = ? AND IsPrimary = 1";
const INSERT_KEY_FOR_MANIFEST: &str = "INSERT INTO EncryptionKeys (Id, ManifestId, PublicKey, PrivateKey, IsPrimary, CreatedAt, UpdatedAt, IsDeleted) VALUES (?, ?, ?, ?, 1, ?, ?, 0)";
const MANIFEST_NAMES: &str = "SELECT Id, Name FROM Manifests WHERE Name IS NOT NULL";
const UPDATE_MANIFEST_NAME: &str = "UPDATE Manifests SET Name = ? WHERE Id = ?";
const UPSERT_MANIFEST_NAME: &str = "INSERT INTO Manifests (Id, Name) VALUES (?, ?) ON CONFLICT(Id) DO UPDATE SET Name = excluded.Name";

/// The public half of a manifest's active mail delivery keypair, when it has one.
pub(crate) async fn active_public_key_for_manifest(host: &Host, manifest_id: &str) -> SyncResult<Option<String>> {
    let rows = query(host, Db::Local, GET_ACTIVE_PUBLIC_KEY_FOR_MANIFEST, vec![json!(manifest_id)]).await?;
    Ok(rows.first().and_then(|row| row.get("PublicKey")).and_then(Value::as_str).map(str::to_string))
}

/// A delivery keypair change that can be undone when the write it was made for does not land.
pub(crate) struct DeliveryKeyChange {
    pub new_key_id: String,
    pub previous_primary_ids: Vec<String>,
}

const PRIMARY_KEY_IDS_FOR_MANIFEST: &str = "SELECT Id FROM EncryptionKeys WHERE ManifestId = ? AND IsPrimary = 1";
const DELETE_KEY: &str = "DELETE FROM EncryptionKeys WHERE Id = ?";
const PROMOTE_KEY: &str = "UPDATE EncryptionKeys SET IsPrimary = 1 WHERE Id = ?";

/// Make a keypair the manifest's active one, remembering what changed so it can be undone.
pub(crate) async fn rotate_active_key_for_manifest(host: &Host, manifest_id: &str, public_key: &str, private_key: &str) -> SyncResult<DeliveryKeyChange> {
    let previous_primary_ids = query(host, Db::Local, PRIMARY_KEY_IDS_FOR_MANIFEST, vec![json!(manifest_id)]).await?.iter().filter_map(|row| row.get("Id").and_then(Value::as_str)).map(str::to_string).collect();
    let new_key_id = new_id();
    let now = now_vault_datetime();
    let statements = vec![
        SqlStatement { sql: DEMOTE_KEYS_FOR_MANIFEST.to_string(), params: vec![json!(now), json!(manifest_id)] },
        SqlStatement { sql: INSERT_KEY_FOR_MANIFEST.to_string(), params: vec![json!(new_key_id), json!(manifest_id), json!(public_key), json!(private_key), json!(now), json!(now)] },
    ];
    exec(host, Db::Local, statements).await?;
    Ok(DeliveryKeyChange { new_key_id, previous_primary_ids })
}

/// Undo a delivery keypair change.
pub(crate) async fn undo_active_key_change(host: &Host, change: &DeliveryKeyChange) -> SyncResult<()> {
    let mut statements = vec![SqlStatement { sql: DELETE_KEY.to_string(), params: vec![json!(change.new_key_id)] }];
    statements.extend(change.previous_primary_ids.iter().map(|id| SqlStatement { sql: PROMOTE_KEY.to_string(), params: vec![json!(id)] }));
    exec(host, Db::Local, statements).await
}

/// A new mail delivery keypair of a manifest, as its `EncryptionKeys` row.
pub(crate) struct DeliveryKeyRow {
    id: String,
    manifest_id: String,
    pub public_key: String,
    private_key: String,
    created_at: String,
}

impl DeliveryKeyRow {
    pub fn new(manifest_id: &str, public_key: &str, private_key: &str) -> Self {
        Self { id: new_id(), manifest_id: manifest_id.to_string(), public_key: public_key.to_string(), private_key: private_key.to_string(), created_at: now_vault_datetime() }
    }

    /// The row as canonicalize reads it from a vault.
    pub fn record(&self) -> CodecRecord {
        CodecRecord::from_iter([
            ("Id".to_string(), json!(self.id)),
            ("ManifestId".to_string(), json!(self.manifest_id)),
            ("PublicKey".to_string(), json!(self.public_key)),
            ("PrivateKey".to_string(), json!(self.private_key)),
            ("IsPrimary".to_string(), json!(1)),
            ("CreatedAt".to_string(), json!(self.created_at)),
            ("UpdatedAt".to_string(), json!(self.created_at)),
            ("IsDeleted".to_string(), json!(0)),
        ])
    }
}

/// Make a keypair the manifest's active one, demoting (never deleting) whatever it supersedes.
pub(crate) async fn set_active_key_for_manifest(host: &Host, key: &DeliveryKeyRow) -> SyncResult<()> {
    let statements = vec![
        SqlStatement { sql: DEMOTE_KEYS_FOR_MANIFEST.to_string(), params: vec![json!(key.created_at), json!(key.manifest_id)] },
        SqlStatement { sql: INSERT_KEY_FOR_MANIFEST.to_string(), params: vec![json!(key.id), json!(key.manifest_id), json!(key.public_key), json!(key.private_key), json!(key.created_at), json!(key.created_at)] },
    ];
    exec(host, Db::Local, statements).await
}

/// What each manifest is called, keyed by lower-cased id.
pub(crate) async fn manifest_display_names(host: &Host) -> SyncResult<HashMap<String, String>> {
    // A vault whose schema predates the Manifests table names none.
    if !has_column(host, Db::Local, "Manifests", "Name").await? {
        return Ok(HashMap::new());
    }
    let rows = query(host, Db::Local, MANIFEST_NAMES, vec![]).await?;
    Ok(rows
        .iter()
        .filter_map(|row| Some((id_key(row.get("Id")?.as_str()?), row.get("Name")?.as_str()?.to_string())))
        .collect())
}

/// Name a manifest in the local vault.
pub(crate) async fn set_manifest_name(host: &Host, manifest_id: &str, name: Option<&str>) -> SyncResult<()> {
    exec(host, Db::Local, vec![SqlStatement { sql: UPSERT_MANIFEST_NAME.to_string(), params: vec![json!(id_key(manifest_id)), json!(name)] }]).await
}

/// Name the manifests a database already holds; a manifest it does not hold stays out of it.
pub(crate) async fn apply_manifest_names(host: &Host, db: Db, names: &HashMap<String, String>) -> SyncResult<()> {
    let statements: Vec<SqlStatement> = names.iter().map(|(manifest_id, name)| SqlStatement { sql: UPDATE_MANIFEST_NAME.to_string(), params: vec![json!(name), json!(id_key(manifest_id))] }).collect();
    exec(host, db, statements).await
}

/// Prune expired trash items in place. Returns the number of statements executed.
pub(crate) async fn prune_in_place(host: &Host, retention_days: u32) -> SyncResult<usize> {
    let mut tables = Vec::new();
    for table_query in crate::vault_pruner::get_prune_table_queries() {
        let rows = query(host, Db::Local, &table_query.query, vec![]).await?;
        tables.push(CodecTableData { name: table_query.name, records: rows.into_iter().map(row_to_record).collect() });
    }
    let output = crate::vault_pruner::prune_vault(crate::vault_pruner::PruneInput { tables, current_time: now_iso_utc(), retention_days })?;
    let count = output.statements.len();
    exec(host, Db::Local, output.statements).await?;
    Ok(count)
}
