// LaunchLink.kt — the link k7's view opens on: signed with a secret drawn per launch and handed to the front, so the
// session cookie goes to this app's view and to no other app of the phone (apps/k7-daw-backend/docs/sessions.md).
// What a reader gets wrong: the e2e build sets no secret, since its suite takes the cookie from `/auth/me`.

package se.frediver.k7

import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

object LaunchLink {
    private fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }

    /** This launch's secret, empty in a build that signs nothing. */
    val secret: String by lazy {
        if (BuildConfig.LAUNCH_LINK) hex(ByteArray(32).also { SecureRandom().nextBytes(it) }) else ""
    }

    /** HMAC-SHA256 of `k7-launch:<ms>:<nonce>` under the secret, as the front checks it (`k7_front::launch`). */
    fun signature(key: String, ms: Long, nonce: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(key.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        return hex(mac.doFinal("k7-launch:$ms:$nonce".toByteArray(Charsets.UTF_8)))
    }

    /** k7's first page behind a link of one use; the bare page where nothing is signed. */
    fun home(): String {
        if (secret.isEmpty()) return BackendHost.HOME
        val nonce = hex(ByteArray(16).also { SecureRandom().nextBytes(it) })
        val ms = System.currentTimeMillis()
        return "${BackendHost.ORIGIN}/auth/launch?t=$ms&n=$nonce&m=${signature(secret, ms, nonce)}&next=%2F"
    }
}
