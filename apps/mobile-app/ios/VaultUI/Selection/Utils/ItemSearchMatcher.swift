import Foundation
import VaultModels

/// Free-text search matcher for autofill credentials.
///
/// Uses the same word-start matching and ranking as the item search of the apps, over the login fields an autofill credential carries;
/// that search also matches the other non-secret fields of an item.
/// Other platform implementations: ItemFilters.ts applySearchFilter (core/client).
public class ItemSearchMatcher {

    /// How much a search word counts towards a credential's relevance, by where it matches.
    private enum SearchWeight {
        static let nameExact = 100
        static let namePrefix = 80
        static let name = 60
        static let url = 40
        static let identity = 20
        static let other = 10
    }

    /// Filter credentials for free-text search, best matches first: every search word must match (see `matchesSearchWord`)
    /// the service name, username, email, a URL, the notes or the passkey rpId. Equal matches keep the input order.
    ///
    /// - Parameters:
    ///   - credentials: List of credentials to filter
    ///   - searchText: Free-text search query
    /// - Returns: Credentials matching all search words, best match first
    public static func filterCredentials(_ credentials: [AutofillCredential], searchText: String) -> [AutofillCredential] {
        let term = searchText.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
        let searchWords = term
            .components(separatedBy: .whitespacesAndNewlines)
            .filter { !$0.isEmpty }

        if searchWords.isEmpty {
            return credentials
        }

        return credentials.enumerated()
            .map { (index: $0.offset, credential: $0.element, score: searchScore($0.element, term: term, searchWords: searchWords)) }
            .filter { $0.score > 0 }
            .sorted { $0.score != $1.score ? $0.score > $1.score : $0.index < $1.index }
            .map { $0.credential }
    }

    /// The relevance of a credential for the search words, or 0 when a word matches nothing.
    private static func searchScore(_ credential: AutofillCredential, term: String, searchWords: [String]) -> Int {
        let name = credential.serviceName?.lowercased() ?? ""
        var weightedTexts: [(text: String, weight: Int)] = credential.serviceUrls.map { ($0.lowercased(), SearchWeight.url) }
        if let passkey = credential.passkey {
            weightedTexts.append((passkey.rpId.lowercased(), SearchWeight.url))
        }
        weightedTexts += [credential.username, credential.email].compactMap { $0 }.map { ($0.lowercased(), SearchWeight.identity) }
        if let notes = credential.notes {
            weightedTexts.append((notes.lowercased(), SearchWeight.other))
        }

        var score = name == term ? SearchWeight.nameExact : 0
        for word in searchWords {
            var best = 0
            if matchesSearchWord(name, word) {
                best = !word.contains("*") && name.hasPrefix(word) ? SearchWeight.namePrefix : SearchWeight.name
            }
            for (text, weight) in weightedTexts where weight > best && matchesSearchWord(text, word) {
                best = weight
            }
            if best == 0 {
                return 0
            }
            score += best
        }
        return score
    }

    /// Whether a search word matches `text`: at the start of a word, so "bank" matches "My Bank" and "bank.com" but not "Databank".
    /// A `*` matches any characters, so a leading `*` drops the word-start rule ("*bank" matches "Databank").
    public static func matchesSearchWord(_ text: String, _ word: String) -> Bool {
        if !word.contains("*") {
            return wordStartRange(text, word) != nil
        }

        let parts = word.split(separator: "*").map(String.init)
        guard let firstPart = parts.first else {
            return true
        }

        let firstRange = word.hasPrefix("*") ? text.range(of: firstPart) : wordStartRange(text, firstPart)
        guard var end = firstRange?.upperBound else {
            return false
        }
        for part in parts.dropFirst() {
            guard let range = text.range(of: part, range: end..<text.endIndex) else {
                return false
            }
            end = range.upperBound
        }
        return true
    }

    /// Range of the first occurrence of `word` in `text` at the start of a word, or nil.
    /// A word that starts with punctuation (".com", "@gmail") or with a script written without spaces may match anywhere.
    private static func wordStartRange(_ text: String, _ word: String) -> Range<String.Index>? {
        guard let first = word.first else {
            return nil
        }
        let anywhere = !isWordCharacter(first) || isNoSpaceScript(first)

        var searchStart = text.startIndex
        while let found = text.range(of: word, range: searchStart..<text.endIndex) {
            if anywhere || found.lowerBound == text.startIndex || !isWordCharacter(text[text.index(before: found.lowerBound)]) {
                return found
            }
            searchStart = text.index(after: found.lowerBound)
        }
        return nil
    }

    /// Whether a character is part of a word: a letter or digit, including any combining marks on it.
    private static func isWordCharacter(_ character: Character) -> Bool {
        character.isLetter || character.isNumber
    }

    /// Whether a character belongs to a script written without spaces between words.
    private static func isNoSpaceScript(_ character: Character) -> Bool {
        switch character.unicodeScalars.first?.value ?? 0 {
        case 0x0E00...0x0EFF, 0x1000...0x109F, 0x1780...0x17FF, 0x3040...0x30FF, 0x3400...0x4DBF,
             0x4E00...0x9FFF, 0xF900...0xFAFF, 0xFF66...0xFF9F, 0x20000...0x3FFFF:
            return true
        default:
            return false
        }
    }
}
