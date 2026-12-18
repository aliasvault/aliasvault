//! Hashing and canonical JSON for the vault_codec format.

use hmac::{Hmac, Mac};
use secrecy::{ExposeSecret, SecretString};
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

use crate::common::encoding::{hex_decode, hex_encode_lower, uuid_from_bytes};
use crate::common::error::{VaultError, VaultResult};

/// A UUIDv8 derived from a string: the first 16 bytes of its sha256, version and variant bits set.
pub fn derived_uuid(material: &str) -> String {
    let digest = Sha256::digest(material.as_bytes());
    let mut bytes = [0u8; 16];
    bytes.copy_from_slice(&digest[..16]);
    uuid_from_bytes(bytes, 8)
}

/// SHA-256 of arbitrary bytes, returned as lowercase hex.
pub fn sha256_hex(bytes: &[u8]) -> String {
    hex_encode_lower(&Sha256::digest(bytes))
}

/// The canonical JSON a content hash covers: object keys sorted recursively, arrays in order, primitives as
/// `serde_json::to_string` renders them. Every stored vault depends on this form staying stable.
pub fn canonical_json(value: &serde_json::Value) -> String {
    match value {
        serde_json::Value::Object(map) => {
            let mut keys: Vec<&String> = map.keys().collect();
            keys.sort();
            let mut s = String::from("{");
            for (i, k) in keys.iter().enumerate() {
                if i > 0 {
                    s.push(',');
                }
                s.push_str(&serde_json::to_string(k).unwrap_or_else(|_| String::from("\"\"")));
                s.push(':');
                s.push_str(&canonical_json(&map[*k]));
            }
            s.push('}');
            s
        }
        serde_json::Value::Array(arr) => {
            let mut s = String::from("[");
            for (i, v) in arr.iter().enumerate() {
                if i > 0 {
                    s.push(',');
                }
                s.push_str(&canonical_json(v));
            }
            s.push(']');
            s
        }
        other => serde_json::to_string(other).unwrap_or_else(|_| String::from("null")),
    }
}

/// Content hash `sha256(canonical(payload))`, lowercase hex.
pub fn content_hash(value: &serde_json::Value) -> String {
    sha256_hex(canonical_json(value).as_bytes())
}

/// Per-manifest blob address `HMAC-SHA256(key = blob_ref_key, plaintext_bytes)`, lowercase hex. The key is the manifest's
/// `manifestSalt` (hex); a missing or malformed one is an error, since hashing without it would break the per-manifest separation.
pub fn keyed_blob_hash(bytes: &[u8], blob_ref_key: &SecretString) -> VaultResult<String> {
    // Text that is not valid hex decodes to no bytes, so one check covers a missing and a malformed key.
    let key_hex = blob_ref_key.expose_secret();
    let key_bytes = Zeroizing::new(hex_decode(key_hex).unwrap_or_default());
    if key_bytes.is_empty() {
        return Err(VaultError::General("blob reference key is missing or not valid hex".to_string()));
    }

    let mut mac = Hmac::<Sha256>::new_from_slice(&key_bytes).expect("HMAC takes a key of any length");
    mac.update(bytes);
    let digest = mac.finalize().into_bytes();
    Ok(hex_encode_lower(&digest))
}
