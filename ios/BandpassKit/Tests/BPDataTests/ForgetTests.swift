import BPModel
import Testing
@testable import BPData

/// 039 AC-50: a log out on the Mac takes what was read from Bandcamp and leaves the person's own.
@Suite struct ForgetTests {
    @Test(.timeLimit(.minutes(1))) func aLogOutEmptiesWhatWasReadAndNothingElse() async {
        let db = memoryDb()
        let all = await db.texts("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'room_%' AND name <> 'android_metadata'")
        // A table added later has to be put on one side or the other.
        #expect(Set(all) == Set(Database.read + Database.own))
        for t in all {
            let n = await db.texts("SELECT name FROM pragma_table_info('\(t)')").count
            await db.run("INSERT INTO `\(t)` VALUES (\(Array(repeating: "1", count: n).joined(separator: ",")))")
            #expect(await db.count("SELECT COUNT(*) FROM `\(t)`") == 1, "\(t)")
        }
        // A page that watches a list sees it empty.
        var feed = await db.feed.runsFlow().makeAsyncIterator()
        #expect(await feed.next()?.count == 1)
        await db.forgetRead()
        #expect(await feed.next()?.count == 0)
        for t in Database.read { #expect(await db.count("SELECT COUNT(*) FROM `\(t)`") == 0, "\(t)") }
        for t in Database.own { #expect(await db.count("SELECT COUNT(*) FROM `\(t)`") == 1, "\(t)") }
    }
}
