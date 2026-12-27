//! What the apps may know about each manifest of the account.

use std::collections::BTreeMap;

use serde::Serialize;

use super::keys;
use super::operation::{engine_operation, NoInput, Outcome};
use super::state::{self, Ctx};
use super::types::MANIFEST_PERMISSION_EXPORT;
use crate::vault_model::id_key;

/// What the apps may know about a manifest; its keys are left out on purpose.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CachedManifestMetadata {
    is_personal: bool,
    /// See `MANIFEST_PERMISSION_*`.
    permissions: Vec<String>,
}

#[derive(Serialize)]
struct CachedManifestMetadataOutput {
    /// By manifest id.
    manifests: BTreeMap<String, CachedManifestMetadata>,
}

engine_operation!(
    /// Read what this device knows about each manifest of the account, without a server call.
    cached_manifest_metadata_operation, "read the manifest metadata", cached_manifest_metadata
);

/// The personal and shared manifests of the account, as the last pull stored them.
async fn cached_manifest_metadata(ctx: &mut Ctx, _input: NoInput) -> Outcome<CachedManifestMetadataOutput> {
    let mut manifests = BTreeMap::new();
    if let Some(ciphertext) = state::get::<String>(&ctx.host, state::SHARED_MANIFESTS).await? {
        // Records that do not open are an error here: an empty answer would make an export leave out folders without a word.
        let records = keys::decrypt_shared_manifest_records(&ciphertext, &ctx.encryption_key()?)?;
        manifests.extend(records.into_values().map(|record| (id_key(&record.manifest_id), CachedManifestMetadata { is_personal: false, permissions: record.permissions })));
    }
    if let Some(personal_id) = state::get::<String>(&ctx.host, state::VAULT_PERSONAL_MANIFEST_ID).await? {
        // The server sends no permissions for the personal manifest: it cannot be shared, and its owner may always export it.
        manifests.insert(id_key(&personal_id), CachedManifestMetadata { is_personal: true, permissions: vec![MANIFEST_PERMISSION_EXPORT.to_string()] });
    }
    Ok(Ok(CachedManifestMetadataOutput { manifests }))
}
