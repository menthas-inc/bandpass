import Foundation
import BPModel

/// PLAY-30: Play all on an artist or label: the newest release now, then each next one's lead track as its details land, at the press pace.
public enum PlayAll {
    /// A label's discography runs to hundreds: at most twenty detail reads a press (host-page review).
    public static let limit = 20

    public enum Outcome: Sendable, Equatable {
        /// The queue started on this release; the rest were appended as far as they could be read.
        case started(key: String)
        /// Nothing could start: why, when a read said.
        case failed(Failure?)
        case cancelled
    }

    /// `read`: a release's details (a cached one costs nothing). `start`: the queue's first tracks, the release's key and its own lead (036: where a start plays on from). `append`: a later release's lead.
    public static func run(_ releases: [BandRelease], origin: String,
                           read: @Sendable (BandRelease) async -> Got<Release>,
                           start: @Sendable ([TrackRef], String, TrackRef?) async -> Void,
                           append: @Sendable (TrackRef) async -> Void) async -> Outcome {
        let shown = Array(releases.prefix(limit))
        var first: (Int, BandRelease, Release)?
        var why: Failure?
        for (i, r) in shown.enumerated() {
            if Task.isCancelled { return .cancelled }
            switch await read(r) {
            case .ok(let rel): if !Tracks.refsOf(rel, bandId: r.bandId).isEmpty { first = (i, r, rel) }
            // No connection or a pause stops the run: every next release would wait and fail the same way.
            case .fail(let f): why = f
            }
            if first != nil { break }
            if let w = why, w == .network || w == .rateLimited { break }
            if case .paused? = why { break }
        }
        guard let (at, r, rel) = first else { return .failed(why) }
        var head = Tracks.leadOf(rel, bandId: r.bandId); head?.origin = origin
        await start(Tracks.refsOf(rel, bandId: r.bandId).map { var t = $0; t.origin = origin; return t }, r.key, head)
        for next in shown.dropFirst(at + 1) {
            if Task.isCancelled { return .cancelled }
            guard case .ok(let rel) = await read(next), var lead = Tracks.leadOf(rel, bandId: next.bandId) else { continue }
            lead.origin = origin
            await append(lead)
        }
        return .started(key: r.key)
    }
}
