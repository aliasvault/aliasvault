package net.aliasvault.app.utils

import android.content.Context
import android.content.res.Resources
import android.graphics.Bitmap
import android.graphics.Canvas
import android.util.Log
import com.caverock.androidsvg.SVG
import net.aliasvault.app.vaultstore.models.ItemType
import net.aliasvault.app.vaultstore.models.ItemTypeIcons

/**
 * Item type icon helper - provides bitmap-based icons for different item types.
 * Uses SVG definitions from the auto-generated ItemTypeIcons.
 */
object ItemTypeIcon {
    private const val TAG = "ItemTypeIcon"
    private const val DEFAULT_SIZE_DP = 24
    private const val RENDER_SCALE_FACTOR = 4

    /**
     * The type icon of a Login or Alias item that has no logo, for the autofill rows.
     *
     * @param context Android context.
     * @param itemType The item type.
     * @param size Icon size in pixels (default uses density-aware sizing).
     * @return Bitmap icon.
     */
    @Suppress("UNUSED_PARAMETER") // Context reserved for future use (loading drawable resources)
    fun getIcon(
        context: Context,
        itemType: String,
        size: Int? = null,
    ): Bitmap {
        val svgString = if (itemType == ItemType.ALIAS) ItemTypeIcons.ALIAS else ItemTypeIcons.PLACEHOLDER
        return svgToBitmap(svgString, size) ?: createFallbackBitmap(size)
    }

    /**
     * Convert SVG string to a bitmap.
     *
     * @param svgString The SVG string to render.
     * @param size Optional target size in pixels.
     * @return The rendered bitmap, or null on error.
     */
    private fun svgToBitmap(svgString: String, size: Int?): Bitmap? {
        return try {
            val svg = SVG.getFromString(svgString)

            // Use provided size or calculate from density
            val targetSizePx = size ?: run {
                val density = Resources.getSystem().displayMetrics.density
                (DEFAULT_SIZE_DP * density).toInt()
            }
            val renderSize = targetSizePx * RENDER_SCALE_FACTOR

            svg.setDocumentWidth(renderSize.toFloat())
            svg.setDocumentHeight(renderSize.toFloat())

            // Create bitmap & canvas at larger size
            val largeBitmap = Bitmap.createBitmap(renderSize, renderSize, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(largeBitmap)
            svg.renderToCanvas(canvas)

            // Scale down to target size with better quality
            Bitmap.createScaledBitmap(largeBitmap, targetSizePx, targetSizePx, true)
        } catch (e: Exception) {
            Log.e(TAG, "Error rendering SVG to bitmap", e)
            null
        }
    }

    /**
     * Create a simple fallback bitmap when SVG rendering fails.
     *
     * @param size Optional target size in pixels.
     * @return A simple colored bitmap.
     */
    private fun createFallbackBitmap(size: Int?): Bitmap {
        val targetSizePx = size ?: run {
            val density = Resources.getSystem().displayMetrics.density
            (DEFAULT_SIZE_DP * density).toInt()
        }
        return Bitmap.createBitmap(targetSizePx, targetSizePx, Bitmap.Config.ARGB_8888)
    }
}
