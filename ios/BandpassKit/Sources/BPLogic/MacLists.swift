import BPModel
import Foundation

/// What the Mac's lists need that the phone's do not: the text field over a list, the day a story is under, and the words under a card.
public enum ListText {
    /// Every word typed is somewhere in the title or the artist, in any case and with or without accents; nothing typed keeps everything.
    public static func keeps(_ title: String, _ artist: String, _ query: String) -> Bool {
        let words = query.split(whereSeparator: \.isWhitespace)
        if words.isEmpty { return true }
        let hay = "\(title) \(artist)"
        return words.allSatisfy { hay.range(of: String($0), options: [.caseInsensitive, .diacriticInsensitive]) != nil }
    }
}

public enum Days {
    /// "Today", "Yesterday", else "Tuesday, December 15": by the calendar's days, so a day of 23 or 25 hours never moves a story.
    public static func label(_ seconds: Int64, now: Int64, calendar: Calendar = .current, locale: Locale = .current) -> String {
        let day = { (t: Int64) in calendar.startOfDay(for: Date(timeIntervalSince1970: Double(t))) }
        let ago = calendar.dateComponents([.day], from: day(seconds), to: day(now)).day ?? 0
        if ago <= 0 { return "Today" }
        if ago == 1 { return "Yesterday" }
        let f = DateFormatter(); f.calendar = calendar; f.timeZone = calendar.timeZone; f.locale = locale; f.setLocalizedDateFormatFromTemplate("EEEEMMMMd")
        return f.string(from: Date(timeIntervalSince1970: Double(seconds)))
    }

    /// The items in runs of the same day, in the order given.
    public static func groups<T>(_ items: [T], at: (T) -> Int64, now: Int64, calendar: Calendar = .current, locale: Locale = .current) -> [(label: String, items: [T])] {
        // The words are made once a day, not once an item: a date formatter is slow and a feed is a thousand stories.
        var out: [(label: String, items: [T])] = [], day: Date?
        for i in items {
            let d = calendar.startOfDay(for: Date(timeIntervalSince1970: Double(at(i))))
            if d == day { out[out.count - 1].items.append(i) } else { out.append((label(at(i), now: now, calendar: calendar, locale: locale), [i])); day = d }
        }
        return out
    }

    /// The items in runs of the same month, "December 2025", in the order given.
    public static func months<T>(_ items: [T], at: (T) -> Int64, calendar: Calendar = .current, locale: Locale = .current) -> [(label: String, items: [T])] {
        let f = DateFormatter(); f.calendar = calendar; f.timeZone = calendar.timeZone; f.locale = locale; f.setLocalizedDateFormatFromTemplate("MMMMyyyy")
        var out: [(label: String, items: [T])] = [], month: DateComponents?
        for i in items {
            let d = Date(timeIntervalSince1970: Double(at(i))), m = calendar.dateComponents([.year, .month], from: d)
            if m == month { out[out.count - 1].items.append(i) } else { out.append((f.string(from: d), [i])); month = m }
        }
        return out
    }
}

extension FeedModel {
    /// The line under a feed card: "New release", the first fan the person follows with how many more, else how many bought it.
    public static func story(_ item: FeedItem, _ following: Set<Int64>, names: [Int64: String]) -> String {
        let line = line(item, following)
        if line.newRelease { return "New release" }
        let mine = item.fans.split(separator: ",").compactMap { Int64($0) }.filter(following.contains)
        if let first = mine.first {
            guard let name = names[first], !name.isEmpty else { return "\(mine.count) you follow" }
            return mine.count > 1 ? "\(name) and \(mine.count - 1) you follow" : name
        }
        return line.supporters == 0 ? "" : line.supporters == 1 ? "1 buyer" : "\(line.supporters.formatted()) buyers"
    }
}
