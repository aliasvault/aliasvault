package net.aliasvault.app.webapi

import android.content.Context
import android.content.pm.PackageManager
import android.security.NetworkSecurityPolicy
import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import net.aliasvault.app.utils.AppInfo
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import javax.net.ssl.SSLHandshakeException
import javax.net.ssl.SSLPeerUnverifiedException

/**
 * Response object from a WebAPI request containing status code, body, and headers.
 */
data class WebApiResponse(
    /** The HTTP status code of the response. */
    val statusCode: Int,
    /** The response body as a string. */
    val body: String,
    /** The response headers as a map of key-value pairs. */
    val headers: Map<String, String>,
    /** The body as raw bytes, set on a successful binary response when the request asked for raw bytes. */
    val bodyBytes: ByteArray? = null,
)

/**
 * Native Kotlin WebAPI service for making HTTP requests to the AliasVault server.
 * This service handles authentication, token refresh, and all HTTP operations.
 * Other platform implementations: WebApiService.ts (core/client), WebApiService.swift (iOS).
 */
class WebApiService(private val context: Context) {
    companion object {
        private const val TAG = "WebApiService"
        private const val API_URL_KEY = "apiUrl"
        private const val CLIENT_URL_KEY = "clientUrl"
        private const val ACCESS_TOKEN_KEY = "accessToken"
        private const val REFRESH_TOKEN_KEY = "refreshToken"
        private const val APP_INSTANCE_ID_KEY = "appInstanceId"
        private const val CUSTOM_PROXY_HEADERS_KEY = "customProxyHeaders"
        private const val DEFAULT_API_URL = AppInfo.DEFAULT_API_URL
        private const val SHARED_PREFS_NAME = "aliasvault"

        /**
         * Endpoints that name their own API version, e.g. "v1/Auth/login".
         */
        private val VERSIONED_ENDPOINT = Regex("^v[0-9]+/")

        /**
         * The headers AliasVault sets on its own requests (lowercase), which a custom proxy header must not replace.
         */
        private val RESERVED_HEADER_NAMES = setOf("authorization", "content-type", "x-aliasvault-client", "x-aliasvault-appinstanceid")

        /**
         * Connection-establishment timeout.
         */
        private const val CONNECT_TIMEOUT_MS = 5000

        /**
         * Read timeout. This is an inactivity timeout between successive reads.
         */
        private const val READ_TIMEOUT_MS = 15000

        /**
         * Read timeout of a request that carries vault ciphertext which can be larger and therefore can take longer to transfer.
         */
        private const val VAULT_TRANSFER_READ_TIMEOUT_MS = 180000

        /**
         * Whether a request failed on the TLS handshake or the server certificate.
         */
        fun isTlsFailure(error: Throwable): Boolean {
            return generateSequence(error) { it.cause }.any { it is SSLHandshakeException || it is SSLPeerUnverifiedException }
        }
    }

    private val sharedPreferences = context.getSharedPreferences(SHARED_PREFS_NAME, Context.MODE_PRIVATE)

    /**
     * Unique app instance ID for this app installation/Android user profile.
     * This is generated once and persists to differentiate between multiple
     * Android User Profiles on the same device.
     */
    private val appInstanceId: String by lazy {
        var id = sharedPreferences.getString(APP_INSTANCE_ID_KEY, null)
        if (id == null) {
            // Generate a random UUID and remove dashes to avoid conflicts with header format
            id = java.util.UUID.randomUUID().toString().replace("-", "")
            sharedPreferences.edit().putString(APP_INSTANCE_ID_KEY, id).apply()
            Log.d(TAG, "Generated new app instance ID: $id")
        }
        id
    }

    // MARK: - Configuration Management

    /**
     * Set the API URL.
     */
    fun setApiUrl(url: String) {
        sharedPreferences.edit().putString(API_URL_KEY, url).apply()
    }

    /**
     * Get the API URL.
     */
    fun getApiUrl(): String {
        return sharedPreferences.getString(API_URL_KEY, DEFAULT_API_URL) ?: DEFAULT_API_URL
    }

    /**
     * Whether the network security policy refuses plain http:// to the API URL (release builds).
     */
    fun isCleartextBlocked(): Boolean {
        val url = runCatching { URL(getApiUrl()) }.getOrNull() ?: return false
        return url.protocol == "http" && !NetworkSecurityPolicy.getInstance().isCleartextTrafficPermitted(url.host)
    }

    /**
     * Set the self-hosted server (web app) URL; an empty value removes it.
     */
    fun setClientUrl(url: String) {
        if (url.isEmpty()) {
            sharedPreferences.edit().remove(CLIENT_URL_KEY).apply()
        } else {
            sharedPreferences.edit().putString(CLIENT_URL_KEY, url).apply()
        }
    }

    /**
     * Get the self-hosted server (web app) URL, empty when none is stored.
     */
    fun getClientUrl(): String {
        return sharedPreferences.getString(CLIENT_URL_KEY, "") ?: ""
    }

    /**
     * Set the custom proxy headers (JSON-encoded array of {name, value} pairs).
     */
    fun setCustomProxyHeaders(json: String) {
        sharedPreferences.edit().putString(CUSTOM_PROXY_HEADERS_KEY, json).apply()
    }

    /**
     * Get the custom proxy headers as a raw JSON string. Returns "[]" when none configured.
     */
    fun getCustomProxyHeadersJson(): String {
        return sharedPreferences.getString(CUSTOM_PROXY_HEADERS_KEY, "[]") ?: "[]"
    }

    /**
     * Parse the stored custom proxy headers into a name->value map.
     * Headers conflicting with built-in AliasVault headers are ignored.
     */
    private fun getCustomProxyHeaders(): Map<String, String> {
        if (getApiUrl() == DEFAULT_API_URL) {
            return emptyMap()
        }
        return try {
            val array = JSONArray(getCustomProxyHeadersJson())
            (0 until array.length())
                .mapNotNull { parseProxyHeaderEntry(array.optJSONObject(it)) }
                .toMap()
        } catch (e: Exception) {
            Log.w(TAG, "Failed to parse custom proxy headers", e)
            emptyMap()
        }
    }

    /**
     * Parse and validate a single proxy-header JSON entry. Returns null if the entry is missing,
     * empty, or conflicts with a built-in AliasVault header.
     */
    private fun parseProxyHeaderEntry(entry: JSONObject?): Pair<String, String>? {
        if (entry == null) {
            return null
        }

        val name = entry.optString("name", "").trim()
        val value = entry.optString("value", "").trim()
        if (name.isEmpty() || value.isEmpty()) {
            return null
        }

        if (name.lowercase() in RESERVED_HEADER_NAMES) {
            return null
        }

        return name to value
    }

    /**
     * Get the API root URL without a trailing slash.
     */
    private fun getRootUrl(): String {
        return getApiUrl().trimEnd('/')
    }

    /**
     * Get the base URL with /v2/ appended.
     */
    private fun getBaseUrl(): String {
        return "${getRootUrl()}/v2/"
    }

    /**
     * Turn an endpoint into a full URL. If the endpoint starts with "v1/" or "v2/" etc,
     * resolve it against the API root, otherwise resolve it against the base URL.
     */
    private fun resolveUrl(endpoint: String): String {
        val path = endpoint.trimStart('/')
        return if (VERSIONED_ENDPOINT.containsMatchIn(path)) "${getRootUrl()}/$path" else "${getBaseUrl()}$path"
    }

    // MARK: - Token Management

    /**
     * Set both access and refresh tokens.
     */
    fun setAuthTokens(accessToken: String, refreshToken: String) {
        sharedPreferences.edit()
            .putString(ACCESS_TOKEN_KEY, accessToken)
            .putString(REFRESH_TOKEN_KEY, refreshToken)
            .commit() // Use commit() instead of apply() to ensure synchronous write
    }

    /**
     * Get the access token.
     */
    fun getAccessToken(): String? {
        return sharedPreferences.getString(ACCESS_TOKEN_KEY, null)
    }

    /**
     * Get the refresh token.
     */
    private fun getRefreshToken(): String? {
        return sharedPreferences.getString(REFRESH_TOKEN_KEY, null)
    }

    /**
     * Clear both access and refresh tokens.
     */
    fun clearAuthTokens() {
        sharedPreferences.edit()
            .remove(ACCESS_TOKEN_KEY)
            .remove(REFRESH_TOKEN_KEY)
            .apply()
    }

    // MARK: - HTTP Request Execution

    /**
     * Execute a WebAPI request with support for authentication and token refresh.
     * Pass largeTransfer for a request that carries vault ciphertext, which gets the longer transfer timeout.
     * Pass bodyBytes to send raw bytes instead of the text body, and rawBinaryResponse to get a binary
     * response as `bodyBytes` instead of as base64 `body` text.
     */
    @Suppress("LongParameterList") // One argument per part of the request the callers vary
    suspend fun executeRequest(
        method: String,
        endpoint: String,
        body: String?,
        headers: Map<String, String>,
        requiresAuth: Boolean,
        largeTransfer: Boolean = false,
        bodyBytes: ByteArray? = null,
        rawBinaryResponse: Boolean = false,
    ): WebApiResponse = withContext(Dispatchers.IO) {
        val requestHeaders = headers.toMutableMap()

        // Add authorization header if authentication is required AND not already provided
        if (requiresAuth && !requestHeaders.containsKey("Authorization")) {
            getAccessToken()?.let { accessToken ->
                requestHeaders["Authorization"] = "Bearer $accessToken"
            }
        }

        // Add client version header
        requestHeaders["X-AliasVault-Client"] = getClientVersionHeader()
        requestHeaders["X-AliasVault-AppInstanceId"] = appInstanceId

        // Execute the request
        val response = executeRawRequest(
            method = method,
            endpoint = endpoint,
            body = body,
            headers = requestHeaders,
            largeTransfer = largeTransfer,
            bodyBytes = bodyBytes,
            rawBinaryResponse = rawBinaryResponse,
        )

        // Handle 401 Unauthorized - attempt token refresh
        if (response.statusCode == 401 && requiresAuth) {
            Log.d(TAG, "Received 401, attempting token refresh")

            val newToken = refreshAccessToken()
            if (newToken != null) {
                // Retry the request with the new token
                val retryHeaders = headers.toMutableMap()
                retryHeaders["Authorization"] = "Bearer $newToken"
                retryHeaders["X-AliasVault-Client"] = getClientVersionHeader()
                retryHeaders["X-AliasVault-AppInstanceId"] = appInstanceId

                val retryResponse = executeRawRequest(
                    method = method,
                    endpoint = endpoint,
                    body = body,
                    headers = retryHeaders,
                    largeTransfer = largeTransfer,
                    bodyBytes = bodyBytes,
                    rawBinaryResponse = rawBinaryResponse,
                )

                return@withContext retryResponse
            } else {
                Log.w(TAG, "Token refresh failed, returning 401")
                // Token refresh failed, return 401 response
                return@withContext response
            }
        }

        response
    }

    /**
     * Execute a raw HTTP request without token refresh logic.
     */
    @Suppress("LongParameterList") // One argument per part of the request the callers vary
    private suspend fun executeRawRequest(
        method: String,
        endpoint: String,
        body: String?,
        headers: Map<String, String>,
        largeTransfer: Boolean = false,
        bodyBytes: ByteArray? = null,
        rawBinaryResponse: Boolean = false,
    ): WebApiResponse = withContext(Dispatchers.IO) {
        val urlString = resolveUrl(endpoint)

        var connection: HttpURLConnection? = null
        try {
            val url = URL(urlString)
            connection = url.openConnection() as HttpURLConnection
            connection.requestMethod = method.uppercase()
            connection.connectTimeout = CONNECT_TIMEOUT_MS
            connection.readTimeout = if (largeTransfer) VAULT_TRANSFER_READ_TIMEOUT_MS else READ_TIMEOUT_MS
            connection.doInput = true

            // Add any custom proxy headers
            val finalHeaders = getCustomProxyHeaders().toMutableMap()
            finalHeaders.putAll(headers)

            // Set headers
            for ((key, value) in finalHeaders) {
                connection.setRequestProperty(key, value)
            }

            // Set body if present (DELETE carries one for Email/bulk)
            val sendsBody = method.uppercase() in setOf("POST", "PUT", "PATCH", "DELETE")
            if (bodyBytes != null && sendsBody) {
                connection.doOutput = true
                connection.setFixedLengthStreamingMode(bodyBytes.size)
                connection.outputStream.use { it.write(bodyBytes) }
            } else if (body != null && sendsBody) {
                connection.doOutput = true
                OutputStreamWriter(connection.outputStream).use { writer ->
                    writer.write(body)
                    writer.flush()
                }
            }

            // Get response code
            val statusCode = connection.responseCode

            // Read response body
            var responseBytes: ByteArray? = null
            val responseBody = try {
                val acceptHeader = headers.entries.firstOrNull { it.key.equals("Accept", ignoreCase = true) }?.value ?: ""
                val isBinary = acceptHeader.contains("application/octet-stream", ignoreCase = true)

                if (statusCode in 200..299) {
                    if (isBinary && rawBinaryResponse) {
                        // The caller takes the bytes from bodyBytes
                        responseBytes = connection.inputStream.use { it.readBytes() }
                        ""
                    } else if (isBinary) {
                        // Read binary data and encode as base64
                        connection.inputStream.use { inputStream ->
                            android.util.Base64.encodeToString(inputStream.readBytes(), android.util.Base64.NO_WRAP)
                        }
                    } else {
                        // Read text data
                        BufferedReader(InputStreamReader(connection.inputStream)).use { reader ->
                            reader.readText()
                        }
                    }
                } else {
                    BufferedReader(InputStreamReader(connection.errorStream ?: connection.inputStream)).use { reader ->
                        reader.readText()
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error reading response body", e)
                ""
            }

            // Extract headers
            val responseHeaders = mutableMapOf<String, String>()
            for ((key, values) in connection.headerFields) {
                if (key != null && values.isNotEmpty()) {
                    responseHeaders[key] = values[0]
                }
            }

            WebApiResponse(
                statusCode = statusCode,
                body = responseBody,
                headers = responseHeaders,
                bodyBytes = responseBytes,
            )
        } catch (e: Exception) {
            Log.e(TAG, "Error executing request", e)
            throw e
        } finally {
            connection?.disconnect()
        }
    }

    /**
     * Refresh the access token using the refresh token. Returns null when the server refused the refresh (the
     * session is over); a refresh that never reached the server throws, so the caller can go offline instead of
     * treating a network blip as an expired session.
     */
    private suspend fun refreshAccessToken(): String? = withContext(Dispatchers.IO) {
        val refreshToken = getRefreshToken()
        val accessToken = getAccessToken()

        if (refreshToken == null || accessToken == null) {
            Log.w(TAG, "No tokens available for refresh")
            return@withContext null
        }

        // Prepare refresh request body
        val refreshBody = JSONObject()
        refreshBody.put("token", accessToken)
        refreshBody.put("refreshToken", refreshToken)

        val headers = mutableMapOf(
            "Content-Type" to "application/json",
            "X-Ignore-Failure" to "true",
        )
        headers["X-AliasVault-Client"] = getClientVersionHeader()
        headers["X-AliasVault-AppInstanceId"] = appInstanceId

        val response = executeRawRequest(
            method = "POST",
            endpoint = "Auth/refresh",
            body = refreshBody.toString(),
            headers = headers,
        )

        if (response.statusCode == 401 || response.statusCode == 403) {
            Log.w(TAG, "Token refresh refused with status ${response.statusCode}")
            return@withContext null
        }
        if (response.statusCode != 200) {
            Log.w(TAG, "Token refresh failed with status ${response.statusCode}, treating the server as unreachable")
            throw java.io.IOException("Token refresh failed with status ${response.statusCode}")
        }

        // Parse the response JSON
        val json = JSONObject(response.body)
        val newToken = if (json.has("token")) json.getString("token") else null
        val newRefreshToken = if (json.has("refreshToken")) json.getString("refreshToken") else null

        if (newToken == null || newRefreshToken == null) {
            Log.w(TAG, "Token refresh response missing tokens")
            return@withContext null
        }

        // Update stored tokens
        setAuthTokens(accessToken = newToken, refreshToken = newRefreshToken)
        newToken
    }

    // MARK: - Helper Methods

    /**
     * Get the client version header value.
     * Format: "android-{version}".
     */
    private fun getClientVersionHeader(): String {
        return try {
            val packageInfo = context.packageManager.getPackageInfo(context.packageName, 0)
            val version = packageInfo.versionName ?: "0.0.0"
            val baseVersion = version.split("-").firstOrNull() ?: "0.0.0"
            "android-$baseVersion"
        } catch (e: PackageManager.NameNotFoundException) {
            Log.e(TAG, "Error getting package version", e)
            "android-0.0.0"
        }
    }

    /**
     * Extract favicon from a website URL.
     * Returns the favicon image as a byte array, or null if extraction fails.
     */
    suspend fun extractFavicon(url: String): ByteArray? = withContext(Dispatchers.IO) {
        try {
            val requestBody = JSONObject()
            requestBody.put("url", url)

            val response = executeRequest(
                method = "POST",
                endpoint = "Favicon/Extract",
                body = requestBody.toString(),
                headers = mapOf("Content-Type" to "application/json"),
                requiresAuth = true,
            )

            if (response.statusCode != 200) {
                Log.w(TAG, "Favicon extraction failed with status ${response.statusCode}")
                return@withContext null
            }

            // Parse response JSON
            val responseObj = JSONObject(response.body)
            val imageBase64 = responseObj.optString("image", "")

            // Check if image is null, "null" string, or empty
            if (imageBase64.isEmpty() || imageBase64 == "null" || responseObj.isNull("image")) {
                Log.w(TAG, "No image in favicon response (received: '$imageBase64')")
                return@withContext null
            }

            // Decode base64 to bytes
            val imageBytes = android.util.Base64.decode(imageBase64, android.util.Base64.DEFAULT)
            Log.d(TAG, "Favicon extracted successfully: ${imageBytes.size} bytes")

            imageBytes
        } catch (e: Exception) {
            Log.e(TAG, "Error extracting favicon", e)
            null
        }
    }

    // MARK: - Token Revocation

    /**
     * Revoke tokens via WebAPI (called when logging out).
     */
    suspend fun revokeTokens() = withContext(Dispatchers.IO) {
        try {
            // Get tokens to revoke
            val refreshToken = getRefreshToken()
            val accessToken = getAccessToken()

            if (refreshToken == null || accessToken == null) {
                // No tokens to revoke
                clearAuthTokens()
                return@withContext
            }

            // Prepare revoke request body
            val revokeBody = JSONObject()
            revokeBody.put("token", accessToken)
            revokeBody.put("refreshToken", refreshToken)

            // Execute revoke request
            val response = executeRequest(
                method = "POST",
                endpoint = "Auth/revoke",
                body = revokeBody.toString(),
                headers = mapOf("Content-Type" to "application/json"),
                requiresAuth = false,
            )

            // Log if revoke failed, but always clear tokens
            if (response.statusCode != 200) {
                Log.w(TAG, "Token revoke failed with status ${response.statusCode}")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Token revoke error", e)
        }

        // Always clear tokens, even if revoke fails
        clearAuthTokens()
    }
}
