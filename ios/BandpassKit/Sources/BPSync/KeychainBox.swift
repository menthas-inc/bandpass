import CryptoKit
import Foundation
import Security
import BPModel

/// How the sync's token rests on the phone (spec 006 AC-9, SYNC-24): sealed, so the preferences file never holds it as text.
///
/// Design: the Keychain holds a 256-bit AES key (a generic password item, accessible after first unlock, this device only, not synchronised) and the token is sealed under it
/// with AES-GCM as the Android Keystore box does: Base64 of the 12-byte IV, the cipher text and the 16-byte tag. The sealed text goes where the preferences kept it. This keeps
/// `TokenBox` as BPModel declares it (the store holds text) and has the same failure as Android's: a restore onto another device brings the sealed text but not the key (this
/// device only), `open` answers nil, and the sync asks for the token again.
public struct KeychainBox: TokenBox {
    private let key: @Sendable () -> SymmetricKey?

    /// `key`: where the sealing key comes from; the Keychain's by default, a fixed one in a test.
    public init(key: @escaping @Sendable () -> SymmetricKey? = KeychainBox.keychainKey) { self.key = key }

    public func seal(_ token: String) -> String? {
        guard let k = key(), let box = try? AES.GCM.seal(Data(token.utf8), using: k), let combined = box.combined else { return nil }
        return combined.base64EncodedString()
    }

    public func open(_ sealed: String) -> String? {
        guard let k = key(), let raw = Data(base64Encoded: sealed), let box = try? AES.GCM.SealedBox(combined: raw), let plain = try? AES.GCM.open(box, using: k) else { return nil }
        return String(data: plain, encoding: .utf8)
    }

    // MARK: The Keychain, kept thin: untested under `swift test` (no entitlement), and the first paste on the phone is its check.

    private static let service = "dev.bandpass.sync", account = "bandpass-sync"
    private static let lock = NSLock()

    @Sendable public static func keychainKey() -> SymmetricKey? {
        lock.lock(); defer { lock.unlock() }
        var query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account, kSecAttrSynchronizable as String: false]
        #if os(iOS)
        query[kSecUseDataProtectionKeychain as String] = true
        #endif
        func read() -> (status: OSStatus, key: SymmetricKey?) {
            var found: CFTypeRef?
            let status = SecItemCopyMatching(query.merging([kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]) { $1 } as CFDictionary, &found)
            return (status, (found as? Data).flatMap { $0.count == 32 ? SymmetricKey(data: $0) : nil })
        }
        let first = read()
        if let k = first.key { return k }
        guard first.status == errSecItemNotFound else { return nil }
        let fresh = SymmetricKey(size: .bits256)
        let item = query.merging([kSecValueData as String: fresh.withUnsafeBytes { Data($0) }, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { $1 }
        switch SecItemAdd(item as CFDictionary, nil) {
        case errSecSuccess: return fresh
        case errSecDuplicateItem: return read().key        // another process (the share extension) made it first
        default: return nil
        }
    }
}
