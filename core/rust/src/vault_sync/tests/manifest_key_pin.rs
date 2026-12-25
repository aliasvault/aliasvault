//! The key of a shared manifest never changes on a device that holds it, and the personal manifest only opens under the
//! account's own key. A server working with somebody this account shares with can otherwise have the vault written
//! under a key they know.

use serde_json::{json, Value};

use super::fake_server::{decrypt_manifest, ServerManifest};
use super::shared_manifests::Account;
use super::test_host::request_json;
use super::unavailable_manifests::{rename, Shared};
use super::{insert_item, ITEM_A, ITEM_B, ITEM_C, PERSONAL_MANIFEST_ID};
use crate::common::encoding::base64_encode;
use crate::crypto::{self, signing};
use crate::vault_codec;
use crate::vault_sync::keys::encrypt_manifest_vek;
use crate::vault_sync::state;
use crate::vault_sync::types::ALGORITHM_RSA_OAEP_SHA256;

const INVITER: &str = "contact";

/// A grant on a manifest made out to this account and signed by `signer`, as (encrypted key, signature).
fn grant(account: &Account, manifest_id: &str, key_version: i64, vek: &str, signer: &str, signing_key: &str) -> (String, String) {
    let public_key = &account.keys.account_keys.account_public_key;
    let encrypted_vek = encrypt_manifest_vek(vek, manifest_id, public_key).unwrap();
    let message = signing::grant_message(manifest_id, key_version, signer, public_key, ALGORITHM_RSA_OAEP_SHA256, &encrypted_vek);
    (encrypted_vek, signing::sign(signing_key, &message).unwrap())
}

impl Shared {
    /// Serve the shared manifest under another key with its content `change`d, with a grant this account signed.
    fn swap_key(&self, key_version: i64, new_vek: &str, change: impl FnOnce(&mut Value)) {
        let old_vek = self.vek();
        let (encrypted_vek, signature) = grant(&self.account, &self.manifest_id, key_version, new_vek, "me", &self.account.keys.signing_private_key);
        self.tamper(|manifest| {
            let mut content = decrypt_manifest(manifest.blob.as_ref().unwrap(), &old_vek, &self.manifest_id);
            change(&mut content);
            let packed = vault_codec::pack_payload(&content.to_string()).unwrap();
            let ciphertext = crypto::aes_gcm::encrypt(&packed, new_vek, &crypto::aad::manifest(&self.manifest_id)).unwrap();
            manifest.ciphertext_hash = Some(vault_codec::compute_ciphertext_hash(&ciphertext));
            manifest.blob = Some(base64_encode(&ciphertext));
            manifest.access["encryptedVek"] = json!(encrypted_vek);
            manifest.access["grantSignature"] = json!(signature);
            manifest.access["keyVersion"] = json!(key_version);
        });
        self.server.borrow_mut().buckets.retain(|(manifest_id, _), _| *manifest_id != self.manifest_id);
    }

    /// Make the device forget the shared manifest's key while its rows stay in the local vault: the server leaves the
    /// manifest out of one snapshot and then makes that sync fail on a blob download.
    fn make_device_forget_key(&mut self) {
        let (manifests, buckets) = {
            let mut server = self.server.borrow_mut();
            let before = (server.manifests.clone(), server.buckets.clone());
            server.manifests.remove(&self.manifest_id);
            server.buckets.retain(|(manifest_id, _), _| *manifest_id != self.manifest_id);
            let personal = server.manifests.get_mut(PERSONAL_MANIFEST_ID).unwrap();
            personal.blob_references.push(json!({ "hash": "unknown", "category": "logo", "sizeBytes": 1 }));
            personal.revision += 1;
            before
        };
        self.host.respond_once("POST", "vault/blobs/download", json!({ "blobs": "not a list" }));
        let items = self.host.item_names();

        let request = request_json("fullSync", &self.host.vault_key, self.host.is_dirty, self.host.mutation_sequence);
        let result = self.account.run(&mut self.host, request);
        assert_eq!(result["success"], false, "{}", result);
        assert_eq!(self.host.item_names(), items, "the failed sync leaves the local vault as it was");

        let mut server = self.server.borrow_mut();
        (server.manifests, server.buckets) = (manifests, buckets);
    }

    /// Serve the shared manifest as it was before, at a next revision.
    fn serve(&self, earlier: &ServerManifest) {
        self.tamper(|m| *m = ServerManifest { revision: m.revision, ..earlier.clone() });
    }

    /// Accept an invitation by a certified contact to `manifest_id`, granting `vek`; returns whether the accept went through.
    fn accept_invitation(&mut self, manifest_id: &str, key_version: i64, vek: &str) -> bool {
        let inviter = signing::generate_signing_key_pair();
        let (encrypted_vek, grant_signature) = grant(&self.account, manifest_id, key_version, vek, INVITER, &inviter.private_key);
        let certification = signing::sign(&self.account.keys.signing_private_key, &signing::key_certification_message("me", INVITER, INVITER, &inviter.public_key)).unwrap();
        let invitation = json!({
            "id": "invitation-1", "manifestId": manifest_id, "keyVersion": key_version, "algorithm": ALGORITHM_RSA_OAEP_SHA256,
            "encryptedVek": encrypted_vek, "recipientAccountPublicKey": self.account.keys.account_keys.account_public_key, "grantSignature": grant_signature,
            "inviterUserId": INVITER, "inviterUsername": INVITER, "signerPublicKey": inviter.public_key, "inviterCertification": certification,
        });
        self.host.respond_once("GET", "groups", json!({ "userId": "me", "groups": [], "receivedInvitations": [invitation] }));
        self.host.respond_once("POST", "groups/invitations/invitation-1/accept", json!({}));
        self.host.requests.clear();

        let mut request = request_json("acceptSharedManifestInvitation", &self.host.vault_key, self.host.is_dirty, self.host.mutation_sequence);
        request["sharing"] = json!({ "invitationId": "invitation-1", "username": INVITER });
        let result = self.account.run(&mut self.host, request);
        let accepted = result["success"] == true;
        assert_eq!(self.host.requests_to("groups/invitations/invitation-1/accept").len(), usize::from(accepted), "{}", result);
        accepted
    }

    /// The names of the items in what the server serves for the shared manifest, opened with `vek`.
    fn served_item_names(&self, vek: &str) -> Vec<Value> {
        let server = self.server.borrow();
        let content = decrypt_manifest(server.manifests[&self.manifest_id].blob.as_ref().unwrap(), vek, &self.manifest_id);
        content["tables"]["Items"].as_array().unwrap().iter().map(|item| item["Name"].clone()).collect()
    }
}

/// A new invitation cannot overwrite the key of a manifest this account already has, shared or personal.
#[test]
fn an_invitation_never_overwrites_the_key_of_a_manifest_this_account_has() {
    let mut shared = Shared::new();
    let (family, family_key) = (shared.manifest_id.clone(), shared.vek());
    let other_key = crypto::aes_gcm::generate_key();

    // Refused before anything is signed or sent.
    assert!(!shared.accept_invitation(&family, 0, &other_key), "refuse another key for a shared manifest this device holds");
    assert!(!shared.accept_invitation(&family, 1, &family_key), "refuse another key version, as the key of a shared manifest never rotates");
    assert!(!shared.accept_invitation(PERSONAL_MANIFEST_ID, 0, &other_key), "refuse the personal manifest, which is never shared");
    assert!(!shared.accept_invitation(&PERSONAL_MANIFEST_ID.to_uppercase(), 0, &other_key), "refuse the personal manifest with its id in another casing");

    // Normal invitations still go through.
    let new_manifest = "99999999-0000-4000-8000-000000000001";
    let new_key = crypto::aes_gcm::generate_key();
    assert!(shared.accept_invitation(&family, 0, &family_key), "accept the key this device already holds: invited again after leaving, before it synced");
    assert!(shared.accept_invitation(new_manifest, 0, &new_key), "accept a manifest this device does not hold yet");
}

#[test]
fn a_shared_manifest_served_under_another_key_is_left_out_and_never_written() {
    for (what, key_version) in [("same version", 0), ("newer version", 1)] {
        let mut shared = Shared::new();
        let intact = shared.server.borrow().manifests[&shared.manifest_id].clone();
        let other = crypto::aes_gcm::generate_key();
        shared.host.edit(|db| {
            rename(db, ITEM_A, "Personal edit");
            rename(db, ITEM_B, "Secret edit");
        });
        shared.swap_key(key_version, &other, |_| {});

        let reported = shared.sync();
        assert_eq!((reported.len(), &reported[0]["errorCode"]), (1, &json!("E-503")), "{}", what);
        assert_eq!(shared.host.item_names(), ["Personal edit"], "{}: the personal vault keeps syncing", what);
        assert_eq!(shared.served_item_names(&other), ["Shared item"], "{}: nothing is written under the other key", what);

        // Not even after the server served a grant that is refused for another reason in between.
        shared.tamper(|m| m.access["grantSignature"] = json!("forged"));
        assert_eq!(shared.sync().len(), 1, "{}", what);
        shared.serve(&intact);
        shared.swap_key(key_version, &other, |_| {});
        assert_eq!(shared.sync().len(), 1, "{}: the held key is still known", what);

        // The manifest returns once it is served under the held key again.
        shared.serve(&intact);
        assert!(shared.sync().is_empty(), "{}", what);
        assert_eq!(shared.host.item_names(), ["Personal edit", "Shared item"], "{}", what);
    }
}

/// Without `pending` the merge would upload the whole folder under the other key: to it, every local row is missing on the server.
#[test]
fn local_rows_are_not_written_under_a_key_this_device_did_not_hold_before() {
    for raced in [false, true] {
        let mut shared = Shared::new();
        let other = crypto::aes_gcm::generate_key();
        // An edit anywhere in the vault makes the next sync merge and push; the shared item itself was synced before.
        shared.host.edit(|db| rename(db, ITEM_A, "Personal edit"));
        shared.make_device_forget_key();
        // Whoever knows the other key does not know the rows, so the manifest comes back empty.
        shared.swap_key(0, &other, |content| content["tables"].as_object_mut().unwrap().values_mut().for_each(|rows| *rows = json!([])));
        // A store refused by an edit made meanwhile runs the sync again, with the local rows still in the vault.
        if raced {
            shared.host.edit_before_next_sync_store = Some(Box::new(|db| rename(db, ITEM_A, "Raced edit")));
        }

        assert!(shared.sync().is_empty(), "raced {}: the manifest opens, as this account signed the grant", raced);
        assert!(shared.served_item_names(&other).is_empty(), "raced {}: no local row is written under the other key", raced);
        assert_eq!(shared.host.item_names(), [if raced { "Raced edit" } else { "Personal edit" }], "raced {}: the server's version stands", raced);

        // From here on it is a manifest like any other.
        let manifest_id = shared.manifest_id.clone();
        shared.host.edit(|db| {
            insert_item(db, ITEM_C, "Next item");
            db.execute("UPDATE Items SET ManifestId = ? WHERE Id = ?", [manifest_id.as_str(), ITEM_C]).unwrap();
        });
        shared.sync();
        assert_eq!(shared.served_item_names(&other), ["Next item"], "raced {}", raced);
    }
}

#[test]
fn the_personal_manifest_never_opens_under_a_grant_or_another_id() {
    type Attack = fn(&Shared);
    let attacks: [(&str, Attack); 3] = [
        ("a shared manifest presented as the personal one", |s| s.server.borrow_mut().personal_manifest_id = s.manifest_id.clone()),
        ("the personal manifest under a grant", |s| {
            let vek = crypto::aes_gcm::generate_key();
            let (encrypted_vek, signature) = grant(&s.account, PERSONAL_MANIFEST_ID, 0, &vek, "me", &s.account.keys.signing_private_key);
            let mut server = s.server.borrow_mut();
            let content = server.open_personal(&s.account.keys.vault_encryption_key);
            let ciphertext = crypto::aes_gcm::encrypt(&vault_codec::pack_payload(&content.to_string()).unwrap(), &vek, &crypto::aad::manifest(PERSONAL_MANIFEST_ID)).unwrap();
            let public_key = s.account.keys.account_keys.account_public_key.clone();
            server.buckets.clear();
            let personal = server.manifests.get_mut(PERSONAL_MANIFEST_ID).unwrap();
            personal.ciphertext_hash = Some(vault_codec::compute_ciphertext_hash(&ciphertext));
            personal.blob = Some(base64_encode(&ciphertext));
            personal.access = json!({ "keyType": "grant-key", "algorithm": ALGORITHM_RSA_OAEP_SHA256, "encryptedVek": encrypted_vek, "accountPublicKey": public_key, "grantSignerUserId": "me", "grantSignature": signature, "keyVersion": 0 });
            personal.revision += 1;
        }),
        ("a new empty personal manifest", |s| {
            let mut server = s.server.borrow_mut();
            server.personal_manifest_id = "99999999-0000-4000-8000-000000000002".to_string();
            server.publish_contentless_personal(0);
            server.manifests.remove(PERSONAL_MANIFEST_ID);
            server.buckets.clear();
        }),
    ];
    for (what, attack) in attacks {
        let mut shared = Shared::new();
        attack(&shared);
        shared.host.edit(|db| rename(db, ITEM_A, "Personal edit"));

        let mut request = request_json("fullSync", &shared.host.vault_key, true, shared.host.mutation_sequence);
        request["forcePull"] = json!(true);
        let result = shared.account.run(&mut shared.host, request);
        assert_eq!((&result["success"], &result["errorCode"]), (&json!(false), &json!("E-502")), "{}: {}", what, result);
        assert_eq!(shared.host.item_names(), ["Personal edit", "Shared item"], "{}: the local vault stays", what);
        assert!(shared.host.vault_writes().is_empty(), "{}", what);
        assert_eq!(shared.host.state[state::VAULT_PERSONAL_MANIFEST_ID], PERSONAL_MANIFEST_ID, "{}", what);
    }
}
