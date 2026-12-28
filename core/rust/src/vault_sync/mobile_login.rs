//! Approving a Login with Mobile request.

use secrecy::ExposeSecret;
use serde::{Deserialize, Serialize};

use super::operation::{engine_operation, NoOutput, Outcome, Refusal};
use super::state::Ctx;
use super::{http, keys};
use crate::crypto;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct MobileLoginSubmitRequest<'a> {
    request_id: &'a str,
    encrypted_account_key: &'a str,
    algorithm: &'a str,
    signature: &'a str,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ApproveMobileLoginInput {
    request_id: String,
    /// The Account Key encrypted for the requesting client.
    encrypted_account_key: String,
    algorithm: String,
}

engine_operation!(
    /// Approve a Login with Mobile request.
    approve_mobile_login_operation, "approve mobile login", approve_mobile_login
);

/// Hand the Account Key, encrypted for the requesting client, to a Login with Mobile request, signed with this account's
/// own key so a stolen session token alone cannot approve a request.
async fn approve_mobile_login(ctx: &mut Ctx, input: ApproveMobileLoginInput) -> Outcome<NoOutput> {
    let (request_id, encrypted_account_key, algorithm) = (input.request_id.as_str(), input.encrypted_account_key.as_str(), input.algorithm.as_str());
    let Some(signing_key) = keys::signing_private_key(ctx).await? else { return Ok(Err(Refusal::VaultUpgradeRequired)) };

    let signature = crypto::signing::sign(signing_key.expose_secret(), &crypto::signing::mobile_login_approval_message(request_id, algorithm, encrypted_account_key))?;
    http::post_no_content(&ctx.host, "auth/mobile-login/submit", &MobileLoginSubmitRequest { request_id, encrypted_account_key, algorithm, signature: &signature }).await?;
    ctx.log("[Login] Approved a Login with Mobile request.").await;
    Ok(Ok(NoOutput {}))
}
