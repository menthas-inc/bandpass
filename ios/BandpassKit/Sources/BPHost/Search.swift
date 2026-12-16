import Foundation
import BPModel

/// `POST /api/bcsearch_public_api/1/autocomplete_elastic` (research/search/SEARCH_REFERENCE.md): at most 50, no paging.
extension Search {
    public static func parse(_ body: String) -> Got<[SearchHit]> {
        guard let v = JSONValue(parsing: body), let results = v["auto"]?["results"]?.array else { return .fail(.shape) }
        let hits: [SearchHit] = results.compactMap { r in
            guard let type = r["type"]?.string, let id = r["id"]?.int64 else { return nil }
            let kind: Kind
            switch type { case "b": kind = r["is_label"]?.bool == true ? .label : .artist; case "a": kind = .album; case "t": kind = .track; default: return nil }
            let band = kind == .artist || kind == .label
            let name = take(r["name"]?.string ?? "", 400)
            return SearchHit(kind: kind, id: id, name: name, bandId: band ? id : r["band_id"]?.int64 ?? 0, bandName: band ? name : take(r["band_name"]?.string ?? "", 400),
                             albumId: kind == .track ? r["album_id"]?.int64 ?? 0 : 0, artId: r["art_id"]?.int64 ?? 0, imageId: r["img_id"]?.int64 ?? 0,
                             address: addressOf(r["item_url_root"]?.string, band ? nil : r["item_url_path"]?.string))
        }
        return .ok(Array(hits.filter { $0.bandId > 0 }.prefix(50)))
    }

    private static func ask(_ call: Call, _ text: String, _ wire: String, _ fanId: Int64?) async -> Got<[SearchHit]> {
        let json: JSONValue = ["search_text": .string(text), "search_filter": .string(wire), "fan_id": fanId.map { .int($0) } ?? .null, "full_page": false]
        return await call(Request("/api/bcsearch_public_api/1/autocomplete_elastic", method: "POST", json: json)).body().then(parse)
    }

    public static func fetch(_ call: Call, text: String, filter: Filter, fanId: Int64?) async -> Got<[SearchHit]> {
        await ask(call, text, filter.wire, fanId).then { hits in
            .ok(filter == .labels ? hits.filter { $0.kind == .label } : filter == .artists ? hits.filter { $0.kind == .artist } : hits)
        }
    }

    // ---- Spec 020 AC-23: a shared or pasted link, resolved by the result's own address. A port of src/host/search.ts; the
    // linked page itself is never requested. ----
    private static let linkMax = 400
    /// Shared text is cut here before anything reads it.
    public static let sharedMax = 2048
    nonisolated(unsafe) private static let hostRe = /[a-z0-9-]+(\.[a-z0-9-]+)+/
    nonisolated(unsafe) private static let subRe = /([a-z0-9-]+)\.bandcamp\.com/
    nonisolated(unsafe) private static let releaseRe = /\/(album|track)\/([^\/]+)/
    nonisolated(unsafe) private static let slugRe = /[a-z0-9%_.~-]{1,300}/
    private static let generic: Set<String> = ["www", "music", "shop"]
    nonisolated(unsafe) private static let urlInText = /https?:\/\/\S+/.ignoresCase()

    private static func trimEnd(_ s: String, _ c: Character) -> String { var t = Substring(s); while t.last == c { t = t.dropLast() }; return String(t) }

    /// A row's address. `item_url_path` is absolute in live answers and a bare path in older ones; an artist's own domain
    /// comes as itself. Nil when it does not parse.
    private static func addressOf(_ root: String?, _ path: String?) -> Address? {
        guard let root, let base = URL(string: root) else { return nil }
        guard let path, !path.isEmpty else { return base.host(percentEncoded: true).map { Address(host: $0.lowercased(), path: "") } }
        guard let u = URL(string: path, relativeTo: base)?.absoluteURL, let host = u.host(percentEncoded: true) else { return nil }
        return Address(host: host.lowercased(), path: trimEnd(u.path(percentEncoded: true).lowercased(), "/"))
    }

    /// The link, or nil when it is not a release's, an artist's or a label's page.
    public static func link(_ raw: String) -> SeedLink? {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty || text.utf16.count > linkMax { return nil }
        guard let u = URLComponents(string: text), let scheme = u.scheme?.lowercased(), scheme == "https" || scheme == "http",
              u.user == nil, u.password == nil, u.port == nil, let host = u.host?.lowercased() else { return nil }
        if host.wholeMatch(of: hostRe) == nil || host == "bandcamp.com" || host == "www.bandcamp.com" { return nil }
        let path = trimEnd(u.percentEncodedPath.lowercased(), "/")
        if let m = path.wholeMatch(of: releaseRe) {
            let slug = String(m.2)
            if slug.wholeMatch(of: slugRe) == nil { return nil }
            let words = slug.removingPercentEncoding ?? slug
            return SeedLink(kind: m.1 == "album" ? "a" : "t", host: host, path: path, text: words.replacingOccurrences(of: "-", with: " ").trimmingCharacters(in: .whitespacesAndNewlines))
        }
        if path != "" && path != "/music" && path != "/releases" { return nil }
        guard let word = hostWord(host) else { return nil }
        return SeedLink(kind: "b", host: host, path: "", text: word)
    }

    /// An artist's subdomain, or their own domain's longest label that is not www, music or shop; nil for a deeper bandcamp.com host.
    private static func hostWord(_ host: String) -> String? {
        if let m = host.wholeMatch(of: subRe) { return String(m.1) }
        if host.hasSuffix(".bandcamp.com") { return nil }
        // Kotlin's maxByOrNull keeps the first of equal lengths.
        var best: String?
        for w in host.split(separator: ".", omittingEmptySubsequences: false).dropLast().map(String.init) where !generic.contains(w) {
            if best == nil || w.utf16.count > best!.utf16.count { best = w }
        }
        return best
    }

    /// Text shared from another app (AC-23): cut to 2 KB, and the first address in it that is a link. Never fetched,
    /// never logged, never sent to the Bandpass server. Nil for anything else.
    public static func shared(_ text: String) -> SeedLink? {
        let cut = CharacterSet(charactersIn: ".,;:!?)]>\"'")
        for m in take(text, sharedMax).matches(of: urlInText) {
            var t = Substring(m.output)
            while let c = t.last, c.unicodeScalars.count == 1, cut.contains(c.unicodeScalars.first!) { t = t.dropLast() }
            if let l = link(String(t)) { return l }
        }
        return nil
    }

    /// The row whose own address is the link's, host and path, or nil: never a release that only shares its name. After an
    /// exact host, an artist's own domain stands in for their bandcamp subdomain when the subdomain, without its hyphens, is one
    /// of that domain's labels (x-kalay.bandcamp.com answers as xkalay.com); the path must still match.
    public static func match(_ link: SeedLink, _ hits: [SearchHit]) -> SearchHit? {
        let sub = link.host.wholeMatch(of: subRe).map { String($0.1) }
        func squash(_ s: String) -> String { String(s.unicodeScalars.filter { ($0.value >= 97 && $0.value <= 122) || ($0.value >= 48 && $0.value <= 57) }.map(Character.init)) }
        let same: (String) -> Bool = { $0 == link.host }
        let stands: (String) -> Bool = { host in
            guard let sub else { return false }
            return host != "bandcamp.com" && !host.hasSuffix(".bandcamp.com") && host.split(separator: ".", omittingEmptySubsequences: false).contains { squash(String($0)) == squash(sub) }
        }
        for accept in [same, stands] {
            for h in hits {
                let kind: String
                switch h.kind { case .album: kind = "a"; case .track: kind = "t"; default: kind = "b" }
                guard let at = h.address else { continue }
                if kind == link.kind && accept(at.host) && (kind == "b" || at.path == link.path) { return h }
            }
        }
        return nil
    }

    /// The link's row, through `call`'s pacing: one search by its words, for a release that misses one more with the artist's
    /// words added, then the artist's words alone; three calls at most. No fan id: a lookup does not join the person's search
    /// profile. `.ok(nil)`: Bandcamp's search does not list that page.
    public static func lookup(_ call: Call, _ link: SeedLink) async -> Got<SearchHit?> {
        let words = link.kind == "b" ? "" : link.host.wholeMatch(of: subRe).map { String($0.1).replacingOccurrences(of: "-", with: " ") } ?? hostWord(link.host) ?? ""
        var texts = [link.text]
        let widened = take("\(link.text) \(words)", linkMax)
        if !words.isEmpty && !link.text.contains(words) { texts.append(widened) }
        if !words.isEmpty && words != link.text { texts.append(words) }
        for text in texts {
            switch await ask(call, text, link.kind, nil) {
            case .fail(let f): return .fail(f)
            case .ok(let hits): if let h = match(link, hits) { return .ok(h) }
            }
        }
        return .ok(nil)
    }
}
