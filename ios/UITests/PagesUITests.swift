import XCTest

/// The Pages half in the gallery: each control with behaviour, pressed, and the probe says what it did.
nonisolated final class PagesUITests: XCTestCase {
    @MainActor private func open(_ name: String) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-gallery", name]
        app.launch()
        return app
    }
    @MainActor private func any(_ app: XCUIApplication, _ label: String) -> XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: "label == %@ AND elementType != %d", label, XCUIElement.ElementType.staticText.rawValue)).firstMatch }
    @MainActor private func probe(_ app: XCUIApplication) -> String { app.descendants(matching: .any)["probe"].label }
    @MainActor private func expectProbe(_ app: XCUIApplication, _ text: String, file: StaticString = #filePath, line: UInt = #line) {
        let p = app.descendants(matching: .any)["probe"]
        let ok = NSPredicate(format: "label == %@", text)
        XCTAssertEqual(XCTWaiter().wait(for: [expectation(for: ok, evaluatedWith: p)], timeout: 5), .completed, "probe was '\(p.label)'", file: file, line: line)
    }

    @MainActor func testHomePressesWork() {
        let app = open("Home")
        app.buttons["Settings"].tap(); expectProbe(app, "admin")
        any(app, "Search Bandcamp").tap(); expectProbe(app, "search")
        app.buttons["Play the feed"].tap(); expectProbe(app, "playFeed")
        app.buttons["Play For you"].tap(); expectProbe(app, "playForYou")
    }

    /// Decision 6: one setting for every radio, three choices, the chosen one said.
    @MainActor func testSettingsRadioStart() {
        let app = open("Admin")
        XCTAssertTrue(app.staticTexts["Radio albums start on"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Popular track, chosen"].exists && app.buttons["Default"].exists)
        app.buttons["Closest to the radio"].tap(); expectProbe(app, "radio Closest to the radio")
        XCTAssertTrue(app.buttons["Closest to the radio, chosen"].waitForExistence(timeout: 3))
    }

    @MainActor func testPlayerSaysHowTheLeadTrackWasChosen() {
        let app = open("PlayerFit")
        XCTAssertTrue(app.staticTexts["Best fit · from an album"].waitForExistence(timeout: 5))
    }

    @MainActor func testRadioSearchAndPress() {
        let app = open("Radio")
        let field = app.textFields["Find a radio"]
        field.tap(); field.typeText("night")
        XCTAssertTrue(app.buttons["Clear the search"].firstMatch.waitForExistence(timeout: 3))
        app.buttons["Clear the search"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Your usual"].waitForExistence(timeout: 3))
        app.buttons["Show others"].tap(); expectProbe(app, "others")
        any(app, "Your radios, 4 from your collection").tap(); expectProbe(app, "yours")
    }

    @MainActor func testRadioNothingOffersClear() {
        let app = open("RadioNothing")
        XCTAssertTrue(app.buttons["Clear the search"].firstMatch.waitForExistence(timeout: 3))
    }

    @MainActor func testSearchChipsAndTrack() {
        let app = open("Search")
        any(app, "Tracks").tap(); expectProbe(app, "chip tracks")
        any(app, "Play Salt and copper").tap(); expectProbe(app, "track 11")
        app.buttons["Add Harbour lights to a playlist"].firstMatch.tap(); expectProbe(app, "add 10")
    }

    /// A long press's items have names for VoiceOver, and their icons do not hide them.
    @MainActor func testLongPressMenusHaveNames() {
        var app = open("Search")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Slow Signals'")).firstMatch.press(forDuration: 1.5)
        XCTAssertTrue(app.buttons["More like this, Slow Signals"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Share Slow Signals"].firstMatch.exists)
        app = open("Album")
        let add = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Add ' AND label ENDSWITH ' to a playlist'")).element(boundBy: 1)
        XCTAssertTrue(add.waitForExistence(timeout: 5)); let title = String(add.label.dropFirst(4).dropLast(14))
        add.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).withOffset(CGVector(dx: -200, dy: 0)).press(forDuration: 1.5)
        XCTAssertTrue(app.buttons["Share \(title), track"].firstMatch.waitForExistence(timeout: 5))
    }

    @MainActor func testHistoryAndFans() {
        let h = open("History")
        XCTAssertTrue(h.staticTexts["History"].firstMatch.waitForExistence(timeout: 3))
        h.buttons.matching(NSPredicate(format: "label CONTAINS 'Marlow Quay'")).firstMatch.tap()
        expectProbe(h, "open a0")
        let f = open("Fans")
        let remove = f.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Remove'")).firstMatch
        XCTAssertTrue(remove.waitForExistence(timeout: 3))
        remove.tap(); expectProbe(f, "remove 1")
    }

    @MainActor func testAlbumPlayAll() {
        let app = open("Album")
        app.buttons["Play"].firstMatch.tap(); expectProbe(app, "playAll")
    }

    @MainActor func testPlayerControlsAndCoverTurns() {
        let app = open("Player")
        app.buttons["Next"].tap(); expectProbe(app, "next")
        app.buttons["Queue"].tap(); expectProbe(app, "queue")
        app.buttons["Collapse the player"].tap(); expectProbe(app, "collapse")
        app.buttons["Cover of Slow Signals"].tap()
        XCTAssertTrue(app.buttons["Show the cover"].waitForExistence(timeout: 3))
        app.buttons["Show the cover"].tap()
        XCTAssertTrue(app.buttons["Cover of Slow Signals"].waitForExistence(timeout: 3))
    }

    @MainActor func testPlayerGestures() {
        let app = open("Player")
        let cover = app.buttons["Cover of Slow Signals"]
        func drag(_ a: CGFloat, _ b: CGFloat) { cover.coordinate(withNormalizedOffset: CGVector(dx: a, dy: 0.5)).press(forDuration: 0.1, thenDragTo: cover.coordinate(withNormalizedOffset: CGVector(dx: b, dy: 0.5))) }
        drag(0.9, 0.1); expectProbe(app, "next")
        drag(0.1, 0.9); expectProbe(app, "previous")
        let scrub = app.descendants(matching: .any)["Position"]
        scrub.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap(); expectProbe(app, "seek")
    }

    @MainActor func testQueueDrag() {
        let app = open("Queue")
        let w = app.windows.firstMatch
        w.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.204)).press(forDuration: 0.6, thenDragTo: w.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.46)))
        expectProbe(app, "move 0 4")
    }

    @MainActor func testOnlyTheScrubberRedrawsOnATick() {
        let app = open("PlayerTicking")
        let r = app.descendants(matching: .any)["renders"]
        XCTAssertTrue(r.waitForExistence(timeout: 5))
        func counts() -> [String: Int] {
            Dictionary(uniqueKeysWithValues: r.label.split(separator: " ").compactMap { p -> (String, Int)? in
                let kv = p.split(separator: "="); return kv.count == 2 ? (String(kv[0]), Int(kv[1]) ?? -1) : nil })
        }
        let a = counts()
        Thread.sleep(forTimeInterval: 3)
        let b = counts()
        XCTAssertEqual(a["top"], b["top"]); XCTAssertEqual(a["bottom"], b["bottom"])
        XCTAssertGreaterThan(b["scrub"] ?? 0, a["scrub"] ?? 0)
    }

    @MainActor func testMisfitSendsCleanedReason() {
        let app = open("Misfit")
        let field = app.textFields.firstMatch
        field.tap(); field.typeText("  not   a disco record ")
        app.buttons["Report"].tap(); expectProbe(app, "send not a disco record")
    }

    @MainActor func testMisfitCancelAndEmptyReason() {
        let app = open("Misfit")
        app.buttons["Report"].tap(); expectProbe(app, "send -")
        app.buttons["Cancel"].tap(); expectProbe(app, "dismiss")
    }

    @MainActor func testQueueRemoveAndClear() {
        let app = open("Queue")
        app.buttons["Remove Salt and copper"].tap(); expectProbe(app, "remove 1")
        app.buttons["Clear"].tap(); expectProbe(app, "clear")
    }

    @MainActor func testAdminTokenFieldIsSecureAndClearedOnConnect() {
        let app = open("AdminAsking")
        let field = app.secureTextFields["Paste your token"]
        XCTAssertTrue(field.waitForExistence(timeout: 3))
        field.tap(); field.typeText("abc123")
        app.buttons["Connect"].tap(); expectProbe(app, "connect 6")
        XCTAssertFalse((field.value as? String ?? "").contains("abc123"))
    }

    @MainActor func testAdminActions() {
        let app = open("Admin")
        app.buttons["Reset pacing"].tap(); expectProbe(app, "reset")
        any(app, "Refresh the feed in the background").coordinate(withNormalizedOffset: CGVector(dx: 0.88, dy: 0.5)).tap(); expectProbe(app, "background true")
        app.buttons["Log out of Bandcamp"].tap(); expectProbe(app, "logOut")
    }

    @MainActor func testLapsedLogIn() {
        let app = open("Lapsed")
        XCTAssertTrue(app.buttons["Log in"].waitForExistence(timeout: 3))
    }
}
