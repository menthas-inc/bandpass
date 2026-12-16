import BackgroundTasks
import BPTheme
import BPUI
import Intents
import SwiftUI

@main
struct BandpassApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    var body: some Scene {
        WindowGroup {
            #if DEBUG
            if let name = AppDelegate.gallery { Gallery(name) } else { RootView() }
            #else
            RootView()
            #endif
        }
    }
}

/// The app may be started by the car, by Siri or by a background refresh with no window, so what all of them need begins here.
final class AppDelegate: NSObject, UIApplicationDelegate {
    #if DEBUG
    static var gallery: String? { UserDefaults.standard.string(forKey: "gallery") }
    #endif

    func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        dressBars()
        #if DEBUG
        if Self.gallery != nil { return true }
        #endif
        BGTaskScheduler.shared.register(forTaskWithIdentifier: FeedSchedule.id, using: .main) { task in
            MainActor.assumeIsolated {
                let work = Task { await FeedSchedule.run(); task.setTaskCompleted(success: !Task.isCancelled) }
                task.expirationHandler = { @Sendable in work.cancel() }
            }
        }
        AppModel.shared.start()
        Task { await Playing.shared.player.restore() }
        return true
    }

    /// The system's navigation titles in Tide's face.
    private func dressBars() {
        Tide.registerFonts()
        func face(_ size: CGFloat, _ style: UIFont.TextStyle) -> [NSAttributedString.Key: Any] {
            guard let f = UIFont(name: "BricolageGrotesque-96ptExtraBold_Medium", size: size) else { return [:] }
            return [.font: UIFontMetrics(forTextStyle: style).scaledFont(for: f), .foregroundColor: UIColor(Tide.text)]
        }
        UINavigationBar.appearance().largeTitleTextAttributes = face(TideText.screenTitle.size, .largeTitle)
        UINavigationBar.appearance().titleTextAttributes = face(TideText.rowTitle.size, .headline)
    }

    func application(_ app: UIApplication, handlerFor intent: INIntent) -> Any? { intent is INPlayMediaIntent ? PlayMediaHandler() : nil }
}
