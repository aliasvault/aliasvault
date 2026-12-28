//! What every operation with its own input and output shares: reading the input, and building the result the host acts on.

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::errors::{SyncError, SyncResult};
use super::state::Ctx;
use super::types::FailureFields;

/// How an operation ends when it does not succeed.
pub(super) enum Refusal {
    /// The server (or the engine, seeing the same thing first) refused with an API error code.
    Api(String),
    /// The vault or the account's key hierarchy has to finish upgrading first.
    VaultUpgradeRequired,
}

/// The input of an operation that takes none.
#[derive(Deserialize)]
pub(super) struct NoInput {}

/// The output of an operation that reports nothing but success.
#[derive(Serialize)]
pub(super) struct NoOutput {}

/// The manifest an operation created, renamed, joined or moved an alias to.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ManifestOutput {
    pub(super) manifest_id: String,
}

/// The result of an operation as the host reads it: the operation's own output on success, else why it did not succeed.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EngineOperationResult<T: Serialize> {
    success: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    output: Option<T>,
    /// The vault (or the account's key hierarchy) has to finish upgrading before the operation can run.
    vault_upgrade_required: bool,
    /// A refusal carries only `api_error_code`.
    #[serde(flatten)]
    failure: FailureFields,
}

/// What an operation came to before its result is built.
pub(super) type Outcome<T> = SyncResult<Result<T, Refusal>>;

/// Declare the entry point of an operation with its own input and output: read its input from the request, run it and build the host's result.
macro_rules! engine_operation {
    ($(#[$doc:meta])* $entry:ident, $what:literal, $run:ident) => {
        $(#[$doc])*
        pub(crate) async fn $entry(ctx: &mut $crate::vault_sync::state::Ctx) -> serde_json::Value {
            let outcome = match $crate::vault_sync::operation::read_input(ctx) {
                Ok(input) => $run(ctx, input).await,
                Err(error) => Err(error),
            };
            $crate::vault_sync::operation::finish(ctx, $what, outcome).await
        }
    };
}
pub(super) use engine_operation;

/// The operation's input, read from the request's `input` object.
pub(super) fn read_input<T: DeserializeOwned>(ctx: &Ctx) -> SyncResult<T> {
    let input = ctx.request.input.clone().unwrap_or_else(|| Value::Object(Default::default()));
    serde_json::from_value(input).map_err(|error| SyncError::Other(format!("The input of the operation is not valid: {}", error)))
}

/// Turn an operation's outcome into the result the host acts on.
pub(super) async fn finish<T: Serialize>(ctx: &Ctx, what: &str, outcome: Outcome<T>) -> Value {
    let (output, vault_upgrade_required, failure) = match outcome {
        Ok(Ok(output)) => (Some(output), false, FailureFields::default()),
        Ok(Err(Refusal::Api(code))) => (None, false, refused(code)),
        Ok(Err(Refusal::VaultUpgradeRequired)) => (None, true, FailureFields::default()),
        Err(error) => {
            ctx.warn(format!("[Engine] Could not {}: {}", what, error)).await;
            (None, false, error.api_error_code().map(refused).unwrap_or_else(|| FailureFields::from(&error)))
        }
    };
    serde_json::to_value(EngineOperationResult { success: output.is_some(), output, vault_upgrade_required, failure }).unwrap_or(Value::Null)
}

/// A failure that carries only an API error code.
fn refused(code: String) -> FailureFields {
    FailureFields { api_error_code: Some(code), ..Default::default() }
}
