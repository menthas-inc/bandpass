import CoreGraphics
import Foundation
import ImageIO
import SwiftUI

/// Fetches and decodes cover art. Only https on f4.bcbits.com is ever asked for (the art host); anything else answers nil and the placeholder stays.
/// Downloads go through one URLSession that uses `URLCache.shared`; images are decoded at the size they are drawn (ImageIO thumbnails) and kept in memory.
nonisolated public final class ArtLoader: @unchecked Sendable {
    public static let shared = ArtLoader()
    public static let host = "f4.bcbits.com"

    private let fetch: @Sendable (URL) async throws -> Data
    private let cache = NSCache<NSString, Box>()
    private final class Box { let image: CGImage; init(_ i: CGImage) { image = i } }

    /// `fetch` is the network; tests pass their own.
    public init(fetch: (@Sendable (URL) async throws -> Data)? = nil) {
        cache.totalCostLimit = 48 * 1024 * 1024
        if let fetch { self.fetch = fetch } else {
            let config = URLSessionConfiguration.default
            config.urlCache = .shared
            config.requestCachePolicy = .returnCacheDataElseLoad
            let session = URLSession(configuration: config)
            self.fetch = { try await session.data(from: $0).0 }
        }
    }

    public static func isAllowed(_ url: URL) -> Bool { url.scheme == "https" && url.host?.lowercased() == host && url.user == nil && (url.port == nil || url.port == 443) }

    /// The image no larger than `maxPixel` on its long side; nil when the address is not the art host's, the answer is not an image, or the load fails.
    public func image(_ url: URL, maxPixel: Int) async -> CGImage? {
        guard Self.isAllowed(url) else { return nil }
        let key = "\(url.absoluteString)#\(maxPixel)" as NSString
        if let hit = cache.object(forKey: key) { return hit.image }
        guard let data = try? await fetch(url), let image = Self.downsample(data, maxPixel: maxPixel) else { return nil }
        cache.setObject(Box(image), forKey: key, cost: image.width * image.height * 4)
        return image
    }

    static func downsample(_ data: Data, maxPixel: Int) -> CGImage? {
        guard let src = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary) else { return nil }
        return CGImageSourceCreateThumbnailAtIndex(src, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
                                                            kCGImageSourceThumbnailMaxPixelSize: maxPixel, kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
    }
}

/// A cover: `radius` and `size` in points, the surface colour until it arrives. Decoration for VoiceOver: the title is beside it.
public struct Art: View {
    private let url: URL?, fixed: CGImage?, radius: CGFloat, size: CGFloat
    @Environment(\.displayScale) private var displayScale
    @State private var loaded: CGImage?

    public init(_ url: URL?, radius: CGFloat, size: CGFloat) { self.url = url; fixed = nil; self.radius = radius; self.size = size }
    /// An image already in hand (a rendered cover, a preview).
    public init(image: CGImage?, radius: CGFloat, size: CGFloat) { url = nil; fixed = image; self.radius = radius; self.size = size }

    public var body: some View {
        ZStack {
            Tide.surface2
            if let img = fixed ?? loaded { Image(decorative: img, scale: 1).resizable().interpolation(.medium).aspectRatio(contentMode: .fill) }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
        .accessibilityHidden(true)
        .task(id: url) {
            guard fixed == nil, let url else { loaded = nil; return }
            loaded = await ArtLoader.shared.image(url, maxPixel: Int((size * displayScale).rounded(.up)))
        }
    }
}

/// Up to three small round covers overlapping by a third (G-24's avatars).
public struct AvatarStack: View {
    let urls: [URL?], size: CGFloat
    public init(_ urls: [URL?], size: CGFloat = 18) { self.urls = Array(urls.prefix(3)); self.size = size }
    public var body: some View {
        HStack(spacing: -size / 3) {
            ForEach(Array(urls.enumerated()), id: \.offset) { _, u in
                Art(u, radius: size / 2, size: size).overlay(Circle().stroke(Color(.sRGB, red: 11 / 255, green: 13 / 255, blue: 20 / 255, opacity: 1), lineWidth: 1))
            }
        }
        .accessibilityHidden(true)
    }
}
