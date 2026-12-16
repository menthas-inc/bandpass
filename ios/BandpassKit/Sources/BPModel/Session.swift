// K/session/*. `Session` (the observable holder) and `Who` are BPHost's; LoginRules and its `Go` are BPHost's too.

/// Whether the Bandcamp session in the engine is good (feature spec item 2, AC-3). Never holds the session itself.
public enum SessionState: Sendable, Equatable, Hashable {
    case unknown
    case `in`(fanId: Int64)
    case lapsed
}
