import BPModel
import Foundation
import Testing
@testable import BPData

/// 039: a queue a row, the volume, and the small file the app writes whole.
struct MacFilesTests {
    @Test func aQueueIsSavedUnderItsRowAndOnlyThatRowGoes() async {
        let db = memoryDb()
        await db.play.putQueue(QueueRow(id: 0, state: "phone")); await db.play.putQueue(QueueRow(id: 4, state: "four")); await db.play.putQueue(QueueRow(id: 5, state: "five"))
        let (phone, four, none) = (await db.play.queue(), await db.play.queue(4), await db.play.queue(9))
        #expect(phone?.state == "phone" && four?.state == "four" && none == nil)
        await db.play.dropQueue(4)
        let (gone, five, still) = (await db.play.queue(4), await db.play.queue(5), await db.play.queue(0))
        #expect(gone == nil && five?.state == "five" && still?.state == "phone")
    }

    @Test func theVolumeDefaultsToFullAndIsKept() async {
        let file = tempDir().appendingPathComponent("settings.json")
        #expect(await first(Settings(file: file, box: PlainBox()).volume()) == 1)
        await Settings(file: file, box: PlainBox()).volume(0.3)
        #expect(await first(Settings(file: file, box: PlainBox()).volume()) == 0.3)
    }

    @Test func filesAreWrittenWholeAndReadBack() {
        let file = tempDir().appendingPathComponent("tabs.json")
        #expect(Files.write("one", to: file) && Files.write("two", to: file) && Files.read(file) == "two")
    }
}
