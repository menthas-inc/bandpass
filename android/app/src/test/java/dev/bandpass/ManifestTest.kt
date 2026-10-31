package dev.bandpass

import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** The merged manifest is the permission boundary (BP-5) and the backup boundary (AC-4). */
@RunWith(RobolectricTestRunner::class)
class ManifestTest {
    private val context = ApplicationProvider.getApplicationContext<android.content.Context>()
    private val info = context.packageManager.getPackageInfo(context.packageName,
        PackageManager.GET_PERMISSIONS or PackageManager.GET_ACTIVITIES or PackageManager.GET_SERVICES or PackageManager.GET_RECEIVERS)

    @Test fun backupIsOff() {
        assertEquals(0, info.applicationInfo!!.flags and ApplicationInfo.FLAG_ALLOW_BACKUP)
    }

    @Test fun onlyTheSpecsPermissions() {
        // impl-spec, Permissions. A library that merges a new one fails here until the spec names it.
        val allowed = setOf(
            "android.permission.INTERNET",
            "android.permission.POST_NOTIFICATIONS",
            "android.permission.FOREGROUND_SERVICE",
            "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK",
            "android.permission.ACCESS_NETWORK_STATE",
            "android.permission.WAKE_LOCK",
            "android.permission.RECEIVE_BOOT_COMPLETED",
            "${context.packageName}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION",
        )
        val extra = info.requestedPermissions.orEmpty().toSet() - allowed
        assertTrue("unlisted permissions: $extra", extra.isEmpty())
    }

    @Test fun onlyTheLauncherIsOpenToOtherApps() {
        val open = (info.activities.orEmpty().toList() + info.services.orEmpty() + info.receivers.orEmpty())
            .filter { it.exported && (it as? android.content.pm.ServiceInfo)?.permission == null && (it as? android.content.pm.ActivityInfo)?.permission == null }
            .map { it.name }
            // Debug-only helpers merged by debugImplementation (Compose tooling and its test manifest).
            .filterNot { BuildConfig.DEBUG && (it.startsWith("androidx.compose.ui.tooling.") || it == "androidx.activity.ComponentActivity") }
        assertEquals(listOf("dev.bandpass.MainActivity", "dev.bandpass.play.PlaybackService"), open)
    }
}
