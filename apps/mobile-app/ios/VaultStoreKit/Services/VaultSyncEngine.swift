import Foundation
import RustCoreFramework
import VaultModels
import VaultUtils

/// Drives one operation of the Rust vault sync engine against this vault store.
///
/// The engine owns the sync algorithm and emits commands (HTTP, state, SQLite, vault storage); this class
/// carries each one out and feeds the response back until the engine reports `done`. See the `vault_sync`
/// module in `core/rust` for the command and response contract.
/// Other platform implementations: VaultSyncEngine.ts (core/client), VaultSyncEngine.kt (Android).
public final class VaultSyncEngine {
    /// Prefix of the UserDefaults keys the engine's persisted state lives under.
    private static let statePrefix = "aliasvault_sync_state:"

    /// Engine state keys mirrored into the native account-key chain, so the native unlock can open it.
    private static let encryptedVekStateKey = "encryptedVek"
    private static let encryptedAccountPrivateKeyStateKey = "encryptedAccountPrivateKey"

    /// Engine state key holding the account signing private key encrypted with the Account Key, which the own account fingerprint derives from.
    static let encryptedSigningPrivateKeyStateKey = "encryptedSigningPrivateKey"

    /// Engine state key holding the account's unlock methods, each with the Account Key encrypted for it.
    static let unlockMethodsStateKey = "unlockMethods"

    /// LEGACY: engine state key of the master password's encrypted Account Key before `unlockMethods` held it.
    /// TODO: remove with Rust `legacy_password` (unlock_methods.rs).
    static let legacyEncryptedAccountKeyStateKey = "encryptedAccountKey"

    /// LEGACY: engine state key of the master password's derivation parameters before `unlockMethods` held them, kept in the native store.
    /// TODO: remove with Rust `legacy_password` (unlock_methods.rs), together with its mapping in `state(forKey:)` and `setState`.
    private static let legacyDerivationParamsStateKey = "encryptionKeyDerivationParams"

    /// Engine state key holding the id of the user's personal manifest, which every new row is stamped with.
    public static let personalManifestIdStateKey = "vaultPersonalManifestId"

    private let vaultStore: VaultStore
    private let webApiService: WebApiService
    /// Whether the live vault was written to since the last store went through.
    private var localMutated = false
    private var runLog = VaultSyncRunLog(operation: "")

    /// The unlock key `resolveVaultKey` opens the key chain with, and what comes with it.
    public struct UnlockKeyInput {
        /// The unlock key (base64).
        public let unlockKey: String
        /// The unlock method the key belongs to, by the fields `GET v2/UnlockMethod` lists it with (`type`, and `credentialId` for a passkey).
        public let unlockMethod: [String: Any]
        /// LEGACY: the master password's derivation parameters, which a server before 0.33.0 does not list. TODO: remove once the minimum server is 0.33.0+.
        public let unlockKeyDerivationParams: [String: Any]?

        /// Create the input of one `resolveVaultKey` run.
        public init(unlockKey: String, unlockMethod: [String: Any], unlockKeyDerivationParams: [String: Any]?) {
            self.unlockKey = unlockKey
            self.unlockMethod = unlockMethod
            self.unlockKeyDerivationParams = unlockKeyDerivationParams
        }
    }

    public init(vaultStore: VaultStore, webApiService: WebApiService) {
        self.vaultStore = vaultStore
        self.webApiService = webApiService
    }

    /// Run one engine operation (`fullSync`, `statusCheck`, `migrationStatus`, `migrateManifest`, `resolveVaultKey`, or a
    /// sharing operation) and return its result. `unlockKey` is what `resolveVaultKey` runs on.
    public func run(operation: String, forcePull: Bool = false, unlockKey: UnlockKeyInput? = nil, sharing: [String: Any]? = nil) async throws -> [String: Any] {
        let log = VaultSyncRunLog(operation: operation)
        runLog = log
        // The engine reads and pushes from the live database, so it must hold what the other process last stored.
        try vaultStore.reloadIfStoredVaultChanged()
        var finalResult: [String: Any]?
        let requestJson = try buildRequest(operation: operation, forcePull: forcePull, unlockKey: unlockKey, sharing: sharing)
        let session = try VaultSyncSession(requestJson: requestJson)
        defer {
            discardLocalDatabaseIfNeeded()
            log.finish(result: finalResult, userDefaults: vaultStore.userDefaults)
        }

        while true {
            let commandJson = try log.engine { try session.nextCommand() }
            let command = try log.json { try Self.parseJson(commandJson) }
            let kind = command["kind"] as? String ?? ""
            if kind == "done" {
                let result = command["result"] as? [String: Any] ?? [:]
                finalResult = result
                return result
            }
            let commandStartedAt = Date()
            var commandBytes: Data?
            if (kind == "http" && command["binaryBody"] as? Bool == true) || kind == "vaultStore" {
                commandBytes = try log.engine { try session.commandBytes() }
            }
            let (response, bytes) = await respond(kind: kind, command: command, commandBytes: commandBytes)
            log.recordCommand(kind, command: command, response: response, rawBytes: bytes ?? commandBytes, since: commandStartedAt)
            let responseJson = try log.json { try Self.serializeJson(response) }
            try log.engine { try session.resume(responseJson: responseJson, bytes: bytes) }
        }
    }

    // MARK: - Request

    private func buildRequest(operation: String, forcePull: Bool, unlockKey: UnlockKeyInput?, sharing: [String: Any]?) throws -> String {
        let metadata = vaultStore.getVaultMetadataObject()
        let syncState = vaultStore.getSyncState()
        var request: [String: Any] = [
            "operation": operation,
            "username": vaultStore.getUsername() ?? "",
            "isDirty": syncState.isDirty,
            "mutationSequence": syncState.mutationSequence,
            "dirtyScopes": syncState.isDirty ? vaultStore.getDirtyScopes() : [],
            "privateEmailDomains": metadata?.privateEmailDomains ?? [],
            "forcePull": forcePull,
            "minServerVersion": AppInfo.minServerVersion,
            "isOfflineMode": vaultStore.getOfflineMode()
        ]
        if let unlockKey = unlockKey {
            request["unlockKey"] = unlockKey.unlockKey
            request["unlockMethod"] = unlockKey.unlockMethod
            if let unlockKeyDerivationParams = unlockKey.unlockKeyDerivationParams {
                request["unlockKeyDerivationParams"] = unlockKeyDerivationParams
            }
        } else if let key = try? vaultStore.getEncryptionKeyBase64() {
            request["encryptionKey"] = key
        }
        if let publicKey = state(forKey: "accountPublicKey") as? String {
            request["accountPublicKey"] = publicKey
        }
        if let privateKey = vaultStore.accountPrivateKey {
            request["accountPrivateKey"] = privateKey
        }
        if let accountKey = vaultStore.accountKeyBase64 {
            request["accountKey"] = accountKey
        }
        if let sharing = sharing {
            request["sharing"] = sharing
        }
        return try Self.serializeJson(request)
    }

    // MARK: - Commands

    /// The JSON response to one command, plus raw bytes (the SQLite file, the vault blob) that travel outside the JSON.
    private func respond(kind: String, command: [String: Any], commandBytes: Data?) async -> (json: [String: Any], bytes: Data?) {
        if kind == "http" {
            return await http(command, commandBytes: commandBytes)
        }
        do {
            switch kind {
            case "dbExport":
                return ([:], try vaultStore.exportDatabase())
            case "vaultLoad":
                return ([:], vaultStore.getEncryptedDatabase())
            case "vaultStore":
                return (try storeVault(command, encryptedBlob: commandBytes), nil)
            default:
                return (await handle(kind: kind, command: command), nil)
            }
        } catch {
            return (Self.errorResponse(error), nil)
        }
    }

    private func handle(kind: String, command: [String: Any]) async -> [String: Any] {
        do {
            switch kind {
            case "stateGet":
                return ["value": state(forKey: command["key"] as? String ?? "") ?? NSNull()]
            case "stateSet":
                setState(command["value"] ?? NSNull(), forKey: command["key"] as? String ?? "")
                return [:]
            case "stateRemove":
                setState(nil, forKey: command["key"] as? String ?? "")
                return [:]
            case "dbQuery":
                let rowsJson = try localDatabase().query(sql: command["sql"] as? String ?? "", paramsJson: try Self.serializeJson(command["params"] ?? []))
                return ["rows": try Self.parseJsonArray(rowsJson)]
            case "dbExec":
                try localDatabase().exec(statementsJson: try Self.serializeJson(command["statements"] ?? []))
                localMutated = true
                return [:]
            case "markClean":
                let cleared = vaultStore.markVaultClean(mutationSeqAtStart: command["mutationSeqAtStart"] as? Int ?? 0, newServerRevision: vaultStore.getCurrentVaultRevisionNumber())
                return ["cleared": cleared]
            case "log":
                runLog.engineLine(level: command["level"] as? String ?? "log", message: command["message"] as? String ?? "")
                return [:]
            default:
                return ["error": "Unknown engine command \(kind)"]
            }
        } catch {
            return Self.errorResponse(error)
        }
    }

    /// The `{ "error": ... }` response for a failed command.
    private static func errorResponse(_ error: Error) -> [String: Any] {
        if let appError = error as? AppError {
            return ["error": appError.message]
        }
        return ["error": "\(error)"]
    }

    /// An API request. On success a binary response returns its body as raw bytes instead of as `body` text in the JSON.
    private func http(_ command: [String: Any], commandBytes: Data?) async -> (json: [String: Any], bytes: Data?) {
        let method = command["method"] as? String ?? "GET"
        let path = command["path"] as? String ?? ""
        let body = command["body"] as? String
        let auth = command["auth"] as? Bool ?? true
        let largeTransfer = command["largeTransfer"] as? Bool ?? false
        let binaryResponse = command["binaryResponse"] as? Bool ?? false
        let binaryBody = command["binaryBody"] as? Bool ?? false
        var headers: [String: String] = ["Accept": binaryResponse ? "application/octet-stream" : "application/json"]
        if binaryBody {
            headers["Content-Type"] = "application/octet-stream"
        } else if body != nil {
            headers["Content-Type"] = "application/json"
        }
        do {
            let bodyData = binaryBody ? commandBytes ?? Data() : nil
            let response = try await webApiService.executeRequest(method: method, endpoint: path, body: body, headers: headers, requiresAuth: auth, largeTransfer: largeTransfer, bodyData: bodyData, rawBinaryResponse: binaryResponse)
            if binaryResponse, let data = response.bodyData {
                return (["status": response.statusCode], data)
            }
            return (["status": response.statusCode, "body": response.body], nil)
        } catch {
            let timedOut = (error as? URLError)?.code == .timedOut
            return (["status": 0, "transportError": error.localizedDescription, "timedOut": timedOut], nil)
        }
    }

    // MARK: - State

    private func state(forKey key: String) -> Any? {
        // LEGACY: the old derivation parameters live under their native key; the engine reads them until its first unlock method refresh removes them. TODO: remove with Rust `legacy_password` (unlock_methods.rs).
        if key == Self.legacyDerivationParamsStateKey {
            guard let json = vaultStore.userDefaults.string(forKey: VaultConstants.unlockKeyDerivationParamsKey), let data = json.data(using: .utf8) else { return nil }
            return try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])
        }
        return Self.persistedState(forKey: key, in: vaultStore.userDefaults)
    }

    /// One persisted engine value, decoded from the JSON text it is stored as.
    public static func persistedState(forKey key: String, in userDefaults: UserDefaults) -> Any? {
        guard let json = userDefaults.string(forKey: statePrefix + key), let data = json.data(using: .utf8) else {
            return nil
        }
        return try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])
    }

    private func setState(_ value: Any?, forKey key: String) {
        // LEGACY: the old derivation parameters live under their native key, so the engine's remove deletes them there. TODO: remove with Rust `legacy_password` (unlock_methods.rs).
        let storageKey = key == Self.legacyDerivationParamsStateKey ? VaultConstants.unlockKeyDerivationParamsKey : Self.statePrefix + key
        if let value = value, !(value is NSNull), let data = try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed]) {
            vaultStore.userDefaults.set(String(data: data, encoding: .utf8), forKey: storageKey)
        } else {
            vaultStore.userDefaults.removeObject(forKey: storageKey)
        }
        if [Self.encryptedVekStateKey, Self.encryptedAccountPrivateKeyStateKey].contains(key) {
            mirrorAccountKeyChain()
        }
    }

    /// Forget every persisted engine value: revisions, fingerprints, blob cache and the cached key chain.
    public static func clearPersistedState(in userDefaults: UserDefaults) {
        for key in userDefaults.dictionaryRepresentation().keys where key.hasPrefix(statePrefix) {
            userDefaults.removeObject(forKey: key)
        }
    }

    /// Keep the native account-key chain in step with the engine's cached key blobs; without an encrypted VEK there is no chain.
    private func mirrorAccountKeyChain() {
        guard let encryptedVek = state(forKey: Self.encryptedVekStateKey) as? String, !encryptedVek.isEmpty else {
            vaultStore.storeAccountKeyChain(nil)
            return
        }
        var chain: [String: String] = ["encryptedVek": encryptedVek]
        if let encryptedAccountPrivateKey = state(forKey: Self.encryptedAccountPrivateKeyStateKey) as? String {
            chain["encryptedAccountPrivateKey"] = encryptedAccountPrivateKey
        }
        vaultStore.storeAccountKeyChain(try? Self.serializeJson(chain))
    }

    // MARK: - Vault storage

    /// Persist the vault blob, which the engine sends as raw bytes outside the JSON.
    private func storeVault(_ command: [String: Any], encryptedBlob: Data?) throws -> [String: Any] {
        guard let encryptedBlob else {
            throw AppError.vaultStoreFailed(message: "vaultStore command without a blob")
        }
        let result = try vaultStore.storeEncryptedVaultWithSyncState(
            encryptedVault: encryptedBlob,
            markDirty: command["markDirty"] as? Bool ?? false,
            serverRevision: command["revision"] as? Int,
            expectedMutationSeq: command["expectedMutationSeq"] as? Int
        )
        if result.success {
            // The stored vault is now what the live database holds, so nothing is left to discard.
            localMutated = false
        }
        if result.success && vaultStore.isVaultUnlocked {
            // The contract: after a store, the live database is the vault just stored.
            let reloadStartedAt = Date()
            try vaultStore.unlockVault()
            runLog.note("Live vault reloaded (decrypt and open) in \(VaultSyncRunLog.elapsedMs(since: reloadStartedAt))ms")
        }
        return ["success": result.success, "mutationSequence": result.mutationSequence]
    }

    // MARK: - SQLite

    /// The live vault database the `db*` commands address.
    private func localDatabase() throws -> SqliteMemoryDatabase {
        guard let connection = vaultStore.dbConnection else {
            throw AppError.unknownError(message: "The vault is not unlocked")
        }
        return connection
    }

    /// Reload the stored vault when the run left changes in the live database that no store persisted, so the
    /// vault the app reads from is the one on disk rather than a half-finished sync.
    private func discardLocalDatabaseIfNeeded() {
        guard localMutated else { return }
        localMutated = false
        guard vaultStore.isVaultUnlocked else { return }
        do {
            try vaultStore.unlockVault()
            runLog.note("Discarded unpersisted local vault changes; reloaded the stored vault")
        } catch {
            runLog.note("Failed to reload the stored vault after discarding unpersisted changes: \(error)")
        }
    }

    // MARK: - JSON

    private static func parseJson(_ json: String) throws -> [String: Any] {
        guard let data = json.data(using: .utf8), let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw AppError.parseError(message: "Engine command is not a JSON object")
        }
        return object
    }

    private static func parseJsonArray(_ json: String) throws -> [Any] {
        guard let data = json.data(using: .utf8), let array = try JSONSerialization.jsonObject(with: data) as? [Any] else {
            throw AppError.parseError(message: "Engine rows are not a JSON array")
        }
        return array
    }

    private static func serializeJson(_ object: Any) throws -> String {
        let data = try JSONSerialization.data(withJSONObject: object, options: [.fragmentsAllowed])
        guard let json = String(data: data, encoding: .utf8) else {
            throw AppError.parseError(message: "Failed to encode JSON")
        }
        return json
    }
}
