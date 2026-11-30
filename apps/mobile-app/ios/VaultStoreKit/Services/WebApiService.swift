import Foundation
import VaultUtils

/**
 * Native Swift WebAPI service for making HTTP requests to the AliasVault server.
 * This service handles authentication, token refresh, and all HTTP operations.
 * Other platform implementations: WebApiService.ts (core/client), WebApiService.kt (Android).
 */
public class WebApiService {
    private let vaultStore = VaultStore.shared

    /// Timeout of an ordinary API call, in seconds.
    private static let defaultRequestTimeout: TimeInterval = 8

    /// Upper bound on an ordinary API call, in seconds.
    private static let defaultResourceTimeout: TimeInterval = 120

    /// Timeout of a vault transfer, in seconds. A vault moves far more data than a status call, so the sync engine marks those requests as large.
    private static let vaultTransferTimeout: TimeInterval = 180

    /// The headers AliasVault sets on its own requests (lowercase), which a custom proxy header must not replace.
    private static let reservedHeaderNames: Set<String> = ["authorization", "content-type", "x-aliasvault-client", "x-aliasvault-appinstanceid"]

    /**
     * URLSession configured with explicit timeouts to avoid blocking the main thread for too long
     * when the server is not responding in a suitable time.
     */
    private lazy var urlSession: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = Self.defaultRequestTimeout
        config.timeoutIntervalForResource = Self.defaultResourceTimeout
        config.waitsForConnectivity = false
        return URLSession(configuration: config)
    }()

    /// URLSession for the requests that carry vault ciphertext.
    private lazy var vaultTransferSession: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = Self.vaultTransferTimeout
        config.timeoutIntervalForResource = Self.vaultTransferTimeout
        config.waitsForConnectivity = false
        return URLSession(configuration: config)
    }()

    // Token storage keys
    private let apiUrlKey = "apiUrl"
    private let clientUrlKey = "clientUrl"
    private let accessTokenKey = "accessToken"
    private let refreshTokenKey = "refreshToken"
    private let customProxyHeadersKey = "customProxyHeaders"

    // Default API URL, shared by every client (generated from the models package).
    private let defaultApiUrl = AppInfo.defaultApiUrl

    /// Shared UserDefaults for communication between main app and extension
    private let userDefaults = UserDefaults(suiteName: VaultConstants.userDefaultsSuite)!

    // MARK: - Configuration Management

    /// Initialize the WebApiService
    public init() {}

    /// Whether a request failed on the TLS handshake or the server certificate.
    public static func isTlsFailure(_ error: Error) -> Bool {
        guard let urlError = error as? URLError else { return false }
        return [.secureConnectionFailed, .serverCertificateUntrusted, .serverCertificateHasBadDate, .serverCertificateHasUnknownRoot, .serverCertificateNotYetValid].contains(urlError.code)
    }

    /// Whether App Transport Security refused a plain http:// request (release builds).
    public static func isCleartextBlocked(_ error: Error) -> Bool {
        return (error as? URLError)?.code == .appTransportSecurityRequiresSecureConnection
    }

    /**
     * Set the API URL
     */
    public func setApiUrl(_ url: String) throws {
        userDefaults.set(url, forKey: apiUrlKey)
        userDefaults.synchronize()
    }

    /**
     * Get the API URL
     */
    public func getApiUrl() -> String {
        return userDefaults.string(forKey: apiUrlKey) ?? defaultApiUrl
    }

    /**
     * Set the self-hosted server (web app) URL; an empty value removes it.
     */
    public func setClientUrl(_ url: String) {
        if url.isEmpty {
            userDefaults.removeObject(forKey: clientUrlKey)
        } else {
            userDefaults.set(url, forKey: clientUrlKey)
        }
        userDefaults.synchronize()
    }

    /**
     * Get the self-hosted server (web app) URL, empty when none is stored.
     */
    public func getClientUrl() -> String {
        return userDefaults.string(forKey: clientUrlKey) ?? ""
    }

    /**
     * Set the custom proxy headers (JSON-encoded array of {name, value} pairs).
     */
    public func setCustomProxyHeaders(_ json: String) {
        userDefaults.set(json, forKey: customProxyHeadersKey)
        userDefaults.synchronize()
    }

    /**
     * Get the custom proxy headers as a raw JSON string. Returns "[]" when none configured.
     */
    public func getCustomProxyHeadersJson() -> String {
        return userDefaults.string(forKey: customProxyHeadersKey) ?? "[]"
    }

    /**
     * Parse the stored custom proxy headers into a name->value dictionary.
     * Headers whose name conflicts with built-in AliasVault headers are ignored.
     */
    private func getCustomProxyHeaders() -> [String: String] {
        if getApiUrl() == defaultApiUrl {
            return [:]
        }
        let json = getCustomProxyHeadersJson()
        guard let data = json.data(using: .utf8),
              let array = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else {
            return [:]
        }
        return array
            .compactMap(parseProxyHeaderEntry)
            .reduce(into: [String: String]()) { result, pair in result[pair.0] = pair.1 }
    }

    /**
     * Parse and validate a single proxy-header entry. Returns nil if the entry is missing,
     * empty, or conflicts with a built-in AliasVault header.
     */
    private func parseProxyHeaderEntry(_ entry: [String: Any]) -> (String, String)? {
        guard let name = entry["name"] as? String,
              let value = entry["value"] as? String else { return nil }
        let trimmedName = name.trimmingCharacters(in: .whitespaces)
        let trimmedValue = value.trimmingCharacters(in: .whitespaces)
        if trimmedName.isEmpty || trimmedValue.isEmpty { return nil }
        if Self.reservedHeaderNames.contains(trimmedName.lowercased()) { return nil }
        return (trimmedName, trimmedValue)
    }

    /**
     * Get the API root URL without a trailing slash
     */
    private func getRootUrl() -> String {
        let apiUrl = getApiUrl()
        return apiUrl.hasSuffix("/") ? String(apiUrl.dropLast()) : apiUrl
    }

    /**
     * Get the base URL with /v2/ appended
     */
    private func getBaseUrl() -> String {
        return "\(getRootUrl())/v2/"
    }

    /**
     * Turn an endpoint into a full URL. If the endpoint starts with "v1/" or "v2/" etc, 
     * resolve it against the API root, otherwise resolve it against the base URL.
     */
    private func resolveUrl(_ endpoint: String) -> String {
        let path = endpoint.drop(while: { $0 == "/" })
        if path.range(of: "^v[0-9]+/", options: .regularExpression) != nil {
            return "\(getRootUrl())/\(path)"
        }
        return "\(getBaseUrl())\(path)"
    }

    // MARK: - Token Management

    /**
     * Set both access and refresh tokens
     */
    public func setAuthTokens(accessToken: String, refreshToken: String) throws {
        userDefaults.set(accessToken, forKey: accessTokenKey)
        userDefaults.set(refreshToken, forKey: refreshTokenKey)
        userDefaults.synchronize()
    }

    /**
     * Get the access token
     */
    public func getAccessToken() -> String? {
        return userDefaults.string(forKey: accessTokenKey)
    }

    /**
     * Get the refresh token
     */
    public func getRefreshToken() -> String? {
        return userDefaults.string(forKey: refreshTokenKey)
    }

    /**
     * Clear both access and refresh tokens
     */
    public func clearAuthTokens() {
        userDefaults.removeObject(forKey: accessTokenKey)
        userDefaults.removeObject(forKey: refreshTokenKey)
        userDefaults.synchronize()
    }

    // MARK: - HTTP Request Execution

    /**
     * Execute a WebAPI request with support for authentication and token refresh.
     * Pass largeTransfer for a request that carries vault ciphertext, which gets the longer transfer timeout.
     * Pass bodyData to send raw bytes instead of the text body, and rawBinaryResponse to get a binary
     * response as `bodyData` instead of as base64 `body` text.
     */
    public func executeRequest(
        method: String,
        endpoint: String,
        body: String?,
        headers: [String: String],
        requiresAuth: Bool,
        largeTransfer: Bool = false,
        bodyData: Data? = nil,
        rawBinaryResponse: Bool = false
    ) async throws -> WebApiResponse {
        var requestHeaders = headers

        // Add authorization header if authentication is required AND not already provided
        if requiresAuth && requestHeaders["Authorization"] == nil, let accessToken = getAccessToken() {
            requestHeaders["Authorization"] = "Bearer \(accessToken)"
        }

        // Add client version header
        requestHeaders["X-AliasVault-Client"] = getClientVersionHeader()

        // Execute the request
        let response = try await executeRawRequest(
            method: method,
            endpoint: endpoint,
            body: body,
            headers: requestHeaders,
            largeTransfer: largeTransfer,
            bodyData: bodyData,
            rawBinaryResponse: rawBinaryResponse
        )

        // Handle 401 Unauthorized - attempt token refresh
        if response.statusCode == 401 && requiresAuth {

            if let newToken = try await refreshAccessToken() {
                // Retry the request with the new token
                var retryHeaders = headers
                retryHeaders["Authorization"] = "Bearer \(newToken)"
                retryHeaders["X-AliasVault-Client"] = getClientVersionHeader()

                let retryResponse = try await executeRawRequest(
                    method: method,
                    endpoint: endpoint,
                    body: body,
                    headers: retryHeaders,
                    largeTransfer: largeTransfer,
                    bodyData: bodyData,
                    rawBinaryResponse: rawBinaryResponse
                )

                return retryResponse
            } else {
                print("WebApiService: Token refresh failed, returning 401")
                // Token refresh failed, return 401 response
                return response
            }
        }

        return response
    }

    /**
     * Execute a raw HTTP request without token refresh logic
     */
    private func executeRawRequest(
        method: String,
        endpoint: String,
        body: String?,
        headers: [String: String],
        largeTransfer: Bool = false,
        bodyData: Data? = nil,
        rawBinaryResponse: Bool = false
    ) async throws -> WebApiResponse {
        let urlString = resolveUrl(endpoint)

        guard let url = URL(string: urlString) else {
            throw NSError(
                domain: "WebApiService",
                code: -1,
                userInfo: [NSLocalizedDescriptionKey: "Invalid URL: \(urlString)"]
            )
        }

        var request = URLRequest(url: url)
        request.httpMethod = method.uppercased()

        // Add any custom proxy headers
        var finalHeaders = getCustomProxyHeaders()
        for (key, value) in headers {
            finalHeaders[key] = value
        }

        // Set headers
        for (key, value) in finalHeaders {
            request.setValue(value, forHTTPHeaderField: key)
        }

        // Set body if present
        if let bodyData = bodyData {
            request.httpBody = bodyData
        } else if let bodyString = body {
            request.httpBody = bodyString.data(using: .utf8)
        }

        // Execute the request
        let session = largeTransfer ? vaultTransferSession : urlSession
        let (data, urlResponse) = try await session.data(for: request)

        guard let httpResponse = urlResponse as? HTTPURLResponse else {
            throw NSError(
                domain: "WebApiService",
                code: -2,
                userInfo: [NSLocalizedDescriptionKey: "Invalid response type"]
            )
        }

        // Extract headers
        var responseHeaders: [String: String] = [:]
        for (key, value) in httpResponse.allHeaderFields {
            if let keyString = key as? String, let valueString = value as? String {
                responseHeaders[keyString] = valueString
            }
        }

        let acceptHeader = headers.first { $0.key.caseInsensitiveCompare("Accept") == .orderedSame }?.value ?? ""
        let isBinary = acceptHeader.lowercased().contains("application/octet-stream") && httpResponse.statusCode >= 200 && httpResponse.statusCode < 300

        // Parse response body
        let responseBody: String
        if isBinary && rawBinaryResponse {
            // The caller takes the bytes from bodyData
            responseBody = ""
        } else if isBinary {
            // Encode binary data as base64
            responseBody = data.base64EncodedString()
        } else {
            // Parse as text
            responseBody = String(data: data, encoding: .utf8) ?? ""
        }

        return WebApiResponse(
            statusCode: httpResponse.statusCode,
            body: responseBody,
            headers: responseHeaders,
            bodyData: isBinary && rawBinaryResponse ? data : nil
        )
    }

    /**
     * Refresh the access token using the refresh token.
     */
    private func refreshAccessToken() async throws -> String? {
        guard let refreshToken = getRefreshToken() else {
            return nil
        }

        guard let accessToken = getAccessToken() else {
            return nil
        }

        // Prepare refresh request body
        let refreshBody: [String: String] = [
            "token": accessToken,
            "refreshToken": refreshToken
        ]

        guard let jsonData = try? JSONSerialization.data(withJSONObject: refreshBody),
              let jsonString = String(data: jsonData, encoding: .utf8) else {
            return nil
        }

        var headers = [
            "Content-Type": "application/json",
            "X-Ignore-Failure": "true"
        ]
        headers["X-AliasVault-Client"] = getClientVersionHeader()

        let response = try await executeRawRequest(
            method: "POST",
            endpoint: "Auth/refresh",
            body: jsonString,
            headers: headers
        )

        if response.statusCode == 401 || response.statusCode == 403 {
            return nil
        }
        guard response.statusCode == 200 else {
            print("WebApiService: Token refresh failed with status \(response.statusCode), treating the server as unreachable")
            throw URLError(.badServerResponse)
        }

        // Parse the response JSON
        guard let data = response.body.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let newToken = json["token"] as? String,
              let newRefreshToken = json["refreshToken"] as? String else {
            return nil
        }

        // Update stored tokens
        try setAuthTokens(accessToken: newToken, refreshToken: newRefreshToken)

        return newToken
    }

    // MARK: - Helper Methods

    /**
     * Get the client version header value
     */
    private func getClientVersionHeader() -> String {
        // Get version from Info.plist
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0.0.0"
        let baseVersion = version.split(separator: "-").first ?? ""
        return "ios-\(baseVersion)"
    }

    // MARK: - Favicon Extraction

    /**
     * Extract favicon from a URL
     * Returns the favicon image data as base64-decoded bytes, or nil if extraction failed
     */
    public func extractFavicon(url: String) async throws -> Data? {
        guard let jsonData = try? JSONSerialization.data(withJSONObject: ["url": url]),
              let jsonString = String(data: jsonData, encoding: .utf8) else {
            print("WebApiService: Failed to encode the favicon request")
            return nil
        }

        do {
            let response = try await executeRequest(
                method: "POST",
                endpoint: "Favicon/Extract",
                body: jsonString,
                headers: ["Content-Type": "application/json"],
                requiresAuth: true
            )

            guard response.statusCode == 200 else {
                print("WebApiService: Favicon extraction failed with status \(response.statusCode)")
                return nil
            }

            // Parse JSON response
            guard let responseData = response.body.data(using: .utf8),
                  let json = try? JSONSerialization.jsonObject(with: responseData) as? [String: Any],
                  let imageBase64 = json["image"] as? String else {
                print("WebApiService: Failed to parse favicon response")
                return nil
            }

            // Decode base64 image
            guard let imageData = Data(base64Encoded: imageBase64) else {
                print("WebApiService: Failed to decode base64 favicon image")
                return nil
            }

            return imageData

        } catch {
            print("WebApiService: Favicon extraction error: \(error)")
            return nil
        }
    }

    // MARK: - Token Revocation

    /**
     * Revoke tokens via WebAPI (called when logging out)
     */
    public func revokeTokens() async throws {
        do {
            // Get tokens to revoke
            guard let refreshToken = getRefreshToken(),
                  let accessToken = getAccessToken() else {
                // No tokens to revoke
                clearAuthTokens()
                return
            }

            // Prepare revoke request body
            let revokeBody: [String: String] = [
                "token": accessToken,
                "refreshToken": refreshToken
            ]

            guard let jsonData = try? JSONSerialization.data(withJSONObject: revokeBody),
                  let jsonString = String(data: jsonData, encoding: .utf8) else {
                clearAuthTokens()
                return
            }

            // Execute revoke request
            let response = try await executeRequest(
                method: "POST",
                endpoint: "Auth/revoke",
                body: jsonString,
                headers: ["Content-Type": "application/json"],
                requiresAuth: false
            )

            // Log if revoke failed, but always clear tokens
            if response.statusCode != 200 {
                print("WebApiService: Token revoke failed with status \(response.statusCode)")
            }
        } catch {
            print("WebApiService: Token revoke error: \(error)")
        }

        // Always clear tokens, even if revoke fails
        clearAuthTokens()
    }
}
