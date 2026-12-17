import BPUI
import Observation

/// Where the person is on the Mac, kept minimal until the tabs come: one history. The phone's twin is ios/App/Nav.swift.
@MainActor @Observable final class Nav {
    var path: [Route] = []
    var choices: Choices? { nil }

    func go(_ r: Route) { path.append(r) }
    func back() { _ = path.popLast() }
    func startOver(guest: Bool) { path = [] }
    func showLike(_ id: String, from: String?) { path.append(.like(id)) }
}
