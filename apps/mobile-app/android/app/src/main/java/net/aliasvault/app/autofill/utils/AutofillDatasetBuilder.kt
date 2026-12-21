package net.aliasvault.app.autofill.utils

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.os.Build
import android.service.autofill.Dataset
import android.service.autofill.FillResponse
import android.service.autofill.Presentations
import android.util.Log
import android.view.autofill.AutofillId
import android.view.autofill.AutofillManager
import android.view.autofill.AutofillValue
import android.widget.RemoteViews
import android.widget.inline.InlinePresentationSpec
import net.aliasvault.app.R
import net.aliasvault.app.autofill.AutofillConfirmFillActivity
import net.aliasvault.app.autofill.AutofillFillActivity
import net.aliasvault.app.autofill.AutofillUnlockActivity
import net.aliasvault.app.autofill.models.FieldType
import net.aliasvault.app.autofill.models.UnverifiedPage
import net.aliasvault.app.utils.ItemTypeIcon
import net.aliasvault.app.utils.TotpClipboard
import net.aliasvault.app.vaultstore.VaultStore
import net.aliasvault.app.vaultstore.models.Item
import net.aliasvault.app.vaultstore.models.ItemType
import uniffi.aliasvault_core.ItemUsageAction
import java.net.URLEncoder

/**
 * Shared builders for rendering autofill picker rows.
 */
object AutofillDatasetBuilder {
    private const val TAG = "AliasVaultAutofill"

    /**
     * The logins to offer for a fill request.
     * @property direct Logins matching the app or site, filled at once.
     * @property confirm Logins of the site of [page], filled only after the user confirms.
     * @property page The web page reported by an unverified app that [confirm] belongs to.
     */
    class LoginMatches(val direct: List<Item>, val confirm: List<Item>, val page: UnverifiedPage?) {
        /** Number of rows these logins produce. */
        val count: Int get() = direct.size + confirm.size
    }

    /**
     * The logins with a password that match [appInfo], plus for a [page] the logins of its site that [appInfo] did not match.
     */
    fun findLogins(items: List<Item>, appInfo: String?, page: UnverifiedPage?): LoginMatches {
        val direct = loginsMatching(items, appInfo)
        val directKeys = direct.map { it.manifestId to it.id }.toSet()
        val confirm = page?.let { loginsMatching(items, it.site).filter { item -> (item.manifestId to item.id) !in directKeys } }.orEmpty()
        Log.d(TAG, "Logins: direct=${direct.size}, confirm first=${confirm.size}")
        return LoginMatches(direct, confirm, page)
    }

    /**
     * One row per login in [logins]; the rows of [LoginMatches.confirm] open [AutofillConfirmFillActivity] first.
     */
    fun createLoginDatasets(
        context: Context,
        fields: List<Pair<AutofillId, FieldType>>,
        logins: LoginMatches,
        nextInlineSpec: () -> InlinePresentationSpec? = { null },
    ): List<Dataset> {
        val direct = logins.direct.map { createItemDataset(context, fields, it, nextInlineSpec()) }
        val confirm = logins.confirm.map { createItemDataset(context, fields, it, nextInlineSpec(), logins.page) }
        return direct + confirm
    }

    /**
     * A [FillResponse] with a row per login in [logins], or a "No match found" row for [appInfo] when there are none.
     */
    fun createLoginsResponse(context: Context, fields: List<Pair<AutofillId, FieldType>>, logins: LoginMatches, appInfo: String?): FillResponse {
        val responseBuilder = FillResponse.Builder()
        if (logins.count == 0) {
            responseBuilder.addDataset(createNoMatchesDataset(context, fields, logins.page?.openAppTarget(appInfo) ?: appInfo))
        } else {
            createLoginDatasets(context, fields, logins).forEach(responseBuilder::addDataset)
        }
        return responseBuilder.build()
    }

    /**
     * The authentication result for the picked row of [item]: records the use and copies its TOTP code when [copyTotp] is set.
     */
    fun createPickedItemResult(context: Context, store: VaultStore, item: Item, fields: List<Pair<AutofillId, FieldType>>, copyTotp: Boolean): Intent {
        val itemId = item.id.toString().lowercase()
        try {
            store.recordItemUsage(itemId, item.manifestId, ItemUsageAction.AUTOFILL)
        } catch (e: Exception) {
            Log.w(TAG, "Failed to record item usage", e)
        }
        if (copyTotp) {
            TotpClipboard.copyCodeForItem(context, store, itemId, item.manifestId)
        }

        // The returned dataset only fills, so its presentation is never displayed, but the builder requires one.
        val builder = Dataset.Builder(RemoteViews(context.packageName, R.layout.autofill_dataset_item_icon))
        if (!AutofillFieldMapper.applyItem(builder, item, fields)) {
            // The builder throws without a field, so an item with nothing for these fields fills nothing instead of crashing.
            fields.firstOrNull()?.let { builder.setValue(it.first, null) }
        }
        val result = Intent().putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT, builder.build())
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // Keep the original row in the cached response; otherwise it is replaced by this dataset and shows blank once the field is cleared.
            result.putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT_EPHEMERAL_DATASET, true)
        }
        return result
    }

    private fun loginsMatching(items: List<Item>, query: String?): List<Item> {
        // An item hidden from autofill is never suggested.
        val logins = items.filter { it.itemType in ItemType.loginAutofill && !it.isHiddenFromAutofill }
        return query?.let { RustItemMatcher.filterItemsByAppInfo(logins, it) }.orEmpty().filter { !it.password.isNullOrEmpty() }
    }

    /**
     * Build a Dataset for a single vault item shown in the autofill picker.
     *
     * The Dataset wires `setAuthentication` to [AutofillFillActivity], which is
     * responsible for performing the actual fill (and optionally copying the
     * TOTP code to the clipboard) once the user selects the row. With
     * [confirmFor] set it opens [AutofillConfirmFillActivity] instead.
     */
    private fun createItemDataset(
        context: Context,
        fields: List<Pair<AutofillId, FieldType>>,
        item: Item,
        inlineSpec: InlinePresentationSpec?,
        confirmFor: UnverifiedPage? = null,
    ): Dataset {
        val presentation = RemoteViews(context.packageName, R.layout.autofill_dataset_item_icon)
        val builder = Dataset.Builder(presentation)

        if (!AutofillFieldMapper.applyItem(builder, item, fields) && fields.isNotEmpty()) {
            Log.w(TAG, "Item ${item.name} has no autofillable data - this should have been filtered")
            builder.setValue(fields.first().first, AutofillValue.forText(""))
        }

        // The row names the username before the email, like iOS and the browser extension, whichever of the two fills the field.
        val identifier = item.username.takeUnless { it.isNullOrEmpty() } ?: item.email.takeUnless { it.isNullOrEmpty() }
        val displayValue = if (identifier != null) "${item.name} ($identifier)" else item.name
        presentation.setTextViewText(R.id.text, displayValue)

        val bitmap = buildLogoBitmap(context, item, presentation)

        if (inlineSpec != null) {
            val itemDeepLink = "aliasvault://items/${item.manifestId}/${item.id.toString().lowercase()}"
            val attribIntent = InlinePresentationHelper.attributionPendingIntent(
                context = context,
                deepLinkUri = itemDeepLink,
                requestCode = item.id.hashCode(),
            )
            val inline = InlinePresentationHelper.buildCredentialPresentation(
                context = context,
                spec = inlineSpec,
                content = InlinePresentationHelper.CredentialContent(
                    title = item.name.orEmpty(),
                    subtitle = identifier,
                    icon = bitmap,
                ),
                attributionIntent = attribIntent,
            )
            if (inline != null) {
                builder.setInlinePresentation(inline)
            }
        }

        val target = if (confirmFor == null) AutofillFillActivity::class.java else AutofillConfirmFillActivity::class.java
        val authIntent = Intent(context, target).apply {
            putExtra(AutofillFillActivity.EXTRA_ITEM_ID, item.id.toString().lowercase())
            putExtra(AutofillFillActivity.EXTRA_MANIFEST_ID, item.manifestId)
            AutofillFieldExtras.put(this, fields, AutofillFillActivity.EXTRA_AUTOFILL_IDS, AutofillFillActivity.EXTRA_FIELD_TYPES)
            putExtra(AutofillFillActivity.EXTRA_COPY_TOTP, item.hasTotp && TotpClipboard.isCopyOnFillEnabled(context))
            confirmFor?.putInto(this)
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            item.id.hashCode(),
            authIntent,
            PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_CANCEL_CURRENT,
        )
        builder.setAuthentication(pendingIntent.intentSender)

        return builder.build()
    }

    /**
     * Resolve the row icon and apply it to [presentation], returning the bitmap
     * so it can be reused for the inline presentation.
     */
    private fun buildLogoBitmap(context: Context, item: Item, presentation: RemoteViews): Bitmap? {
        return try {
            val logoBytes = item.logo
            val bitmap = if (logoBytes != null) {
                ImageUtils.bytesToBitmap(logoBytes)
            } else {
                ItemTypeIcon.getIcon(
                    context = context,
                    itemType = item.itemType,
                    size = 96,
                )
            }
            if (bitmap != null) {
                presentation.setImageViewBitmap(R.id.icon, bitmap)
            }
            bitmap
        } catch (e: Exception) {
            Log.w(TAG, "Failed to render logo for '${item.name}' - showing credential without it", e)
            null
        }
    }

    /**
     * Build a "No matches found" Dataset that deep-links into AliasVault's
     * action picker so the user can link the current site/app to an existing
     * credential or create a new one.
     */
    fun createNoMatchesDataset(
        context: Context,
        fields: List<Pair<AutofillId, FieldType>>,
        appInfo: String?,
        inlineSpec: InlinePresentationSpec? = null,
    ): Dataset {
        val label = context.getString(R.string.autofill_no_match_found)
        val presentation = RemoteViews(context.packageName, R.layout.autofill_dataset_item_logo)
        presentation.setTextViewText(R.id.text, label)

        val dataSetBuilder = Dataset.Builder(presentation)

        if (inlineSpec != null) {
            val inline = InlinePresentationHelper.buildActionPresentation(context, inlineSpec, label)
            if (inline != null) {
                dataSetBuilder.setInlinePresentation(inline)
            }
        }

        val encodedUrl = appInfo?.let { URLEncoder.encode(it, "UTF-8") } ?: ""
        val deepLinkUrl = "aliasvault://items/autofill-open-app?itemUrl=$encodedUrl"

        val intent = Intent(Intent.ACTION_VIEW).apply {
            data = android.net.Uri.parse(deepLinkUrl)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        dataSetBuilder.setAuthentication(pendingIntent.intentSender)

        // Android requires at least one value to be set on a Dataset.
        for (field in fields) {
            dataSetBuilder.setValue(field.first, AutofillValue.forText(""))
        }

        return dataSetBuilder.build()
    }

    /**
     * Build a [FillResponse] whose only entry is a "Vault locked" row that opens [AutofillUnlockActivity] for [appInfo] and [page].
     */
    fun createVaultLockedResponse(
        context: Context,
        fields: List<Pair<AutofillId, FieldType>>,
        appInfo: String?,
        page: UnverifiedPage? = null,
        inlineSpec: InlinePresentationSpec? = null,
    ): FillResponse {
        val autofillIds = fields.map { it.first }.toTypedArray()
        val unlockIntent = Intent(context, AutofillUnlockActivity::class.java).apply {
            AutofillFieldExtras.put(this, fields, AutofillUnlockActivity.EXTRA_AUTOFILL_IDS, AutofillUnlockActivity.EXTRA_FIELD_TYPES)
            putExtra(AutofillUnlockActivity.EXTRA_APP_INFO, appInfo)
            page?.putInto(this)
        }
        val pendingIntent = PendingIntent.getActivity(context, 0, unlockIntent, PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_CANCEL_CURRENT)

        val lockedLabel = context.getString(R.string.autofill_vault_locked)
        val presentation = RemoteViews(context.packageName, R.layout.autofill_dataset_item_logo)
        presentation.setTextViewText(R.id.text, lockedLabel)

        val responseBuilder = FillResponse.Builder()
        if (inlineSpec != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val inline = InlinePresentationHelper.buildActionPresentation(context, inlineSpec, lockedLabel)
            if (inline != null) {
                val presentations = Presentations.Builder().setMenuPresentation(presentation).setInlinePresentation(inline).build()
                return responseBuilder.setAuthentication(autofillIds, pendingIntent.intentSender, presentations).build()
            }
        }
        return responseBuilder.setAuthentication(autofillIds, pendingIntent.intentSender, presentation).build()
    }
}
