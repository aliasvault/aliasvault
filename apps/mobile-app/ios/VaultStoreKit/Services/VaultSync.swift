import Foundation
import VaultModels
import VaultUtils

/// The vault sync wrapper: one method per engine operation, persisting what the engine reported, and the mapping of
/// its failures into the native error. The driver below it is VaultSyncEngine, which turns the Rust engine's
/// commands into host actions.
/// Other platform implementations: VaultSync.kt (Android), VaultSync.ts (core/client).
internal final class VaultSync {
    private let vaultStore: VaultStore
    private var lastRun: Task<Void, Never>?
    private let runLock = NSLock()

    init(vaultStore: VaultStore) {
        self.vaultStore = vaultStore
    }

    /// Full vault sync: status check, then pull (and merge) or push as the server and local revisions decide. Never throws.
    func syncVaultWithServer(using webApiService: WebApiService) async -> VaultSyncResult {
        let startedAt = Date()
        vaultStore.setIsSyncing(true)
        defer {
            vaultStore.setIsSyncing(false)
            print("[VaultSync] Sync finished in \(VaultSyncRunLog.elapsedMs(since: startedAt))ms")
        }

        let wasDirty = vaultStore.getIsDirty()
        let result: [String: Any]
        do {
            result = try await run("fullSync", using: webApiService)
        } catch {
            return failedSync(Self.driverError(error), wasOffline: vaultStore.getOfflineMode())
        }

        let wasOffline = result["wasOffline"] as? Bool ?? false
        guard result["success"] as? Bool == true else {
            return failedSync(Self.syncError(from: result), wasOffline: wasOffline)
        }
        if wasOffline {
            let offlineCode = AppError.networkError(underlyingError: NSError(domain: "VaultSync", code: 0)).code
            return VaultSyncResult(success: false, action: .error, newRevision: vaultStore.getCurrentVaultRevisionNumber(), wasOffline: true, error: offlineCode)
        }

        /*
         * A vault that still has to be upgraded is reported, never migrated here: the app routes it to the upgrade
         * page, which asks first when the migration signs out every other pre-format client (see migrateVaultManifest).
         */
        let hasNewVault = result["hasNewVault"] as? Bool ?? false
        let action: SyncAction = hasNewVault ? (wasDirty ? .merged : .downloaded) : (wasDirty ? .uploaded : .alreadyInSync)
        return VaultSyncResult(
            success: true,
            action: action,
            newRevision: vaultStore.getCurrentVaultRevisionNumber(),
            wasOffline: false,
            sqliteBlobUpgradeRequired: result["sqliteBlobUpgradeRequired"] as? Bool ?? false,
            manifestMigrationRequired: result["manifestMigrationRequired"] as? Bool ?? false
        )
    }

    /// One status call: whether the server holds newer state than this device.
    func checkVaultVersion(using webApiService: WebApiService) async throws -> VaultVersionCheckResult {
        let result = try await run("statusCheck", using: webApiService)
        if result["isOffline"] as? Bool == true {
            vaultStore.setOfflineMode(true)
            throw AppError.serverUnavailable(statusCode: 0)
        }
        if result["requiresLogout"] as? Bool == true || result["success"] as? Bool != true {
            throw Self.syncError(from: result)
        }
        vaultStore.setOfflineMode(false)
        return VaultVersionCheckResult(isNewVersionAvailable: result["hasNewerVault"] as? Bool ?? false, syncState: vaultStore.getSyncState())
    }

    /// Resolve the vault key right after a password login: the engine opens the account's key chain with the unlock key
    /// (the password's Argon2id output) and the password's encrypted Account Key from the unlock methods it refreshes, and
    /// caches both as-is. The session keeps the Account Key the engine returns. Throws when the vault key does not open.
    /// Other platform implementations: VaultSync.resolveVaultKey (Android), VaultKeyService.resolveKeyChain (core/client).
    func resolveVaultKey(using webApiService: WebApiService, unlockKeyBase64: String, unlockKeyDerivationParams: [String: Any]?) async throws {
        var fields: [String: Any] = ["unlockKey": unlockKeyBase64, "unlockMethod": ["type": UnlockMethodType.password]]
        fields["unlockKeyDerivationParams"] = unlockKeyDerivationParams
        let result = try await run("resolveVaultKey", using: webApiService, fields: fields)
        guard result["success"] as? Bool == true else {
            throw Self.syncError(from: result)
        }
        // LEGACY: an account without a key chain returns no Account Key; its vault key is the login's key, which the session stores instead.
        guard let accountKey = (result["accountKey"] ?? result["encryptionKey"]) as? String else {
            throw AppError.syncEngineFailed(message: "The key resolution returned no key")
        }
        try vaultStore.storeAccountKey(base64Key: accountKey)
        _ = try vaultStore.getEncryptionKey()
    }

    /// Cache the master password's new encrypted Account Key and derivation parameters, right after this device stored
    /// them on the server. Runs without the server.
    /// Other platform implementations: VaultSync.storePasswordUnlockMethod (Android), UnlockMethodCache.storePassword (core/client).
    func storePasswordUnlockMethod(using webApiService: WebApiService, encryptedAccountKey: String, unlockKeyDerivationParams: [String: Any]) async throws {
        let fields: [String: Any] = ["encryptedAccountKey": encryptedAccountKey, "unlockKeyDerivationParams": unlockKeyDerivationParams]
        let result = try await run("storePasswordUnlockMethod", using: webApiService, fields: fields)
        guard result["success"] as? Bool == true else {
            throw Self.syncError(from: result)
        }
    }

    /// Classify the pending manifest migration as the engine sees it: `none`, `schemaRebuild` (runs unattended) or
    /// `storageFormatUpgrade` (the app asks first). A vault still on the sqlite-blob chain classifies as `none`.
    func getVaultMigrationStatus(using webApiService: WebApiService) async throws -> String {
        let status = try await run("migrationStatus", using: webApiService)
        return status["kind"] as? String ?? "storageFormatUpgrade"
    }

    /// Bring the local vault onto the current storage model (a schema rebuild after an app update, or the one-time
    /// account-key upgrade of a legacy vault) and push it. Driven by the app's upgrade page only: a sync never runs
    /// it on its own, because the storage format move signs out every other client that predates the format. Never throws.
    func migrateVaultManifest(using webApiService: WebApiService) async -> VaultMigrationResult {
        let result: [String: Any]
        do {
            result = try await run("migrateManifest", using: webApiService)
        } catch {
            return failedMigration(Self.driverError(error))
        }
        guard result["success"] as? Bool == true else {
            return failedMigration(Self.syncError(from: result))
        }
        let pushed = result["pushed"] as? Bool ?? false
        print("[VaultSync] Manifest migration complete: pushed=\(pushed)")
        return VaultMigrationResult(success: true, pushed: pushed)
    }

    /// Rebuild a vault an older app version stored onto the current schema locally. 
    /// Throws `vaultOutdated` when only the app's upgrade page can bring the vault up to date.
    func rebuildStaleLocalSchema(using webApiService: WebApiService) async throws {
        let result = try await run("rebuildLocalSchema", using: webApiService)
        if result["vaultUpgradeRequired"] as? Bool == true {
            throw AppError.vaultOutdated
        }
        guard result["success"] as? Bool == true else {
            throw Self.syncError(from: result)
        }
        if result["rebuilt"] as? Bool == true {
            print("[VaultSync] Rebuilt the local vault onto the current schema")
        }
    }

    /// Run a sharing operation of the engine.
    func runSharingOperation(_ operation: String, params: [String: Any], using webApiService: WebApiService) async -> VaultSharingResult {
        guard Self.sharingOperations.contains(operation) else {
            return failedSharing(.syncEngineFailed(message: "Unknown sharing operation \(operation)"))
        }
        let result: [String: Any]
        do {
            result = try await run(operation, using: webApiService, fields: ["sharing": params])
        } catch {
            return failedSharing(Self.driverError(error))
        }
        if result["success"] as? Bool == true {
            return VaultSharingResult(success: true, manifestId: result["manifestId"] as? String, username: result["username"] as? String, alreadyMember: result["alreadyMember"] as? Bool ?? false)
        }
        let apiErrorCode = result["apiErrorCode"] as? String
        let vaultUpgradeRequired = result["vaultUpgradeRequired"] as? Bool ?? false
        if apiErrorCode != nil || vaultUpgradeRequired {
            return VaultSharingResult(success: false, apiErrorCode: apiErrorCode, vaultUpgradeRequired: vaultUpgradeRequired)
        }
        return failedSharing(Self.syncError(from: result))
    }

    /// Push the pending local changes (after a native mutation such as an autofill link or a passkey creation).
    func mutateVault(using webApiService: WebApiService) async throws {
        let result = await syncVaultWithServer(using: webApiService)
        if !result.success && !result.wasOffline {
            throw AppError.vaultUploadFailed(message: result.errorMessage ?? result.error ?? "Vault sync failed")
        }
    }

    /// Run one engine operation and persist what it reported. A driver failure surfaces as the native error.
    private func run(_ operation: String, using webApiService: WebApiService, fields: [String: Any] = [:]) async throws -> [String: Any] {
        await waitForSyncHoldRelease(operation)
        let run: Task<[String: Any], Error> = runLock.withLock {
            let previous = lastRun
            let run = Task { () async throws -> [String: Any] in
                await previous?.value
                return try await self.runNow(operation, using: webApiService, fields: fields)
            }
            lastRun = Task { _ = try? await run.value }
            return run
        }
        return try await run.value
    }

    private func runNow(_ operation: String, using webApiService: WebApiService, fields: [String: Any]) async throws -> [String: Any] {
        let result: [String: Any]
        do {
            let engine = VaultSyncEngine(vaultStore: vaultStore, webApiService: webApiService)
            result = try await engine.run(operation: operation, fields: fields)
        } catch {
            throw Self.driverError(error)
        }
        persistSyncResult(result)
        return result
    }

    /// Wait while a sync hold is held (see VaultStore.setVaultSyncHold), so the run sees the state its holder leaves
    /// behind. `resolveVaultKey` and `storePasswordUnlockMethod` never wait: the password change runs while holding the hold.
    private func waitForSyncHoldRelease(_ operation: String) async {
        guard !["resolveVaultKey", "storePasswordUnlockMethod"].contains(operation), let reason = vaultStore.getVaultSyncHoldReason() else { return }
        print("[VaultSync] \(operation) waits: on hold for \(reason)")
        while vaultStore.getVaultSyncHoldReason() != nil {
            try? await Task.sleep(nanoseconds: 100_000_000)
        }
    }

    /// Persist what the engine reported: server version and capabilities, offline mode, session values it changed,
    /// and the server's email domains.
    private func persistSyncResult(_ result: [String: Any]) {
        if let serverVersion = result["serverVersion"] as? String, !serverVersion.isEmpty {
            vaultStore.setServerVersion(serverVersion)
        }
        if let capabilities = result["capabilities"] as? [String: String], let data = try? JSONSerialization.data(withJSONObject: capabilities), let json = String(data: data, encoding: .utf8) {
            vaultStore.setCapabilities(json)
        }
        if let offline = result["isOfflineMode"] as? Bool {
            vaultStore.setOfflineMode(offline)
        }
        if let domains = result["emailDomains"] as? [String: Any] {
            let metadata = VaultMetadata(
                publicEmailDomains: domains["publicEmailDomainList"] as? [String] ?? [],
                privateEmailDomains: domains["privateEmailDomainList"] as? [String] ?? [],
                hiddenPrivateEmailDomains: domains["hiddenPrivateEmailDomainList"] as? [String] ?? [],
                vaultRevisionNumber: result["pulledRevision"] as? Int ?? vaultStore.getCurrentVaultRevisionNumber()
            )
            if let data = try? JSONEncoder().encode(metadata), let json = String(data: data, encoding: .utf8) {
                try? vaultStore.storeMetadata(json)
            }
        }
    }

    /// A failed sync return.
    private func failedSync(_ error: AppError, wasOffline: Bool) -> VaultSyncResult {
        print("[VaultSync] Sync failed (\(error.code)): \(error.message)")
        return VaultSyncResult(success: false, action: .error, newRevision: vaultStore.getCurrentVaultRevisionNumber(), wasOffline: wasOffline, error: error.code, errorMessage: error.message)
    }

    /// A failed migration return.
    private func failedMigration(_ error: AppError) -> VaultMigrationResult {
        print("[VaultSync] Manifest migration failed (\(error.code)): \(error.message)")
        return VaultMigrationResult(success: false, pushed: false, error: error.code, errorMessage: error.message)
    }

    /// A failed sharing operation return.
    private func failedSharing(_ error: AppError) -> VaultSharingResult {
        print("[VaultSync] Sharing operation failed (\(error.code)): \(error.message)")
        return VaultSharingResult(success: false, error: error.code, errorMessage: error.message)
    }

    /// An error the driver itself threw (a request it could not build, a command it could not decode).
    private static func driverError(_ error: Error) -> AppError {
        if let appError = error as? AppError {
            return appError
        }
        return .syncEngineFailed(message: "\(error)")
    }

    /// The engine's failure as the native error: a forced logout by its reason, else by its error code.
    private static func syncError(from result: [String: Any]) -> AppError {
        if let reason = result["logoutReason"] as? String, let error = logoutErrors[reason] {
            return error
        }
        // The engine's message is diagnostic detail; the code decides what the user sees.
        let message = result["error"] as? String ?? "Vault sync failed"
        let code = result["errorCode"] as? String ?? ""
        return (codedErrors[code] ?? { .unknownError(message: $0) })(message)
    }

    /// The engine operations the sharing screen may ask for.
    private static let sharingOperations: Set<String> = ["createSharedManifest", "inviteToSharedManifest", "updateSharedManifest", "lookupAccountFingerprint", "acceptSharedManifestInvitation", "transferEmailClaim", "approveMobileLogin"]

    /// The forced logouts by the engine's reason.
    private static let logoutErrors: [String: AppError] = [
        "clientVersionNotSupported": .clientVersionNotSupported,
        "serverVersionNotSupported": .serverVersionNotSupported,
        "sessionExpired": .sessionExpired,
        "passwordChanged": .passwordChanged,
        "vaultVersionIncompatible": .vaultVersionIncompatible
    ]

    /// The native error for each engine error code, given the engine's message.
    private static let codedErrors: [String: (String) -> AppError] = [
        "E-202": { _ in .encryptionKeyNotFound },
        "E-203": { _ in .vaultDecryptFailed },
        "E-206": { _ in .unlockKeyRejected },
        "E-207": { .keyChainUnreadable(message: $0) },
        "E-208": { _ in .keyOutOfSync },
        "E-502": { .syncVaultFetchFailed(message: $0) },
        "E-503": { .serverVaultDecryptFailed(message: $0) },
        "E-505": { _ in .serverUnavailable(statusCode: 0) },
        "E-506": { .serverError(message: $0) },
        "E-507": { .syncResponseInvalid(message: $0) },
        "E-508": { .syncCodecFailed(message: $0) },
        "E-509": { .syncEngineFailed(message: $0) },
        "E-601": { .storageReadFailed(message: $0) },
        "E-602": { .storageWriteFailed(message: $0) },
        "E-603": { .databaseInitFailed(message: $0) },
        "E-701": { .vaultMergeFailed(message: $0) },
        "E-702": { _ in .maxRetriesReached },
        "E-801": { .vaultUploadFailed(message: $0) },
        "E-804": { _ in .vaultTooLarge },
        "E-805": { _ in .vaultSyncTimeout },
        "E-901": { .migrationCheckFailed(message: $0) },
        "E-903": { _ in .serverUpdateRequired }
    ]
}
