import Foundation
import BPModel

/// The desktop's rules (src/worker/player.ts, decisions.md): heard at three seconds, Bandcamp's free-play limit.
public enum PlayRules {
    /// Three seconds sounded, as counted while playing (not the position: a seek is not a listen), so a logged play has at least three.
    public static let heardMs: Int64 = 3_000
    public static func heard(_ soundedMs: Int64) -> Bool { soundedMs >= heardMs }
    /// The track and its release are heard together (feature spec item 17).
    public static func heardKeys(_ ref: TrackRef) -> Set<String> { ["t\(ref.trackId)", ref.releaseKey] }
    /// 006 AC-30: a play is logged once it crossed the heard mark, when it is over: `ended` by itself, or passed over. As the extension's log (src/worker/recommend.ts).
    public static func listen(_ ref: TrackRef, heard: Bool, seconds: Int, ended: Bool, at: Int64, duration: Int? = nil) -> Listen? {
        guard heard else { return nil }
        let album: String? = ref.type == "a" ? "a\(ref.tralbumId)" : ref.albumId > 0 ? "a\(ref.albumId)" : nil
        return Listen(key: "t\(ref.trackId)", at: at, seconds: min(max(seconds, 0), 86_400), outcome: ended ? "ended" : "skipped", origin: ref.origin.isEmpty ? nil : ref.origin,
                      album: album, duration: duration.flatMap { (0...86_400).contains($0) ? $0 : nil }, how: ref.how.isEmpty ? nil : ref.how)
    }
    /// No limit when Bandcamp gives none; a play counts at its start.
    public static func mayPlay(limit: Int, plays: Int) -> Bool { limit <= 0 || plays < limit }

    public enum OnError: Sendable, Equatable { case retry, skip, hold, stop, wait }
    /// How many tracks in a row may fail before the queue stops, where each next one would ask Bandcamp again (spec 021: a list's lead tracks come from the archive, and may be stale).
    public static let skipsMax = 3

    /// The causes that are the connection: no connection, a host that cannot be found, a timeout, a socket reset or a broken TLS read mid-track.
    private static func isNetwork(_ e: Error) -> Bool {
        if e is Offline { return true }
        let code = (e as? URLError)?.code ?? ((e as NSError).domain == NSURLErrorDomain ? URLError.Code(rawValue: (e as NSError).code) : nil)
        guard let code else { return false }
        switch code {
        case .cannotFindHost, .dnsLookupFailed, .timedOut, .networkConnectionLost, .notConnectedToInternet, .cannotConnectToHost, .secureConnectionFailed,
             .serverCertificateHasBadDate, .serverCertificateUntrusted, .serverCertificateHasUnknownRoot, .serverCertificateNotYetValid, .clientCertificateRejected,
             .internationalRoamingOff, .dataNotAllowed: return true
        default: return false
        }
    }

    /// One retry, then the queue moves on (AC-23); a used-up track is skipped at once (AC-24); while calls are paused the queue holds,
    /// since every next track would fail the same way, and with no connection it waits for one; after `skipsMax` failures in a row (`skipped`) it stops instead of moving on.
    public static func onError(_ causes: [Error], retried: Bool, skipped: Int = 0, network: Bool = false) -> OnError {
        if causes.contains(where: { $0 is CallsPaused }) { return .hold }
        // `network`: the player's own code for a lost or timed-out connection.
        if network || causes.contains(where: isNetwork) { return .wait }
        if causes.contains(where: { $0 is PlayLimitReached }) { return .skip }
        if !retried { return .retry }
        if skipped >= skipsMax { return .stop }
        return .skip
    }
}
