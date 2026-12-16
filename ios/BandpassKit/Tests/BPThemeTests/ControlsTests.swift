import CoreGraphics
import Foundation
import ImageIO
import Testing
import UniformTypeIdentifiers
@testable import BPTheme

struct ArtLoaderTests {
    private func png(_ side: Int) -> Data {
        let ctx = CGContext(data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        ctx.setFillColor(red: 1, green: 0, blue: 0, alpha: 1); ctx.fill(CGRect(x: 0, y: 0, width: side, height: side))
        let data = NSMutableData()
        let d = CGImageDestinationCreateWithData(data, UTType.png.identifier as CFString, 1, nil)!
        CGImageDestinationAddImage(d, ctx.makeImage()!, nil); CGImageDestinationFinalize(d)
        return data as Data
    }
    private nonisolated final class Calls: @unchecked Sendable {
        private let lock = NSLock(); private var count = 0
        var n: Int { lock.lock(); defer { lock.unlock() }; return count }
        func hit() { lock.lock(); count += 1; lock.unlock() }
    }

    @Test func onlyHttpsOnTheArtHostIsAllowed() {
        #expect(ArtLoader.isAllowed(URL(string: "https://f4.bcbits.com/img/a123_10.jpg")!))
        for bad in ["http://f4.bcbits.com/img/a1.jpg", "https://f4.bcbits.com.evil.example/a.jpg", "https://evil.example/f4.bcbits.com/a.jpg", "https://user@f4.bcbits.com/a.jpg", "https://f4.bcbits.com:8443/a.jpg", "file:///etc/passwd", "https://bandcamp.com/a.jpg"] {
            #expect(!ArtLoader.isAllowed(URL(string: bad)!), "\(bad)")
        }
    }

    @Test func aRefusedAddressIsNeverFetched() async {
        let calls = Calls()
        let loader = ArtLoader { _ in calls.hit(); return Data() }
        #expect(await loader.image(URL(string: "https://evil.example/a.jpg")!, maxPixel: 100) == nil)
        #expect(calls.n == 0)
    }

    @Test func anImageIsDownsampledToTheSizeAskedAndKept() async throws {
        let calls = Calls(), data = png(400)
        let loader = ArtLoader { _ in calls.hit(); return data }
        let url = URL(string: "https://f4.bcbits.com/img/a1_10.jpg")!
        let img = try #require(await loader.image(url, maxPixel: 120))
        #expect(max(img.width, img.height) == 120)
        _ = await loader.image(url, maxPixel: 120)
        #expect(calls.n == 1, "kept in memory")
        #expect(await ArtLoader { _ in Data("not an image".utf8) }.image(url, maxPixel: 50) == nil)
        #expect(await ArtLoader { _ in throw URLError(.notConnectedToInternet) }.image(url, maxPixel: 50) == nil)
    }
}

struct TimeTests {
    @Test func clockFormatsLikeThePlayer() {
        #expect(Tide.clock(134) == "2:14" && Tide.clock(351) == "5:51" && Tide.clock(0) == "0:00" && Tide.clock(-3) == "0:00" && Tide.clock(3725) == "1:02:05")
    }
}
