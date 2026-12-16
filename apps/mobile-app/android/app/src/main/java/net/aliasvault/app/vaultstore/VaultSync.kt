package net.aliasvault.app.vaultstore

import android.util.Log
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import net.aliasvault.app.vaultstore.models.UnlockMethodType
import net.aliasvault.app.vaultstore.models.VaultMetadata
import net.aliasvault.app.vaultstore.storageprovider.StorageProvider
import net.aliasvault.app.webapi.WebApiService
import org.json.JSONArray
import org.json.JSONObject

/**
 * The vault sync wrapper: one method per engine operation, persisting what the engine reported, and the mapping of
 * its failures into the native error. The driver below it is VaultSyncEngine, which turns the Rust engine's
 * commands into host actions.
 *
 * When updating this logic, make sure to update the same logic on the other platforms:
 * - core/client/src/sync/VaultSync.ts (shared core client for web apps)
 * - apps/mobile-app/ios/VaultStoreKit/Services/VaultSync.swift
 * - apps/mobile-app/android/app/src/main/java/net/aliasvault/app/vaultstore/VaultSync.kt (this file)
 */
class VaultSync(
    private val vaultStore: VaultStore,
    private val storageProvider: StorageProvider,
) {
    companion object {
        private const val TAG = "VaultSync"

        /** How often a run waiting for a sync hold checks whether it was released. */
        private const val SYNC_HOLD_POLL_MS = 100L

        /** The engine operations the sharing screen may ask for. */
        private val SHARING_OPERATIONS = setOf(
            "createSharedManifest",
            "inviteToSharedManifest",
            "updateSharedManifest",
            "lookupAccountFingerprint",
            "acceptSharedManifestInvitation",
            "transferEmailClaim",
            "approveMobileLogin",
        )
    }

    /** One engine run at a time: two runs against the same vault overwrite each other's stores and dirty flag. */
    private val runMutex = Mutex()

    /**
     * Full vault sync: status check, then pull (and merge) or push as the server and local revisions decide.
     */
    suspend fun syncVaultWithServer(webApiService: WebApiService): VaultSyncResult {
        val startNanos = System.nanoTime()
        val metadata = vaultStore.metadata
        metadata.setIsSyncing(true)
        try {
            val wasDirty = metadata.getIsDirty()
            val result = try {
                run("fullSync", webApiService)
            } catch (e: AppError) {
                return failedSync(e, metadata.getOfflineMode())
            }

            val wasOffline = result.optBoolean("wasOffline", false)
            if (!result.optBoolean("success", false)) {
                return failedSync(syncError(result), wasOffline)
            }
            if (wasOffline) {
                val code = AppError.NetworkError(IllegalStateException("offline")).code
                return VaultSyncResult(false, SyncAction.ERROR, metadata.getVaultRevisionNumber(), true, code)
            }

            /*
             * A vault that still has to be upgraded is reported, never migrated here: the app routes it to the upgrade
             * page, which asks first when the migration signs out every other pre-format client (see migrateVaultManifest).
             */
            val hasNewVault = result.optBoolean("hasNewVault", false)
            val action = when {
                hasNewVault && wasDirty -> SyncAction.MERGED
                hasNewVault -> SyncAction.DOWNLOADED
                wasDirty -> SyncAction.UPLOADED
                else -> SyncAction.ALREADY_IN_SYNC
            }
            return VaultSyncResult(
                success = true,
                action = action,
                newRevision = metadata.getVaultRevisionNumber(),
                wasOffline = false,
                sqliteBlobUpgradeRequired = result.optBoolean("sqliteBlobUpgradeRequired", false),
                manifestMigrationRequired = result.optBoolean("manifestMigrationRequired", false),
            )
        } finally {
            metadata.setIsSyncing(false)
            Log.d(TAG, "Sync finished in ${VaultSyncRunLog.elapsedMsSince(startNanos)}ms")
        }
    }

    /**
     * One status call: whether the server holds newer state than this device.
     */
    suspend fun checkVaultVersion(webApiService: WebApiService): VaultVersionCheckResult {
        val result = run("statusCheck", webApiService)
        if (result.optBoolean("isOffline", false)) {
            vaultStore.metadata.setOfflineMode(true)
            throw AppError.ServerUnavailable(0)
        }
        if (result.optBoolean("requiresLogout", false) || !result.optBoolean("success", false)) {
            throw syncError(result)
        }
        vaultStore.metadata.setOfflineMode(false)
        return VaultVersionCheckResult(result.optBoolean("hasNewerVault", false), vaultStore.getSyncState())
    }

    /**
     * Resolve the vault key right after a password login: the engine opens the account's key chain with the unlock key
     * and the password's encrypted Account Key from the unlock methods it refreshes, and caches both as-is. The session
     * keeps the Account Key the engine returns. [unlockKeyDerivationParams] (JSON) is LEGACY: the engine uses it only
     * against a server before 0.33.0. TODO: remove once the minimum server is 0.33.0+.
     * Other platform implementations: VaultSync.resolveVaultKey (iOS), VaultKeyService.resolveKeyChain (core/client).
     */
    suspend fun resolveVaultKey(
        webApiService: WebApiService,
        unlockKeyBase64: String,
        unlockKeyDerivationParams: String?,
    ) {
        val unlockMethod = JSONObject().put("type", UnlockMethodType.PASSWORD)
        val params = unlockKeyDerivationParams?.takeIf { it.isNotBlank() }?.let { JSONObject(it) }
        val fields = JSONObject().put("unlockKey", unlockKeyBase64).put("unlockMethod", unlockMethod).putOpt("unlockKeyDerivationParams", params)
        val result = run("resolveVaultKey", webApiService, fields)
        if (!result.optBoolean("success", false)) {
            throw syncError(result)
        }
        // LEGACY: an account without a key chain returns no Account Key; its vault key is the login's key, which the session stores instead.
        val accountKey = result.optString("accountKey").ifEmpty { result.optString("encryptionKey") }
        if (accountKey.isEmpty()) {
            throw AppError.SyncEngineFailed("The key resolution returned no key")
        }
        vaultStore.storeAccountKey(accountKey)
        vaultStore.encryptionKey
    }

    /**
     * Cache the master password's new encrypted Account Key and derivation parameters (JSON), right after this device
     * stored them on the server. Runs without the server.
     * Other platform implementations: VaultSync.storePasswordUnlockMethod (iOS), UnlockMethodCache.storePassword (core/client).
     */
    suspend fun storePasswordUnlockMethod(
        webApiService: WebApiService,
        encryptedAccountKey: String,
        unlockKeyDerivationParams: String,
    ) {
        val fields = JSONObject().put("encryptedAccountKey", encryptedAccountKey).put("unlockKeyDerivationParams", JSONObject(unlockKeyDerivationParams))
        val result = run("storePasswordUnlockMethod", webApiService, fields)
        if (!result.optBoolean("success", false)) {
            throw syncError(result)
        }
    }

    /**
     * Classify the pending manifest migration as the engine sees it: `none`, `schemaRebuild` (runs unattended) or
     * `storageFormatUpgrade` (the app asks first). A vault still on the sqlite-blob chain classifies as `none`.
     */
    suspend fun getVaultMigrationStatus(webApiService: WebApiService): String {
        val status = run("migrationStatus", webApiService)
        return status.optString("kind").takeIf { it.isNotEmpty() } ?: "storageFormatUpgrade"
    }

    /**
     * Bring the local vault onto the current storage model (a schema rebuild after an app update, or the one-time
     * account-key upgrade of a legacy vault) and push it.
     */
    suspend fun migrateVaultManifest(webApiService: WebApiService): VaultMigrationResult {
        val result = try {
            run("migrateManifest", webApiService)
        } catch (e: AppError) {
            return failedMigration(e)
        }
        if (!result.optBoolean("success", false)) {
            return failedMigration(syncError(result))
        }
        val pushed = result.optBoolean("pushed", false)
        Log.i(TAG, "Manifest migration complete: pushed=$pushed")
        return VaultMigrationResult(true, pushed)
    }

    /**
     * Rebuild a vault an older app version stored onto the current schema; the next sync pushes it.
     * Throws [AppError.VaultOutdated] when only the app's upgrade page can bring the vault up to date.
     */
    suspend fun rebuildStaleLocalSchema(webApiService: WebApiService) {
        val result = run("rebuildLocalSchema", webApiService)
        if (result.optBoolean("vaultUpgradeRequired", false)) {
            throw AppError.VaultOutdated()
        }
        if (!result.optBoolean("success", false)) {
            throw syncError(result)
        }
        if (result.optBoolean("rebuilt", false)) {
            Log.i(TAG, "Rebuilt the local vault onto the current schema")
        }
    }

    /**
     * Run a sharing operation of the engine, one of SHARING_OPERATIONS.
     */
    suspend fun runSharingOperation(operation: String, params: JSONObject, webApiService: WebApiService): VaultSharingResult {
        if (operation !in SHARING_OPERATIONS) {
            return failedSharing(AppError.SyncEngineFailed("Unknown sharing operation $operation"))
        }
        val result = try {
            run(operation, webApiService, JSONObject().put("sharing", params))
        } catch (e: AppError) {
            return failedSharing(e)
        }
        if (result.optBoolean("success", false)) {
            return VaultSharingResult(
                true,
                manifestId = result.optString("manifestId").takeIf { it.isNotEmpty() },
                username = result.optString("username").takeIf { it.isNotEmpty() },
                alreadyMember = result.optBoolean("alreadyMember", false),
            )
        }
        val apiErrorCode = result.optString("apiErrorCode").takeIf { it.isNotEmpty() }
        val vaultUpgradeRequired = result.optBoolean("vaultUpgradeRequired", false)
        if (apiErrorCode != null || vaultUpgradeRequired) {
            return VaultSharingResult(false, apiErrorCode, vaultUpgradeRequired)
        }
        return failedSharing(syncError(result))
    }

    /**
     * Push the pending local changes (after a native mutation such as an autofill link or a passkey creation).
     */
    suspend fun mutateVault(webApiService: WebApiService) {
        val result = syncVaultWithServer(webApiService)
        if (!result.success && !result.wasOffline) {
            throw AppError.VaultUploadFailed(result.errorMessage ?: result.error ?: "Vault sync failed")
        }
    }

    /**
     * Wait while a sync hold is held (see VaultStore.setVaultSyncHold), so the run sees the state its holder leaves
     * behind. `resolveVaultKey` and `storePasswordUnlockMethod` never wait: the password change runs while holding the hold.
     */
    private suspend fun waitForSyncHoldRelease(operation: String) {
        if (operation == "resolveVaultKey" || operation == "storePasswordUnlockMethod") return
        val reason = vaultStore.getVaultSyncHoldReason() ?: return
        Log.d(TAG, "$operation waits: on hold for $reason")
        while (vaultStore.getVaultSyncHoldReason() != null) {
            delay(SYNC_HOLD_POLL_MS)
        }
    }

    /**
     * Run one engine operation and persist what it reported. A driver failure surfaces as the native error.
     */
    @Suppress("TooGenericExceptionCaught")
    private suspend fun run(operation: String, webApiService: WebApiService, fields: JSONObject = JSONObject()): JSONObject {
        waitForSyncHoldRelease(operation)
        return runMutex.withLock {
            val result = try {
                val engine = VaultSyncEngine(vaultStore, storageProvider, webApiService)
                engine.run(operation, fields = fields)
            } catch (e: Exception) {
                throw driverError(e)
            }
            persistSyncResult(result)
            result
        }
    }

    /**
     * Persist what the engine reported: server version and capabilities, offline mode, session values it changed,
     * and the server's email domains.
     */
    private fun persistSyncResult(result: JSONObject) {
        result.optString("serverVersion").takeIf { it.isNotEmpty() }?.let { vaultStore.metadata.setServerVersion(it) }
        result.optJSONObject("capabilities")?.let { vaultStore.metadata.setCapabilities(it.toString()) }
        if (result.has("isOfflineMode")) {
            vaultStore.metadata.setOfflineMode(result.optBoolean("isOfflineMode", false))
        }
        result.optJSONObject("emailDomains")?.let { domains ->
            val metadata = VaultMetadata(
                publicEmailDomains = domains.optJSONArray("publicEmailDomainList").toStringList(),
                privateEmailDomains = domains.optJSONArray("privateEmailDomainList").toStringList(),
                hiddenPrivateEmailDomains = domains.optJSONArray("hiddenPrivateEmailDomainList").toStringList(),
                vaultRevisionNumber = if (result.has("pulledRevision")) result.optInt("pulledRevision") else vaultStore.metadata.getVaultRevisionNumber(),
            )
            vaultStore.metadata.storeMetadata(
                JSONObject().apply {
                    put("publicEmailDomains", JSONArray(metadata.publicEmailDomains))
                    put("privateEmailDomains", JSONArray(metadata.privateEmailDomains))
                    put("hiddenPrivateEmailDomains", JSONArray(metadata.hiddenPrivateEmailDomains))
                    put("vaultRevisionNumber", metadata.vaultRevisionNumber)
                }.toString(),
            )
        }
    }

    /**
     * A failed sync return.
     */
    private fun failedSync(error: AppError, wasOffline: Boolean): VaultSyncResult {
        Log.e(TAG, "Sync failed (${error.code}): ${error.message}", error.cause)
        return VaultSyncResult(false, SyncAction.ERROR, vaultStore.metadata.getVaultRevisionNumber(), wasOffline, error.code, error.message)
    }

    /**
     * A failed migration return.
     */
    private fun failedMigration(error: AppError): VaultMigrationResult {
        Log.e(TAG, "Manifest migration failed (${error.code}): ${error.message}", error.cause)
        return VaultMigrationResult(false, false, error.code, error.message)
    }

    /**
     * A failed sharing operation return.
     */
    private fun failedSharing(error: AppError): VaultSharingResult {
        Log.e(TAG, "Sharing operation failed (${error.code}): ${error.message}", error.cause)
        return VaultSharingResult(false, error = error.code, errorMessage = error.message)
    }

    /**
     * An error the driver itself threw (a request it could not build, a command it could not decode).
     */
    private fun driverError(e: Exception): AppError = e as? AppError ?: AppError.SyncEngineFailed(e.toString(), e)

    /**
     * The engine's failure as the native error: a forced logout by its reason, else by its error code.
     */
    private fun syncError(result: JSONObject): AppError {
        when (result.optString("logoutReason")) {
            "clientVersionNotSupported" -> return AppError.ClientVersionNotSupported()
            "serverVersionNotSupported" -> return AppError.ServerVersionNotSupported()
            "sessionExpired" -> return AppError.SessionExpired()
            "passwordChanged" -> return AppError.PasswordChanged()
            "vaultVersionIncompatible" -> return AppError.VaultVersionIncompatible()
        }
        // The engine's message is diagnostic detail; the code decides what the user sees.
        val message = result.optString("error", "Vault sync failed")
        return when (result.optString("errorCode")) {
            "E-805" -> AppError.VaultSyncTimeout()
            "E-804" -> AppError.VaultTooLarge()
            "E-903" -> AppError.ServerUpdateRequired()
            "E-901" -> AppError.MigrationCheckFailed(message)
            "E-505" -> AppError.ServerUnavailable(0)
            "E-506" -> AppError.ServerError(message)
            "E-507" -> AppError.SyncResponseInvalid(message)
            "E-508" -> AppError.SyncCodecFailed(message)
            "E-509" -> AppError.SyncEngineFailed(message)
            "E-502" -> AppError.SyncVaultFetchFailed(message)
            "E-202" -> AppError.EncryptionKeyNotFound()
            "E-203" -> AppError.VaultDecryptFailed()
            "E-206" -> AppError.UnlockKeyRejected()
            "E-207" -> AppError.KeyChainUnreadable(message)
            "E-208" -> AppError.KeyOutOfSync()
            "E-503" -> AppError.ServerVaultDecryptFailed(message)
            "E-601" -> AppError.StorageReadFailed(message)
            "E-602" -> AppError.StorageWriteFailed(message)
            "E-603" -> AppError.DatabaseInitFailed(message)
            "E-702" -> AppError.MaxRetriesReached()
            "E-701" -> AppError.VaultMergeFailed(message)
            "E-801" -> AppError.VaultUploadFailed(message)
            else -> AppError.UnknownError(message)
        }
    }

    private fun JSONArray?.toStringList(): List<String> {
        if (this == null) return emptyList()
        return (0 until length()).map { optString(it) }
    }
}
