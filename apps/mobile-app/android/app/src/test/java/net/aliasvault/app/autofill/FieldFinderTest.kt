package net.aliasvault.app.autofill

import net.aliasvault.app.autofill.utils.FieldFinder
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FieldFinderTest {
    @Test
    fun `email headers, search boxes and messages are no login fields`() {
        assertTrue(FieldFinder.isExcludedText("to", null, null))
        assertTrue(FieldFinder.isExcludedText("et_toField", null, null))
        assertTrue(FieldFinder.isExcludedText("bcc_input", null, null))
        assertTrue(FieldFinder.isExcludedText(null, "Cc:", null))
        assertTrue(FieldFinder.isExcludedText(null, null, "From"))
        assertTrue(FieldFinder.isExcludedText("search_src_text", null, null))
        assertTrue(FieldFinder.isExcludedText(null, "Type a message", null))
    }

    @Test
    fun `a field whose id or hint only contains an email header label is a login field`() {
        assertFalse(FieldFinder.isExcludedText("account_email", null, null))
        assertFalse(FieldFinder.isExcludedText("customerId", null, null))
        assertFalse(FieldFinder.isExcludedText("et_photo_token", null, null))
        assertFalse(FieldFinder.isExcludedText(null, "Enter your email to continue", null))
        assertFalse(FieldFinder.isExcludedText("et_username", "Username or email", "Account"))
    }
}
