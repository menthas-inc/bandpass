import Foundation
import BPModel

/// `GET /api/mobile/24/tralbum_details`: a release's tracks, and at play time its streams.
public enum Releases {
    private struct Raw { var d: JSONValue; var tracks: [JSONValue] }

    // A track whose streaming-URL map holds a non-string is a moved shape: dropped, as the row it came in.
    private static func track(_ t: JSONValue) -> JSONValue? {
        guard t["track_id"]?.int64 != nil else { return nil }
        if let m = t["streaming_url"]?.object, !m.values.allSatisfy({ $0.string != nil }) { return nil }
        return t
    }

    private static func raw(_ body: String) -> Got<Raw> {
        decode(body) { v in
            guard v["id"]?.int64 != nil, let type = v["type"]?.string, let tracks = v["tracks"]?.array, type == "a" || type == "t" else { return nil }
            return Raw(d: v, tracks: tracks.compactMap(track))
        }
    }

    public static func parse(_ body: String) -> Got<Release> {
        raw(body).then { r in
            let d = r.d
            let id = d["id"]?.int64 ?? 0, type = d["type"]?.string ?? ""
            let tracks = r.tracks.map { t in
                ReleaseTrack(id: t["track_id"]?.int64 ?? 0, title: t["title"]?.string ?? "", duration: max(0.0, t["duration"]?.double ?? 0.0),
                             num: max(0, t["track_num"]?.int ?? 0), streamable: t["is_streamable"]?.bool != false)
            }
            func pos(_ v: Int64?) -> Int64? { v.flatMap { $0 > 0 ? $0 : nil } }
            let albumId = pos(d["album_id"]?.int64) ?? r.tracks.lazy.compactMap { pos($0["album_id"]?.int64) }.first ?? (type == "a" ? id : 0)
            return .ok(Release(
                key: itemKey(type, id), type: type, id: id, albumId: albumId,
                bandId: d["band"]?["band_id"]?.int64 ?? 0, title: d["title"]?.string ?? "", artist: d["tralbum_artist"]?.string ?? "", label: d["label"]?.string ?? "",
                artId: d["art_id"]?.int64 ?? 0, bandImageId: pos(d["band"]?["image_id"]?.int64) ?? 0,
                releaseDate: saturatingInt64(max(0.0, d["release_date"]?.double ?? 0.0)), tracks: tracks,
                featuredTrackId: d["featured_track_id"]?.int64 ?? tracks.first?.id ?? 0,
                price: d["price"]?.double.flatMap { $0 >= 0 ? $0 : nil }, currency: d["currency"]?.string.flatMap { isCurrency($0) ? $0 : nil },
                // What the web sells: a digital download; the mobile API's is_purchasable only when that flag is absent (release.ts).
                purchasable: d["has_digital_download"]?.bool ?? (d["is_purchasable"]?.bool != false), preorder: d["is_preorder"]?.bool == true))
        }
    }

    public static func pages(_ body: String) -> Pages {
        guard case .ok(let r) = raw(body) else { return Pages(release: "", tracks: [:]) }
        var tracks: [Int64: String] = [:]
        for t in r.tracks { if let id = t["track_id"]?.int64, let u = t["track_url"]?.string, isPageURL(u) { tracks[id] = u } }
        return Pages(release: r.d["bandcamp_url"]?.string.flatMap { isPageURL($0) ? $0 : nil } ?? "", tracks: tracks)
    }

    /// Bandcamp's hosts only, https only (src/messages.ts StreamUrl).
    nonisolated(unsafe) private static let stream = /https:\/\/([a-z0-9-]+\.bcbits\.com\/[^\s"'<>]*|bandcamp\.com\/stream_redirect\?[^\s"'<>]*)/

    /// `url` if it is one of Bandcamp's own stream addresses, else nil.
    static func stream(_ url: String?) -> String? { url.flatMap { $0.utf16.count <= 2_000 && $0.wholeMatch(of: stream) != nil ? $0 : nil } }

    /// Track id to its signed mp3-128 URL, for this play only: never stored, never logged (AC-2).
    public static func streams(_ body: String) -> [Int64: String] {
        guard case .ok(let r) = raw(body) else { return [:] }
        var out: [Int64: String] = [:]
        for t in r.tracks {
            guard let id = t["track_id"]?.int64, t["is_streamable"]?.bool != false,
                  let url = stream(t["streaming_url"]?["mp3-128"]?.string) else { continue }
            out[id] = url
        }
        return out
    }

    public static func path(_ type: String, _ id: Int64, _ bandId: Int64) -> String { "/api/mobile/24/tralbum_details?band_id=\(bandId)&tralbum_type=\(type)&tralbum_id=\(id)" }

    public static func fetch(_ call: Call, type: String, id: Int64, bandId: Int64) async -> Got<String> {
        if (type != "a" && type != "t") || id < 0 || bandId <= 0 { return .fail(.shape) }
        return await call(Request(path(type, id, bandId))).body()
    }
}
