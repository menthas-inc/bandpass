import BPModel
import Foundation

/// Milliseconds since 1970. Every store takes one, so a test sets the time and nothing waits on it.
public typealias Millis = @Sendable () -> Int64
public let systemMillis: Millis = { Int64(Date().timeIntervalSince1970 * 1000) }

/// What the stores need of Bandcamp's adapters (BPHost: Feed, Releases, Collectors, Collections, Following, Bands, Summary), which
/// BPData does not see. The app fills it in; each closure is the adapter's `fetch` plus its `parse`, so a changed answer is `.fail(.shape)`.
public struct Fetchers: Sendable {
    /// `Feed.older(call, fanId, olderThan)`: a page of stories older than the second, newest first.
    public var feedOlder: @Sendable (Call, Int64, Int64) async -> Got<FeedPage>
    /// `Releases.fetch` and `parse`: type, item id, band id.
    public var release: @Sendable (Call, String, Int64, Int64) async -> Got<Release>
    /// `Collectors.fetch`: type, item id.
    public var buyers: @Sendable (Call, String, Int64) async -> Got<Buyers>
    /// `Collections.fetch`: list kind, fan id, cursor, the read's start in ms.
    public var collection: @Sendable (Call, Collections.Kind, Int64, String?, Int64) async -> Got<CollectionPage>
    /// `Following.fetch`: fan id, cursor, now in ms.
    public var following: @Sendable (Call, Int64, String?, Int64) async -> Got<FollowingPage>
    /// `Bands.fetch`: band id.
    public var band: @Sendable (Call, Int64) async -> Got<Band>
    /// `Summary.fetch`: who the person is, what they own and wish for, whom they follow.
    public var summary: @Sendable (Call) async -> Got<Me>

    public init(feedOlder: @escaping @Sendable (Call, Int64, Int64) async -> Got<FeedPage> = { _, _, _ in .fail(.shape) },
                release: @escaping @Sendable (Call, String, Int64, Int64) async -> Got<Release> = { _, _, _, _ in .fail(.shape) },
                buyers: @escaping @Sendable (Call, String, Int64) async -> Got<Buyers> = { _, _, _ in .fail(.shape) },
                collection: @escaping @Sendable (Call, Collections.Kind, Int64, String?, Int64) async -> Got<CollectionPage> = { _, _, _, _, _ in .fail(.shape) },
                following: @escaping @Sendable (Call, Int64, String?, Int64) async -> Got<FollowingPage> = { _, _, _, _ in .fail(.shape) },
                band: @escaping @Sendable (Call, Int64) async -> Got<Band> = { _, _ in .fail(.shape) },
                summary: @escaping @Sendable (Call) async -> Got<Me> = { _ in .fail(.shape) }) {
        self.feedOlder = feedOlder; self.release = release; self.buyers = buyers; self.collection = collection; self.following = following; self.band = band; self.summary = summary
    }
}
