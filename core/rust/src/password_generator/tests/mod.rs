//! Tests for password and passphrase generation.

use super::*;

/// Build a default settings object (matches the app defaults).
fn default_settings() -> PasswordSettings {
    serde_json::from_str("{}").expect("empty object should deserialize via serde defaults")
}

#[test]
fn empty_json_uses_defaults() {
    let s = default_settings();
    assert_eq!(s.generator_type, GeneratorType::Basic);
    assert_eq!(s.length, 18);
    assert!(s.use_lowercase && s.use_uppercase && s.use_numbers && s.use_special_chars);
    assert!(!s.use_non_ambiguous_chars);
    assert_eq!(s.word_count, 5);
    assert_eq!(s.language, "en");
    assert_eq!(s.capitalization, Capitalization::Lowercase);
    assert_eq!(s.separator, Separator::Dash);
    assert_eq!(s.salt, Salt::None);
}

#[test]
fn type_field_round_trips_as_pascal_key() {
    // The persisted JSON key must be exactly "Type" with lowercase values.
    let json = r#"{"Type":"diceware"}"#;
    let s: PasswordSettings = serde_json::from_str(json).unwrap();
    assert_eq!(s.generator_type, GeneratorType::Diceware);

    let out = serde_json::to_string(&s).unwrap();
    assert!(out.contains("\"Type\":\"diceware\""), "serialized: {out}");
}

#[test]
fn basic_respects_length() {
    let json = r#"{"Type":"basic","Length":24}"#;
    let pw = generate_password(json).unwrap();
    assert_eq!(pw.chars().count(), 24);
}

#[test]
fn basic_includes_each_enabled_class() {
    let json = r#"{"Type":"basic","Length":40,"UseLowercase":true,"UseUppercase":true,"UseNumbers":true,"UseSpecialChars":true}"#;
    let pw = generate_password(json).unwrap();
    assert!(pw.chars().any(|c| c.is_ascii_lowercase()));
    assert!(pw.chars().any(|c| c.is_ascii_uppercase()));
    assert!(pw.chars().any(|c| c.is_ascii_digit()));
    assert!(pw.chars().any(|c| "!@#$%^&*()_+-=[]{}|;:,.<>?".contains(c)));
}

#[test]
fn basic_only_numbers_yields_only_digits() {
    let json = r#"{"Type":"basic","Length":30,"UseLowercase":false,"UseUppercase":false,"UseNumbers":true,"UseSpecialChars":false}"#;
    let pw = generate_password(json).unwrap();
    assert!(pw.chars().all(|c| c.is_ascii_digit()));
}

#[test]
fn basic_short_password_keeps_every_class() {
    // With all four classes enabled and a short length, the constructed password must still contain one of each class on every run.
    let json = r#"{"Type":"basic","Length":4,"UseLowercase":true,"UseUppercase":true,"UseNumbers":true,"UseSpecialChars":true}"#;
    for _ in 0..500 {
        let pw = generate_password(json).unwrap();
        assert_eq!(pw.chars().count(), 4);
        assert!(pw.chars().any(|c| c.is_ascii_lowercase()), "no lowercase in {pw}");
        assert!(pw.chars().any(|c| c.is_ascii_uppercase()), "no uppercase in {pw}");
        assert!(pw.chars().any(|c| c.is_ascii_digit()), "no digit in {pw}");
        assert!(
            pw.chars().any(|c| "!@#$%^&*()_+-=[]{}|;:,.<>?".contains(c)),
            "no special char in {pw}"
        );
    }
}

#[test]
fn out_of_range_sizes_are_clamped() {
    // Basic length to 1..=256 (0 must not yield an empty password), diceware to at most 10 words.
    for (json, expected) in [(r#"{"Type":"basic","Length":100000}"#, 256), (r#"{"Type":"basic","Length":0}"#, 1)] {
        assert_eq!(generate_password(json).unwrap().chars().count(), expected, "{json}");
    }
    let words = generate_password(r#"{"Type":"diceware","WordCount":50,"Separator":"Dash","Salt":"None"}"#).unwrap();
    assert_eq!(words.split('-').count(), 10);
}

#[test]
fn basic_no_classes_falls_back_to_lowercase() {
    let json = r#"{"Type":"basic","Length":20,"UseLowercase":false,"UseUppercase":false,"UseNumbers":false,"UseSpecialChars":false}"#;
    let pw = generate_password(json).unwrap();
    assert_eq!(pw.chars().count(), 20);
    assert!(pw.chars().all(|c| c.is_ascii_lowercase()));
}

#[test]
fn basic_excluded_chars_never_appear() {
    // Dead keys on a US International layout plus a few letters and digits, spanning every class.
    let excluded = "^`'\"~$aE7";
    let json = r#"{"Type":"basic","Length":80,"ExcludedChars":"^`'\"~$aE7"}"#;
    for _ in 0..20 {
        let pw = generate_password(json).unwrap();
        assert!(pw.chars().all(|c| !excluded.contains(c)), "found excluded char in {pw}");
        assert_eq!(pw.chars().count(), 80);
    }
}

#[test]
fn basic_excluding_a_whole_class_still_fills_the_length() {
    // Numbers are enabled but all excluded: the mandatory digit is skipped and the rest fills the length.
    let json = r#"{"Type":"basic","Length":40,"UseLowercase":false,"UseUppercase":false,"UseSpecialChars":false,"UseNumbers":true,"ExcludedChars":"0123456789"}"#;
    let pw = generate_password(json).unwrap();
    assert_eq!(pw.chars().count(), 40);
    // Every enabled character was excluded, so the exclusions are ignored instead of producing nothing.
    assert!(pw.chars().all(|c| c.is_ascii_digit()), "unexpected chars in {pw}");
}

#[test]
fn basic_non_ambiguous_excludes_ambiguous_chars() {
    let ambiguous = "Il1O0oZzSsBbGg2568|[]{}()<>;:,.`'\"_-";
    let json = r#"{"Type":"basic","Length":80,"UseNonAmbiguousChars":true}"#;
    // Run several times since generation is random.
    for _ in 0..20 {
        let pw = generate_password(json).unwrap();
        assert!(
            pw.chars().all(|c| !ambiguous.contains(c)),
            "found ambiguous char in {pw}"
        );
    }
}

#[test]
fn diceware_word_count_and_separator() {
    let json = r#"{"Type":"diceware","WordCount":5,"Separator":"Dash","Capitalization":"Lowercase","Salt":"None"}"#;
    let pw = generate_password(json).unwrap();
    let parts: Vec<&str> = pw.split('-').collect();
    assert_eq!(parts.len(), 5);
    assert!(parts.iter().all(|p| !p.is_empty()));
}

#[test]
fn diceware_capitalization_title_case() {
    let json = r#"{"Type":"diceware","WordCount":3,"Separator":"Space","Capitalization":"TitleCase","Salt":"None"}"#;
    let pw = generate_password(json).unwrap();
    for word in pw.split(' ') {
        let mut chars = word.chars();
        if let Some(first) = chars.next() {
            assert!(first.is_uppercase() || !first.is_alphabetic());
        }
    }
}

#[test]
fn diceware_separator_none_concatenates() {
    let json = r#"{"Type":"diceware","WordCount":3,"Separator":"None","Salt":"None"}"#;
    let pw = generate_password(json).unwrap();
    assert!(!pw.contains('-') && !pw.contains(' ') && !pw.contains('_'));
    assert!(!pw.is_empty());
}

#[test]
fn diceware_salt_suffix_appends_alphanumeric() {
    let json = r#"{"Type":"diceware","WordCount":2,"Separator":"Dash","Salt":"Suffix"}"#;
    let pw = generate_password(json).unwrap();
    let last = pw.chars().last().unwrap();
    assert!(last.is_ascii_alphanumeric());
}

const TEST_SEED: &str = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f";

#[test]
fn same_seed_yields_same_output() {
    let json = r#"{"Type":"diceware","WordCount":5}"#;
    assert_eq!(generate_password_preview(json, TEST_SEED).unwrap(), generate_password_preview(json, TEST_SEED).unwrap());
}

#[test]
fn a_seed_in_the_settings_is_ignored() {
    let json = format!(r#"{{"Type":"basic","Length":32,"Seed":"{TEST_SEED}"}}"#);
    assert_ne!(generate_password(&json).unwrap(), generate_password(&json).unwrap());
}

#[test]
fn same_seed_different_separator_keeps_words() {
    // With the same seed, only the separator should change; the words stay identical.
    let dash = generate_password_preview(r#"{"Type":"diceware","WordCount":4,"Separator":"Dash"}"#, TEST_SEED).unwrap();
    let dot = generate_password_preview(r#"{"Type":"diceware","WordCount":4,"Separator":"Dot"}"#, TEST_SEED).unwrap();

    let dash_words: Vec<&str> = dash.split('-').collect();
    let dot_words: Vec<&str> = dot.split('.').collect();
    assert_eq!(dash_words, dot_words);
    assert_ne!(dash, dot);
}

/// The number of positions at which two previews of the same length differ.
fn changed_positions(a: &str, b: &str) -> usize {
    assert_eq!(a.chars().count(), b.chars().count());
    a.chars().zip(b.chars()).filter(|(x, y)| x != y).count()
}

#[test]
fn same_seed_only_replaces_the_characters_a_setting_removes() {
    // Two extra positions may change, to keep one character of every class.
    for i in 0..500 {
        let seed = format!("{i:064x}");
        let base = generate_password_preview(r#"{"Type":"basic","Length":18}"#, &seed).unwrap();

        let without_numbers = generate_password_preview(r#"{"Type":"basic","Length":18,"UseNumbers":false}"#, &seed).unwrap();
        let numbers = base.chars().filter(|c| c.is_ascii_digit()).count();
        assert!(changed_positions(&base, &without_numbers) <= numbers + 2, "{base} -> {without_numbers}");

        let excluded = generate_password_preview(r#"{"Type":"basic","Length":18,"ExcludedChars":"aX7"}"#, &seed).unwrap();
        let removed = base.chars().filter(|c| "aX7".contains(*c)).count();
        assert!(changed_positions(&base, &excluded) <= removed + 2, "{base} -> {excluded}");
    }
}

#[test]
fn same_seed_longer_password_keeps_the_start() {
    // Two positions may change, to keep one character of every class.
    for i in 0..500 {
        let seed = format!("{i:064x}");
        let short = generate_password_preview(r#"{"Type":"basic","Length":18}"#, &seed).unwrap();
        let long = generate_password_preview(r#"{"Type":"basic","Length":19}"#, &seed).unwrap();
        assert!(changed_positions(&short, &long[..18]) <= 2, "{short} -> {long}");
    }
}

#[test]
fn basic_characters_are_evenly_distributed() {
    // 26000 single-class characters: every letter is expected 1000 times, with a standard deviation of about 31.
    let mut counts = std::collections::HashMap::new();
    for i in 0..1000 {
        let json = r#"{"Type":"basic","Length":26,"UseUppercase":false,"UseNumbers":false,"UseSpecialChars":false}"#;
        for c in generate_password_preview(json, &format!("{i:064x}")).unwrap().chars() {
            *counts.entry(c).or_insert(0) += 1;
        }
    }
    assert_eq!(counts.len(), 26);
    assert!(counts.values().all(|n| (800..=1200).contains(n)), "{counts:?}");
}

#[test]
fn invalid_seed_falls_back_to_random() {
    // A malformed seed must not error; it falls back to a random seed.
    let pw = generate_password_preview(r#"{"Type":"diceware"}"#, "not-hex").unwrap();
    assert!(!pw.is_empty());
}

#[test]
fn all_wordlists_have_7776_unique_words() {
    for code in wordlists::available_codes() {
        let words = wordlists::list(code);
        assert_eq!(words.len(), 7776, "{code} should have 7776 words");
        assert_eq!(words.iter().map(|word| word.to_lowercase()).collect::<std::collections::HashSet<_>>().len(), 7776, "{code} should have no repeated words, ignoring case");
    }
}

#[test]
fn unknown_language_falls_back_to_english() {
    // Case-insensitive match, and an unknown code must not error (falls back to 'en').
    assert_eq!(wordlists::list("en"), wordlists::list("EN"));
    assert_eq!(wordlists::list("doesnotexist"), wordlists::list("en"));
    let pw = generate_password(r#"{"Type":"diceware","Language":"Klingon"}"#).unwrap();
    assert!(!pw.is_empty());
}
