import Foundation
import RustCoreFramework

/**
 * The vault as a FIDO Credential Exchange Format document, built by the Rust core.
 * Other platform implementations: VaultStore.kt (Android) exportCredentialExchange.
 */
extension VaultStore {
    /// The identifier and name the export names AliasVault with.
    public static let credentialExchangeExporterRpId = "net.aliasvault.app"
    public static let credentialExchangeExporterDisplayName = "AliasVault"

    /// The personal manifest of the open vault and the shared manifests this account may export as the core's `ExportResult` JSON (CXF document and counts).
    public func exportCredentialExchange() async throws -> String {
        guard let manifestId = getPersonalManifestId() else {
            throw NSError(domain: "VaultStore", code: 4, userInfo: [NSLocalizedDescriptionKey: "The personal manifest is not known yet"])
        }
        let username = getUsername().flatMap { $0.isEmpty ? nil : $0 } ?? Self.credentialExchangeExporterDisplayName
        let options: [String: Any] = [
            "exporterRpId": Self.credentialExchangeExporterRpId,
            "exporterDisplayName": Self.credentialExchangeExporterDisplayName,
            "accountUsername": username,
            "manifestIds": [manifestId] + (try await exportableSharedManifestIds())
        ]
        let optionsJson = String(decoding: try JSONSerialization.data(withJSONObject: options), as: UTF8.self)
        return try requireDatabase().credentialExchangeExport(optionsJson: optionsJson)
    }

    /// The shared manifests this account may export, from the sync engine (no server call).
    private func exportableSharedManifestIds() async throws -> [String] {
        let result = await runEngineOperation("getLocalManifestMetadata", params: [:])
        guard result.success, let json = result.outputJson,
              let output = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any],
              let manifests = output["manifests"] as? [String: [String: Any]] else {
            throw NSError(domain: "VaultStore", code: 5, userInfo: [NSLocalizedDescriptionKey: "The manifest metadata could not be read: \(result.errorCode ?? "no code")"])
        }
        return manifests.filter { $0.value["isPersonal"] as? Bool == false && ($0.value["permissions"] as? [String])?.contains("export") == true }.keys.sorted()
    }
}
