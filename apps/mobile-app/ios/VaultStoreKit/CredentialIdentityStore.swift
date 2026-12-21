import AuthenticationServices
import VaultModels
import VaultUtils

/**
 * Native iOS implementation of the CredentialIdentityStore protocol.
 *
 * This class is used to save and remove credential identities from the iOS password
 * and passkey autosuggest store, which is shown inline in the keyboard amongst other places.
 */
public class CredentialIdentityStore {
    /// Get global credential store instance
    public static let shared = CredentialIdentityStore()
    private let store = ASCredentialIdentityStore.shared

    private init() {}

    /// Save credentials into the native iOS credential store. Each identity ranks by its credential's place in the list, so iOS
    /// suggests the first of several credentials for the same website first.
    /// - Parameters:
    ///   - credentials: The credentials to register, in autofill order
    public func saveCredentialIdentities(_ credentials: [AutofillCredential]) async throws {
        var allIdentities: [ASCredentialIdentity] = []

        let state = await storeState()
        guard state.isEnabled else {
            return
        }

        // Save passwords into autofill store
        let passwordIdentities = createPasswordIdentities(from: credentials)
        allIdentities.append(contentsOf: passwordIdentities)

        // Save passkeys into autofill store
        let passkeyIdentities = createPasskeyIdentities(from: credentials)
        allIdentities.append(contentsOf: passkeyIdentities)

        // First, remove all existing credential identities to ensure a clean replacement.
        try await store.removeAllCredentialIdentities()

        guard !allIdentities.isEmpty else {
            return
        }

        // Then save the new credential identities
        try await store.saveCredentialIdentities(allIdentities)
    }

    /// Remove all credentials from iOS credential store.
    public func removeAllCredentialIdentities() async throws {
        try await store.removeAllCredentialIdentities()
    }

    private func storeState() async -> ASCredentialIdentityStoreState {
        await withCheckedContinuation { continuation in
            store.getState { state in
                continuation.resume(returning: state)
            }
        }
    }

    /// Check if the credential identity store supports incremental updates and has credentials
    /// Returns true if the store is empty or doesn't support incremental updates
    public func isStoreEmpty() async -> Bool {
        let state = await storeState()
        return !state.supportsIncrementalUpdates
    }

    /// Create password credential identities from credentials
    /// Creates one identity per URL for multi-URL support (iOS matches by domain itself)
    private func createPasswordIdentities(from credentials: [AutofillCredential]) -> [ASPasswordCredentialIdentity] {
        return credentials.enumerated().flatMap { index, credential -> [ASPasswordCredentialIdentity] in
            guard !credential.hasPasskey else {
                // Skip if this record has a passkey as they will be saved in createPasskeyIdentities
                return []
            }

            guard !credential.isHiddenFromAutofill else {
                // Hidden from autofill suggestions.
                return []
            }

            guard credential.hasPassword else {
                // Skip credentials with no password
                return []
            }

            // Empty for a password-only credential, which still fills the password field.
            let identifier = credential.identifier

            // Create one identity per URL for multi-URL support
            let identities = credential.serviceUrls.compactMap { urlString -> ASPasswordCredentialIdentity? in
                guard let url = URL(string: urlString),
                      let host = url.host else {
                    return nil
                }

                let identity = ASPasswordCredentialIdentity(
                    serviceIdentifier: ASCredentialServiceIdentifier(identifier: urlString, type: .URL),
                    user: identifier,
                    recordIdentifier: credential.id.uuidString.lowercased()
                )
                identity.rank = credentials.count - index

                return identity
            }

            return identities
        }
    }

    /// Create passkey credential identities from credentials
    private func createPasskeyIdentities(from credentials: [AutofillCredential]) -> [ASPasskeyCredentialIdentity] {
        return credentials.enumerated().compactMap { index, credential -> ASPasskeyCredentialIdentity? in
            guard let passkey = credential.passkey, !passkey.isDeleted else {
                return nil
            }

            // Get the userName for display in iOS AutoFill UI
            // Passkeys may store userName, otherwise use the credential's identifier
            let userName = passkey.userName ?? credential.identifier

            // For passkeys, we use the rpId from the passkey itself, not the service URL
            // This is because passkeys are tied to the RP ID, which may differ from the service URL
            let identity = ASPasskeyCredentialIdentity(
                relyingPartyIdentifier: passkey.rpId,
                userName: userName,
                credentialID: passkey.webAuthnCredentialId,
                userHandle: passkey.userHandle ?? Data(),
                recordIdentifier: passkey.id.uuidString.lowercased()
            )
            identity.rank = credentials.count - index
            return identity
        }
    }
}
