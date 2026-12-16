import Foundation

// Value types of K/feed/Picks.kt (spec 036, the track an album starts on). `Picks`, its rules, and `PickBook` are BPLogic's.

/// One choice of "Albums start on". `how`: the word a play it makes says; Fit and Taste take what the server picks. The raw value is what Settings keeps.
public enum Start: String, Sendable, Equatable, Hashable, CaseIterable {
    case first = "First", featured = "Featured", taste = "Taste", fit = "Fit"
    public var label: String { switch self { case .first: "First"; case .featured: "Featured"; case .taste: "Your taste"; case .fit: "Best fit" } }
    public var how: String { switch self { case .first: "first"; case .featured: "featured"; case .taste: "taste"; case .fit: "fit" } }
    /// The server's method for it, or nil when nothing is asked.
    public var by: String? { switch self { case .taste: "taste"; case .fit: "like"; default: nil } }
}

/// The lists that keep a choice each (AC-8). `default`: where it stands until touched; `offers`: what the group shows.
public enum PickList: String, Sendable, Equatable, Hashable, CaseIterable {
    case feed, forYou = "foryou", like, owned, wishlist, fan, artist
    public var code: String { rawValue }
    public var `default`: Start {
        switch self { case .forYou: .taste; case .like: .fit; default: .featured }
    }
    public var offers: [Start] { self == .like ? [.first, .featured, .taste, .fit] : [.first, .featured, .taste] }
}

/// Settings' "Radio albums start on" (decision 6): `by` is the server's method, nil for the featured track.
public enum RadioStart: String, Sendable, Equatable, Hashable, CaseIterable {
    case `default` = "Default", popular = "Popular", close = "Close"
    /// The third of the setting (the person may rename it).
    public static let closeLabel = "Closest to the radio"
    public var label: String { switch self { case .default: "Default"; case .popular: "Popular track"; case .close: Self.closeLabel } }
    public var by: String? { switch self { case .default: nil; case .popular: "popular"; case .close: "second" } }
    public var how: String { switch self { case .default: "featured"; case .popular: "bought"; case .close: "close" } }
}

/// What a list's picks are asked by. `radio`: a radio's atlas id, which starts at 0; -1 for none.
public struct PickAsk: Sendable, Equatable, Hashable {
    public var by: String
    public var seeds: [String]
    public var radio: Int64
    public init(_ by: String, seeds: [String] = [], radio: Int64 = -1) { self.by = by; self.seeds = seeds; self.radio = radio }
    public var id: String { "\(by)|\(seeds.sorted().joined(separator: ","))|\(radio)" }
}

/// Where a list's picks stand: the line to draw under the group (AC-11).
public struct PickNote: Sendable, Equatable, Hashable {
    public var line: String?
    public init(_ line: String? = nil) { self.line = line }
    public static let noneYet = "No picks yet. Albums start on their featured track."
}
