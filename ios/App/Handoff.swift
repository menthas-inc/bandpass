import Foundation

/// What the share sheet hands the app: the shared text and what to do with it, in the group both can read, taken once.
enum Handoff {
    enum Ask: String { case open, like }
    static var group: UserDefaults? { UserDefaults(suiteName: "group.dev.bandpass") }

    static func put(_ text: String, _ ask: Ask) { group?.set(["text": String(text.prefix(4000)), "ask": ask.rawValue], forKey: "shared") }
    static func take() -> (text: String, ask: Ask)? {
        guard let d = group?.dictionary(forKey: "shared"), let text = d["text"] as? String, let ask = (d["ask"] as? String).flatMap(Ask.init) else { return nil }
        group?.removeObject(forKey: "shared")
        return (text, ask)
    }
}
