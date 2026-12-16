import Foundation

/// Calendar weeks in the phone's zone, starting on the locale's first day: Home's week line and History's groups.
public enum Weeks {
    public static let shown = 14

    private static func calendar(_ zone: TimeZone, _ locale: Locale) -> Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zone; c.locale = locale
        return c
    }
    private static func date(_ ms: Int64) -> Date { Date(timeIntervalSince1970: Double(ms) / 1000) }
    private static func ms(_ d: Date) -> Int64 { Int64((d.timeIntervalSince1970 * 1000).rounded()) }
    private static func weekOf(_ d: Date, _ c: Calendar) -> Date { c.dateInterval(of: .weekOfYear, for: d)!.start }

    public static func startOf(_ at: Int64, zone: TimeZone = .current, locale: Locale = .current) -> Int64 {
        let c = calendar(zone, locale); return ms(weekOf(date(at), c))
    }

    /// The start of each of the last `n` weeks, oldest first; the last is this week's.
    public static func starts(_ now: Int64, n: Int = shown, zone: TimeZone = .current, locale: Locale = .current) -> [Int64] {
        let c = calendar(zone, locale)
        let this = weekOf(date(now), c)
        return (0..<n).reversed().map { ms(c.date(byAdding: .weekOfYear, value: -$0, to: this)!) }
    }

    /// How many `times` fall in each week of `starts`; a time before the first week is left out.
    public static func counts(_ times: [Int64], _ starts: [Int64]) -> [Int] {
        var out = [Int](repeating: 0, count: starts.count)
        for t in times { if let i = starts.lastIndex(where: { $0 <= t }) { out[i] += 1 } }
        return out
    }

    /// Each week that holds the first day of a month, with the month's short name.
    public static func months(_ starts: [Int64], zone: TimeZone = .current, locale: Locale = .current) -> [(Int, String)] {
        let c = calendar(zone, locale)
        let f = DateFormatter(); f.locale = locale; f.timeZone = zone; f.dateFormat = "LLL"
        var out: [(Int, String)] = []
        for (i, s) in starts.enumerated() {
            let first = date(s), last = c.date(byAdding: .day, value: 6, to: first)!
            let fm = c.dateComponents([.day, .month], from: first), lm = c.dateComponents([.month, .year], from: last)
            if fm.day == 1 { out.append((i, f.string(from: first))) }
            else if lm.month != fm.month { out.append((i, f.string(from: c.date(from: DateComponents(year: lm.year, month: lm.month, day: 1))!))) }
        }
        return out
    }

    private static func pattern(_ template: String, _ locale: Locale) -> String { DateFormatter.dateFormat(fromTemplate: template, options: 0, locale: locale) ?? template }

    /// History's row date: "Monday" this week, "Thu last week" last week, else "Oct 12", with the year when it is not this year's.
    public static func day(_ at: Int64, _ now: Int64, zone: TimeZone = .current, locale: Locale = .current) -> String {
        let c = calendar(zone, locale)
        let d = c.startOfDay(for: date(at)), week = weekOf(date(now), c)
        let f = DateFormatter(); f.locale = locale; f.timeZone = zone
        if d >= week { f.dateFormat = "EEEE"; return f.string(from: d) }
        if d >= c.date(byAdding: .weekOfYear, value: -1, to: week)! { f.dateFormat = "EEE"; return f.string(from: d) + " last week" }
        f.dateFormat = pattern(c.component(.year, from: d) == c.component(.year, from: date(now)) ? "MMMd" : "MMMdy", locale)
        return f.string(from: d)
    }

    /// "This week", "Last week", else "Week of" and the day in the locale's short form.
    public static func name(_ start: Int64, _ thisWeek: Int64, zone: TimeZone = .current, locale: Locale = .current) -> String {
        let c = calendar(zone, locale)
        let d = c.startOfDay(for: date(start)), now = c.startOfDay(for: date(thisWeek))
        if d == now { return "This week" }
        if d == c.date(byAdding: .weekOfYear, value: -1, to: now)! { return "Last week" }
        let f = DateFormatter(); f.locale = locale; f.timeZone = zone; f.dateFormat = pattern("MMMd", locale)
        return "Week of " + f.string(from: d)
    }
}
