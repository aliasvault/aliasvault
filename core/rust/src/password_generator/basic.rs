//! Character-set password generator; the result contains at least one character of every enabled class.

use rand::rngs::StdRng;
use rand::{Rng, SeedableRng};

use super::{unbiased_index, PasswordSettings};

const LOWERCASE_CHARS: &str = "abcdefghijklmnopqrstuvwxyz";
const UPPERCASE_CHARS: &str = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const NUMBER_CHARS: &str = "0123456789";
const SPECIAL_CHARS: &str = "!@#$%^&*()_+-=[]{}|;:,.<>?";

/// Characters that are easy to confuse when reading or typing.
const AMBIGUOUS_CHARS: &str = "Il1O0oZzSsBbGg2568|[]{}()<>;:,.`'\"_-";

/// One position of the password, with its own random numbers.
struct Position {
    rng: StdRng,
    /// Random rank that decides which position gives way to a missing class.
    rank: u64,
    character: char,
}

/*
 * Every position draws from all characters until it finds an allowed one. That is as random as drawing from the allowed
 * characters directly, but with the same seed a changed setting only affects the positions it applies to, so the settings
 * preview stays recognizable.
 */

/// Generate a password from the supplied settings.
pub fn generate<R: Rng + ?Sized>(settings: &PasswordSettings, rng: &mut R) -> String {
    let all: Vec<char> = [LOWERCASE_CHARS, UPPERCASE_CHARS, NUMBER_CHARS, SPECIAL_CHARS].concat().chars().collect();
    let allowed = build_character_set(settings);

    let mut positions: Vec<Position> = (0..settings.length)
        .map(|_| {
            let mut rng = StdRng::from_rng(rng);
            let rank = rng.next_u64();
            let character = draw(&all, &allowed, &mut rng);
            Position { rng, rank, character }
        })
        .collect();

    add_missing_classes(&mut positions, &all, settings);

    positions.iter().map(|p| p.character).collect()
}

/// Draw from `all` until the character is in `allowed`, which must not be empty.
fn draw(all: &[char], allowed: &[char], rng: &mut StdRng) -> char {
    loop {
        let character = all[unbiased_index(rng, all.len())];
        if allowed.contains(&character) {
            return character;
        }
    }
}

/// Give every enabled class that is missing a random position, taken from a class that occurs more than once.
fn add_missing_classes(positions: &mut [Position], all: &[char], settings: &PasswordSettings) {
    let classes = enabled_classes(settings);
    let count = |positions: &[Position], class: &[char]| positions.iter().filter(|p| class.contains(&p.character)).count();

    for class in &classes {
        if count(positions, class) > 0 {
            continue;
        }

        let spare: Vec<char> = classes.iter().filter(|c| count(positions, c) > 1).flatten().copied().collect();

        // Without a spare position the password is shorter than the number of classes.
        if let Some(position) = positions.iter_mut().filter(|p| spare.contains(&p.character)).min_by_key(|p| p.rank) {
            position.character = draw(all, class, &mut position.rng);
        }
    }
}

/// The character set of the enabled classes, lowercase when none is enabled.
fn build_character_set(settings: &PasswordSettings) -> Vec<char> {
    let mut chars = String::new();

    if settings.use_lowercase {
        chars.push_str(LOWERCASE_CHARS);
    }
    if settings.use_uppercase {
        chars.push_str(UPPERCASE_CHARS);
    }
    if settings.use_numbers {
        chars.push_str(NUMBER_CHARS);
    }
    if settings.use_special_chars {
        chars.push_str(SPECIAL_CHARS);
    }

    if chars.is_empty() {
        chars.push_str(LOWERCASE_CHARS);
    }

    let safe = safe_character_set(&chars, settings);
    if !safe.is_empty() {
        return safe;
    }

    // Every enabled character was excluded: ignore the exclusions rather than produce nothing.
    chars.chars().filter(|c| !settings.use_non_ambiguous_chars || !AMBIGUOUS_CHARS.contains(*c)).collect()
}

/// The allowed characters per enabled class, without the classes that are excluded completely.
fn enabled_classes(settings: &PasswordSettings) -> Vec<Vec<char>> {
    [
        (settings.use_lowercase, LOWERCASE_CHARS),
        (settings.use_uppercase, UPPERCASE_CHARS),
        (settings.use_numbers, NUMBER_CHARS),
        (settings.use_special_chars, SPECIAL_CHARS),
    ]
    .into_iter()
    .filter(|(enabled, _)| *enabled)
    .map(|(_, chars)| safe_character_set(chars, settings))
    .filter(|class| !class.is_empty())
    .collect()
}

/// A character set without the excluded characters, and without the ambiguous ones when that option is on.
fn safe_character_set(char_set: &str, settings: &PasswordSettings) -> Vec<char> {
    char_set
        .chars()
        .filter(|c| !settings.excluded_chars.contains(*c))
        .filter(|c| !settings.use_non_ambiguous_chars || !AMBIGUOUS_CHARS.contains(*c))
        .collect()
}
