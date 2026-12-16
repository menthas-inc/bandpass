import CryptoKit
import Foundation
import Testing
import BPModel
@testable import BPSync

/// Spec 006: where the phone keeps the sync's token and standing, and the heard table's first-heard rule. Ported from SyncStoreTest.kt, whose Room and DataStore halves are
/// BPData's: here the sealing (KeychainBox with an injected key, as the Kotlin test injects a box) and the first-heard rule as the Device stand-in keeps it.
@Suite struct SyncStoreTests {
    let token = "bp_" + String(repeating: "a", count: 40) + "xyz"
    let key = SymmetricKey(size: .bits256)

    @Test func theTokenRestsSealed_andOnlyTheSameKeyOpensIt() throws {
        let box = KeychainBox(key: { [key] in key })
        let sealed = try #require(box.seal(token))
        #expect(!sealed.contains(token)); #expect(sealed != token)
        #expect(box.open(sealed) == token)
        // The layout is the Android one: Base64 of a 12-byte IV, the cipher text and a 16-byte tag.
        let raw = try #require(Data(base64Encoded: sealed)); #expect(raw.count == 12 + token.utf8.count + 16)
        #expect(box.seal(token) != sealed)                                               // a fresh IV each time
        #expect(KeychainBox(key: { SymmetricKey(size: .bits256) }).open(sealed) == nil)  // another key (a restore onto another device) cannot open it
        #expect(box.open("not base64!") == nil); #expect(box.open("") == nil); #expect(box.open(Data(raw.dropLast()).base64EncodedString()) == nil)
        var flipped = raw; flipped[20] ^= 1; #expect(box.open(flipped.base64EncodedString()) == nil)
    }

    @Test func aTokenThatCannotBeSealedIsNotKept() async {
        // No key (the Keychain refused): nothing is sealed, so a store built on the box keeps no token, as Settings does.
        let box = KeychainBox(key: { nil })
        #expect(box.seal(token) == nil); #expect(box.open("AAAA") == nil)
    }

    @Test func aKeyHeardTwiceKeepsItsFirstTime_andSinceReadsWhatCameAfter() async {
        let d = Device()
        await d.add([Heard(key: "a1", at: 100), Heard(key: "t2", at: 200)])
        await d.add([Heard(key: "a1", at: 999), Heard(key: "a3", at: 300)])
        #expect(d.heardKeys == ["a1", "t2", "a3"])
        let after150: [Heard] = await d.since(afterMs: 150), after999: [Heard] = await d.since(afterMs: 999)
        #expect(after150.sorted { $0.at < $1.at } == [Heard(key: "t2", at: 200), Heard(key: "a3", at: 300)])
        #expect(after999 == [])                                       // a1 kept 100, not 999
    }
}
