package dev.bandpass.sync

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** How the sync's token rests on the phone (spec 006 AC-9): sealed, so the preferences file never holds it as text. */
interface TokenBox {
    /** Null when it cannot be sealed; the token is then not kept at all. */
    fun seal(token: String): String?
    fun open(sealed: String): String?
}

/**
 * AES-GCM under a key that lives in the Android Keystore and never leaves it. The platform's own classes: no
 * `androidx.security` (deprecated, and a dependency for these lines). Not covered by the JVM tests, which have no
 * Keystore; the first paste on the phone is its check, and a failure there keeps no token and says so.
 */
object KeystoreBox : TokenBox {
    private const val ALIAS = "bandpass-sync"
    private const val STORE = "AndroidKeyStore"
    private const val IV_BYTES = 12

    @Synchronized private fun key(): SecretKey {
        val ks = KeyStore.getInstance(STORE).apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).apply {
            init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }

    override fun seal(token: String): String? = runCatching {
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
        Base64.encodeToString(c.iv + c.doFinal(token.toByteArray()), Base64.NO_WRAP)
    }.getOrNull()

    override fun open(sealed: String): String? = runCatching {
        val raw = Base64.decode(sealed, Base64.NO_WRAP)
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, raw, 0, IV_BYTES)) }
        String(c.doFinal(raw, IV_BYTES, raw.size - IV_BYTES))
    }.getOrNull()
}
