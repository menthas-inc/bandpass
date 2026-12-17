#if DEBUG
import AppKit
import BPHost
import BPUI
import SwiftUI
import WebKit

/// For looking at the app without anyone at it: `-demo -shot <folder> [-size 940x600] [-open <page>] [-drive "<steps>"]`. The window stays off the screen and the app never comes to the front.
/// Steps, with `;` between: `click x,y [cmd] [shift]`, `middle x,y`, `move x,y`, `scroll x,y dy`, `key <character> [cmd]`, `type <words>`, `wait <seconds>`, `shot <name>`. Points count from the top left.
@MainActor enum Drive {
    private static func value(_ k: String) -> String? { UserDefaults.standard.string(forKey: k) }
    static var on: Bool { value("shot") != nil }
    /// `-login 1`: starts logged out, and the login page finds the made-up fan logged in.
    static var logsIn: Bool { value("login") != nil }

    /// Takes clicks and keys as the window in front does, without being it: a click in any other window only wakes it.
    private final class Stage: NSWindow {
        override var isKeyWindow: Bool { true }
        override var isMainWindow: Bool { true }
        override var canBecomeKey: Bool { true }
    }

    static func start() {
        guard let folder = value("shot") else { return }
        Task {
            let size = (value("size") ?? "1440x900").split(separator: "x").compactMap { Double($0) }
            let frame = NSRect(x: -6000, y: 100, width: size[0], height: size[1])
            try? await Task.sleep(for: .milliseconds(300))
            // One of our own, so nothing shows: the app's own window would come up on the screen.
            for own in NSApp.windows where own.contentView != nil { own.orderOut(nil) }
            let w = Stage(contentRect: frame, styleMask: [.titled, .closable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
            w.titlebarAppearsTransparent = true; w.titleVisibility = .hidden; w.contentView = NSHostingView(rootView: MacRoot()); w.orderBack(nil)
            w.setFrame(frame, display: true)
            if let at = value("open") { try? await Task.sleep(for: .seconds(1)); AppModel.shared.nav.front.go(page(at)); if at.hasPrefix("search:") { AppModel.shared.nav.front.look.query = String(at.dropFirst(7)) } }
            for step in (value("drive") ?? "wait 3;shot window").split(separator: ";") { await run(step.trimmingCharacters(in: .whitespaces), w, folder) }
            // A sheet left open holds a quit back.
            if let s = w.attachedSheet { w.endSheet(s) }
            NSApp.terminate(nil)
        }
    }

    /// `feed | album:TYPE:ID:BAND | band:ID`.
    /// `feed`, `album:a:<id>:<band>`, `band:<id>`, `fan:<id>`, `playlist:<id>`, `scene:<id>`, `kind:<n>`, `group:<name>`, `history` and the rest by name.
    private static func page(_ at: String) -> Page {
        let p = at.split(separator: ":").map(String.init), n = p.count > 1 ? Int64(p[1]) : nil
        switch p.first {
        case "album": if p.count == 4, let id = Int64(p[2]), let band = Int64(p[3]) { return .at(.album(type: p[1], id: id, band: band)) }
        case "band": if let n { return .at(.band(n)) }
        case "fan": if let n { return .at(.fan(n)) }
        case "playlist": if p.count == 2 { return .at(.playlist(p[1])) }
        case "scene": if let n { return .at(.scene(n)) }
        case "kind": if let n { return .at(.kind(Int(n), sub: nil)) }
        case "group": if p.count == 2 { return .at(.group(p[1])) }
        case "like": if p.count == 2 { return .at(.like(p[1])) }
        case "home": return .home
        case "foryou": return .forYou
        case "radio": return .radio
        case "yours": return .at(.yours)
        case "collection": return .collection
        case "wishlist": return .wishlist
        case "playlists": return .playlists
        case "following": return .following
        case "fans": return .fans
        case "search": return .search
        case "history": return .at(.history)
        case "recent": return .at(.recent)
        case "settings": return .at(.settings)
        default: break
        }
        return .feed
    }

    private static func run(_ step: String, _ w: NSWindow, _ folder: String) async {
        let p = step.split(separator: " ").map(String.init), rest = p.dropFirst().joined(separator: " ")
        let xy = p.count > 1 ? p[1].split(separator: ",").compactMap { Double($0) } : []
        let at = xy.count == 2 ? NSPoint(x: xy[0], y: w.frame.height - xy[1]) : .zero
        var keys: NSEvent.ModifierFlags = []
        if p.contains("cmd") { keys.insert(.command) }; if p.contains("shift") { keys.insert(.shift) }
        func mouse(_ t: NSEvent.EventType) {
            guard let e = NSEvent.mouseEvent(with: t, location: at, modifierFlags: keys, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1) else { return }
            NSApp.postEvent(e, atStart: false)
        }
        func press(_ s: String) {
            if step.hasPrefix("key") { NSLog("drive: key window \(NSApp.keyWindow === w), first \(w.firstResponder.map { "\(type(of: $0))" } ?? "none")") }
            for t in [NSEvent.EventType.keyDown, .keyUp] {
                if let e = NSEvent.keyEvent(with: t, location: .zero, modifierFlags: keys, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber, context: nil, characters: s, charactersIgnoringModifiers: s, isARepeat: false, keyCode: ["\u{F702}": 123, "\u{F703}": 124, "\t": 48, "\r": 36, "\u{1B}": 53][s] ?? (s == " " ? 49 : 0)) { NSApp.postEvent(e, atStart: false) }
            }
        }
        switch p.first {
        case "click": mouse(.mouseMoved); mouse(.leftMouseDown); try? await Task.sleep(for: .milliseconds(60)); mouse(.leftMouseUp)
        case "middle":
            if let c = CGEvent(mouseEventSource: nil, mouseType: .otherMouseUp, mouseCursorPosition: .zero, mouseButton: .center), let e = NSEvent(cgEvent: c) { NSLog("drive: middle \(e.buttonNumber) is not sent, its window cannot be set") }
        case "move": mouse(.mouseMoved)
        case "web":
            // `web words`: the page in the sheet by its address without its query, and whether it says the words. Nothing else of it is printed: a checkout has the person's own details.
            func all(_ v: NSView) -> [WKWebView] { ((v as? WKWebView).map { [$0] } ?? []) + v.subviews.flatMap(all) }
            let pages = w.attachedSheet?.contentView.map(all) ?? []
            for x in pages {
                let says = try? await x.callAsyncJavaScript("return document.body.innerText.toLowerCase().includes(t.toLowerCase())", arguments: ["t": rest], contentWorld: .defaultClient)
                NSLog("drive: page \(x.url?.host() ?? "none")\(x.url?.path() ?? "") \(Int(x.frame.width))x\(Int(x.frame.height)) says \(rest): \(says as? Bool == true)")
            }
            if pages.isEmpty { NSLog("drive: no page in a sheet") }
        case "js":
            // In the top page of the sheet, as if pressed: how a page opens a window of its own or leaves.
            func top(_ v: NSView) -> WKWebView? { v.subviews.reversed().lazy.compactMap { ($0 as? WKWebView) ?? top($0) }.first }
            if let x = w.attachedSheet?.contentView.flatMap(top) { _ = try? await x.callAsyncJavaScript(rest, contentWorld: .page) } else { NSLog("drive: no page in a sheet") }
        case "size":
            let wh = rest.split(separator: "x").compactMap { Double($0) }
            w.setFrame(NSRect(x: w.frame.minX, y: w.frame.minY, width: wh[0], height: wh[1]), display: true); try? await Task.sleep(for: .milliseconds(400)); NSLog("drive: asked \(rest), is \(Int(w.frame.width))x\(Int(w.frame.height)), least \(Int(w.contentMinSize.width))")
        case "drag":
            // `drag x,y x2`: pressed, moved along and let go, as a hand does it.
            let to = Double(p.last ?? "") ?? 0
            func held(_ t: NSEvent.EventType, _ x: Double) { if let e = NSEvent.mouseEvent(with: t, location: NSPoint(x: x, y: at.y), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1) { NSApp.postEvent(e, atStart: false) } }
            held(.mouseMoved, at.x); held(.leftMouseDown, at.x)
            for i in 1...8 { try? await Task.sleep(for: .milliseconds(30)); held(.leftMouseDragged, at.x + (to - at.x) * Double(i) / 8) }
            held(.leftMouseUp, to)
        case "logout": AppModel.shared.nav.logOut()
        case "hit": NSLog("drive: \(rest) is in \(w.contentView?.superview?.hitTest(at).map { "\(type(of: $0)) \($0.frame) moves \($0.mouseDownCanMoveWindow)" } ?? "nothing")")
        case "scroll":
            // Straight to the view under the point: a scroll event made here cannot name its window.
            var v = w.contentView?.hitTest(at)
            while let x = v, !(x is NSScrollView) { v = x.superview }
            if let s = v as? NSScrollView, let dy = p.last.flatMap(Double.init) { let c = s.contentView; c.scroll(to: NSPoint(x: c.bounds.minX, y: c.bounds.minY + dy)); s.reflectScrolledClipView(c) } else { NSLog("drive: nothing scrolls at \(rest)") }
        case "menu":
            // An item by its name, wherever it is in the menu bar.
            func find(_ m: NSMenu?) -> (NSMenu, Int)? { for (i, x) in (m?.items ?? []).enumerated() { if x.title == rest { return (m!, i) }; if let f = find(x.submenu) { return f } }; return nil }
            if let (m, i) = find(NSApp.mainMenu) { m.delegate?.menuNeedsUpdate?(m); NSLog("drive: \(rest) is \(m.items[i].isEnabled ? "on" : "off"), playing \(Playing.shared.ref != nil)"); m.performActionForItem(at: i) } else { NSLog("drive: no menu item \(rest)") }
        case "key": press(["space": " ", "left": "\u{F702}", "right": "\u{F703}", "up": "\u{F700}", "down": "\u{F701}", "tab": "\t", "return": "\r", "esc": "\u{1B}"][p.last == "cmd" ? p[1] : rest] ?? p[1])
        case "type": for c in rest { press(String(c)) }
        case "wait": try? await Task.sleep(for: .seconds(Double(rest) ?? 1))
        case "shot":
            guard let v = (w.attachedSheet ?? w).contentView, let rep = v.bitmapImageRepForCachingDisplay(in: v.bounds) else { return }
            v.cacheDisplay(in: v.bounds, to: rep)
            do { try rep.representation(using: .png, properties: [:])?.write(to: URL(filePath: folder).appending(path: "\(rest).png")) } catch { NSLog("shot: \(error)") }
        default: NSLog("drive: what is \(step)")
        }
        try? await Task.sleep(for: .milliseconds(250))
    }
}
#endif
