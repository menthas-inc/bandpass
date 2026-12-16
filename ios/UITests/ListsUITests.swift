import XCTest

/// The list screens in the gallery: each control is pressed and what the screen handed its closure is read back from the `log` element.
nonisolated final class ListsUITests: XCTestCase {
    @MainActor private func open(_ name: String) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-gallery", name]
        app.launch()
        return app
    }

    @MainActor private func log(_ app: XCUIApplication) -> String { app.staticTexts["log"].label }

    /// Waits for the log to say `text`: a press reaches its closure a moment later.
    @MainActor private func said(_ app: XCUIApplication, _ text: String, file: StaticString = #filePath, line: UInt = #line) {
        let p = NSPredicate(format: "label CONTAINS %@", text)
        let ok = XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: p, object: app.staticTexts["log"])], timeout: 5) == .completed
        XCTAssertTrue(ok, "log is '\(log(app))', wanted '\(text)'", file: file, line: line)
    }

    @MainActor private func tap(_ app: XCUIApplication, _ label: String, file: StaticString = #filePath, line: UInt = #line) {
        let b = app.buttons[label].firstMatch
        XCTAssertTrue(b.waitForExistence(timeout: 5), "no button '\(label)'", file: file, line: line)
        b.tap()
    }

    // MARK: Feed

    @MainActor func testFeedRowControls() {
        let app = open("Feed")
        tap(app, "Play Salt Lamp Hours"); said(app, "play Salt Lamp Hours")
        tap(app, "More like this, Salt Lamp Hours"); said(app, "like Salt Lamp Hours")
        tap(app, "Mark Salt Lamp Hours as heard"); said(app, "heard Salt Lamp Hours")
        tap(app, "Wishlist Salt Lamp Hours, not on your wishlist"); said(app, "heart Salt Lamp Hours")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Salt Lamp Hours, Mira Calder'")).firstMatch.tap(); said(app, "open Salt Lamp Hours")
        tap(app, "Refresh the feed"); said(app, "refresh")
        tap(app, "Older stories not loaded · Load"); said(app, "load")
    }

    @MainActor func testFeedPausesThePlayingRow() {
        let app = open("Feed")
        tap(app, "Pause Nine Rooms"); said(app, "play Nine Rooms")
    }

    @MainActor func testFeedChipsAndRange() {
        let app = open("Feed")
        let unheard = app.switches["Unheard only, 8"]
        XCTAssertTrue(unheard.waitForExistence(timeout: 5))
        unheard.tap()
        XCTAssertTrue(app.switches.matching(NSPredicate(format: "label BEGINSWITH 'Unheard only' AND value == 'On'")).firstMatch.waitForExistence(timeout: 3))
        tap(app, "24h")
        XCTAssertTrue(app.buttons["24h"].isSelected)
        XCTAssertFalse(app.buttons["All"].isSelected)
    }

    @MainActor func testFeedSheetOrderAndRebuild() {
        let app = open("Feed")
        tap(app, "Order: Newest first. Sort and filter")
        XCTAssertTrue(app.navigationBars["Sort and filter"].waitForExistence(timeout: 5))
        tap(app, "Supporters")
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS 'chosen'")).firstMatch.waitForExistence(timeout: 3))
        tap(app, "Rebuild feed"); said(app, "rebuild")
    }

    @MainActor func testFeedSheetResetClearsFilters() {
        let app = open("Feed-filters")
        // The switch is named once; its count and state are its value.
        app.switches.matching(NSPredicate(format: "label == 'Unheard only' AND value BEGINSWITH '8'")).firstMatch.tap()
        tap(app, "Reset the order, range and filters")
        XCTAssertTrue(app.switches.matching(NSPredicate(format: "label == 'Unheard only' AND value ENDSWITH 'Off'")).firstMatch.waitForExistence(timeout: 3))
    }

    @MainActor func testFeedFilteredToNothingClears() {
        let app = open("Feed-nothing")
        XCTAssertTrue(app.staticTexts["Nothing left under these filters"].waitForExistence(timeout: 5))
        tap(app, "Clear filters")
        XCTAssertTrue(app.buttons["Play Salt Lamp Hours"].waitForExistence(timeout: 5))
    }

    @MainActor func testFeedStatesSayTheirWords() {
        var app = open("Feed-empty")
        XCTAssertTrue(app.staticTexts["Nothing in your feed yet"].waitForExistence(timeout: 5))
        tap(app, "Refresh"); said(app, "refresh")
        app = open("Feed-failed")
        tap(app, "Retry"); said(app, "retry")
        app = open("Feed-walk")
        XCTAssertTrue(app.staticTexts["Reading back · 3 of 45 days"].waitForExistence(timeout: 5))
        tap(app, "Stop"); said(app, "stop")
    }

    @MainActor func testFeedScenes() {
        let app = open("Feed-scenes")
        let chip = app.switches["Tape loops, 7"]
        XCTAssertTrue(chip.waitForExistence(timeout: 5))
        // The scenes follow the filters in one scrolling row.
        let row = app.switches["Unheard only, 8"]
        row.swipeLeft()
        chip.tap(); said(app, "scene s2")
        chip.swipeLeft()
        tap(app, "More scenes, 3"); said(app, "scenes more")
    }

    @MainActor func testFeedTasteLineRetries() {
        let app = open("Feed-taste")
        tap(app, "Try again"); said(app, "taste retry")
    }

    // MARK: For you, Like this, a radio

    @MainActor func testForYouRowAndFilters() {
        let app = open("For-you")
        tap(app, "Play Salt Lamp Hours"); said(app, "play Salt Lamp Hours")
        tap(app, "More like this, Salt Lamp Hours"); said(app, "like Salt Lamp Hours")
        let chip = app.switches.matching(NSPredicate(format: "label BEGINSWITH 'New to me'")).firstMatch
        chip.tap()
        XCTAssertTrue(app.switches.matching(NSPredicate(format: "label BEGINSWITH 'New to me' AND value == 'On'")).firstMatch.waitForExistence(timeout: 3))
    }

    @MainActor func testForYouSwipeHidesNotForMe() {
        let app = open("For-you")
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Salt Lamp Hours, Mira Calder'")).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        row.swipeLeft()
        tap(app, "Not for me"); said(app, "hide Salt Lamp Hours")
    }

    @MainActor func testForYouStatesOfferRetry() {
        var app = open("For-you-failed")
        tap(app, "Retry"); said(app, "retry")
        app = open("For-you-nothing")
        tap(app, "Clear filters")
        XCTAssertTrue(app.buttons["Play Salt Lamp Hours"].waitForExistence(timeout: 5))
    }

    @MainActor func testLikeThisOrderSheet() {
        let app = open("Like-this")
        tap(app, "Retry"); said(app, "retry")
        tap(app, "Filters")
        XCTAssertTrue(app.staticTexts["Order"].waitForExistence(timeout: 5))
        tap(app, "Your taste"); said(app, "order taste true")
        tap(app, "Show every scene"); said(app, "scenes none")
    }

    // MARK: Spec 036: Albums start on

    /// AC-10: the choice is one of the list's offers and a filter's Reset leaves it.
    @MainActor func testStartChoiceStaysThroughAFilterReset() {
        let app = open("Like-this-start")
        XCTAssertTrue(app.staticTexts["Albums start on"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Best fit, chosen"].exists)
        for offered in ["First", "Featured", "Your taste"] { XCTAssertTrue(app.buttons[offered].exists, offered) }
        tap(app, "Featured"); said(app, "start Featured")
        XCTAssertTrue(app.buttons["Featured, chosen"].waitForExistence(timeout: 3))
        XCTAssertFalse(app.buttons["Best fit, chosen"].exists)
        app.switches.matching(NSPredicate(format: "label == 'Unheard only'")).firstMatch.tap()
        tap(app, "Reset the filters")
        XCTAssertTrue(app.switches.matching(NSPredicate(format: "label == 'Unheard only' AND value ENDSWITH 'Off'")).firstMatch.waitForExistence(timeout: 3))
        XCTAssertTrue(app.buttons["Featured, chosen"].exists, "Reset took the choice with it")
    }

    /// AC-11: off the server only First and Featured are offered, and a list with no picks says so.
    @MainActor func testStartOfflineOffersTwoAndSaysNoPicks() {
        let app = open("Like-this-start-offline")
        XCTAssertTrue(app.staticTexts["Albums start on"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["First"].exists && app.buttons["Featured, chosen"].exists)
        XCTAssertFalse(app.buttons["Your taste"].exists || app.buttons["Best fit"].exists)
        XCTAssertTrue(app.staticTexts["No picks yet. Albums start on their featured track."].exists)
    }

    @MainActor func testFeedSheetHasTheGroupAndARadiosOwnSheetHasNone() {
        let app = open("Feed-start")
        XCTAssertTrue(app.staticTexts["Albums start on"].waitForExistence(timeout: 5))
        tap(app, "First"); said(app, "start First")
        let radio = open("For-you-filters")
        XCTAssertTrue(radio.staticTexts["Filters"].waitForExistence(timeout: 5))
        XCTAssertFalse(radio.staticTexts["Albums start on"].exists)
    }

    @MainActor func testArtistStartMenuBesideTheOrder() {
        let app = open("Artist-start")
        tap(app, "Order: Albums start on: Featured. Change the order")
        tap(app, "First"); said(app, "start First")
        XCTAssertTrue(app.staticTexts["No picks yet. Albums start on their featured track."].exists)
        XCTAssertTrue(app.buttons["Order: Albums start on: First. Change the order"].waitForExistence(timeout: 3))
    }

    @MainActor func testOwnedStartMenu() {
        let app = open("Collection-Owned-start")
        tap(app, "Order: Albums start on: Featured. Change the order")
        tap(app, "Your taste"); said(app, "start Your taste")
    }

    @MainActor func testRadioPageHead() {
        let app = open("Radio-page")
        tap(app, "Play this radio")
        tap(app, "Filters")
        tap(app, "Newest"); said(app, "choose 1")
    }

    // MARK: Collection

    @MainActor func testOwnedGridControls() {
        let app = open("Collection-Owned")
        tap(app, "Play Salt Lamp Hours"); said(app, "play Salt Lamp Hours")
        tap(app, "Mira Calder"); said(app, "artist Mira Calder")
        tap(app, "Order: Purchase order. Change the order")
        tap(app, "Supporters")
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Order: Supporters'")).firstMatch.waitForExistence(timeout: 3))
    }

    @MainActor func testOwnedStates() {
        var app = open("Collection-Owned-reading")
        XCTAssertTrue(app.staticTexts["Reading 300 of 1,646"].waitForExistence(timeout: 5))
        tap(app, "Stop"); said(app, "stop")
        app = open("Collection-Owned-more")
        tap(app, "Read the next 800"); said(app, "read next")
        app = open("Collection-Owned-empty")
        XCTAssertTrue(app.staticTexts["Nothing owned yet"].waitForExistence(timeout: 5))
        app = open("Collection-Owned-failed")
        tap(app, "Retry"); said(app, "retry")
        app = open("Collection-Owned-nothing")
        tap(app, "Clear filters")
        XCTAssertTrue(app.buttons["Play Salt Lamp Hours"].waitForExistence(timeout: 5))
    }

    @MainActor func testWishlistRows() {
        let app = open("Collection-Wishlist")
        tap(app, "Play Salt Lamp Hours"); said(app, "play Salt Lamp Hours")
        tap(app, "Mira Calder"); said(app, "artist Mira Calder")
        tap(app, "More like this, Salt Lamp Hours"); said(app, "like Salt Lamp Hours")
        XCTAssertFalse(app.buttons["Play Nine Rooms"].isEnabled, "a row with no featured track plays nothing")
    }

    @MainActor func testWishlistEmpty() {
        let app = open("Collection-Wishlist-empty")
        XCTAssertTrue(app.staticTexts["Your wishlist is empty"].waitForExistence(timeout: 5))
    }

    // MARK: Playlists

    @MainActor func testPlaylistsCreateAndOpen() {
        let app = open("Collection-Playlists")
        let create = app.buttons["Create"]
        XCTAssertTrue(create.waitForExistence(timeout: 5))
        XCTAssertFalse(create.isEnabled, "Create waits for a name")
        let field = app.textFields["New playlist name"]
        field.tap(); field.typeText("Evening walk")
        XCTAssertTrue(create.isEnabled)
        create.tap(); said(app, "create Evening walk")
        XCTAssertEqual(field.value as? String, "New playlist", "the field empties after Create")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Late night'")).firstMatch.tap(); said(app, "open Late night")
    }

    @MainActor func testPlaylistsRenameAndDelete() {
        let app = open("Collection-Playlists")
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Songs to learn'")).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        row.press(forDuration: 1)
        tap(app, "Put on the player"); said(app, "pin p0,p1,p3")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Wedding'")).firstMatch.press(forDuration: 1)
        tap(app, "Delete")
        tap(app, "Delete")
        said(app, "delete Wedding")
    }

    @MainActor func testPlaylistsEmpty() {
        let app = open("Collection-Playlists-empty")
        XCTAssertTrue(app.staticTexts["No playlists yet. Name one above, or add a track from the player or an album."].waitForExistence(timeout: 5))
    }

    @MainActor func testFollowingRows() {
        let app = open("Collection-Following")
        tap(app, "Order: Followed most recently. Change the order")
        tap(app, "Name")
        XCTAssertTrue(app.buttons["Order: Name. Change the order"].waitForExistence(timeout: 3))
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'The Slow Harbour'")).firstMatch.tap()
        said(app, "open The Slow Harbour")
    }

    @MainActor func testFollowingEmpty() {
        let app = open("Collection-Following-empty")
        XCTAssertTrue(app.staticTexts["You don't follow anyone yet"].waitForExistence(timeout: 5))
    }

    // MARK: One playlist and the add sheet

    @MainActor func testPlaylistRows() {
        let app = open("Playlist")
        tap(app, "Play"); said(app, "play 0")
        tap(app, "Remove Hollow Pines from Late night"); said(app, "remove Hollow Pines")
        let gone = app.buttons["Remove Hollow Pines from Late night"]
        XCTAssertFalse(gone.waitForExistence(timeout: 2))
    }

    @MainActor func testPlaylistUnavailableRowCannotBePressed() {
        let app = open("Playlist")
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Paper Weather'")).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        XCTAssertFalse(row.isEnabled)
    }

    @MainActor func testPlaylistMenuRenamesAndDeletes() {
        let app = open("Playlist")
        tap(app, "Playlist options")
        tap(app, "Delete")
        tap(app, "Delete"); said(app, "delete")
    }

    @MainActor func testPlaylistStates() {
        var app = open("Playlist-empty")
        XCTAssertTrue(app.staticTexts["Nothing in this playlist yet. Add tracks from the player or an album."].waitForExistence(timeout: 5))
        app = open("Playlist-loading")
        XCTAssertTrue(app.staticTexts["Opening…"].waitForExistence(timeout: 5))
        app = open("Playlist-gone")
        XCTAssertTrue(app.staticTexts["This playlist is gone"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["Playlist options"].exists)
    }

    @MainActor func testAddSheetTogglesAndCreates() {
        let app = open("Add-to-playlist")
        XCTAssertTrue(app.staticTexts["Add to playlist"].waitForExistence(timeout: 5))
        let late = app.switches.matching(NSPredicate(format: "label BEGINSWITH 'Late night'")).firstMatch
        XCTAssertEqual(late.value as? String, "In this playlist")
        let walking = app.switches.matching(NSPredicate(format: "label BEGINSWITH 'Walking'")).firstMatch
        XCTAssertEqual(walking.value as? String, "1 of 3 in this playlist")
        walking.tap(); said(app, "toggle Walking")
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Added to Walking'")).firstMatch.waitForExistence(timeout: 3))
        tap(app, "Undo"); said(app, "undo")
        let field = app.textFields["New playlist name"]
        field.tap(); field.typeText("Fresh")
        // iOS 27 drops a tap that lands within half a second of the last key, sooner than a hand gets there.
        Thread.sleep(forTimeInterval: 1)
        app.buttons["Create"].tap(); said(app, "create Fresh")
    }

    // MARK: Artist, label, fan

    @MainActor func testArtistPage() {
        let app = open("Artist")
        tap(app, "Play all"); said(app, "play all")
        tap(app, "More like this, Mira Calder"); said(app, "like page")
        tap(app, "Play Salt Lamp Hours"); said(app, "play Salt Lamp Hours")
        XCTAssertTrue(app.images.matching(NSPredicate(format: "label == 'owned'")).count + app.otherElements.matching(NSPredicate(format: "label == 'owned'")).count > 0)
    }

    @MainActor func testArtistStates() {
        var app = open("Artist-loading")
        XCTAssertTrue(app.staticTexts["No releases here yet"].waitForExistence(timeout: 5))
        app = open("Artist-nothing")
        tap(app, "Clear filters")
        XCTAssertTrue(app.buttons["Play Salt Lamp Hours"].waitForExistence(timeout: 5))
    }

    /// The label's rows hold Share, as Android's (BAND-12).
    @MainActor func testLabelRowShares() {
        let app = open("Label")
        let row = app.buttons["Salt Lamp Hours"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        row.press(forDuration: 1.5)
        XCTAssertTrue(app.buttons["More like this, Salt Lamp Hours"].firstMatch.exists)
        tap(app, "Share Salt Lamp Hours"); said(app, "share Salt Lamp Hours")
    }

    @MainActor func testLabelPageRoster() {
        let app = open("Label")
        // The roster's chip sits above the releases; a release's artist link has the same name.
        let all = app.buttons.matching(NSPredicate(format: "label == 'Lumen Parade'")).allElementsBoundByIndex
        all.min { $0.frame.minY < $1.frame.minY }!.tap(); said(app, "roster Lumen Parade")
        tap(app, "Play Salt Lamp Hours"); said(app, "play Salt Lamp Hours")
        XCTAssertFalse(app.buttons["Play all"].exists, "a label has no Play all")
    }

    @MainActor func testFanPage() {
        let app = open("Fan-page")
        tap(app, "Follow on Bandcamp"); said(app, "follow")
        tap(app, "Play all"); said(app, "play all")
        tap(app, "Download the rest"); said(app, "more")
        tap(app, "Play Salt Lamp Hours"); said(app, "play Salt Lamp Hours")
    }

    @MainActor func testFanPageDownloading() {
        let app = open("Fan-page-loading")
        XCTAssertTrue(app.staticTexts["180/412 downloaded"].waitForExistence(timeout: 5))
        tap(app, "Stop"); said(app, "stop")
    }
}
