import BPLogic
import BPModel
import Observation

/// What the person chose in one place to dig (039 AC-3): the phone has one, the Mac one a tab.
@Observable public final class Choices {
    public var selection: Selection
    public var recSelection: RecSelection
    /// 036: where each list's albums start.
    public var starts: [PickList: Start]
    public init(selection: Selection = Selection(), recSelection: RecSelection = RecSelection(), starts: [PickList: Start] = [:]) {
        self.selection = selection; self.recSelection = recSelection; self.starts = starts
    }
    /// A new tab begins with what was kept, and goes its own way from there.
    public func copy() -> Choices { Choices(selection: selection, recSelection: recSelection, starts: starts) }
}
