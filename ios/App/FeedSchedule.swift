import BackgroundTasks
import BPData
import BPModel
import Foundation

/// The background refresh (AC-8): asked for every fifteen minutes, as Android is; iOS decides when, and how often, from how the app is used.
enum FeedSchedule {
    static let id = "dev.bandpass.feed-refresh"

    @MainActor static func apply(_ on: Bool) {
        if !on { BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: id); return }
        let r = BGAppRefreshTaskRequest(identifier: id)
        r.earliestBeginDate = Date(timeIntervalSinceNow: every)
        try? BGTaskScheduler.shared.submit(r)
    }
    static let every: TimeInterval = 15 * 60

    /// One background run: the next is asked for first, then the feed, then the sync. Cancelled by iOS, what landed stays.
    @MainActor static func run() async {
        let g = Bandpass.shared
        guard await g.settings.prefsNow().background else { return }
        apply(true)
        _ = await g.refreshFeed(g.background)
        if !Task.isCancelled { await g.syncNow() }
    }
}
