package dev.bandpass

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertTrue
import org.junit.Test

/** The extension's captures load as test resources, so both adapters test against the same answers. */
class FixturesTest {
    @Test fun sharedFixturesResolve() {
        val text = javaClass.classLoader!!.getResource("feed-updates.json")!!.readText()
        assertTrue("stories" in Json.parseToJsonElement(text).jsonObject)
    }
}
