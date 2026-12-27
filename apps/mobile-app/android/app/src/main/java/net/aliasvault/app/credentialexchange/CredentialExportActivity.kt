package net.aliasvault.app.credentialexchange

import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.View
import android.widget.ImageView
import android.widget.TextView
import androidx.annotation.DrawableRes
import androidx.annotation.IdRes
import androidx.annotation.StringRes
import androidx.credentials.providerevents.IntentHandler
import androidx.credentials.providerevents.exception.ImportCredentialsUnknownErrorException
import androidx.credentials.providerevents.transfer.ImportCredentialsResponse
import androidx.credentials.providerevents.transfer.ProviderImportCredentialsRequest
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import com.google.android.material.button.MaterialButton
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import net.aliasvault.app.R
import net.aliasvault.app.credentialprovider.UnlockCoordinator
import net.aliasvault.app.utils.ErrorScreenView
import net.aliasvault.app.utils.TrustedAppPrompt
import net.aliasvault.app.vaultstore.VaultStore
import net.aliasvault.app.vaultstore.keystoreprovider.AndroidKeystoreProvider
import net.aliasvault.app.vaultstore.storageprovider.AndroidStorageProvider
import net.aliasvault.app.webapi.WebApiService
import org.json.JSONObject

/**
 * Answers another app's credential transfer request with the vault as a Credential Exchange Format document.
 *
 * The system credential selector starts this activity after the user picked AliasVault in the importing app.
 * It requires the vault to be unlocked, shows what will be exported and asks the user to confirm.
 * Other platform implementations: CredentialExchange.swift (iOS), where the export is started from inside AliasVault.
 */
class CredentialExportActivity : FragmentActivity() {
    companion object {
        private const val TAG = "CredentialExportActivity"

        /** The providerevents extra that carries the entry id. */
        private const val EXTRA_ENTRY_ID = "androidx.credentials.providerevents.extra.CREDENTIAL_ID"
    }

    private lateinit var vaultStore: VaultStore
    private lateinit var unlockCoordinator: UnlockCoordinator
    private lateinit var registry: CredentialExchangeRegistry
    private val webApiService by lazy { WebApiService(applicationContext) }
    private var request: ProviderImportCredentialsRequest? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_loading)

        registry = CredentialExchangeRegistry(applicationContext)
        val request = IntentHandler.retrieveProviderImportCredentialsRequest(intent)
        // The entry id only exists while a user is logged in, so this also refuses requests after a logout.
        val isVerified = request != null && callingPackage == CredentialExchangeRegistry.SYSTEM_SELECTOR_PACKAGE &&
            registry.isKnownEntryId(request.credId) && isForeignContentUri(request.uri)
        if (request == null || !isVerified) {
            Log.w(TAG, "Refusing a credential transfer request that could not be verified (caller: $callingPackage)")
            ErrorScreenView.show(this, getString(R.string.unknown_error)) { finishCancelled() }
            return
        }
        this.request = request

        vaultStore = VaultStore.getExistingInstance()
            ?: VaultStore.getInstance(AndroidKeystoreProvider(applicationContext), AndroidStorageProvider(applicationContext))
        unlockCoordinator = UnlockCoordinator(
            activity = this,
            vaultStore = vaultStore,
            onUnlocked = { showReview() },
            onCancelled = { finishCancelled() },
            onError = { message -> showError(message) },
        )
        unlockCoordinator.startUnlockFlow()
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        when (requestCode) {
            UnlockCoordinator.REQUEST_CODE_PIN_UNLOCK -> unlockCoordinator.handlePinUnlockResult(resultCode, data)
            UnlockCoordinator.REQUEST_CODE_PASSWORD_UNLOCK -> unlockCoordinator.handlePasswordUnlockResult(resultCode, data)
        }
    }

    /**
     * Show the destination app and what the export holds; the user confirms or cancels.
     */
    private fun showReview() {
        val request = this.request ?: return
        setContentView(R.layout.activity_credential_export)
        TrustedAppPrompt.appCard(this, request.callingAppInfo.packageName).bindTo(findViewById(R.id.destinationApp))
        val exportButton = findViewById<MaterialButton>(R.id.exportButton)
        exportButton.isEnabled = false
        findViewById<MaterialButton>(R.id.cancelButton).setOnClickListener { finishCancelled() }

        lifecycleScope.launch {
            try {
                val result = withContext(Dispatchers.IO) { JSONObject(vaultStore.exportCredentialExchange(webApiService)) }
                bindCount(R.id.itemCount, R.drawable.ic_ui_archive, R.string.credential_exchange_items, result.optInt("itemCount"))
                bindCount(R.id.passkeyCount, R.drawable.ic_ui_user_key_lucide, R.string.credential_exchange_passkeys, result.optInt("passkeyCount"))
                bindCount(R.id.totpCount, R.drawable.ic_ui_clock, R.string.credential_exchange_two_factor, result.optInt("totpCount"))
                findViewById<View>(R.id.exportCounts).visibility = View.VISIBLE
                exportButton.isEnabled = result.optInt("itemCount") > 0
                exportButton.setOnClickListener {
                    exportButton.isEnabled = false
                    complete(request)
                }
            } catch (e: Exception) {
                showFailure(e)
            }
        }
    }

    private fun bindCount(@IdRes row: Int, @DrawableRes icon: Int, @StringRes label: Int, count: Int) {
        val view = findViewById<View>(row)
        view.findViewById<ImageView>(R.id.countIcon).apply {
            setImageResource(icon)
            setColorFilter(getColor(R.color.av_text_muted))
        }
        view.findViewById<TextView>(R.id.countLabel).setText(label)
        view.findViewById<TextView>(R.id.countValue).text = count.toString()
    }

    /**
     * Build the document and write it to the importing app's content URI.
     */
    private fun complete(request: ProviderImportCredentialsRequest) {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    check(registry.isKnownEntryId(request.credId) && vaultStore.isVaultUnlocked()) { "The vault was locked or logged out" }
                    val document = JSONObject(vaultStore.exportCredentialExchange(webApiService)).getString("document")
                    IntentHandler.setImportCredentialsResponse(applicationContext, request.uri, resultIntent(), ImportCredentialsResponse(document))
                }
                setResult(RESULT_OK, resultIntent())
                finish()
            } catch (e: Exception) {
                showFailure(e)
            }
        }
    }

    /**
     * The result for a verified request.
     */
    private fun resultIntent(): Intent = Intent().putExtras(intent).apply { removeExtra(EXTRA_ENTRY_ID) }

    /**
     * Whether [uri] is a content URI of another app.
     */
    private fun isForeignContentUri(uri: Uri): Boolean {
        val authority = uri.authority?.substringAfterLast('@') ?: return false
        return uri.scheme == ContentResolver.SCHEME_CONTENT && packageManager.resolveContentProvider(authority, 0)?.packageName != packageName
    }

    /**
     * The export process was cancelled.
     */
    private fun finishCancelled() {
        setResult(RESULT_CANCELED)
        finish()
    }

    private fun showFailure(e: Exception) {
        Log.e(TAG, "Credential exchange export failed", e)
        showError(getString(R.string.unknown_error), ErrorScreenView.buildDiagnosticDetail(this, e))
    }

    /**
     * Show an error.
     */
    private fun showError(message: String, detail: String? = null) = runOnUiThread {
        setContentView(R.layout.activity_loading)
        ErrorScreenView.show(this, message, detail) {
            val result = resultIntent()
            IntentHandler.setImportCredentialsException(result, ImportCredentialsUnknownErrorException("export failed"))
            setResult(RESULT_OK, result)
            finish()
        }
    }
}
