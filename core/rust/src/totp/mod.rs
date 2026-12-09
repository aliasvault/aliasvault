//! RFC 6238 TOTP code generation, plus the Steam Guard variant, shared by every client.

#[cfg(test)]
mod tests;

use hmac::{Hmac, Mac};
use sha1::Sha1;
use sha2::{Sha256, Sha512};

/// The HMAC algorithm RFC 6238 assumes when none is given.
pub const DEFAULT_ALGORITHM: &str = "SHA1";

/// The code length RFC 6238 assumes when none is given.
pub const DEFAULT_DIGITS: u32 = 6;

/// The time step in seconds RFC 6238 assumes when none is given.
pub const DEFAULT_PERIOD: u32 = 30;

/// The longest time step accepted; anything above falls back to [`DEFAULT_PERIOD`].
const MAX_PERIOD: u32 = 300;

/// The characters a Steam Guard code is written in.
const STEAM_ALPHABET: &[u8; 26] = b"23456789BCDFGHJKMNPQRTVWXY";

/// The length of a Steam Guard code.
const STEAM_CODE_LENGTH: usize = 5;

/// A supported code algorithm.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Algorithm {
    Sha1,
    Sha256,
    Sha512,
    /// Steam Guard: HMAC-SHA1 over 30 second steps, written as 5 characters of [`STEAM_ALPHABET`] instead of digits.
    Steam,
}

/// The algorithm for a name such as "SHA256", "sha-256", "SHA_512" or "STEAM"; anything unknown is SHA1.
fn parse_algorithm(name: &str) -> Algorithm {
    let normalized: String = name.chars().filter(|c| !c.is_whitespace() && *c != '-' && *c != '_').collect::<String>().to_ascii_uppercase();
    match normalized.as_str() {
        "SHA256" => Algorithm::Sha256,
        "SHA512" => Algorithm::Sha512,
        "STEAM" => Algorithm::Steam,
        _ => Algorithm::Sha1,
    }
}

/// The digit count if supported (6 to 8), else [`DEFAULT_DIGITS`].
fn normalize_digits(digits: u32) -> u32 {
    if (6..=8).contains(&digits) { digits } else { DEFAULT_DIGITS }
}

/// The period if usable (1 to 300 seconds), else [`DEFAULT_PERIOD`].
fn normalize_period(period: u32) -> u32 {
    if (1..=MAX_PERIOD).contains(&period) { period } else { DEFAULT_PERIOD }
}

/// Decode an RFC 4648 Base32 secret, ignoring case, spaces, dashes and `=` padding. `None` on any other character.
fn decode_base32(secret: &str) -> Option<Vec<u8>> {
    const ALPHABET: &[u8; 32] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let mut bytes = Vec::with_capacity(secret.len() * 5 / 8);
    let mut buffer: u32 = 0;
    let mut bits = 0;
    for ch in secret.chars() {
        if ch.is_whitespace() || ch == '-' || ch == '=' {
            continue;
        }
        let value = ALPHABET.iter().position(|&a| a == ch.to_ascii_uppercase() as u8)? as u32;
        buffer = (buffer << 5) | value;
        bits += 5;
        if bits >= 8 {
            bits -= 8;
            bytes.push((buffer >> bits) as u8);
            buffer &= (1 << bits) - 1;
        }
    }
    Some(bytes)
}

/// HMAC of `counter` (8 bytes, big-endian) with `key`.
fn hmac_counter(algorithm: Algorithm, key: &[u8], counter: u64) -> Vec<u8> {
    let message = counter.to_be_bytes();
    // Hmac accepts keys of any length, so new_from_slice cannot fail.
    match algorithm {
        Algorithm::Sha1 | Algorithm::Steam => Hmac::<Sha1>::new_from_slice(key).map(|mut mac| { mac.update(&message); mac.finalize().into_bytes().to_vec() }),
        Algorithm::Sha256 => Hmac::<Sha256>::new_from_slice(key).map(|mut mac| { mac.update(&message); mac.finalize().into_bytes().to_vec() }),
        Algorithm::Sha512 => Hmac::<Sha512>::new_from_slice(key).map(|mut mac| { mac.update(&message); mac.finalize().into_bytes().to_vec() }),
    }
    .expect("HMAC takes keys of any length")
}

/// The 5 character Steam Guard code for a truncated HMAC value, least significant character first.
fn steam_code(mut binary: u32) -> String {
    let mut code = String::with_capacity(STEAM_CODE_LENGTH);
    for _ in 0..STEAM_CODE_LENGTH {
        code.push(STEAM_ALPHABET[(binary % 26) as usize] as char);
        binary /= 26;
    }
    code
}

/// The TOTP code for a Base32 `secret` at `unix_seconds`, or `None` when the secret is empty or not Base32 or the time is negative.
/// A Steam code ignores `digits` and `period`.
pub fn generate_totp_code(secret: &str, unix_seconds: i64, algorithm: &str, digits: u32, period: u32) -> Option<String> {
    let key = decode_base32(secret)?;
    if key.is_empty() || unix_seconds < 0 {
        return None;
    }
    let algorithm = parse_algorithm(algorithm);
    let period = if algorithm == Algorithm::Steam { DEFAULT_PERIOD } else { normalize_period(period) };
    let hash = hmac_counter(algorithm, &key, unix_seconds as u64 / u64::from(period));

    // Dynamic truncation, RFC 4226 section 5.3.
    let offset = (hash[hash.len() - 1] & 0x0f) as usize;
    let binary = u32::from_be_bytes([hash[offset] & 0x7f, hash[offset + 1], hash[offset + 2], hash[offset + 3]]);
    if algorithm == Algorithm::Steam {
        return Some(steam_code(binary));
    }
    let digits = normalize_digits(digits);
    let code = binary % 10u32.pow(digits);
    Some(format!("{code:0width$}", width = digits as usize))
}
