//! The sharing overview only keeps a key certification this account signed for the account, username and key it is
//! served with.

use serde_json::{json, Value};

use crate::crypto::signing::{generate_signing_key_pair, key_certification_message, sign};
use crate::vault_sync::sharing::prune_unverified_certifications;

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
