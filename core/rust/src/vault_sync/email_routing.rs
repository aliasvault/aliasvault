//! Which manifest an email alias belongs to: the routing set a push sends, and moving an alias to another manifest.

use std::collections::{HashMap, HashSet};

use secrecy::ExposeSecret;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::db::value_string;
use super::errors::SyncResult;
use super::operation::{engine_operation, ManifestOutput, Outcome, Refusal};
use super::state::Ctx;
use super::types::{ClaimedEmailAddress, EmailRoutingPush, ManifestRevision};
use super::{http, keys};
use crate::crypto;
use crate::vault_codec::row::{is_deleted, rows_of, str_col, truthy};
use crate::vault_codec::Manifest;
use crate::vault_model::id_key;
use crate::vault_model::names::{DELETED_AT_COL, FIELD_KEY_COL, FIELD_VALUES_TABLE, ID_COL, ITEMS_TABLE, ITEM_ID_COL};

/// The field key of an item's login email.
const FIELD_KEY_LOGIN_EMAIL: &str = "login.email";

/// Whether an address (lowercase) is on one of the server's own email domains.
fn is_private_address(address: &str, private_email_domains: &[String]) -> bool {
    address.split_once('@').is_some_and(|(_, domain)| !domain.is_empty() && private_email_domains.iter().any(|candidate| candidate.trim().eq_ignore_ascii_case(domain)))
}

/// Build the routing set from the canonicalized manifests, the user's own included, read at `manifest_revisions`.
pub(crate) fn build_email_routing(manifests: &[Manifest], private_email_domains: &[String], manifest_revisions: &HashMap<String, i64>) -> EmailRoutingPush {
    let mut by_pair: HashMap<String, ClaimedEmailAddress> = HashMap::new();
    let mut order: Vec<String> = Vec::new();

    for manifest in manifests {
        let live_item_ids: HashSet<String> = rows_of(&manifest.tables, ITEMS_TABLE)
            .iter()
            .filter(|row| !is_deleted(row) && row.get(DELETED_AT_COL).is_none_or(Value::is_null))
            .filter_map(|row| row.get(ID_COL).map(value_string))
            .collect();

        for field_value in rows_of(&manifest.tables, FIELD_VALUES_TABLE) {
            if str_col(field_value, FIELD_KEY_COL) != Some(FIELD_KEY_LOGIN_EMAIL) || is_deleted(field_value) {
                continue;
            }
            let item_id = field_value.get(ITEM_ID_COL).map(value_string).unwrap_or_default();
            if !live_item_ids.contains(&item_id) {
                continue;
            }

            let address = field_value.get("Value").and_then(Value::as_str).map(|value| value.trim().to_lowercase()).unwrap_or_default();
            if !is_private_address(&address, private_email_domains) {
                continue;
            }

            let paused = truthy(field_value.get("IsDisabled"));
            let pair_key = format!("{}\0{}", address, manifest.manifest_id);
            match by_pair.get_mut(&pair_key) {
                // Several items in one manifest may carry the same address; one of them still wanting mail keeps it routed.
                Some(existing) => existing.paused = existing.paused && paused,
                None => {
                    order.push(pair_key.clone());
                    by_pair.insert(pair_key, ClaimedEmailAddress { address, manifest_id: manifest.manifest_id.clone(), paused });
                }
            }
        }
    }

    EmailRoutingPush {
        email_address_list: order.into_iter().filter_map(|key| by_pair.remove(&key)).collect(),
        covered_manifest_ids: manifests.iter().map(|manifest| manifest.manifest_id.clone()).collect(),
        base_revisions: manifests
            .iter()
            .map(|manifest| ManifestRevision { manifest_id: manifest.manifest_id.clone(), revision: manifest_revisions.get(&manifest.manifest_id).copied().unwrap_or(0), encrypted_name: None, key_version: 0 })
            .collect(),
    }
}

#[derive(Serialize)]
struct EmailClaimLookupRequest {
    addresses: Vec<String>,
}

/// An email alias as the server knows it.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct EmailClaimInfo {
    address: String,
    owner_manifest_id: String,
    /// The version of the alias claim, which a transfer signs.
    claim_version: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EmailClaimTransferRequest<'a> {
    target_manifest_id: &'a str,
    claims: Vec<SignedEmailClaimTransfer>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SignedEmailClaimTransfer {
    address: String,
    source_manifest_id: String,
    claim_version: i64,
    signature: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TransferEmailClaimInput {
    #[serde(rename = "manifestId")]
    target_manifest_id: String,
    aliases: Vec<LeavingEmail>,
}

/// An email address and the manifest its item leaves.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LeavingEmail {
    address: String,
    source_manifest_id: String,
}

engine_operation!(
    /// Move email aliases to another manifest this account can open.
    transfer_email_claim_operation, "move email aliases", transfer_email_claim
);

/// Move the email aliases among the given addresses to another manifest, in one atomic request. An alias only moves when the
/// manifest its item leaves owns it.
async fn transfer_email_claim(ctx: &mut Ctx, input: TransferEmailClaimInput) -> Outcome<ManifestOutput> {
    let TransferEmailClaimInput { target_manifest_id, aliases } = input;
    let done = ManifestOutput { manifest_id: target_manifest_id.clone() };
    // Only addresses on the server's own domains are looked up: it has no business knowing the user's other ones.
    let leaving: HashSet<(String, String)> = aliases
        .into_iter()
        .map(|alias| (alias.address.trim().to_lowercase(), id_key(&alias.source_manifest_id)))
        .filter(|(address, _)| is_private_address(address, &ctx.request.private_email_domains))
        .collect();
    if leaving.is_empty() {
        return Ok(Ok(done));
    }

    let addresses: HashSet<String> = leaving.iter().map(|(address, _)| address.clone()).collect();
    let owned: Vec<EmailClaimInfo> = http::post(&ctx.host, "vault/email-claims/lookup", &EmailClaimLookupRequest { addresses: addresses.into_iter().collect() }, false).await?;
    let movable: Vec<EmailClaimInfo> = owned.into_iter().filter(|claim| leaving.contains(&(claim.address.clone(), id_key(&claim.owner_manifest_id)))).collect();
    if movable.is_empty() {
        return Ok(Ok(done));
    }

    let Some(signing_key) = keys::signing_private_key(ctx).await? else { return Ok(Err(Refusal::VaultUpgradeRequired)) };
    let claims = movable
        .into_iter()
        .map(|EmailClaimInfo { address, owner_manifest_id, claim_version }| {
            let message = crypto::signing::email_claim_transfer_message(&address, &owner_manifest_id, &target_manifest_id, claim_version);
            let signature = crypto::signing::sign(signing_key.expose_secret(), &message)?;
            Ok(SignedEmailClaimTransfer { address, source_manifest_id: owner_manifest_id, claim_version, signature })
        })
        .collect::<SyncResult<Vec<_>>>()?;
    let count = claims.len();
    http::post_no_content(&ctx.host, "vault/email-claims/transfer", &EmailClaimTransferRequest { target_manifest_id: &target_manifest_id, claims }).await?;
    ctx.log(format!("[Email] Moved {} email alias(es) to manifest {}.", count, target_manifest_id)).await;
    Ok(Ok(done))
}
