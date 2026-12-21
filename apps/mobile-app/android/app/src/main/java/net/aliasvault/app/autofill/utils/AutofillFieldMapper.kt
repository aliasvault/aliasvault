package net.aliasvault.app.autofill.utils

import android.service.autofill.Dataset
import android.view.autofill.AutofillId
import android.view.autofill.AutofillValue
import net.aliasvault.app.autofill.models.FieldType
import net.aliasvault.app.vaultstore.models.Item

/**
 * Maps a vault [Item] onto the detected autofill fields, setting values on a `Dataset.Builder`.
 */
object AutofillFieldMapper {
    /**
     * Set autofill values on [builder] for each of [fields] using the
     * corresponding data from [item]. Empty values are skipped.
     * @return True if at least one field received a value
     */
    fun applyItem(
        builder: Dataset.Builder,
        item: Item,
        fields: List<Pair<AutofillId, FieldType>>,
    ): Boolean {
        var hasValue = false
        for ((autofillId, fieldType) in fields) {
            val value = pickValue(item, fieldType) ?: continue
            builder.setValue(autofillId, AutofillValue.forText(value))
            hasValue = true
        }
        return hasValue
    }

    private fun pickValue(item: Item, fieldType: FieldType): String? = when (fieldType) {
        FieldType.PASSWORD -> item.password.takeUnless { it.isNullOrEmpty() }
        FieldType.EMAIL ->
            item.email.takeUnless { it.isNullOrEmpty() }
                ?: item.username.takeUnless { it.isNullOrEmpty() }
        FieldType.USERNAME ->
            item.username.takeUnless { it.isNullOrEmpty() }
                ?: item.email.takeUnless { it.isNullOrEmpty() }
        FieldType.UNKNOWN ->
            item.email.takeUnless { it.isNullOrEmpty() }
                ?: item.username.takeUnless { it.isNullOrEmpty() }
    }
}
