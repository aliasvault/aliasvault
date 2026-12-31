package net.aliasvault.app.nativevaultmanager

import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import uniffi.aliasvault_core.KeyChainException
import uniffi.aliasvault_core.KeyChainKeys
import uniffi.aliasvault_core.argon2DeriveKey
import uniffi.aliasvault_core.avexEncrypt
import uniffi.aliasvault_core.createAccountKeyHierarchyJson
import uniffi.aliasvault_core.decodeEmailSource
import uniffi.aliasvault_core.deriveSrpPasswordHash
import uniffi.aliasvault_core.extractDomain
import uniffi.aliasvault_core.extractEmailAttachment
import uniffi.aliasvault_core.extractRootDomain
import uniffi.aliasvault_core.filterCredentialsJson
import uniffi.aliasvault_core.generateIdentity
import uniffi.aliasvault_core.generateIdentityEmailPrefix
import uniffi.aliasvault_core.generateIdentityUsername
import uniffi.aliasvault_core.generatePassword
import uniffi.aliasvault_core.generatePasswordPreview
import uniffi.aliasvault_core.generateRandomEmailPrefix
import uniffi.aliasvault_core.generateTotpCode
import uniffi.aliasvault_core.getDicewareLanguages
import uniffi.aliasvault_core.getIdentityAgeRanges
import uniffi.aliasvault_core.getIdentityLanguages
import uniffi.aliasvault_core.isRelatedOriginAllowed
import uniffi.aliasvault_core.isRpIdAllowedForHost
import uniffi.aliasvault_core.mobileLoginPublicKeyHash
import uniffi.aliasvault_core.mobileLoginVerificationCode
import uniffi.aliasvault_core.normalizeSvgLogo
import uniffi.aliasvault_core.openKeyChainWithAccountKey
import uniffi.aliasvault_core.openKeyChainWithUnlockKey
import uniffi.aliasvault_core.parseEmailSource
import uniffi.aliasvault_core.passkeyPkcs8ToJwk
import uniffi.aliasvault_core.rebuildEmailSource
import uniffi.aliasvault_core.reencryptAccountKeyJson
import uniffi.aliasvault_core.rsaDecrypt
import uniffi.aliasvault_core.selectFaviconTarget
import uniffi.aliasvault_core.srpDerivePrivateKey
import uniffi.aliasvault_core.srpDeriveSession
import uniffi.aliasvault_core.srpDeriveVerifier
import uniffi.aliasvault_core.srpGenerateEphemeral
import uniffi.aliasvault_core.srpGenerateSalt
import uniffi.aliasvault_core.srpVerifySession
import uniffi.aliasvault_core.symmetricDecrypt
import uniffi.aliasvault_core.symmetricDecryptBytes
import uniffi.aliasvault_core.symmetricEncryptBytes
import uniffi.aliasvault_core.vaultCodecLogoContentHash
import uniffi.aliasvault_core.vaultCodecLogoIdFor

/**
 * Routes `rustCall` invocations from React Native onto the uniffi bindings: one case per exported core
 * function and no logic. Arguments arrive as a JSON array (bytes as base64); results leave as JSON text.
 * Functions that already return JSON text pass it through unchanged, everything else is JSON-encoded here.
 */
@Suppress("TooManyFunctions", "LongMethod", "CyclomaticComplexMethod")
object RustCoreDispatcher {
    /**
     * Dispatch one call.
     * @param name The uniffi function name in camelCase.
     * @param argsJson The positional arguments as a JSON array.
     * @return The result as JSON text.
     */
    fun call(name: String, argsJson: String): String {
        val args = Args(JSONArray(argsJson))

        return when (name) {
            "extractDomain" -> json(extractDomain(args.string(0)))
            "extractRootDomain" -> json(extractRootDomain(args.string(0)))
            "isRpIdAllowedForHost" -> isRpIdAllowedForHost(args.string(0), args.string(1)).toString()
            "isRelatedOriginAllowed" -> isRelatedOriginAllowed(args.string(0), args.strings(1)).toString()
            "selectFaviconTarget" -> {
                val target = selectFaviconTarget(args.strings(0)) ?: return "null"
                JSONObject().put("url", target.url).put("source", target.source).toString()
            }
            "filterCredentialsJson" -> filterCredentialsJson(args.string(0))
            "normalizeSvgLogo" -> normalizeSvgLogo(args.bytes(0), args.boolean(1))?.let { json(it) } ?: "null"
            "generateTotpCode" -> generateTotpCode(args.string(0), args.long(1), args.string(2), args.uint(3), args.uint(4))?.let { json(it) } ?: "null"

            "generatePassword" -> json(generatePassword(args.string(0)))
            "generatePasswordPreview" -> json(generatePasswordPreview(args.string(0), args.string(1)))
            "getDicewareLanguages" -> json(getDicewareLanguages())
            "generateIdentity" -> json(generateIdentity(args.string(0)))
            "generateIdentityUsername" -> json(generateIdentityUsername(args.string(0)))
            "generateIdentityEmailPrefix" -> json(generateIdentityEmailPrefix(args.string(0)))
            "generateRandomEmailPrefix" -> json(generateRandomEmailPrefix(args.uint(0)))
            "getIdentityLanguages" -> json(getIdentityLanguages())
            "getIdentityAgeRanges" -> json(getIdentityAgeRanges())

            "parseEmailSource" -> parseEmailSource(args.bytes(0))
            "decodeEmailSource" -> json(decodeEmailSource(args.bytes(0)))
            "extractEmailAttachment" -> json(extractEmailAttachment(args.bytes(0), args.uint(1), args.optionalBytes(2)))
            "rebuildEmailSource" -> json(rebuildEmailSource(args.bytes(0), args.bytesList(1)))
            "rsaDecrypt" -> json(rsaDecrypt(args.string(0), args.string(1)))
            "symmetricDecrypt" -> json(symmetricDecrypt(args.string(0), args.string(1)))
            "symmetricDecryptBytes" -> json(symmetricDecryptBytes(args.bytes(0), args.string(1)))
            "avexEncrypt" -> json(avexEncrypt(args.bytes(0), args.string(1), args.string(2), args.string(3)))
            "symmetricEncryptBytes" -> json(symmetricEncryptBytes(args.bytes(0), args.string(1)))
            "mobileLoginPublicKeyHash" -> json(mobileLoginPublicKeyHash(args.string(0)))
            "mobileLoginVerificationCode" -> json(mobileLoginVerificationCode(args.string(0)))

            "argon2DeriveKey" -> json(argon2DeriveKey(args.string(0), args.string(1), args.string(2)))
            "deriveSrpPasswordHash" -> json(deriveSrpPasswordHash(args.bytes(0), args.string(1)))
            "openKeyChainWithUnlockKey" -> keyChainResult { openKeyChainWithUnlockKey(args.bytes(0), args.string(1), args.string(2), args.optionalString(3)) }
            "openKeyChainWithAccountKey" -> keyChainResult { openKeyChainWithAccountKey(args.bytes(0), args.string(1), args.optionalString(2)) }
            "createAccountKeyHierarchyJson" -> createAccountKeyHierarchyJson(args.bytes(0))
            "reencryptAccountKeyJson" -> reencryptAccountKeyJson(args.string(0), args.bytes(1), args.bytes(2))

            "srpGenerateSalt" -> json(srpGenerateSalt())
            "srpDerivePrivateKey" -> json(srpDerivePrivateKey(args.string(0), args.string(1), args.string(2)))
            "srpDeriveVerifier" -> json(srpDeriveVerifier(args.string(0)))
            "srpGenerateEphemeral" -> {
                val ephemeral = srpGenerateEphemeral()
                JSONObject().put("public", ephemeral.public).put("secret", ephemeral.secret).toString()
            }
            "srpDeriveSession" -> {
                val session = srpDeriveSession(args.string(0), args.string(1), args.string(2), args.string(3), args.string(4))
                JSONObject().put("proof", session.proof).put("key", session.key).toString()
            }
            "srpVerifySession" -> srpVerifySession(args.string(0), args.string(1), args.string(2), args.string(3)).toString()

            "vaultCodecLogoIdFor" -> json(vaultCodecLogoIdFor(args.string(0), args.string(1), args.string(2)))
            "vaultCodecLogoContentHash" -> json(vaultCodecLogoContentHash(args.bytes(0)))

            "passkeyPkcs8ToJwk" -> passkeyPkcs8ToJwk(args.bytes(0))

            else -> throw IllegalArgumentException("Unknown Rust core function '$name'")
        }
    }

    /**
     * The positional arguments of one call.
     */
    private class Args(private val values: JSONArray) {
        fun string(index: Int): String = values.getString(index)

        fun optionalString(index: Int): String? = if (index < values.length() && !values.isNull(index)) values.getString(index) else null

        fun uint(index: Int): UInt = values.getInt(index).toUInt()

        fun long(index: Int): Long = values.getLong(index)

        fun boolean(index: Int): Boolean = values.getBoolean(index)

        fun strings(index: Int): List<String> {
            val array = values.getJSONArray(index)
            return (0 until array.length()).map { array.getString(it) }
        }

        fun bytes(index: Int): ByteArray = Base64.decode(string(index), Base64.NO_WRAP)

        fun optionalBytes(index: Int): ByteArray? = optionalString(index)?.let { Base64.decode(it, Base64.NO_WRAP) }

        fun bytesList(index: Int): List<ByteArray> = strings(index).map { Base64.decode(it, Base64.NO_WRAP) }
    }

    /** JSON-encode a plain string. */
    private fun json(value: String): String = JSONObject.quote(value)

    /** JSON-encode a list of strings. */
    private fun json(values: List<String>): String = JSONArray(values).toString()

    /** Open a key chain through [open] and report the outcome as the `KeyChainOpenResult` JSON the client core expects. */
    @Suppress("SwallowedException") // A failure is reported as its status, not thrown.
    private fun keyChainResult(open: () -> KeyChainKeys): String {
        val result = JSONObject()
        try {
            val keys = open()
            result.put("status", "opened")
                .put("vaultEncryptionKey", Base64.encodeToString(keys.vaultEncryptionKey, Base64.NO_WRAP))
                .put("accountKey", Base64.encodeToString(keys.accountKey, Base64.NO_WRAP))
                .put("accountPrivateKey", keys.accountPrivateKey ?: JSONObject.NULL)
        } catch (e: KeyChainException.UnlockKeyRejected) {
            result.put("status", "unlockKeyRejected")
        } catch (e: KeyChainException.AccountKeyRejected) {
            result.put("status", "accountKeyRejected")
        } catch (e: KeyChainException.KeyChainUnreadable) {
            result.put("status", "keyChainUnreadable").put("message", e.message ?: "")
        }
        return result.toString()
    }

    /** JSON-encode raw bytes as a base64 string. */
    private fun json(bytes: ByteArray): String = json(Base64.encodeToString(bytes, Base64.NO_WRAP))
}
