import Foundation
import SQLite3
import Synchronization

/// What went wrong, and nothing else: no SQL, no value, no message (BP-6). `operation` is one of our own fixed words.
public struct DatabaseError: Error, Sendable, Equatable {
    public let code: Int32
    public let operation: String
}

public enum SQLValue: Sendable, Equatable { case null, int(Int64), double(Double), text(String) }

/// What a statement can bind: the Kotlin entities' field types, and an optional of any of them.
public protocol SQLBindable: Sendable { var sqlValue: SQLValue { get } }
extension Int64: SQLBindable { public var sqlValue: SQLValue { .int(self) } }
extension Int: SQLBindable { public var sqlValue: SQLValue { .int(Int64(self)) } }
extension Bool: SQLBindable { public var sqlValue: SQLValue { .int(self ? 1 : 0) } }
extension Double: SQLBindable { public var sqlValue: SQLValue { .double(self) } }
extension String: SQLBindable { public var sqlValue: SQLValue { .text(self) } }
extension Optional: SQLBindable where Wrapped: SQLBindable { public var sqlValue: SQLValue { self?.sqlValue ?? .null } }

/// One result row, valid inside the mapping closure only. Columns are read by position.
public struct Row {
    let s: OpaquePointer
    public func int64(_ i: Int) -> Int64 { sqlite3_column_int64(s, Int32(i)) }
    public func int(_ i: Int) -> Int { Int(sqlite3_column_int64(s, Int32(i))) }
    public func bool(_ i: Int) -> Bool { sqlite3_column_int64(s, Int32(i)) != 0 }
    public func double(_ i: Int) -> Double { sqlite3_column_double(s, Int32(i)) }
    public func text(_ i: Int) -> String { sqlite3_column_text(s, Int32(i)).map { String(cString: $0) } ?? "" }
    public func isNull(_ i: Int) -> Bool { sqlite3_column_type(s, Int32(i)) == SQLITE_NULL }
    public func optText(_ i: Int) -> String? { isNull(i) ? nil : text(i) }
    public func optInt64(_ i: Int) -> Int64? { isNull(i) ? nil : int64(i) }
    public func optInt(_ i: Int) -> Int? { isNull(i) ? nil : int(i) }
}

/// Tables a write touched, collected by SQLite's update hook (a C callback, so a lock and not the actor).
private final class Dirty: Sendable {
    private let set = Mutex<Set<String>>([])
    func add(_ t: String) { set.withLock { _ = $0.insert(t) } }
    func take() -> Set<String> { set.withLock { let s = $0; $0 = []; return s } }
}

private let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

/// The phone's one SQLite connection (system library, no dependency), on its own actor. Prepared statements are cached;
/// `transaction` nests by joining; a failed statement is counted (`failures`, `lastError`) and gives nothing, and a
/// transaction that saw one rolls back, so no store throws a database error across a module line.
/// A change stream per table set stands in for Room's flows: `changes(of:)` fires once at subscribe, and coalesces.
public actor Database {
    nonisolated(unsafe) private var handle: OpaquePointer?
    private var statements: [String: OpaquePointer] = [:]
    private var depth = 0
    private let dirty = Dirty()
    private var subs: [Int: (tables: Set<String>, c: AsyncStream<Void>.Continuation)] = [:]
    private var nextSub = 0
    /// How many statements failed since open, and the last one's code. Read by the admin screen; never carries data.
    public private(set) var failures = 0
    public private(set) var lastError: DatabaseError?

    /// `path` nil: in memory. A file gets complete-until-first-user-authentication protection (a locked phone can still refresh in the
    /// background), WAL, and is kept out of backups (DATA-25). `migrations`: steps from version 0; a file newer than them is refused.
    public init(path: String? = nil, migrations: [[String]]? = nil) throws {
        let migrations = migrations ?? Schema.steps
        var db: OpaquePointer?
        var flags = SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_NOMUTEX
        if path != nil { flags |= SQLITE_OPEN_FILEPROTECTION_COMPLETEUNTILFIRSTUSERAUTHENTICATION }
        let rc = sqlite3_open_v2(path ?? ":memory:", &db, flags, nil)
        guard rc == SQLITE_OK, let db else { sqlite3_close(db); throw DatabaseError(code: rc, operation: "open") }
        func exec(_ sql: String, _ op: String) throws {
            let rc = sqlite3_exec(db, sql, nil, nil, nil)
            if rc != SQLITE_OK { sqlite3_close(db); throw DatabaseError(code: rc, operation: op) }
        }
        sqlite3_busy_timeout(db, 5_000)
        if path != nil { try exec("PRAGMA journal_mode = WAL", "wal"); try exec("PRAGMA synchronous = NORMAL", "wal") }
        var version: Int32 = 0
        var st: OpaquePointer?
        if sqlite3_prepare_v2(db, "PRAGMA user_version", -1, &st, nil) == SQLITE_OK, sqlite3_step(st) == SQLITE_ROW { version = sqlite3_column_int(st, 0) }
        sqlite3_finalize(st)
        if Int(version) > migrations.count { sqlite3_close(db); throw DatabaseError(code: SQLITE_MISMATCH, operation: "newer") }
        for n in Int(version)..<migrations.count {
            try exec("BEGIN", "migrate")
            for sql in migrations[n] { try exec(sql, "migrate") }
            try exec("PRAGMA user_version = \(n + 1)", "migrate")
            try exec("COMMIT", "migrate")
        }
        handle = db
        sqlite3_update_hook(db, { ctx, _, _, table, _ in
            if let ctx, let table { Unmanaged<Dirty>.fromOpaque(ctx).takeUnretainedValue().add(String(cString: table)) }
        }, Unmanaged.passUnretained(dirty).toOpaque())
        if let path { Files.keepOffBackup([path, path + "-wal", path + "-shm"].map { URL(fileURLWithPath: $0) }) }
    }

    public init(url: URL) throws { try self.init(path: url.path) }

    isolated deinit {
        for s in statements.values { sqlite3_finalize(s) }
        sqlite3_close(handle)
    }

    /// The version a fresh database ends at.
    public static var version: Int { Schema.steps.count }

    // MARK: statements

    private func fail(_ op: String) {
        failures += 1
        lastError = DatabaseError(code: sqlite3_errcode(handle), operation: op)
    }

    private func prepared(_ sql: String, _ args: [any SQLBindable]) -> OpaquePointer? {
        var s = statements[sql]
        if s == nil {
            var p: OpaquePointer?
            guard sqlite3_prepare_v2(handle, sql, -1, &p, nil) == SQLITE_OK, let p else { fail("prepare"); return nil }
            // Statements with a list of any length would pile up here; start over at a bound.
            if statements.count >= 128 { for old in statements.values { sqlite3_finalize(old) }; statements = [:] }
            statements[sql] = p; s = p
        }
        sqlite3_reset(s); sqlite3_clear_bindings(s)
        for (i, a) in args.enumerated() {
            let n = Int32(i + 1)
            switch a.sqlValue {
            case .null: sqlite3_bind_null(s, n)
            case .int(let v): sqlite3_bind_int64(s, n, v)
            case .double(let v): sqlite3_bind_double(s, n, v)
            case .text(let v): sqlite3_bind_text(s, n, v, -1, transient)
            }
        }
        return s
    }

    /// Runs one write, the number of rows it changed (0 after a failure).
    @discardableResult
    public func run(_ sql: String, _ args: [any SQLBindable] = []) -> Int {
        guard let s = prepared(sql, args) else { return 0 }
        let rc = sqlite3_step(s); sqlite3_reset(s)
        if rc != SQLITE_DONE && rc != SQLITE_ROW { fail("run"); return 0 }
        flush()
        return Int(sqlite3_changes(handle))
    }

    /// One statement for many rows, in one transaction: 20,000 feed rows in well under a second.
    public func runAll(_ sql: String, _ rows: [[any SQLBindable]]) {
        if rows.isEmpty { return }
        let owns = depth == 0
        if owns { begin() }
        let before = failures
        for args in rows { run(sql, args) }
        if owns { end(ok: failures == before) }
    }

    public var lastInsertRowid: Int64 { sqlite3_last_insert_rowid(handle) }

    public func query<T: Sendable>(_ sql: String, _ args: [any SQLBindable] = [], _ map: @Sendable (Row) -> T) -> [T] {
        guard let s = prepared(sql, args) else { return [] }
        var out: [T] = []
        while true {
            let rc = sqlite3_step(s)
            if rc == SQLITE_ROW { out.append(map(Row(s: s))) } else { if rc != SQLITE_DONE { fail("query") }; break }
        }
        sqlite3_reset(s)
        return out
    }

    // MARK: transactions

    private func begin() { sqlite3_exec(handle, "BEGIN IMMEDIATE", nil, nil, nil); depth = 1 }
    private func end(ok: Bool) {
        depth = 0
        if ok { sqlite3_exec(handle, "COMMIT", nil, nil, nil); flush() }
        else { sqlite3_exec(handle, "ROLLBACK", nil, nil, nil); _ = dirty.take() }
    }

    /// Everything the body does is one commit or none: a nested call joins, a failed statement rolls it back.
    /// The body runs on this actor; the DAO calls in it do not suspend, so nothing else gets in between.
    public func transaction<T: Sendable>(_ body: @Sendable (isolated Database) async -> T) async -> T {
        if depth > 0 { return await body(self) }
        begin()
        let before = failures
        let r = await body(self)
        end(ok: failures == before)
        return r
    }

    // MARK: changes

    private func flush() {
        if depth > 0 { return }
        let changed = dirty.take()
        if changed.isEmpty { return }
        for s in subs.values where !s.tables.isDisjoint(with: changed) { s.c.yield(()) }
    }

    /// Fires once at subscribe and then after a commit that touched any of `tables`; several commits before the reader looks are one.
    public func changes(of tables: Set<String>) -> AsyncStream<Void> {
        let (stream, c) = AsyncStream<Void>.makeStream(bufferingPolicy: .bufferingNewest(1))
        let id = nextSub; nextSub += 1
        subs[id] = (tables, c)
        c.onTermination = { [weak self] _ in Task { await self?.unsubscribe(id) } }
        c.yield(())
        return stream
    }
    private func unsubscribe(_ id: Int) { subs[id] = nil }

    /// A query that stays current: its answer at subscribe, and again after each commit that touched `tables` (Room's Flow).
    public func observe<T: Sendable>(_ tables: Set<String>, _ read: @escaping @Sendable (isolated Database) -> T) -> AsyncStream<T> {
        let ch = changes(of: tables)
        return AsyncStream(bufferingPolicy: .bufferingNewest(1)) { out in
            let task = Task { [weak self] in
                for await _ in ch {
                    guard let self else { break }
                    out.yield(await self.now(read))
                }
                out.finish()
            }
            out.onTermination = { _ in task.cancel() }
        }
    }
    private func now<T>(_ read: (isolated Database) -> T) -> T { read(self) }
}
