package se.frediver.k7

import org.junit.Assert.assertEquals
import org.junit.Test

class LaunchLinkTest {
    @Test
    fun theSignatureIsTheOneTheFrontChecks() {
        // The vector `k7_front::launch`'s own test holds.
        assertEquals(
            "1e75e283541e70a08329c76ae7965e8822066d7535a856438789780999190deb",
            LaunchLink.signature("key", 1, "0123456789abcdef"),
        )
    }
}
