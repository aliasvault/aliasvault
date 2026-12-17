package net.aliasvault.app.passwordunlock

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ObjectAnimator
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.View
import android.view.WindowManager
import android.view.animation.AccelerateDecelerateInterpolator
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.EditText
import android.widget.ImageButton
import android.widget.ProgressBar
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.edit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import net.aliasvault.app.R
import net.aliasvault.app.credentialexchange.CredentialExchangeRegistry
import net.aliasvault.app.vaultstore.VaultStore
import net.aliasvault.app.vaultstore.keystoreprovider.AndroidKeystoreProvider
import net.aliasvault.app.vaultstore.storageprovider.AndroidStorageProvider

/**
 * Native password unlock activity.
 * This activity presents a password entry UI for vault unlocking.
 *
 * Result:
 * - RESULT_SUCCESS: Password verified, unlock key returned in EXTRA_UNLOCK_KEY
 * - RESULT_CANCELLED: User cancelled
 */
class PasswordUnlockActivity : AppCompatActivity() {

    companion object {
        /** Result code for successful password unlock. */
        const val RESULT_SUCCESS = Activity.RESULT_OK

        /** Result code for cancelled password unlock. */
        const val RESULT_CANCELLED = Activity.RESULT_CANCELED

        /** Result code for max attempts reached - user has been logged out. */
        const val RESULT_MAX_ATTEMPTS_REACHED = Activity.RESULT_FIRST_USER + 1

        /** Intent extra key for the unlock key, the password's Argon2id output (returned on success). */
        const val EXTRA_UNLOCK_KEY = "unlock_key"

        /** Intent extra key for custom title (optional). */
        const val EXTRA_CUSTOM_TITLE = "custom_title"

        /** Intent extra key for custom subtitle (optional). */
        const val EXTRA_CUSTOM_SUBTITLE = "custom_subtitle"

        /** Intent extra key for custom button text (optional). */
        const val EXTRA_CUSTOM_BUTTON_TEXT = "custom_button_text"

        /** Maximum number of failed password attempts before logout. */
        private const val MAX_FAILED_ATTEMPTS = 10

        /** Warning threshold for failed attempts. */
        private const val WARNING_THRESHOLD = 5

        /** SharedPreferences key for failed password attempts counter. */
        private const val PREF_FAILED_ATTEMPTS = "password_unlock_failed_attempts"
    }

    private lateinit var vaultStore: VaultStore

    // UI components
    private lateinit var titleTextView: TextView
    private lateinit var subtitleTextView: TextView
    private lateinit var passwordEditText: EditText
    private lateinit var errorTextView: TextView
    private lateinit var errorContainer: View
    private lateinit var unlockButton: Button
    private lateinit var backButton: ImageButton
    private lateinit var loadingOverlay: View
    private lateinit var progressBar: ProgressBar

    // State
    private var isProcessing: Boolean = false
    private var isShowingError: Boolean = false
    private var failedAttempts: Int = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_password_unlock)

        // Keep screen on during password entry
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        // Adjust for soft keyboard - pan mode to ensure button stays visible
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_PAN)

        // Apply window insets for safe area
        applyWindowInsets()

        // Initialize VaultStore
        vaultStore = VaultStore.getInstance(
            AndroidKeystoreProvider(this),
            AndroidStorageProvider(this),
        )

        // Load failed attempts counter
        val sharedPreferences = getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        failedAttempts = sharedPreferences.getInt(PREF_FAILED_ATTEMPTS, 0)

        // Get custom title/subtitle/buttonText from intent
        val customTitle = intent.getStringExtra(EXTRA_CUSTOM_TITLE)
        val customSubtitle = intent.getStringExtra(EXTRA_CUSTOM_SUBTITLE)
        val customButtonText = intent.getStringExtra(EXTRA_CUSTOM_BUTTON_TEXT)

        // Initialize views
        initializeViews(customTitle, customSubtitle, customButtonText)
    }

    private fun initializeViews(customTitle: String?, customSubtitle: String?, customButtonText: String?) {
        titleTextView = findViewById(R.id.titleTextView)
        subtitleTextView = findViewById(R.id.subtitleTextView)
        passwordEditText = findViewById(R.id.passwordEditText)
        errorTextView = findViewById(R.id.errorTextView)
        errorContainer = findViewById(R.id.errorContainer)
        unlockButton = findViewById(R.id.unlockButton)
        backButton = findViewById(R.id.backButton)
        loadingOverlay = findViewById(R.id.loadingOverlay)
        progressBar = findViewById(R.id.progressBar)

        // Set custom title/subtitle/buttonText if provided
        if (!customTitle.isNullOrEmpty()) {
            titleTextView.text = customTitle
        } else {
            titleTextView.text = getString(R.string.password_unlock_title)
        }

        if (!customSubtitle.isNullOrEmpty()) {
            subtitleTextView.text = customSubtitle
        } else {
            subtitleTextView.text = getString(R.string.password_unlock_subtitle)
        }

        if (!customButtonText.isNullOrEmpty()) {
            unlockButton.text = customButtonText
        } else {
            unlockButton.text = getString(R.string.password_unlock_button)
        }

        // Setup button states
        unlockButton.isEnabled = false

        // Animate views in on appear
        animateViewsIn()

        // Handle password input
        passwordEditText.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {
                // Not used
            }
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                // Not used
            }
            override fun afterTextChanged(s: Editable?) {
                // Hide error when user starts typing a new password
                if (!isShowingError && !s.isNullOrEmpty()) {
                    hideError()
                }
                unlockButton.isEnabled = !s.isNullOrEmpty() && !isProcessing

                // Animate button scale based on enabled state
                val scale = if (!s.isNullOrEmpty() && !isProcessing) 1.0f else 0.98f
                unlockButton.animate()
                    .scaleX(scale)
                    .scaleY(scale)
                    .setDuration(200)
                    .setInterpolator(AccelerateDecelerateInterpolator())
                    .start()
            }
        })

        passwordEditText.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_DONE && unlockButton.isEnabled) {
                handleUnlock()
                true
            } else {
                false
            }
        }

        // Setup button click listeners
        unlockButton.setOnClickListener {
            handleUnlock()
        }

        backButton.setOnClickListener {
            setResult(RESULT_CANCELLED)
            finish()
        }

        // Focus password field and show keyboard after a short delay
        passwordEditText.postDelayed({
            passwordEditText.requestFocus()
            val imm = getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager
            imm.showSoftInput(passwordEditText, InputMethodManager.SHOW_IMPLICIT)
        }, 300)
    }

    private fun animateViewsIn() {
        // Fade in and translate logo
        titleTextView.alpha = 0f
        titleTextView.translationY = -20f
        titleTextView.animate()
            .alpha(1f)
            .translationY(0f)
            .setDuration(400)
            .setStartDelay(100)
            .setInterpolator(AccelerateDecelerateInterpolator())
            .start()

        // Fade in subtitle
        subtitleTextView.alpha = 0f
        subtitleTextView.animate()
            .alpha(1f)
            .setDuration(400)
            .setStartDelay(200)
            .start()

        // Fade in and scale password field
        passwordEditText.alpha = 0f
        passwordEditText.scaleX = 0.95f
        passwordEditText.scaleY = 0.95f
        passwordEditText.animate()
            .alpha(1f)
            .scaleX(1f)
            .scaleY(1f)
            .setDuration(400)
            .setStartDelay(300)
            .setInterpolator(AccelerateDecelerateInterpolator())
            .start()

        // Fade in button
        unlockButton.alpha = 0f
        unlockButton.animate()
            .alpha(1f)
            .setDuration(400)
            .setStartDelay(400)
            .start()
    }

    private fun handleUnlock() {
        val password = passwordEditText.text.toString()
        if (password.isEmpty()) {
            return
        }

        isProcessing = true
        unlockButton.isEnabled = false
        passwordEditText.isEnabled = false
        loadingOverlay.visibility = View.VISIBLE
        hideError()

        CoroutineScope(Dispatchers.Main).launch {
            try {
                val unlockKey = withContext(Dispatchers.IO) {
                    vaultStore.verifyPassword(password)
                }

                if (unlockKey != null) {
                    // Success - reset failed attempts counter and return unlock key
                    resetFailedAttempts()
                    val resultIntent = Intent().apply {
                        putExtra(EXTRA_UNLOCK_KEY, unlockKey)
                    }
                    setResult(RESULT_SUCCESS, resultIntent)
                    finish()
                } else {
                    // Incorrect password - increment failed attempts
                    handleFailedAttempt()
                }
            } catch (e: Exception) {
                // Error during verification
                android.util.Log.e("PasswordUnlockActivity", "Password verification failed", e)
                showError(getString(R.string.password_unlock_error))
            } finally {
                isProcessing = false
                passwordEditText.isEnabled = true
                loadingOverlay.visibility = View.GONE
                // Update button state based on password field content
                unlockButton.isEnabled = passwordEditText.text?.isNotEmpty() == true
            }
        }
    }

    private fun showError(message: String) {
        errorContainer.animate().cancel()
        isShowingError = true

        errorTextView.text = message

        // Animate error in with slide from top
        errorContainer.visibility = View.VISIBLE
        errorContainer.alpha = 0f
        errorContainer.translationY = -20f
        errorContainer.animate()
            .alpha(1f)
            .translationY(0f)
            .setDuration(300)
            .setInterpolator(AccelerateDecelerateInterpolator())
            .setListener(null) // Clear any previous listeners
            .start()

        // Shake password field to indicate error
        val shake = ObjectAnimator.ofFloat(passwordEditText, "translationX", 0f, 25f, -25f, 25f, -25f, 15f, -15f, 6f, -6f, 0f)
        shake.duration = 600
        shake.start()

        passwordEditText.text?.clear()
        passwordEditText.postDelayed({
            isShowingError = false
        }, 100)

        passwordEditText.requestFocus()
    }

    private fun hideError() {
        if (errorContainer.visibility == View.VISIBLE && !isShowingError) {
            errorContainer.animate()
                .alpha(0f)
                .translationY(-20f)
                .setDuration(200)
                .setInterpolator(AccelerateDecelerateInterpolator())
                .setListener(object : AnimatorListenerAdapter() {
                    override fun onAnimationEnd(animation: Animator) {
                        errorContainer.visibility = View.GONE
                    }
                })
                .start()
        }
    }

    private fun handleFailedAttempt() {
        failedAttempts++
        saveFailedAttempts()

        val remainingAttempts = MAX_FAILED_ATTEMPTS - failedAttempts

        if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
            // Max attempts reached - logout user
            logoutUser()
        } else if (failedAttempts >= WARNING_THRESHOLD) {
            // Show warning about remaining attempts
            val warningMessage = getString(R.string.password_unlock_attempts_warning, remainingAttempts)
            showError(warningMessage)
        } else {
            // Show standard incorrect password error
            showError(getString(R.string.password_unlock_incorrect))
        }
    }

    private fun saveFailedAttempts() {
        val sharedPreferences = getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            putInt(PREF_FAILED_ATTEMPTS, failedAttempts)
        }
    }

    private fun resetFailedAttempts() {
        failedAttempts = 0
        val sharedPreferences = getSharedPreferences("aliasvault", Context.MODE_PRIVATE)
        sharedPreferences.edit {
            remove(PREF_FAILED_ATTEMPTS)
        }
    }

    private fun logoutUser() {
        CoroutineScope(Dispatchers.Main).launch {
            try {
                // Clear vault and all session data
                withContext(Dispatchers.IO) {
                    vaultStore.clearVault()
                }
                launch(Dispatchers.IO) { CredentialExchangeRegistry(applicationContext).clear() }

                // Show logout message and close activity
                showError(getString(R.string.password_unlock_max_attempts_reached))

                // Delay to let user read the message, then return max attempts result
                passwordEditText.postDelayed({
                    setResult(RESULT_MAX_ATTEMPTS_REACHED)
                    finish()
                }, 2000)
            } catch (e: Exception) {
                android.util.Log.e("PasswordUnlockActivity", "Error during logout", e)
                setResult(RESULT_MAX_ATTEMPTS_REACHED)
                finish()
            }
        }
    }

    private fun applyWindowInsets() {
        findViewById<View>(android.R.id.content).setOnApplyWindowInsetsListener { _, insets ->
            val systemBarsInsets = insets.systemWindowInsets
            val backButtonParent = backButton.parent as View
            val layoutParams = backButtonParent.layoutParams as androidx.constraintlayout.widget.ConstraintLayout.LayoutParams
            layoutParams.topMargin = systemBarsInsets.top + 8
            backButtonParent.layoutParams = layoutParams

            insets
        }
    }

    override fun onBackPressed() {
        if (!isProcessing) {
            setResult(RESULT_CANCELLED)
            super.onBackPressed()
        }
    }
}
