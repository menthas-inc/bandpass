import Foundation
import Testing
import BPModel
@testable import BPHost

// Spec 039, 4.1: the download page and the file's status. Fixtures are made up in the shape read on 2026-12-16 and 17 (research/fan/FAN_REFERENCE.md, "A file"): no real address, signature or name.
@Suite struct DownloadPageTests {
    static func fmt(_ key: String, mb: Any, name: String, path: String = "album") -> String {
        let size = (mb as? String).map { "\"\($0)\"" } ?? "\(mb)"
        return #""\#(key)":{"size_mb":\#(size),"description":"\#(name)","encoding_name":"\#(name)","url":"https://popplers5.bandcamp.com/download/\#(path)?enc=\#(key)&id=1000&sig=AAAA&ts=1"}"#
    }
    static func blob(items: String = "digital_items", _ downloads: [String]) -> String { #"{"\#(items)":[{"type":"a","downloads":{\#(downloads.joined(separator: ","))}}],"has_cart":true}"# }
    /// What the server writes: the JSON as an attribute value, quotes and ampersands escaped, other attributes either side.
    static func page(_ blob: String, before: String = "", after: String = "") -> String {
        let esc = blob.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "\"", with: "&quot;")
        return "<!DOCTYPE html><html><head><title>Download</title></head><body><div class=\"x\" data-blob=\"{&quot;no&quot;:1}\"></div><div \(before) id=\"pagedata\" \(after) data-blob=\"\(esc)\"></div><div id=\"content\"></div></body></html>"
    }
    static let all = [fmt("flac", mb: "609.5MB", name: "FLAC"), fmt("mp3-v0", mb: 106, name: "MP3 V0"), fmt("aac-hi", mb: "88.25", name: "AAC")]

    @Test func readsTheFormatsOfADigitalItemAndOfADownloadItem() throws {
        for items in ["digital_items", "download_items"] {
            let f = ok(DownloadPage.formats(Self.page(Self.blob(items: items, Self.all))))
            #expect(Set(f.map(\.key)) == ["flac", "mp3-v0", "aac-hi"]); #expect(f.count == 3)
            let flac = try #require(f.first { $0.key == "flac" })
            #expect(flac.name == "FLAC"); #expect(flac.bytes == 639_107_072) // 609.5 x 1024 x 1024
            #expect(try #require(f.first { $0.key == "mp3-v0" }).bytes == 111_149_056)
            #expect(try #require(f.first { $0.key == "aac-hi" }).bytes == 92_536_832)
        }
    }

    @Test func theFormatsComeInTheOrderTheAppOffersThem() {
        let f = ok(DownloadPage.formats(Self.page(Self.blob([Self.fmt("wav", mb: 1, name: "WAV"), Self.fmt("zz-new", mb: 1, name: "New"), Self.fmt("mp3-320", mb: 1, name: "MP3"), Self.fmt("flac", mb: 1, name: "FLAC"), Self.fmt("mp3-v0", mb: 1, name: "V0")]))))
        #expect(f.map(\.key) == ["mp3-v0", "mp3-320", "flac", "wav", "zz-new"])
    }

    @Test func theAttributeIsFoundWhereverItSitsAndHtmlEntitiesAreUndone() {
        let b = Self.blob([Self.fmt("flac", mb: 1, name: "FLAC & more")])
        #expect(ok(DownloadPage.formats(Self.page(b, before: #"class="a""#, after: #"data-x="1""#))).first?.name == "FLAC & more")
        // a '>' inside the value does not end the tag early
        #expect(ok(DownloadPage.formats(Self.page(b.replacingOccurrences(of: "FLAC", with: "FLAC > CD")))).first?.name == "FLAC > CD & more")
    }

    @Test func aPageWithoutFormatsOrOfAnotherShapeIsRefused() {
        #expect(DownloadPage.formats("<html>Client Challenge</html>") == .fail(.shape))
        #expect(DownloadPage.formats(Self.page("not json")) == .fail(.shape))
        #expect(DownloadPage.formats(Self.page(#"{"has_cart":true}"#)) == .fail(.shape))
        #expect(DownloadPage.formats(Self.page(#"{"digital_items":[]}"#)) == .fail(.shape))
        #expect(DownloadPage.formats(Self.page(#"{"digital_items":[{"downloads":{}}]}"#)) == .fail(.shape))
        #expect(DownloadPage.formats(Self.page(#"{"digital_items":[{"type":"a"}]}"#)) == .fail(.shape))
        // a data-blob that is not on #pagedata is not the page's data
        #expect(DownloadPage.formats(#"<div data-blob="{&quot;digital_items&quot;:[]}"></div><div id="pagedata"></div>"#) == .fail(.shape))
    }

    @Test func aFormatWithAForeignOrInsecureAddressIsDroppedNotTrusted() {
        let bad = [#""flac":{"size_mb":1,"encoding_name":"FLAC","url":"https://evil.example/download/album?x=1"}"#, #""wav":{"size_mb":1,"encoding_name":"WAV","url":"http://popplers5.bandcamp.com/download/album"}"#,
                   #""alac":{"size_mb":1,"encoding_name":"ALAC","url":"https://popplers5.bandcamp.com.evil.example/download/album"}"#, #""vorbis":{"size_mb":1,"encoding_name":"Ogg"}"#]
        #expect(DownloadPage.formats(Self.page(Self.blob(bad))) == .fail(.shape))
        #expect(ok(DownloadPage.formats(Self.page(Self.blob(bad + [Self.fmt("mp3-v0", mb: 1, name: "V0")])))).map(\.key) == ["mp3-v0"])
    }

    @Test func anAddressNeverPrintsNorEncodes() {
        let f = ok(DownloadPage.formats(Self.page(Self.blob(Self.all))))
        let said = "\(f)\n\(f[0])\n\(String(reflecting: f[0]))\n" + { var s = ""; dump(f[0], to: &s); return s }()
        for secret in ["sig=AAAA", "popplers5", "https"] { #expect(!said.contains(secret), "\(secret)") }
    }

    @Test func theStatusIsAskedOfTheFilesHostWithTheStatusPath() throws {
        let f = try #require(ok(DownloadPage.formats(Self.page(Self.blob(Self.all)))).first { $0.key == "flac" })
        let r = try #require(DownloadPage.status(f, rand: 4242))
        #expect(r.host == "https://popplers5.bandcamp.com"); #expect(r.path == "/statdownload/album?enc=flac&id=1000&sig=AAAA&ts=1&.vrs=1&.rand=4242")
        #expect(r.method == "GET"); #expect(r.headers?["accept"] == "application/json"); #expect(r.expects == .json)
        #expect(Bridge.validTarget(host: r.host, path: r.path))
    }

    @Test func aRetryAddressIsAskedAgainAsItIsAndOnlyIfItIsAStatusAddress() throws {
        let again = try #require(DownloadPage.status(Signed(url: URL(string: "https://popplers5.bandcamp.com/statdownload/album?enc=flac&id=1000&sig=BBBB&.vrs=1&.rand=7")!)))
        #expect(again.host == "https://popplers5.bandcamp.com"); #expect(again.path == "/statdownload/album?enc=flac&id=1000&sig=BBBB&.vrs=1&.rand=7")
        for bad in ["https://popplers5.bandcamp.com/download/album?x=1", "https://evil.example/statdownload/x", "http://a.bandcamp.com/statdownload/x"] { #expect(DownloadPage.status(Signed(url: URL(string: bad)!)) == nil, "\(bad)") }
    }

    // ready(): `{result: "ok", download_url}` when it is ready, else `{result: "err", errortype, retry_url}` (FAN_REFERENCE, 2026-12-17).
    @Test func readyIsAFileAWaitOrAFailure() throws {
        let file = "https://popplers5.bandcamp.com/download/album?enc=flac&id=1000&sig=CCCC"
        guard case .file(let a) = DownloadPage.ready(#"{"result":"ok","download_url":"\#(file)","size":"1"}"#) else { Issue.record("expected a file"); return }
        #expect(a.url.absoluteString == file)
        guard case .wait(let w) = DownloadPage.ready(#"{"result":"err","errortype":"NotReady","retry_url":"https://popplers5.bandcamp.com/statdownload/album?enc=flac&id=1000&sig=DDDD"}"#) else { Issue.record("expected a wait"); return }
        #expect(w.url.path == "/statdownload/album")
        let base = Signed(url: URL(string: "https://popplers5.bandcamp.com/statdownload/album?enc=flac")!)
        guard case .wait(let rel) = DownloadPage.ready(#"{"result":"err","errortype":"NotReady","retry_url":"/statdownload/album?enc=flac&n=2"}"#, base: base) else { Issue.record("expected a wait for a relative address"); return }
        #expect(rel.url.host == "popplers5.bandcamp.com" && rel.url.query == "enc=flac&n=2")
        for bad in [#"{"result":"ok"}"#, #"{"result":"ok","download_url":"https://evil.example/f.zip"}"#, #"{"result":"ok","download_url":"http://popplers5.bandcamp.com/f"}"#, #"{"result":"err","errortype":"ExpirationError"}"#,
                    #"{"result":"err","retry_url":"https://evil.example/statdownload/x"}"#, #"{"result":"err","retry_url":"/statdownload/x"}"#, #"{"result":"err","retry_url":"https://popplers5.bandcamp.com/download/x"}"#,
                    #"{"result":"maybe"}"#, "<html>Client Challenge</html>", "", "[]"] {
            #expect(DownloadPage.ready(bad) == .failed, "\(bad)")
        }
    }
}
