//! Which manifests a push writes, and which manifests in the vault it cannot.

use std::collections::HashMap;

use super::types::{SharedManifestDto, MANIFEST_PERMISSION_ADMINISTER};
use secrecy::SecretString;
use crate::vault_model::{id_key, ids_equal};

/// One manifest this session can write, personal manifest first in every write set.
#[derive(Debug, Clone)]
pub(crate) struct ManifestRecord {
    pub manifest_id: String,
    pub is_personal: bool,
    /// The key this manifest's blob addresses are derived with.
    pub blob_ref_key: String,
    /// Whether this account may publish the manifest's email delivery key.
    pub can_administer: bool,
    /// The key this manifest encrypts with; None for the personal manifest, whose key the push supplies.
    pub vek: Option<SecretString>,
}

/// Why a held shared manifest is left out of a write.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum SkipReason {
    /// The vault holds no rows for it.
    NoRowsInVault,
    /// Its grant did not open in this session.
    KeyDidNotOpen,
}

/// Decide which manifests the next push writes (personal first), and which shared manifests it skips and why.
///
/// E.g. a push replaces the whole manifest on the server. Writing a shared manifest this vault has no rows for would empty it
/// for every member, and one whose key did not open cannot be encrypted, so in this example both of these are skipped.
pub(crate) fn resolve_write_set(personal_manifest_id: &str, personal_blob_ref_key: &str, stamped: &[String], opened: &HashMap<String, SecretString>, held: &HashMap<String, SharedManifestDto>) -> (Vec<ManifestRecord>, Vec<(String, SkipReason)>) {
    let mut records = vec![ManifestRecord { manifest_id: personal_manifest_id.to_string(), is_personal: true, blob_ref_key: personal_blob_ref_key.to_string(), can_administer: false, vek: None }];
    let mut skipped = Vec::new();
    let mut held: Vec<&SharedManifestDto> = held.values().collect();
    held.sort_by(|a, b| a.manifest_id.cmp(&b.manifest_id));
    for record in held {
        let manifest_id = record.manifest_id.clone();
        if !stamped.iter().any(|id| ids_equal(id, &manifest_id)) {
            skipped.push((manifest_id, SkipReason::NoRowsInVault));
            continue;
        }
        let Some((_, vek)) = opened.iter().find(|(id, _)| ids_equal(id, &manifest_id)) else {
            skipped.push((manifest_id, SkipReason::KeyDidNotOpen));
            continue;
        };
        records.push(ManifestRecord {
            manifest_id,
            is_personal: false,
            blob_ref_key: record.blob_ref_key.clone(),
            can_administer: record.has_permission(MANIFEST_PERMISSION_ADMINISTER),
            vek: Some(vek.clone()),
        });
    }
    (records, skipped)
}

/// The manifests the vault holds rows for that are not in `writable`.
pub(crate) fn unwritable_manifests(in_vault: &[String], writable: &[String]) -> Vec<String> {
    in_vault.iter().filter(|id| !writable.iter().any(|w| id_key(w) == id_key(id))).cloned().collect()
}
