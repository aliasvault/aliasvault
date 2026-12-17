package net.aliasvault.app.credentialexchange

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.credentials.providerevents.ProviderEventsManager
import androidx.credentials.providerevents.transfer.ClearExportRequest
import androidx.credentials.providerevents.transfer.CredentialTypes
import androidx.credentials.providerevents.transfer.ExportEntry
import androidx.credentials.providerevents.transfer.RegisterExportRequest
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import net.aliasvault.app.BuildConfig
import net.aliasvault.app.R
import net.aliasvault.app.vaultstore.VaultStore
import java.security.MessageDigest
import java.security.SecureRandom

/**
 * The app's registration as a credential exchange exporter, which lists AliasVault when another app imports. It exists
 * while a vault is stored on the device and holds the secret entry id [CredentialExportActivity] checks requests against.
 * Registration goes through Google Play services.
 * Other platform implementations: iOS registers statically through the autofill extension's Info.plist (CredentialExchange.swift).
 */
class CredentialExchangeRegistry(private val context: Context) {
    companion object {
        private const val TAG = "CredentialExchangeRegistry"
        private const val PREFS = "aliasvault_credential_exchange"
        private const val KEY_ENTRY_ID = "export_entry_id"
        private const val ENTRY_ID_BYTES = 32
        private const val ICON_SIZE_PX = 96
        private const val PLAY_SERVICES_TIMEOUT_MS = 30_000L

        /** Serializes registration changes, so a registration that is still running cannot outlive a logout. */
        private val registrationLock = Mutex()

        /** Whether this process registered the entry, which happens once per app start. */
        private var isRegistered = false

        /** Whether this build can exchange credentials with other apps; the F-Droid flavor cannot. */
        const val IS_SUPPORTED = BuildConfig.CREDENTIAL_EXCHANGE

        /** The only caller allowed to start the export activity: the system's credential selector. */
        const val SYSTEM_SELECTOR_PACKAGE = "com.google.android.gms"

        /** What an export of the vault can contain. */
        val EXPORTABLE_CREDENTIAL_TYPES: Set<String> = setOf(
            CredentialTypes.CREDENTIAL_TYPE_BASIC_AUTH,
            CredentialTypes.CREDENTIAL_TYPE_PUBLIC_KEY,
            CredentialTypes.CREDENTIAL_TYPE_TOTP,
            CredentialTypes.CREDENTIAL_TYPE_NOTE,
            CredentialTypes.CREDENTIAL_TYPE_CREDIT_CARD,
            CredentialTypes.CREDENTIAL_TYPE_CUSTOM_FIELDS,
            CredentialTypes.CREDENTIAL_TYPE_PERSON_NAME,
            CredentialTypes.CREDENTIAL_TYPE_ADDRESS,
            CredentialTypes.CREDENTIAL_TYPE_WIFI,
        )

        /** What an import into the vault accepts: everything the importer maps, including the types kept as custom fields. */
        val IMPORTABLE_CREDENTIAL_TYPES: Set<String> = EXPORTABLE_CREDENTIAL_TYPES + setOf(
            CredentialTypes.CREDENTIAL_TYPE_API_KEY,
            CredentialTypes.CREDENTIAL_TYPE_SSH_KEY,
            CredentialTypes.CREDENTIAL_TYPE_IDENTITY_DOCUMENT,
            CredentialTypes.CREDENTIAL_TYPE_PASSPORT,
            CredentialTypes.CREDENTIAL_TYPE_DRIVERS_LICENSE,
            CredentialTypes.CREDENTIAL_TYPE_GENERATED_PASSWORD,
        )
    }

    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /**
     * Whether a request's credential id is the id of the entry this app registered (constant-time comparison).
     */
    fun isKnownEntryId(credId: String): Boolean {
        val known = prefs.getString(KEY_ENTRY_ID, null) ?: return false
        return MessageDigest.isEqual(known.toByteArray(Charsets.UTF_8), credId.toByteArray(Charsets.UTF_8))
    }

    /**
     * List AliasVault as an app to import from, if a vault is stored.
     */
    suspend fun register(vaultStore: VaultStore) = registrationLock.withLock {
        if (!IS_SUPPORTED || isRegistered || !vaultStore.hasEncryptedDatabase()) {
            return@withLock
        }
        val entryId = prefs.getString(KEY_ENTRY_ID, null) ?: newEntryId()
        val entry = ExportEntry(
            id = entryId,
            accountDisplayName = context.getString(R.string.app_name),
            userDisplayName = "",
            icon = appIcon(),
            supportedCredentialTypes = EXPORTABLE_CREDENTIAL_TYPES,
        )
        try {
            withTimeout(PLAY_SERVICES_TIMEOUT_MS) {
                ProviderEventsManager.create(context).registerExport(RegisterExportRequest.create(context, listOf(entry)))
            }
            prefs.edit { putString(KEY_ENTRY_ID, entryId) }
            isRegistered = true
        } catch (e: Exception) {
            Log.w(TAG, "Could not register for credential exchange exports", e)
        }
    }

    /**
     * Forget the entry id and remove the registration from the system. This is called after the vault is cleared.
     */
    suspend fun clear() = registrationLock.withLock {
        if (!IS_SUPPORTED) {
            return@withLock
        }
        isRegistered = false
        prefs.edit(commit = true) { remove(KEY_ENTRY_ID) }
        try {
            withTimeout(PLAY_SERVICES_TIMEOUT_MS) { ProviderEventsManager.create(context).clearExport(ClearExportRequest()) }
        } catch (e: Exception) {
            Log.w(TAG, "Could not clear the credential exchange export registration", e)
        }
    }

    private fun newEntryId(): String {
        val bytes = ByteArray(ENTRY_ID_BYTES)
        SecureRandom().nextBytes(bytes)
        return bytes.joinToString("") { "%02x".format(it) }
    }

    private fun appIcon(): Bitmap {
        val bitmap = Bitmap.createBitmap(ICON_SIZE_PX, ICON_SIZE_PX, Bitmap.Config.ARGB_8888)
        val drawable = ContextCompat.getDrawable(context, R.mipmap.ic_launcher) ?: return bitmap
        val canvas = Canvas(bitmap)
        drawable.setBounds(0, 0, canvas.width, canvas.height)
        drawable.draw(canvas)
        return bitmap
    }
}
