package dev.bandpass.work

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dev.bandpass.Bandpass
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Summary
import dev.bandpass.data.FeedStore
import dev.bandpass.data.Mine
import dev.bandpass.data.RefreshResult
import dev.bandpass.session.Session
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/** AC-8: the feed refreshed on the phone's schedule, with a network (the spike: without one the web view loads nothing). */
object FeedSchedule {
    const val NAME = "feed-refresh"

    fun apply(context: Context, on: Boolean) {
        val wm = WorkManager.getInstance(context)
        if (!on) { wm.cancelUniqueWork(NAME); return }
        val request = PeriodicWorkRequestBuilder<FeedRefreshWorker>(15, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        wm.enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.KEEP, request)
    }
}

/** One refresh: who the person is, then the feed store's walk and enrichment. Shared by the job and the app's open. */
suspend fun refreshFeed(context: Context, call: Call): RefreshResult {
    val me = when (val m = Summary.fetch(call)) {
        is Got.Ok -> m.value.also { me ->
            Session.loggedIn(me.fanId)
            Bandpass.db(context).mine().replace(me.owned.map { Mine(it, true, me.bands[it] ?: 0) } + me.wished.map { Mine(it, false, me.bands[it] ?: 0) })
            Bandpass.settings(context).following(me.following)
        }
        is Got.Fail -> { if (m.failure == Failure.LoggedOut) Session.lapsed(); return RefreshResult(m.failure) }
    }
    val result = FeedStore(Bandpass.db(context)).refresh(call, me.fanId)
    if (result.failure == null || result.failure == Failure.Spent) Bandpass.settings(context).refreshed(System.currentTimeMillis())
    return result
}

class FeedRefreshWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val r = refreshFeed(applicationContext, Bandpass.background(applicationContext))
        // 006: the heard record, after the feed: at most once a minute, and a failure is a line on the admin screen.
        Bandpass.syncNow(applicationContext)
        // A refusal is the pacer's to wait out; only a lost network is worth WorkManager's retry.
        return if (r.failure == Failure.Network) Result.retry() else Result.success()
    }
}

/**
 * Every held story's details read in the background while Bandpass is open or playing, at the background pace and within
 * the pacer's caps, so no feed order or filter waits on Bandcamp (the person, 2026-11-03). Off with background refresh.
 */
object Backfill {
    private var job: kotlinx.coroutines.Job? = null

    @Synchronized fun start(context: Context) {
        if (job?.isActive == true) return
        val app = context.applicationContext
        job = Bandpass.scope.launch {
            if (!Bandpass.settings(app).prefs.first().background) return@launch
            val left = Bandpass.db(app).feed().unenriched(1).size
            val f = FeedStore(Bandpass.db(app)).backfill(Bandpass.background(app))
            android.util.Log.i("Bandpass", "backfill ended failure=$f missing-at-start=$left")
        }
    }
}
