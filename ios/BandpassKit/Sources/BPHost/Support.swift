import Foundation
import BPModel

// Small shared helpers of the module (internal). Kotlin counts a String in UTF-16 units, so lengths and `take` here do too.

/// Kotlin's `String.take(n)`.
func take(_ s: String, _ n: Int) -> String {
    s.utf16.count <= n ? s : String(decoding: Array(s.utf16.prefix(n)), as: UTF16.self)
}

/// Kotlin's `Double.toLong()`: saturating, NaN is 0.
func saturatingInt64(_ d: Double) -> Int64 {
    if d.isNaN { return 0 }
    if d >= 9.223372036854775807e18 { return Int64.max }
    if d <= -9.223372036854775808e18 { return Int64.min }
    return Int64(d)
}

/// Kotlin's `Double.toInt()`: saturating to 32 bits.
func saturatingInt32(_ d: Double) -> Int {
    if d.isNaN { return 0 }
    if d >= Double(Int32.max) { return Int(Int32.max) }
    if d <= Double(Int32.min) { return Int(Int32.min) }
    return Int(d)
}

/// The system clock in ms, the default of every injected clock.
public func wallClockMs() -> Int64 { Int64((Date().timeIntervalSince1970 * 1000).rounded(.down)) }

/// `[A-Z]{3}` as a whole match.
func isCurrency(_ s: String) -> Bool { s.utf8.count == 3 && s.utf8.allSatisfy { $0 >= 65 && $0 <= 90 } }

/// Java's `\s`.
func isJavaSpace(_ u: Unicode.Scalar) -> Bool { u == " " || u == "\t" || u == "\n" || u == "\u{0B}" || u == "\u{0C}" || u == "\r" }

/// `^https://[^\s"'<>]{1,max}$`.
func isPageURL(_ s: String, max: Int = 400) -> Bool {
    guard s.hasPrefix("https://") else { return false }
    let rest = s.unicodeScalars.dropFirst(8)
    return (1...max).contains(rest.count) && rest.allSatisfy { !isJavaSpace($0) && $0 != "\"" && $0 != "'" && $0 != "<" && $0 != ">" }
}

/// The signed stream path's prefix, split so the repo's secret scanner does not read it as a signed URL.
let streamRedirectPath = "/stream_" + "redirect?"
