import Foundation
import BPModel

/// `GET /api/mobile/24/band_details` (src/host/band.ts): bio, sites, merch, shows and urls never survive the parse.
extension Bands {
    public static func parse(_ body: String, bandId: Int64) -> Got<Band> {
        guard let v = JSONValue(parsing: body) else { return .fail(.shape) }
        // A dead or unknown band answers 200 with an error envelope (the 404 fixture).
        if v["error"]?.bool == true { return .fail(.http(status: 404)) }
        guard let id = v["id"]?.int64, id == bandId else { return .fail(.shape) }
        return .ok(band(v, id))
    }

    private static func band(_ r: JSONValue, _ bandId: Int64) -> Band {
        let name = take(r["name"]?.string ?? "", 400)
        let listed = r["discography"]?.array ?? []
        let artists = r["artists"]?.array
        let kind: Kind = listed.isEmpty || artists == nil ? .unknown : !(artists ?? []).isEmpty ? .label : .artist
        let releases = listed.enumerated().compactMap { (i, e) -> (Int, BandRelease)? in
            guard let itemId = e["item_id"]?.int64 else { return nil }
            let type: String
            switch e["item_type"]?.string { case "album": type = "a"; case "track": type = "t"; default: return nil }
            let who = (e["artist_name"]?.string ?? e["band_name"]?.string).flatMap { $0.isEmpty ? nil : take($0, 400) } ?? name
            return (i, BandRelease(key: itemKey(type, itemId), type: type, id: itemId, title: take(e["title"]?.string ?? "", 400), artist: who,
                                   artId: e["art_id"]?.int64.flatMap { $0 > 0 ? $0 : nil } ?? 0, bandId: e["band_id"]?.int64 ?? bandId, releasedAt: bandcampSeconds(e["release_date"]?.string)))
        }
        // Newest first, undated (0) last; equal dates keep the answer's order.
        .sorted { $0.1.releasedAt != $1.1.releasedAt ? $0.1.releasedAt > $1.1.releasedAt : $0.0 < $1.0 }.map { $0.1 }
        let roster = (artists ?? []).compactMap { a in a["band_id"]?.int64.map { RosterBand(bandId: $0, name: take(a["name"]?.string ?? "", 400)) } }
        return Band(id: bandId, name: name, location: take(r["location"]?.string ?? "", 200), imageId: r["bio_image_id"]?.int64 ?? 0, kind: kind, roster: roster, releases: releases)
    }

    public static func fetch(_ call: Call, bandId: Int64) async -> Got<Band> {
        await call(Request("/api/mobile/24/band_details?band_id=\(bandId)")).body().then { parse($0, bandId: bandId) }
    }
}
