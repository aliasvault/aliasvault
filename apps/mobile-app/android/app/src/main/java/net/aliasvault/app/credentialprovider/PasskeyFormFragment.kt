package net.aliasvault.app.credentialprovider

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.util.Log
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.credentials.CreatePublicKeyCredentialResponse
import androidx.credentials.provider.PendingIntentHandler
import androidx.fragment.app.Fragment
import androidx.fragment.app.activityViewModels
import androidx.lifecycle.lifecycleScope
import com.google.android.material.button.MaterialButton
import com.google.android.material.textfield.TextInputEditText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import net.aliasvault.app.R
import net.aliasvault.app.components.LoadingIndicator
import net.aliasvault.app.credentialprovider.models.PasskeyRegistrationViewModel
import net.aliasvault.app.exceptions.PasskeyOperationException
import net.aliasvault.app.exceptions.VaultOperationException
import net.aliasvault.app.utils.Helpers
import net.aliasvault.app.vaultstore.ItemWithCredentialInfo
import net.aliasvault.app.vaultstore.PasskeyWithItem
import net.aliasvault.app.vaultstore.VaultStore
import net.aliasvault.app.vaultstore.models.Passkey
import net.aliasvault.app.vaultstore.passkey.PasskeyAuthenticator
import net.aliasvault.app.webapi.WebApiService
import org.json.JSONObject
import java.util.Date
import java.util.UUID

/**
 * Fragment for passkey creation/replacement form.
 */
class PasskeyFormFragment : Fragment() {

    companion object {
        private const val TAG = "PasskeyFormFragment"
        private const val ARG_IS_REPLACE = "is_replace"
        private const val ARG_PASSKEY_ID = "passkey_id"
        private const val ARG_ITEM_ID = "item_id"

        /**
         * Maximum time to wait for a best-effort server sync/upload before proceeding offline.
         * Keeps passkey creation responsive when the server is slow or unreachable; the passkey is
         * always stored locally and the vault stays dirty, so it syncs on the next opportunity.
         */
        private const val BEST_EFFORT_SYNC_TIMEOUT_MS = 5000L

        /**
         * Create a new instance of PasskeyFormFragment.
         *
         * @param isReplace Whether this is a passkey replacement operation.
         * @param passkeyId The ID of the passkey to replace (if isReplace is true).
         * @param itemId The ID of the existing Item to merge passkey into (if merging).
         */
        fun newInstance(isReplace: Boolean, passkeyId: String?, itemId: String? = null): PasskeyFormFragment {
            return PasskeyFormFragment().apply {
                arguments = Bundle().apply {
                    putBoolean(ARG_IS_REPLACE, isReplace)
                    passkeyId?.let { putString(ARG_PASSKEY_ID, it) }
                    itemId?.let { putString(ARG_ITEM_ID, it) }
                }
            }
        }
    }

    private val viewModel: PasskeyRegistrationViewModel by activityViewModels()
    private lateinit var vaultStore: VaultStore
    private lateinit var webApiService: WebApiService

    private var isReplace: Boolean = false
    private var isMerge: Boolean = false
    private var passkeyToReplace: PasskeyWithItem? = null
    private var itemToMerge: ItemWithCredentialInfo? = null

    // UI elements
    private lateinit var headerSubtitle: TextView
    private lateinit var infoExplanationText: TextView
    private lateinit var displayNameLayout: View
    private lateinit var displayNameInput: TextInputEditText
    private lateinit var websiteText: TextView
    private lateinit var usernameContainer: View
    private lateinit var usernameText: TextView
    private lateinit var errorText: TextView
    private lateinit var saveButton: MaterialButton
    private lateinit var cancelButton: MaterialButton
    private lateinit var scrollView: View
    private lateinit var loadingOverlay: View
    private lateinit var loadingIndicator: LoadingIndicator

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        isReplace = arguments?.getBoolean(ARG_IS_REPLACE) ?: false
        val passkeyId = arguments?.getString(ARG_PASSKEY_ID)
        val itemId = arguments?.getString(ARG_ITEM_ID)

        passkeyToReplace = passkeyId?.let {
            viewModel.getPasskeyById(UUID.fromString(it))
        }

        itemToMerge = itemId?.let {
            viewModel.getItemById(UUID.fromString(it))
        }
        isMerge = itemToMerge != null

        // Initialize services
        vaultStore = VaultStore.getExistingInstance()
            ?: throw VaultOperationException("VaultStore not initialized")
        webApiService = WebApiService(requireContext())
    }

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ): View? {
        return inflater.inflate(R.layout.fragment_passkey_form, container, false)
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)

        // Initialize UI elements
        val headerTitle = view.findViewById<TextView>(R.id.headerTitle)
        headerSubtitle = view.findViewById(R.id.headerSubtitle)
        infoExplanationText = view.findViewById(R.id.infoExplanationText)
        displayNameLayout = view.findViewById(R.id.displayNameLayout)
        displayNameInput = view.findViewById(R.id.displayNameInput)
        websiteText = view.findViewById(R.id.websiteText)
        usernameContainer = view.findViewById(R.id.usernameContainer)
        usernameText = view.findViewById(R.id.usernameText)
        errorText = view.findViewById(R.id.errorText)
        saveButton = view.findViewById(R.id.saveButton)
        cancelButton = view.findViewById(R.id.cancelButton)
        scrollView = view.findViewById(R.id.scrollView)
        loadingOverlay = view.findViewById(R.id.loadingOverlay)
        loadingIndicator = view.findViewById(R.id.loadingIndicator)

        // Update UI based on mode
        when {
            isReplace && passkeyToReplace != null -> {
                headerTitle.text = getString(R.string.replace_passkey)
                headerSubtitle.visibility = View.GONE
                infoExplanationText.text = getString(R.string.passkey_replace_explanation)
                displayNameLayout.visibility = View.GONE
                saveButton.text = getString(R.string.replace_passkey)
            }
            isMerge && itemToMerge != null -> {
                headerTitle.text = getString(R.string.add_passkey)
                headerSubtitle.visibility = View.VISIBLE
                headerSubtitle.text = getString(R.string.add_passkey_subtitle)
                infoExplanationText.text = getString(R.string.passkey_merge_explanation)
                displayNameLayout.visibility = View.GONE
                saveButton.text = getString(R.string.add_passkey)
            }
            else -> {
                headerTitle.text = getString(R.string.create_passkey_title)
                headerSubtitle.visibility = View.GONE
                infoExplanationText.text = getString(R.string.passkey_create_explanation)
                displayNameInput.setText(viewModel.rpName ?: viewModel.rpId)
                saveButton.text = getString(R.string.passkey_create_button)
            }
        }

        // Set website
        websiteText.text = viewModel.rpId

        // Set username if available
        if (!viewModel.userName.isNullOrEmpty()) {
            usernameContainer.visibility = View.VISIBLE
            usernameText.text = viewModel.userName
        } else {
            usernameContainer.visibility = View.GONE
        }

        // Set up button listeners
        saveButton.setOnClickListener {
            onSaveClicked()
        }

        cancelButton.setOnClickListener {
            if (viewModel.existingPasskeys.isNotEmpty()) {
                // Go back to selection view
                parentFragmentManager.popBackStack()
            } else {
                requireActivity().setResult(Activity.RESULT_CANCELED)
                requireActivity().finish()
            }
        }
    }

    private fun onSaveClicked() {
        val replaceTarget = passkeyToReplace.takeIf { isReplace }
        val mergeTarget = itemToMerge.takeIf { isMerge }

        // The title is only asked for a new item, replace and merge keep the item's name
        val itemName = displayNameInput.text.toString().trim()
        if (replaceTarget == null && mergeTarget == null && itemName.isEmpty()) {
            errorText.text = getString(R.string.passkey_error_empty_name)
            errorText.visibility = View.VISIBLE
            return
        }

        // Hide error and start creation
        errorText.visibility = View.GONE

        // Start passkey creation in coroutine
        lifecycleScope.launch {
            when {
                replaceTarget != null -> replacePasskeyFlow(replaceTarget)
                mergeTarget != null -> mergePasskeyFlow(mergeTarget)
                else -> createPasskeyFlow(itemName)
            }
        }
    }

    /** The passkey's own display name: the account name the site sent, not the item title. */
    private fun passkeyDisplayName(): String {
        return viewModel.userDisplayName ?: viewModel.userName?.takeIf { it.isNotEmpty() } ?: viewModel.rpId
    }

    private fun showLoading(message: String) {
        loadingIndicator.setMessage(message)
        loadingIndicator.startAnimation()
        loadingOverlay.visibility = View.VISIBLE
        scrollView.alpha = 0.3f
        scrollView.isEnabled = false
    }

    private fun hideLoading() {
        loadingIndicator.stopAnimation()
        loadingOverlay.visibility = View.GONE
        scrollView.alpha = 1.0f
        scrollView.isEnabled = true
    }

    private fun showError(message: String) {
        hideLoading()
        errorText.text = message
        errorText.visibility = View.VISIBLE
    }

    /**
     * Create a new passkey flow.
     */
    private suspend fun createPasskeyFlow(itemName: String) = withContext(Dispatchers.IO) {
        try {
            // Step 1: Sync vault before creating passkey to ensure we have latest data
            withContext(Dispatchers.Main) {
                showLoading(getString(R.string.passkey_checking_connection))
            }

            // Best-effort sync: try immediately so the passkey is persisted to the local vault,
            // but do not block the passkey creation flow itself if server is not available.
            val syncResult = withTimeoutOrNull(BEST_EFFORT_SYNC_TIMEOUT_MS) {
                vaultStore.syncVault()
            }
            // Only surface a fast, definitive failure (e.g. session expired or password changed).
            // A timeout (null) or an offline result is treated as best-effort: continue locally.
            if (syncResult != null && !syncResult.success && !syncResult.wasOffline) {
                // Server connectivity check failed - show appropriate error dialog
                withContext(Dispatchers.Main) {
                    showSyncErrorAlert(Exception(syncResult.error ?: "Sync failed"))
                }
                return@withContext
            }

            // Step 2: Create passkey credentials
            withContext(Dispatchers.Main) {
                showLoading(getString(R.string.passkey_creating))
            }

            // Try to extract favicon from the website URL if possible
            val url = loginUrl()
            var logo: ByteArray? = null
            try {
                logo = webApiService.extractFavicon(url)
            } catch (e: Exception) {
                Log.w(TAG, "Favicon extraction failed", e)
                // Continue without logo
            }

            // Generate passkey credentials
            val passkeyId = UUID.randomUUID()
            val credentialId = PasskeyAuthenticator.guidToBytes(passkeyId.toString())

            // Parse request to get challenge (for building response clientDataJSON later)
            val requestObj = JSONObject(viewModel.requestJson)
            val challenge = requestObj.optString("challenge", "")

            // Use the origin set by PasskeyRegistrationActivity
            val requestOrigin = viewModel.origin
                ?: throw net.aliasvault.app.exceptions.PasskeyOperationException(
                    "Origin not available",
                )

            // Extract PRF inputs if present
            val prfInputs = extractPrfInputs(requestObj)
            val enablePrf = prfInputs != null

            // Pick the credential algorithm from the RP's pubKeyCredParams
            val algorithm = selectAlgorithm(requestObj)

            // Create the passkey using PasskeyAuthenticator
            val passkeyResult = PasskeyAuthenticator.createPasskey(
                credentialId = credentialId,
                rpId = viewModel.rpId,
                userId = viewModel.userId,
                userName = viewModel.userName,
                userDisplayName = viewModel.userDisplayName,
                uvPerformed = true,
                enablePrf = enablePrf,
                prfInputs = prfInputs,
                algorithm = algorithm,
            )

            // Create Passkey model object
            val now = Date()
            val passkey = Passkey(
                id = passkeyId,
                parentItemId = UUID.randomUUID(), // Will be set by createItemWithPasskey
                manifestId = null, // Stamped from the item on insert
                rpId = viewModel.rpId,
                userHandle = viewModel.userId,
                userName = viewModel.userName,
                publicKey = passkeyResult.publicKey,
                privateKey = passkeyResult.privateKey,
                prfKey = passkeyResult.prfSecret,
                displayName = passkeyDisplayName(),
                credentialId = credentialId,
                createdAt = now,
                updatedAt = now,
                isDeleted = false,
            )

            // Step 3: Store in database
            withContext(Dispatchers.Main) {
                showLoading(getString(R.string.passkey_saving))
            }

            vaultStore.createItemWithPasskey(
                url = url,
                userName = viewModel.userName,
                itemName = itemName,
                passkeyObj = passkey,
                logo = logo,
            )

            // Step 4: Upload vault changes to server
            withContext(Dispatchers.Main) {
                showLoading(getString(R.string.passkey_syncing))
            }

            // Best-effort sync: try immediately so the passkey is persisted to the local vault,
            // but do not block the passkey creation flow itself if server is not available.
            withTimeoutOrNull(BEST_EFFORT_SYNC_TIMEOUT_MS) {
                try {
                    vaultStore.mutateVault()
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    Log.w(TAG, "Vault mutation failed, but passkey was created locally", e)
                }
            }

            // Step 5: Update credential identity cache
            updateCredentialIdentityCache()

            // Build response
            val credentialIdB64 = Helpers.bytesToBase64url(credentialId)
            val attestationObjectB64 = Helpers.bytesToBase64url(passkeyResult.attestationObject)

            // Rebuild clientDataJSON for the response (needed for the credential response)
            val clientDataJson = buildClientDataJson(challenge, requestOrigin)
            val clientDataJsonB64 = Helpers.bytesToBase64url(clientDataJson.toByteArray(Charsets.UTF_8))

            val responseJson = JSONObject().apply {
                put("id", credentialIdB64)
                put("rawId", credentialIdB64)
                put("type", "public-key")
                put("authenticatorAttachment", "cross-platform")
                put(
                    "response",
                    JSONObject().apply {
                        put("clientDataJSON", clientDataJsonB64)
                        put("attestationObject", attestationObjectB64)
                        put("authenticatorData", Helpers.bytesToBase64url(passkeyResult.authenticatorData))
                        put(
                            "transports",
                            org.json.JSONArray().apply {
                                put("internal")
                                put("hybrid")
                            },
                        )
                        put("publicKey", Helpers.bytesToBase64url(passkeyResult.publicKeyDER))
                        put("publicKeyAlgorithm", algorithm)
                    },
                )

                // Add PRF extension results if present
                val prfResults = if (enablePrf) passkeyResult.prfResults else null
                if (prfResults != null) {
                    put(
                        "clientExtensionResults",
                        JSONObject().apply {
                            put(
                                "prf",
                                JSONObject().apply {
                                    put("enabled", true)
                                    put(
                                        "results",
                                        JSONObject().apply {
                                            put("first", Helpers.bytesToBase64url(prfResults.first))
                                            prfResults.second?.let {
                                                put("second", Helpers.bytesToBase64url(it))
                                            }
                                        },
                                    )
                                },
                            )
                        },
                    )
                } else {
                    put("clientExtensionResults", JSONObject())
                }
            }

            Log.d(TAG, "Response JSON: ${responseJson.toString(2)}")

            val response = CreatePublicKeyCredentialResponse(responseJson.toString())

            withContext(Dispatchers.Main) {
                hideLoading()
                val resultIntent = Intent()
                try {
                    PendingIntentHandler.setCreateCredentialResponse(resultIntent, response)
                    requireActivity().setResult(Activity.RESULT_OK, resultIntent)
                    requireActivity().finish()
                } catch (e: Exception) {
                    Log.e(TAG, "Error setting credential response", e)
                    showError(getString(R.string.passkey_creation_failed) + ": ${e.message}")
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error creating passkey", e)
            withContext(Dispatchers.Main) {
                showError(getString(R.string.passkey_creation_failed) + ": ${e.message}")
            }
        }
    }

    /**
     * Replace an existing passkey flow.
     */
    private suspend fun replacePasskeyFlow(passkeyToReplace: PasskeyWithItem) = withContext(Dispatchers.IO) {
        try {
            // Step 1: Sync vault before replacing passkey to ensure we have latest data
            withContext(Dispatchers.Main) {
                showLoading(getString(R.string.passkey_checking_connection))
            }

            // Best-effort sync: try immediately so the passkey is persisted to the local vault,
            // but do not block the passkey creation flow itself if server is not available.
            val syncResult = withTimeoutOrNull(BEST_EFFORT_SYNC_TIMEOUT_MS) {
                vaultStore.syncVault()
            }
            // Only surface a fast, definitive failure (e.g. session expired or password changed).
            // A timeout (null) or an offline result is treated as best-effort: continue locally.
            if (syncResult != null && !syncResult.success && !syncResult.wasOffline) {
                // Server connectivity check failed - show appropriate error dialog
                withContext(Dispatchers.Main) {
                    showSyncErrorAlert(Exception(syncResult.error ?: "Sync failed"))
                }
                return@withContext
            }

            // Step 2: Replace passkey
            withContext(Dispatchers.Main) {
                showLoading(getString(R.string.passkey_replacing))
            }

            // Extract favicon (optional)
            val url = loginUrl()
            var logo: ByteArray? = null
            try {
                logo = webApiService.extractFavicon(url)
            } catch (e: Exception) {
                Log.w(TAG, "Favicon extraction failed", e)
                // Continue without logo
            }

            // Generate new passkey credentials
            val newPasskeyId = UUID.randomUUID()
            val credentialId = PasskeyAuthenticator.guidToBytes(newPasskeyId.toString())

            // Parse request to get challenge
            val requestObj = JSONObject(viewModel.requestJson)
            val challenge = requestObj.optString("challenge", "")

            // Use the origin set by PasskeyRegistrationActivity
            val requestOrigin = viewModel.origin
                ?: throw PasskeyOperationException("Origin not available")

            // Extract PRF inputs if present
            val prfInputs = extractPrfInputs(requestObj)
            val enablePrf = prfInputs != null

            // Pick the credential algorithm from the RP's pubKeyCredParams
            val algorithm = selectAlgorithm(requestObj)

            // Create the new passkey using PasskeyAuthenticator
            val passkeyResult = PasskeyAuthenticator.createPasskey(
                credentialId = credentialId,
                rpId = viewModel.rpId,
                userId = viewModel.userId,
                userName = viewModel.userName,
                userDisplayName = viewModel.userDisplayName,
                uvPerformed = true,
                enablePrf = enablePrf,
                prfInputs = prfInputs,
                algorithm = algorithm,
            )

            // Create new Passkey model object
            val now = Date()
            val newPasskey = Passkey(
                id = newPasskeyId,
                parentItemId = passkeyToReplace.passkey.parentItemId,
                manifestId = passkeyToReplace.passkey.manifestId,
                rpId = viewModel.rpId,
                userHandle = viewModel.userId,
                userName = viewModel.userName,
                publicKey = passkeyResult.publicKey,
                privateKey = passkeyResult.privateKey,
                prfKey = passkeyResult.prfSecret,
                displayName = passkeyDisplayName(),
                credentialId = credentialId,
                createdAt = now,
                updatedAt = now,
                isDeleted = false,
            )

            // Step 3: Replace in database
            withContext(Dispatchers.Main) {
                showLoading(getString(R.string.passkey_saving))
            }

            vaultStore.replacePasskey(
                oldPasskeyId = passkeyToReplace.passkey.id,
                manifestId = requireNotNull(passkeyToReplace.passkey.manifestId),
                newPasskey = newPasskey,
                url = url,
                logo = logo,
            )

            // Step 4: Upload vault changes to server
            withContext(Dispatchers.Main) {
                showLoading(getString(R.string.passkey_syncing))
            }

            // Best-effort sync: try immediately so the passkey is persisted to the local vault,
            // but do not block the passkey creation flow itself if server is not available.
            withTimeoutOrNull(BEST_EFFORT_SYNC_TIMEOUT_MS) {
                try {
                    vaultStore.mutateVault()
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    Log.w(TAG, "Vault mutation failed, but passkey was replaced locally", e)
                }
            }

            // Step 5: Update credential identity cache
            updateCredentialIdentityCache()

            // Build response (same as create flow)
            val credentialIdB64 = Helpers.bytesToBase64url(credentialId)
            val attestationObjectB64 = Helpers.bytesToBase64url(passkeyResult.attestationObject)

            val clientDataJson = buildClientDataJson(challenge, requestOrigin)
            val clientDataJsonB64 = Helpers.bytesToBase64url(clientDataJson.toByteArray(Charsets.UTF_8))

            val responseJson = JSONObject().apply {
                put("id", credentialIdB64)
                put("rawId", credentialIdB64)
                put("type", "public-key")
                put("authenticatorAttachment", "cross-platform")
                put(
                    "response",
                    JSONObject().apply {
                        put("clientDataJSON", clientDataJsonB64)
                        put("attestationObject", attestationObjectB64)
                        put("authenticatorData", Helpers.bytesToBase64url(passkeyResult.authenticatorData))
                        put(
                            "transports",
                            org.json.JSONArray().apply {
                                put("internal")
                                put("hybrid")
                            },
                        )
                        put("publicKey", Helpers.bytesToBase64url(passkeyResult.publicKeyDER))
                        put("publicKeyAlgorithm", algorithm)
                    },
                )

                // Add PRF extension results if present
                val prfResults = if (enablePrf) {
                    passkeyResult.prfResults
                } else {
                    null
                }
                if (prfResults != null) {
                    put(
                        "clientExtensionResults",
                        JSONObject().apply {
                            put(
                                "prf",
                                JSONObject().apply {
                                    put("enabled", true)
                                    put(
                                        "results",
                                        JSONObject().apply {
                                            put("first", Helpers.bytesToBase64url(prfResults.first))
                                            prfResults.second?.let {
                                                put("second", Helpers.bytesToBase64url(it))
                                            }
                                        },
                                    )
                                },
                            )
                        },
                    )
                } else {
                    put("clientExtensionResults", JSONObject())
                }
            }

            val response = CreatePublicKeyCredentialResponse(responseJson.toString())

            withContext(Dispatchers.Main) {
                hideLoading()
                val resultIntent = Intent()
                try {
                    PendingIntentHandler.setCreateCredentialResponse(resultIntent, response)
                    requireActivity().setResult(Activity.RESULT_OK, resultIntent)
                    requireActivity().finish()
                } catch (e: Exception) {
                    Log.e(TAG, "Error setting credential response", e)
                    showError(getString(R.string.passkey_creation_failed) + ": ${e.message}")
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error replacing passkey", e)
            withContext(Dispatchers.Main) {
                showError(getString(R.string.passkey_creation_failed) + ": ${e.message}")
            }
        }
    }

    /**
     * Merge passkey into existing Item flow.
     * Adds a passkey to an existing credential (Item) that has user/pass but no passkey.
     */
    private suspend fun mergePasskeyFlow(item: ItemWithCredentialInfo) = withContext(Dispatchers.IO) {
        try {
            // Step 1: Sync vault before adding passkey to ensure we have latest data
            withContext(Dispatchers.Main) {
                showLoading(getString(R.string.passkey_checking_connection))
            }

            // Best-effort sync: try immediately so the passkey is created on top of the latest
            // vault, but never let a slow or unreachable server block the user. If it doesn't
            // finish within the timeout we proceed offline (the passkey is stored locally and the
            // vault stays dirty, so it syncs on the next opportunity).
            val syncResult = withTimeoutOrNull(BEST_EFFORT_SYNC_TIMEOUT_MS) {
                vaultStore.syncVault()
            }
            // Only surface a fast, definitive failure (e.g. session expired or password changed).
            // A timeout (null) or an offline result is treated as best-effort: continue locally.
            if (syncResult != null && !syncResult.success && !syncResult.wasOffline) {
                // Server connectivity check failed - show appropriate error dialog
                withContext(Dispatchers.Main) {
                    showSyncErrorAlert(Exception(syncResult.error ?: "Sync failed"))
                }
                return@withContext
            }

            // Step 2: Create passkey
            withContext(Dispatchers.Main) {
                showLoading(getString(R.string.passkey_creating))
            }

            // Extract favicon (optional)
            val url = loginUrl()
            var logo: ByteArray? = null
            try {
                logo = webApiService.extractFavicon(url)
            } catch (e: Exception) {
                Log.w(TAG, "Favicon extraction failed", e)
                // Continue without logo
            }

            // Generate passkey credentials
            val passkeyId = UUID.randomUUID()
            val credentialId = PasskeyAuthenticator.guidToBytes(passkeyId.toString())

            // Parse request to get challenge
            val requestObj = JSONObject(viewModel.requestJson)
            val challenge = requestObj.optString("challenge", "")

            // Use the origin set by PasskeyRegistrationActivity
            val requestOrigin = viewModel.origin
                ?: throw PasskeyOperationException("Origin not available")

            // Extract PRF inputs if present
            val prfInputs = extractPrfInputs(requestObj)
            val enablePrf = prfInputs != null

            // Pick the credential algorithm from the RP's pubKeyCredParams
            val algorithm = selectAlgorithm(requestObj)

            // Create the passkey using PasskeyAuthenticator
            val passkeyResult = PasskeyAuthenticator.createPasskey(
                credentialId = credentialId,
                rpId = viewModel.rpId,
                userId = viewModel.userId,
                userName = viewModel.userName,
                userDisplayName = viewModel.userDisplayName,
                uvPerformed = true,
                enablePrf = enablePrf,
                prfInputs = prfInputs,
                algorithm = algorithm,
            )

            // Create Passkey model object
            val now = Date()
            val passkey = Passkey(
                id = passkeyId,
                parentItemId = item.itemId, // Link to existing Item
                manifestId = item.manifestId,
                rpId = viewModel.rpId,
                userHandle = viewModel.userId,
                userName = viewModel.userName,
                publicKey = passkeyResult.publicKey,
                privateKey = passkeyResult.privateKey,
                prfKey = passkeyResult.prfSecret,
                displayName = passkeyDisplayName(),
                credentialId = credentialId,
                createdAt = now,
                updatedAt = now,
                isDeleted = false,
            )

            // Step 3: Add passkey to existing Item in database
            withContext(Dispatchers.Main) {
                showLoading(getString(R.string.passkey_saving))
            }

            vaultStore.addPasskeyToExistingItem(
                itemId = item.itemId,
                manifestId = item.manifestId,
                passkeyObj = passkey,
                url = url,
                logo = logo,
            )

            // Step 4: Upload vault changes to server
            withContext(Dispatchers.Main) {
                showLoading(getString(R.string.passkey_syncing))
            }

            // Best-effort upload bounded by the same timeout so a slow server can't hang the
            // overlay. On timeout or failure the passkey stays saved locally with the vault marked
            // dirty and syncs on the next opportunity.
            withTimeoutOrNull(BEST_EFFORT_SYNC_TIMEOUT_MS) {
                try {
                    vaultStore.mutateVault()
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    Log.w(TAG, "Vault mutation failed, but passkey was added locally", e)
                }
            }

            // Step 5: Update credential identity cache
            updateCredentialIdentityCache()

            // Build response (same as create flow)
            val credentialIdB64 = Helpers.bytesToBase64url(credentialId)
            val attestationObjectB64 = Helpers.bytesToBase64url(passkeyResult.attestationObject)

            val clientDataJson = buildClientDataJson(challenge, requestOrigin)
            val clientDataJsonB64 = Helpers.bytesToBase64url(clientDataJson.toByteArray(Charsets.UTF_8))

            val responseJson = JSONObject().apply {
                put("id", credentialIdB64)
                put("rawId", credentialIdB64)
                put("type", "public-key")
                put("authenticatorAttachment", "cross-platform")
                put(
                    "response",
                    JSONObject().apply {
                        put("clientDataJSON", clientDataJsonB64)
                        put("attestationObject", attestationObjectB64)
                        put("authenticatorData", Helpers.bytesToBase64url(passkeyResult.authenticatorData))
                        put(
                            "transports",
                            org.json.JSONArray().apply {
                                put("internal")
                                put("hybrid")
                            },
                        )
                        put("publicKey", Helpers.bytesToBase64url(passkeyResult.publicKeyDER))
                        put("publicKeyAlgorithm", algorithm)
                    },
                )

                // Add PRF extension results if present
                val prfResults = if (enablePrf) {
                    passkeyResult.prfResults
                } else {
                    null
                }
                if (prfResults != null) {
                    put(
                        "clientExtensionResults",
                        JSONObject().apply {
                            put(
                                "prf",
                                JSONObject().apply {
                                    put("enabled", true)
                                    put(
                                        "results",
                                        JSONObject().apply {
                                            put("first", Helpers.bytesToBase64url(prfResults.first))
                                            prfResults.second?.let {
                                                put("second", Helpers.bytesToBase64url(it))
                                            }
                                        },
                                    )
                                },
                            )
                        },
                    )
                } else {
                    put("clientExtensionResults", JSONObject())
                }
            }

            val response = CreatePublicKeyCredentialResponse(responseJson.toString())

            withContext(Dispatchers.Main) {
                hideLoading()
                val resultIntent = Intent()
                try {
                    PendingIntentHandler.setCreateCredentialResponse(resultIntent, response)
                    requireActivity().setResult(Activity.RESULT_OK, resultIntent)
                    requireActivity().finish()
                } catch (e: Exception) {
                    Log.e(TAG, "Error setting credential response", e)
                    showError(getString(R.string.passkey_creation_failed) + ": ${e.message}")
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error adding passkey to existing item", e)
            withContext(Dispatchers.Main) {
                showError(getString(R.string.passkey_creation_failed) + ": ${e.message}")
            }
        }
    }

    /**
     * The login URL written on the item, which is also what the favicon is fetched for: the request origin
     * when the caller is a browser (what the extension writes), else https:// plus the rpId.
     */
    private fun loginUrl(): String {
        val origin = viewModel.origin
        return if (origin != null && (origin.startsWith("https://") || origin.startsWith("http://"))) origin else "https://${viewModel.rpId}"
    }

    /**
     * Pick the credential algorithm from the RP's pubKeyCredParams.
     * Honors the RP's preference order; defaults to ES256 when absent.
     */
    private fun selectAlgorithm(requestObj: JSONObject): Int {
        val params = requestObj.optJSONArray("pubKeyCredParams")
        val algs = mutableListOf<Int>()
        if (params != null) {
            for (i in 0 until params.length()) {
                val entry = params.optJSONObject(i) ?: continue
                if (entry.optString("type") == "public-key" && entry.has("alg")) {
                    algs.add(entry.getInt("alg"))
                }
            }
        }
        return PasskeyAuthenticator.pickSupportedAlgorithm(algs)
    }

    /**
     * Extract PRF extension inputs from request.
     * Note: PRF needs to be fully tested, we did not get PRF eval in the request from CredMan so far.
     */
    private fun extractPrfInputs(requestObj: JSONObject): PasskeyAuthenticator.PrfInputs? {
        try {
            val extensions = requestObj.optJSONObject("extensions") ?: return null
            val prf = extensions.optJSONObject("prf") ?: return null
            val eval = prf.optJSONObject("eval") ?: return null

            val firstB64 = eval.optString("first")
            if (firstB64.isEmpty()) return null
            val secondB64 = eval.optString("second")

            val first = Helpers.base64urlDecode(firstB64)
            val second = if (secondB64.isNotEmpty()) {
                Helpers.base64urlDecode(secondB64)
            } else {
                null
            }

            return PasskeyAuthenticator.PrfInputs(first, second)
        } catch (e: Exception) {
            Log.w(TAG, "Error extracting PRF inputs", e)
            return null
        }
    }

    /**
     * Update credential identity cache after passkey creation/replacement.
     */
    private fun updateCredentialIdentityCache() {
        try {
            val identityStore = CredentialIdentityStore.getInstance(requireContext())
            identityStore.saveCredentialIdentities(vaultStore)
            Log.d(TAG, "Updated credential identity cache")
        } catch (e: Exception) {
            Log.w(TAG, "Failed to update credential identity cache", e)
            // Non-critical error, don't throw
        }
    }

    /**
     * Build clientDataJSON for WebAuthn create request.
     */
    private fun buildClientDataJson(challenge: String, origin: String): String {
        return """{"type":"webauthn.create","challenge":"$challenge","origin":"$origin","crossOrigin":false}"""
    }

    /**
     * Show sync error alert dialog with appropriate message based on error type.
     * This method mirrors the iOS implementation in CredentialProviderViewController.swift:366
     */
    private fun showSyncErrorAlert(error: Throwable) {
        var title = getString(R.string.connection_error_title)
        var message = getString(R.string.connection_error_message)

        // Check if it's a AppError and customize message accordingly
        if (error is net.aliasvault.app.vaultstore.AppError) {
            when (error) {
                is net.aliasvault.app.vaultstore.AppError.SessionExpired,
                is net.aliasvault.app.vaultstore.AppError.AuthenticationFailed,
                -> {
                    title = getString(R.string.session_expired_title)
                    message = getString(R.string.session_expired_message)
                }

                is net.aliasvault.app.vaultstore.AppError.PasswordChanged -> {
                    title = getString(R.string.password_changed_title)
                    message = getString(R.string.password_changed_message)
                }

                is net.aliasvault.app.vaultstore.AppError.ClientVersionNotSupported -> {
                    title = getString(R.string.version_not_supported_title)
                    message = getString(R.string.version_not_supported_message)
                }

                is net.aliasvault.app.vaultstore.AppError.ServerVersionNotSupported,
                is net.aliasvault.app.vaultstore.AppError.ServerUpdateRequired,
                -> {
                    title = getString(R.string.server_version_not_supported_title)
                    message = getString(R.string.server_version_not_supported_message)
                }

                is net.aliasvault.app.vaultstore.AppError.ServerUnavailable -> {
                    title = getString(R.string.server_unavailable_title)
                    message = getString(R.string.server_unavailable_message)
                }

                is net.aliasvault.app.vaultstore.AppError.NetworkError,
                is net.aliasvault.app.vaultstore.AppError.VaultSyncTimeout,
                -> {
                    title = getString(R.string.network_error_title)
                    message = getString(R.string.network_error_message)
                }

                else -> {
                    // Use default connectivity error message for other errors
                }
            }
        }

        hideLoading()

        // Create and show alert dialog
        val alert = android.app.AlertDialog.Builder(requireContext())
            .setTitle(title)
            .setMessage(message)
            .setPositiveButton(android.R.string.ok) { dialog, _ ->
                dialog.dismiss()
            }
            .create()

        alert.show()
    }
}
