package net.aliasvault.app.vaultstore.storageprovider

import android.content.Context
import androidx.core.content.edit
import net.aliasvault.app.vaultstore.LegacyVaultFileConversion
import java.io.File

/**
 * A file provider that returns the encrypted database file from the Android filesystem.
 */
class AndroidStorageProvider(private val context: Context) : StorageProvider {
    companion object {
        /** The encrypted vault as raw bytes. */
        private const val ENCRYPTED_DATABASE_FILE = "encrypted_database.bin"
    }

    private var defaultAutoLockTimeout = 3600 // 1 hour default

    override fun getAppContext(): Context = context

    override fun getEncryptedDatabaseFile(): File {
        val file = File(context.filesDir, ENCRYPTED_DATABASE_FILE)
        // LEGACY: see LegacyVaultFileConversion.
        LegacyVaultFileConversion.convertLegacyBase64Database(context.filesDir, file, ::setEncryptedDatabaseFile)
        return file
    }

    override fun setEncryptedDatabaseFile(encryptedData: ByteArray) {
        // Written to a temp file and renamed, so a crash mid-write never leaves a truncated vault behind.
        val temp = File(context.filesDir, "$ENCRYPTED_DATABASE_FILE.tmp")
        temp.writeBytes(encryptedData)
        check(temp.renameTo(File(context.filesDir, ENCRYPTED_DATABASE_FILE))) { "Failed to replace the encrypted database file" }
    }

    override fun setMetadata(metadata: String) {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            putString("metadata", metadata)
        }
    }

    override fun getMetadata(): String {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getString("metadata", "") ?: ""
    }

    // LEGACY: TODO: remove with Rust `legacy_password` (unlock_methods.rs).
    override fun removeKeyDerivationParams() {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            remove("key_derivation_params")
        }
    }

    // LEGACY: TODO: remove with Rust `legacy_password` (unlock_methods.rs).
    override fun getKeyDerivationParams(): String {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getString("key_derivation_params", "") ?: ""
    }

    override fun getAccountKeyChain(): String? {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getString("account_key_chain", null)
    }

    override fun setAccountKeyChain(chainJson: String?) {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            if (chainJson == null) {
                remove("account_key_chain")
            } else {
                putString("account_key_chain", chainJson)
            }
        }
    }

    override fun setAuthMethods(authMethods: String) {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            putString("auth_methods", authMethods)
        }
    }

    override fun getAuthMethods(): String {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getString("auth_methods", "[]") ?: "[]"
    }

    override fun setAutoLockTimeout(timeout: Int) {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        val editor = sharedPreferences.edit()
        editor.putInt("auto_lock_timeout", timeout)
        editor.apply()
    }

    override fun getAutoLockTimeout(): Int {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getInt("auto_lock_timeout", defaultAutoLockTimeout)
    }

    override fun clearStorage() {
        // Clear shared preferences, but preserve the connection settings (API URL, client URL, proxy headers) for self-hosted instances
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        val apiUrl = sharedPreferences.getString("apiUrl", null)
        val clientUrl = sharedPreferences.getString("clientUrl", null)
        val customProxyHeaders = sharedPreferences.getString("customProxyHeaders", null)

        sharedPreferences.edit {
            clear()
            apiUrl?.let { putString("apiUrl", it) }
            clientUrl?.let { putString("clientUrl", it) }
            customProxyHeaders?.let { putString("customProxyHeaders", it) }
        }

        // Clear encrypted database file
        File(context.filesDir, ENCRYPTED_DATABASE_FILE).delete()
        File(context.filesDir, LegacyVaultFileConversion.LEGACY_BASE64_DATABASE_FILE).delete()
    }

    override fun setUsername(username: String) {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            putString("username", username)
        }
    }

    override fun getUsername(): String? {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getString("username", null)
    }

    override fun clearUsername() {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            remove("username")
        }
    }

    override fun setOfflineMode(isOffline: Boolean) {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            putBoolean("offline_mode", isOffline)
        }
    }

    override fun getOfflineMode(): Boolean {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getBoolean("offline_mode", false)
    }

    override fun getVaultSyncHold(): String? {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getString("vault_sync_hold", null)
    }

    override fun setVaultSyncHold(json: String?) {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            if (json == null) remove("vault_sync_hold") else putString("vault_sync_hold", json)
        }
    }

    override fun setServerVersion(version: String) {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            putString("server_version", version)
        }
    }

    override fun getServerVersion(): String? {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getString("server_version", null)
    }

    override fun clearServerVersion() {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            remove("server_version")
        }
    }

    override fun setCapabilities(json: String) {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            putString("capabilities", json)
        }
    }

    override fun getCapabilities(): String? {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getString("capabilities", null)
    }

    // region Sync State

    override fun setIsDirty(isDirty: Boolean) {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            putBoolean("is_dirty", isDirty)
        }
    }

    override fun getDeviceId(): String? {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getString("device_id", null)
    }

    override fun setDeviceId(deviceId: String) {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            putString("device_id", deviceId)
        }
    }

    override fun getIsDirty(): Boolean {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getBoolean("is_dirty", false)
    }

    override fun getDirtyScopes(): List<String> {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getStringSet("dirty_scopes", emptySet())?.toList() ?: emptyList()
    }

    override fun setDirtyScopes(scopes: List<String>) {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            if (scopes.isEmpty()) {
                remove("dirty_scopes")
            } else {
                putStringSet("dirty_scopes", scopes.toSet())
            }
        }
    }

    override fun getMutationSequence(): Int {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getInt("mutation_sequence", 0)
    }

    override fun setMutationSequence(sequence: Int) {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            putInt("mutation_sequence", sequence)
        }
    }

    override fun setIsSyncing(isSyncing: Boolean) {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            putBoolean("is_syncing", isSyncing)
        }
    }

    override fun getIsSyncing(): Boolean {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        return sharedPreferences.getBoolean("is_syncing", false)
    }

    override fun clearSyncState() {
        val sharedPreferences = context.getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            remove("is_dirty")
            remove("dirty_scopes")
            remove("mutation_sequence")
            remove("is_syncing")
        }
    }

    // endregion

    // region Sync engine state

    override fun getSyncEngineState(key: String): String? {
        val sharedPreferences = context.getSharedPreferences("aliasvault_sync_state", Context.MODE_PRIVATE)
        return sharedPreferences.getString(key, null)
    }

    override fun setSyncEngineState(key: String, json: String?) {
        val sharedPreferences = context.getSharedPreferences("aliasvault_sync_state", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            if (json == null) remove(key) else putString(key, json)
        }
    }

    override fun clearSyncEngineState() {
        val sharedPreferences = context.getSharedPreferences("aliasvault_sync_state", Context.MODE_PRIVATE)
        sharedPreferences.edit { clear() }
    }

    // endregion

    // region Sync logs

    override fun getSyncLogs(): String? {
        return context.getSharedPreferences("aliasvault_sync_logs", Context.MODE_PRIVATE).getString("logs", null)
    }

    override fun setSyncLogs(json: String) {
        context.getSharedPreferences("aliasvault_sync_logs", Context.MODE_PRIVATE).edit { putString("logs", json) }
    }

    // endregion
}
