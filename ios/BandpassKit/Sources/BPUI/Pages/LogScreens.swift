import BPLogic
import BPModel
import BPTheme
import SwiftUI

// History, Fans to follow and Recent lists: the three plain lists under Home.

/// Every heard album, newest first, in calendar weeks; each week says how many were heard, and lists the ones this phone can name (HIST).
public struct HistoryScreen: View {
    let weeks: [(start: Int64, rows: [HistoryRow])], thisWeek: Int64, now: Int64, onOpen: (HistoryRow) -> Void, empty: Bool

    public init(rows: [HistoryRow], now: Int64, onOpen: @escaping (HistoryRow) -> Void) {
        self.now = now; self.onOpen = onOpen; empty = rows.isEmpty; thisWeek = Weeks.startOf(now)
        var order: [Int64] = [], by: [Int64: [HistoryRow]] = [:]
        for r in rows { let w = Weeks.startOf(r.at); if by[w] == nil { order.append(w) }; by[w, default: []].append(r) }
        weeks = order.map { ($0, by[$0]!) }
    }

    public var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                PageTitle("History")
                if empty { PlaceholderText("Nothing heard yet. An album is here once one of its tracks plays past the heard mark.") }
                ForEach(weeks, id: \.start) { start, heard in
                    SmallHead(Weeks.name(start, thisWeek), right: "\(num(heard.count)) heard")
                    ForEach(heard.filter { $0.title != nil && $0.bandId != nil }, id: \.key) { r in
                        Button { onOpen(r) } label: {
                            HStack(spacing: 12) {
                                PageArt(TrackRef.artUrl(r.artId ?? 0, size: 16), radius: Tide.Radius.artSmall, size: 52)
                                VStack(alignment: .leading, spacing: 0) {
                                    Text(r.title ?? "").tide(.rowTitle).lineLimit(2)
                                    Text(r.artist ?? "").tide(.secondary).foregroundStyle(Tide.textMuted).lineLimit(2)
                                }
                                Spacer(minLength: 12)
                                Text(Weeks.day(r.at, now)).tide(.caption).foregroundStyle(Tide.textMuted)
                            }
                            .padding(.horizontal, pad).padding(.vertical, 6).frame(minHeight: Tide.Size.row).contentShape(Rectangle())
                        }
                        .buttonStyle(TidePress2())
                    }
                }
            }
        }
        .pageChrome("History").screenBackground()
    }
}

/// The night's fans to follow, one row a fan. A press opens their page; Remove takes them off for good (FANS).
public struct FansScreen: View {
    let fans: [FanPick], none: String?, onOpen: (FanPick) -> Void, onRemove: (FanPick) -> Void, onRetry: (() -> Void)?
    public init(fans: [FanPick], none: String?, onOpen: @escaping (FanPick) -> Void, onRemove: @escaping (FanPick) -> Void, onRetry: (() -> Void)? = nil) {
        self.fans = fans; self.none = none; self.onOpen = onOpen; self.onRemove = onRemove; self.onRetry = onRetry
    }
    public var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                PageTitle("Fans to follow")
                if fans.isEmpty { PlaceholderText(none ?? "No fans to follow yet. The list is made every night.", action: onRetry == nil ? nil : "Retry", onAction: { onRetry?() }) }
                // Five at a time; a removed fan lets the next one in.
                ForEach(fans.prefix(5), id: \.fanId) { f in
                    HStack(spacing: 0) {
                        Button { onOpen(f) } label: {
                            HStack(spacing: 12) {
                                PageArt(imageUrl(f.imageId, size: 9), radius: 26, size: 52)
                                VStack(alignment: .leading, spacing: 0) {
                                    Text(f.name).tide(.rowTitle).lineLimit(2)
                                    Text("@\(f.username)").tide(.secondary).foregroundStyle(Tide.textMuted).lineLimit(2)
                                    Text("Bought \(f.before) of yours first · \(f.perYear) a year").tide(.secondary).foregroundStyle(Tide.textMuted).lineLimit(2)
                                }
                                Spacer(minLength: 4)
                            }
                            .padding(.leading, pad).padding(.vertical, 8).frame(minHeight: Tide.Size.row).contentShape(Rectangle())
                        }
                        .buttonStyle(TidePress2())
                        IconButton(.close, label: "Remove \(f.name)") { onRemove(f) }.padding(.trailing, 8)
                    }
                }
            }
        }
        .pageChrome("Fans to follow").screenBackground()
    }
}

/// The last Like this requests: a name and a time; a press asks the server again (RECENT).
public struct RecentScreen: View {
    let links: [LikeLink], now: Int64, onOpen: (LikeLink) -> Void
    public init(links: [LikeLink], now: Int64, onOpen: @escaping (LikeLink) -> Void) { self.links = links; self.now = now; self.onOpen = onOpen }
    public var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                PageTitle("Recent lists")
                if links.isEmpty { PlaceholderText("No lists yet. Like this on a release makes one.") }
                ForEach(links, id: \.id) { l in
                    Button { onOpen(l) } label: {
                        VStack(alignment: .leading, spacing: 0) {
                            Text(l.title).tide(.rowTitle).lineLimit(2)
                            // The feed's own ages ("5 h ago"), less its "Updated".
                            Text([l.artist, FeedModel.age(l.at, now).replacingOccurrences(of: "Updated ", with: "")].filter { !$0.isEmpty }.joined(separator: " · "))
                                .tide(.secondary).foregroundStyle(Tide.textMuted).lineLimit(2)
                        }
                        .padding(.horizontal, pad).padding(.vertical, 8).frame(maxWidth: .infinity, minHeight: Tide.Size.row, alignment: .leading).contentShape(Rectangle())
                    }
                    .buttonStyle(TidePress2())
                }
            }
        }
        .pageChrome("Recent lists").screenBackground()
    }
}
