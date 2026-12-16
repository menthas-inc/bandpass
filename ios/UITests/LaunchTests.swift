import XCTest

nonisolated final class LaunchTests: XCTestCase {
    @MainActor func testOpens() {
        let app = XCUIApplication()
        app.launch()
        XCTAssertEqual(app.state, .runningForeground)
    }
}
