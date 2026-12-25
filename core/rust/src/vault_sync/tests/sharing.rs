//! The sharing overview only keeps a key certification this account signed for the account, username and key it is
//! served with, and only opens an invitation name its inviter signed for this account.

use serde_json::{json, Value};

use crate::crypto;
use crate::crypto::signing::{generate_signing_key_pair, invitation_name_message, key_certification_message, sign};
use crate::vault_sync::keys::encrypt_manifest_invitation_name;
use crate::vault_sync::sharing::{open_invitation_names, prune_unverified_certifications};
use crate::vault_sync::types::ALGORITHM_RSA_OAEP_SHA256;

const OWN_USER_ID: &str = "me";

/// A person as the overview serves one, with `certification` as this account's certification of them.
fn person(user_id: &str, username: &str, key: &str, certification: &str) -> Value {
    json!({ "userId": user_id, "username": username, "signingPublicKey": key, "keyCertification": certification })
}

#[test]
fn only_certifications_signed_for_the_served_account_username_and_key_survive() {
    let own = generate_signing_key_pair();
    let stranger = generate_signing_key_pair();
    let certify = |signer: &str, user_id: &str, username: &str, key: &str| sign(signer, &key_certification_message(OWN_USER_ID, user_id, username, key)).unwrap();
    let mom = certify(&own.private_key, "user-mom", "mom", "mom-key");
    let ex = certify(&own.private_key, "user-ex", "ex", "ex-key");

    let mut overview = json!({
        "userId": OWN_USER_ID,
        "groups": [{ "groupId": "group-1", "members": [
            person("user-mom", "mom", "mom-key", &mom),
            person("user-ex", "mom", "ex-key", &ex),
            person("user-mom", "mom", "other-key", &mom),
            person("user-new", "new", "new-key", &certify(&stranger.private_key, "user-new", "new", "new-key")),
        ] }],
        "verifiedPeople": [person("user-mom", "mom", "mom-key", &mom), person("user-ex", "mom", "ex-key", &ex)],
        "receivedInvitations": [
            { "id": "invitation-1", "inviterUserId": "user-mom", "inviterUsername": "mom", "signerPublicKey": "mom-key", "inviterCertification": mom },
            { "id": "invitation-2", "inviterUserId": "user-ex", "inviterUsername": "mom", "signerPublicKey": "ex-key", "inviterCertification": ex },
        ],
    });
    prune_unverified_certifications(&mut overview, OWN_USER_ID, Some(&own.public_key));

    let members = overview["groups"][0]["members"].as_array().unwrap();
    assert_eq!(members[0]["keyCertification"], json!(mom), "the certified account keeps its certification");
    assert!(members[1]["keyCertification"].is_null(), "another account under a certified name is not verified");
    assert!(members[2]["keyCertification"].is_null(), "a certified account with another key is not verified");
    assert!(members[3]["keyCertification"].is_null(), "a certification somebody else signed is not verified");
    assert_eq!(overview["groups"][0]["groupId"], json!("group-1"), "everything else is kept as served");

    assert_eq!(overview["verifiedPeople"], json!([person("user-mom", "mom", "mom-key", &mom)]));
    assert_eq!(overview["receivedInvitations"][0]["inviterCertification"], json!(mom));
    assert!(overview["receivedInvitations"][1]["inviterCertification"].is_null());
}

#[test]
fn nothing_is_verified_without_the_own_signing_key() {
    let own = generate_signing_key_pair();
    let certification = sign(&own.private_key, &key_certification_message(OWN_USER_ID, "user-mom", "mom", "mom-key")).unwrap();
    let mut overview = json!({ "userId": OWN_USER_ID, "groups": [], "verifiedPeople": [person("user-mom", "mom", "mom-key", &certification)], "receivedInvitations": [] });
    prune_unverified_certifications(&mut overview, OWN_USER_ID, None);
    assert_eq!(overview["verifiedPeople"], json!([]));
}

#[test]
fn only_invitation_names_signed_by_the_served_inviter_key_for_this_account_open() {
    let own = crypto::generate_rsa_key_pair().unwrap();
    let other = crypto::generate_rsa_key_pair().unwrap();
    let inviter = generate_signing_key_pair();
    let stranger = generate_signing_key_pair();

    // An invitation to `manifest_id` naming it `name`, encrypted for `recipient` and signed with `signer`.
    let invitation = |id: &str, manifest_id: &str, name: &str, recipient: &str, signer: &str, algorithm: &str| {
        let encrypted_name = encrypt_manifest_invitation_name(name, manifest_id, recipient).unwrap();
        let signature = sign(signer, &invitation_name_message(manifest_id, "user-mom", recipient, &encrypted_name)).unwrap();
        json!({ "id": id, "manifestId": manifest_id, "inviterUserId": "user-mom", "signerPublicKey": inviter.public_key, "recipientAccountPublicKey": recipient, "algorithm": algorithm, "encryptedName": encrypted_name, "encryptedNameSignature": signature })
    };
    let mut moved = invitation("moved", "manifest-a", "Moved", &own.public_key, &inviter.private_key, ALGORITHM_RSA_OAEP_SHA256);
    moved["manifestId"] = json!("manifest-b");
    let mut unsigned = invitation("unsigned", "manifest-a", "Unsigned", &own.public_key, &inviter.private_key, ALGORITHM_RSA_OAEP_SHA256);
    unsigned["encryptedNameSignature"] = Value::Null;

    let overview = json!({ "receivedInvitations": [
        invitation("signed", "manifest-a", "Family", &own.public_key, &inviter.private_key, ALGORITHM_RSA_OAEP_SHA256),
        invitation("forged", "manifest-a", "Forged", &own.public_key, &stranger.private_key, ALGORITHM_RSA_OAEP_SHA256),
        invitation("not-mine", "manifest-a", "Other", &other.public_key, &inviter.private_key, ALGORITHM_RSA_OAEP_SHA256),
        invitation("unknown-algorithm", "manifest-a", "Newer", &own.public_key, &inviter.private_key, "ML-KEM"),
        moved,
        unsigned,
        { "id": "nameless", "manifestId": "manifest-a" },
    ] });

    let names = open_invitation_names(&overview, &own.public_key, &own.private_key);
    assert_eq!(names.into_iter().collect::<Vec<_>>(), vec![("signed".to_string(), "Family".to_string())]);
}
