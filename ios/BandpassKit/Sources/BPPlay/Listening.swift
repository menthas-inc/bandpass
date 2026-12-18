import Accelerate
import AVFoundation
import Foundation
import MediaToolbox

/// What sounds, as a level a band of frequencies: the Mac draws its scrubber's wave from it (the person, 2026-12-18). Off unless `on` is set before the first
/// item is made, so the phones' items carry no tap. Samples stay in memory, the last 2,048 only, and leave nothing behind.
public nonisolated final class Listening: @unchecked Sendable {
    public static let shared = Listening()
    nonisolated(unsafe) public static var on = false
    static let size = 2048

    private let lock = NSLock()
    private var ring = [Float](repeating: 0, count: size)
    private var at = 0, rate = 44_100.0, wroteAt: Int64 = 0

    /// One buffer from the tap, mixed to one channel.
    func take(_ left: UnsafePointer<Float>, _ right: UnsafePointer<Float>?, _ n: Int, rate: Double, now: Int64) {
        lock.lock(); defer { lock.unlock() }
        for i in 0..<n { ring[at] = right.map { (left[i] + $0[i]) * 0.5 } ?? left[i]; at = (at + 1) % Self.size }
        self.rate = rate; wroteAt = now
    }

    /// `count` levels, 0 to 1, low first; all zero when nothing has sounded for a quarter second (a pause, a stall).
    public func levels(_ count: Int, now: Int64 = Int64(Date().timeIntervalSince1970 * 1000)) -> [Float] {
        lock.lock()
        let stale = now - wroteAt > 250, r = rate
        let samples = stale ? [] : Array(ring[at...] + ring[..<at])
        lock.unlock()
        return stale ? [Float](repeating: 0, count: count) : Self.bands(samples, count: count, rate: r)
    }

    /// A Hann-windowed FFT of `samples` (2,048 of them), its magnitudes summed into `count` bands spaced evenly in pitch from 40 Hz to 16 kHz, each in
    /// decibels from -60 (0) to 0 (1) of a full-scale sine.
    static func bands(_ samples: [Float], count: Int, rate: Double) -> [Float] {
        let n = samples.count, half = n / 2
        guard n == size, count > 0, let fft = vDSP.FFT(log2n: 11, radix: .radix2, ofType: DSPSplitComplex.self) else { return [Float](repeating: 0, count: count) }
        let windowed = vDSP.multiply(samples, vDSP.window(ofType: Float.self, usingSequence: .hanningDenormalized, count: n, isHalfWindow: false))
        var re = [Float](repeating: 0, count: half), im = [Float](repeating: 0, count: half), mags = [Float](repeating: 0, count: half)
        re.withUnsafeMutableBufferPointer { rp in
            im.withUnsafeMutableBufferPointer { ip in
                var split = DSPSplitComplex(realp: rp.baseAddress!, imagp: ip.baseAddress!)
                windowed.withUnsafeBytes { vDSP_ctoz($0.bindMemory(to: DSPComplex.self).baseAddress!, 2, &split, 1, vDSP_Length(half)) }
                fft.forward(input: split, output: &split)
                vDSP.absolute(split, result: &mags)
            }
        }
        // A full-scale sine under a Hann window reads about n / 2 in vDSP's packed form.
        let full = Float(n) / 2, lo = 40.0, hi = min(16_000, rate / 2), binHz = rate / Double(n)
        return (0..<count).map { b in
            let from = lo * pow(hi / lo, Double(b) / Double(count)), to = lo * pow(hi / lo, Double(b + 1) / Double(count))
            let i0 = max(1, Int(from / binHz)), i1 = min(half - 1, max(i0, Int(to / binHz)))
            let peak = mags[i0...i1].max() ?? 0
            let db = 20 * log10(max(peak / full, 1e-6))
            return min(max((db + 60) / 60, 0), 1)
        }
    }

    // MARK: The tap

    /// Puts the tap on an item's audio once its track is known; an item whose track cannot be read plays on without one.
    @MainActor static func attach(_ item: AVPlayerItem) {
        guard on, let asset = item.asset as? AVURLAsset else { return }
        Task { @MainActor in
            guard let track = try? await asset.loadTracks(withMediaType: .audio).first, let tap = makeTap() else { return }
            let params = AVMutableAudioMixInputParameters(track: track)
            params.audioTapProcessor = tap
            let mix = AVMutableAudioMix()
            mix.inputParameters = [params]
            item.audioMix = mix
        }
    }

    private nonisolated(unsafe) static var format = (rate: 44_100.0, nonInterleaved: true, channels: 2)

    private static func makeTap() -> MTAudioProcessingTap? {
        var cb = MTAudioProcessingTapCallbacks(version: kMTAudioProcessingTapCallbacksVersion_0, clientInfo: nil,
            init: { _, _, out in out.pointee = nil }, finalize: nil,
            prepare: { _, _, f in
                Listening.format = (f.pointee.mSampleRate, f.pointee.mFormatFlags & kAudioFormatFlagIsNonInterleaved != 0, Int(f.pointee.mChannelsPerFrame))
            },
            unprepare: nil,
            process: { tap, frames, _, list, framesOut, flagsOut in
                guard MTAudioProcessingTapGetSourceAudio(tap, frames, list, flagsOut, nil, framesOut) == noErr else { return }
                let abl = UnsafeMutableAudioBufferListPointer(list), n = Int(framesOut.pointee), f = Listening.format
                // Only the float, one-buffer-a-channel form AVFoundation hands a tap on the Mac; anything else is left alone.
                guard f.nonInterleaved, abl.count >= 1, let l = abl[0].mData?.assumingMemoryBound(to: Float.self) else { return }
                let r = abl.count > 1 ? abl[1].mData?.assumingMemoryBound(to: Float.self) : nil
                Listening.shared.take(l, r.map { UnsafePointer($0) }, n, rate: f.rate, now: Int64(Date().timeIntervalSince1970 * 1000))
            })
        var tap: MTAudioProcessingTap?
        guard MTAudioProcessingTapCreate(kCFAllocatorDefault, &cb, kMTAudioProcessingTapCreationFlag_PostEffects, &tap) == noErr else { return nil }
        return tap
    }
}
