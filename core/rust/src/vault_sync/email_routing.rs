//! Which manifest an email alias belongs to: the routing set a push sends, and moving an alias to another manifest.

use std::collections::{HashMap, HashSet};

use secrecy::ExposeSecret;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::db::value_string;
use super::errors::SyncResult;
use super::operation::{engine_operation, ManifestOutput, Outcome, Refusal};
use super::state::Ctx;
use super::types::{ClaimedEmailAddress, EmailClaimTransferRequest, EmailRoutingPush, ManifestRevision, SignedEmailClaimTransfer};
use super::{http, keys, state};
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
        transfers: Vec::new(),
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

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TransferEmailClaimInput {
    #[serde(rename = "manifestId")]
    target_manifest_id: String,
    aliases: Vec<LeavingEmail>,
    /// Whether the aliases move together with their items, in the vault write that moves those, instead of right away.
    #[serde(default)]
    with_items: bool,
}

/// An email address and the manifest its item leaves.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LeavingEmail {
    address: String,
    source_manifest_id: String,
}

/// An alias move the user confirmed, waiting for the vault write that moves its item.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PendingAliasMove {
    pub address: String,
    pub source_manifest_id: String,
    pub target_manifest_id: String,
}

engine_operation!(
    /// Move email aliases to another manifest this account can open.
    transfer_email_claim_operation, "move email aliases", transfer_email_claim
);

/// Move the email aliases among the given addresses to another manifest, all or none. An alias only moves when the manifest
/// its item leaves owns it. With `with_items` the server only checks the move here, and the next vault write carries it.
async fn transfer_email_claim(ctx: &mut Ctx, input: TransferEmailClaimInput) -> Outcome<ManifestOutput> {
    let TransferEmailClaimInput { target_manifest_id, aliases, with_items } = input;
    let done = ManifestOutput { manifest_id: target_manifest_id.clone() };
    // Only addresses on the server's own domains are looked up: it has no business knowing the user's other ones.
    let leaving: Vec<PendingAliasMove> = aliases
        .into_iter()
        .map(|alias| PendingAliasMove { address: alias.address.trim().to_lowercase(), source_manifest_id: id_key(&alias.source_manifest_id), target_manifest_id: target_manifest_id.clone() })
        .filter(|alias| is_private_address(&alias.address, &ctx.request.private_email_domains))
        .collect();

    let transfers = match sign_transfers(ctx, &leaving).await? {
        Ok(transfers) => transfers,
        Err(refusal) => return Ok(Err(refusal)),
    };
    for mut transfer in transfers {
        transfer.check_only = with_items;
        http::post_no_content(&ctx.host, "vault/email-claims/transfer", &transfer).await?;
        ctx.log(format!("[Email] {} {} email alias(es) to manifest {}.", if with_items { "Next vault write moves" } else { "Moved" }, transfer.claims.len(), target_manifest_id)).await;
        if with_items {
            let mut pending = pending_alias_moves(ctx).await?;
            pending.retain(|known| !transfer.claims.iter().any(|claim| claim.address == known.address));
            pending.extend(leaving.iter().filter(|alias| transfer.claims.iter().any(|claim| claim.address == alias.address && id_key(&claim.source_manifest_id) == alias.source_manifest_id)).cloned());
            set_pending_alias_moves(ctx, &pending).await?;
        }
    }
    Ok(Ok(done))
}

/// Sign the given moves for the aliases their source manifest owns, one request per target manifest.
async fn sign_transfers(ctx: &mut Ctx, moves: &[PendingAliasMove]) -> Outcome<Vec<EmailClaimTransferRequest>> {
    if moves.is_empty() {
        return Ok(Ok(Vec::new()));
    }
    let addresses: HashSet<&String> = moves.iter().map(|alias| &alias.address).collect();
    let owned: Vec<EmailClaimInfo> = http::post(&ctx.host, "vault/email-claims/lookup", &EmailClaimLookupRequest { addresses: addresses.into_iter().cloned().collect() }, false).await?;
    let mut signing_key = None;
    let mut transfers: Vec<EmailClaimTransferRequest> = Vec::new();
    for EmailClaimInfo { address, owner_manifest_id, claim_version } in owned {
        let Some(alias) = moves.iter().find(|alias| alias.address == address && alias.source_manifest_id == id_key(&owner_manifest_id)) else { continue };
        if signing_key.is_none() {
            signing_key = keys::signing_private_key(ctx).await?;
        }
        let Some(key) = &signing_key else { return Ok(Err(Refusal::VaultUpgradeRequired)) };
        let target = &alias.target_manifest_id;
        let message = crypto::signing::email_claim_transfer_message(&address, &owner_manifest_id, target, claim_version);
        let claim = SignedEmailClaimTransfer { address, source_manifest_id: owner_manifest_id, claim_version, signature: crypto::signing::sign(key.expose_secret(), &message)? };
        match transfers.iter_mut().find(|transfer| &transfer.target_manifest_id == target) {
            Some(transfer) => transfer.claims.push(claim),
            None => transfers.push(EmailClaimTransferRequest { target_manifest_id: target.clone(), claims: vec![claim], check_only: false }),
        }
    }
    Ok(Ok(transfers))
}

/// The pending moves whose item arrived in the target manifest, signed for the vault write that carries `routing`.
pub(crate) async fn transfers_for_write(ctx: &mut Ctx, routing: &EmailRoutingPush) -> SyncResult<Vec<EmailClaimTransferRequest>> {
    let mut arrived = pending_alias_moves(ctx).await?;
    arrived.retain(|alias| carries(routing, &alias.target_manifest_id, &alias.address));
    Ok(sign_transfers(ctx, &arrived).await?.unwrap_or_default())
}

/// Forget the pending moves a vault write settled: all but those whose item is still in the manifest it is going to leave.
pub(crate) async fn settle_pending_alias_moves(ctx: &Ctx, routing: &EmailRoutingPush) -> SyncResult<()> {
    let mut pending = pending_alias_moves(ctx).await?;
    let before = pending.len();
    pending.retain(|alias| !carries(routing, &alias.target_manifest_id, &alias.address) && carries(routing, &alias.source_manifest_id, &alias.address));
    if pending.len() == before {
        return Ok(());
    }
    set_pending_alias_moves(ctx, &pending).await
}

/// Whether an item in a manifest carries an address.
fn carries(routing: &EmailRoutingPush, manifest_id: &str, address: &str) -> bool {
    routing.email_address_list.iter().any(|entry| entry.address == address && id_key(&entry.manifest_id) == id_key(manifest_id))
}

/// The pending moves; ones stored under an earlier session key are dropped.
async fn pending_alias_moves(ctx: &Ctx) -> SyncResult<Vec<PendingAliasMove>> {
    let Some(stored) = state::get::<String>(&ctx.host, state::PENDING_ALIAS_MOVES).await? else { return Ok(Vec::new()) };
    let opened = crypto::aes_gcm::decrypt_text(&stored, ctx.encryption_key()?.expose_secret(), crypto::aad::LOCAL_PENDING_ALIAS_MOVES).ok();
    Ok(opened.and_then(|json| serde_json::from_str(&json).ok()).unwrap_or_default())
}

/// Store the pending moves encrypted, as they hold email addresses.
async fn set_pending_alias_moves(ctx: &Ctx, pending: &[PendingAliasMove]) -> SyncResult<()> {
    let ciphertext = crypto::aes_gcm::encrypt_text(&serde_json::to_string(pending)?, ctx.encryption_key()?.expose_secret(), crypto::aad::LOCAL_PENDING_ALIAS_MOVES)?;
    state::set(&ctx.host, state::PENDING_ALIAS_MOVES, &ciphertext).await
}
