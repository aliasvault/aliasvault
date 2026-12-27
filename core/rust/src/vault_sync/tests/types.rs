use crate::vault_sync::errors::{LogoutReason, SyncError};
use crate::vault_sync::types::*;

/// The failure fields flatten into the top level of every result.
#[test]
fn failure_fields_flatten_into_the_result_wire_shape() {
    let coded = FailureFields::from(&SyncError::VaultLocked);
    let full = serde_json::to_string(&SyncVaultResult { failure: coded, ..Default::default() }).unwrap();
    assert_eq!(full, r#"{"success":false,"hasNewVault":false,"wasOffline":false,"sqliteBlobUpgradeRequired":false,"manifestMigrationRequired":false,"error":"No encryption key available","errorCode":"E-202","requiresLogout":false,"isOfflineMode":false}"#);
    let round_trip: SyncVaultResult = serde_json::from_str(&full).unwrap();
    assert_eq!(serde_json::to_string(&round_trip).unwrap(), full);

    let logout = FailureFields::logout(LogoutReason::SessionExpired);
    let migrate = serde_json::to_string(&MigrateManifestResult { failure: logout.clone(), ..Default::default() }).unwrap();
    assert_eq!(migrate, r#"{"success":false,"pushed":false,"logoutReason":"sessionExpired","requiresLogout":true}"#);
    let round_trip: MigrateManifestResult = serde_json::from_str(&migrate).unwrap();
    assert_eq!(round_trip.failure, logout);

    let status = serde_json::to_value(CheckServerStatusResult { failure: logout.clone(), ..Default::default() }).unwrap();
    assert_eq!(status["logoutReason"], "sessionExpired");
    assert_eq!(status["requiresLogout"], true);
    assert!(status.get("error").is_none() && status.get("errorCode").is_none() && status.get("failure").is_none());
    let round_trip: CheckServerStatusResult = serde_json::from_value(status.clone()).unwrap();
    assert_eq!(serde_json::to_value(&round_trip).unwrap(), status);
}

/// LEGACY: a server before 0.33.0 reports the number of open invitations, which stands in for their revision.
#[test]
fn invitations_revision_falls_back_to_the_legacy_invitation_count() {
    let current: StatusResponse = serde_json::from_str(r#"{"manifestInvitationsRevision":"abc","pendingSharingInvitations":2}"#).unwrap();
    assert_eq!(current.invitations_revision().as_deref(), Some("abc"));
    let legacy: StatusResponse = serde_json::from_str(r#"{"pendingSharingInvitations":2}"#).unwrap();
    assert_eq!(legacy.invitations_revision().as_deref(), Some("2"));
    assert_eq!(StatusResponse::default().invitations_revision(), None);
}
