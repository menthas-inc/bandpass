package dev.bandpass.work

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.work.NetworkType
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.testing.WorkManagerTestInitHelper
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** AC-8: the refresh is a periodic job that needs a network (without it the web view loads chrome-error), and off stops it. */
@RunWith(RobolectricTestRunner::class)
class FeedScheduleTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    @Before fun init() = WorkManagerTestInitHelper.initializeTestWorkManager(context)
    private fun infos() = WorkManager.getInstance(context).getWorkInfosForUniqueWork(FeedSchedule.NAME).get()

    @Test fun onEnqueuesAPeriodicJobWithANetworkConstraint() {
        FeedSchedule.apply(context, on = true)
        val info = infos().single()
        assertEquals(WorkInfo.State.ENQUEUED, info.state)
        assertEquals(NetworkType.CONNECTED, info.constraints.requiredNetworkType)
        assertTrue(info.periodicityInfo!!.repeatIntervalMillis == 15 * 60_000L)
    }

    @Test fun offCancelsIt() {
        FeedSchedule.apply(context, on = true)
        FeedSchedule.apply(context, on = false)
        assertTrue(infos().all { it.state == WorkInfo.State.CANCELLED })
    }
}
