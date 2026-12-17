// swift-tools-version: 6.2
import PackageDescription

// One module per owner (docs/specs/035-ios-app/impl-spec.md). macOS is here only so `swift test` runs without a simulator.
let ui: [SwiftSetting] = [.defaultIsolation(MainActor.self)]

let package = Package(
    name: "BandpassKit",
    platforms: [.iOS(.v26), .macOS(.v26)],
    products: [.library(name: "BandpassKit", targets: ["BPModel", "BPHost", "BPLogic", "BPData", "BPSync", "BPPlay", "BPTheme", "BPUI"])],
    targets: [
        .target(name: "BPModel"),
        .target(name: "BPHost", dependencies: ["BPModel"]),
        .target(name: "BPLogic", dependencies: ["BPModel"]),
        .target(name: "BPData", dependencies: ["BPModel", "BPLogic"]),
        .target(name: "BPSync", dependencies: ["BPModel", "BPLogic"]),
        .target(name: "BPPlay", dependencies: ["BPModel", "BPLogic"], swiftSettings: ui),
        .target(name: "BPTheme", dependencies: ["BPModel"], resources: [.process("Resources")],
                // The moving map is drawn on the CPU: unoptimised it takes 160 ms a frame, which would swamp a debug run.
                swiftSettings: ui + [.unsafeFlags(["-O"], .when(configuration: .debug))]),
        .target(name: "BPUI", dependencies: ["BPModel", "BPLogic", "BPTheme"], swiftSettings: ui),
        .testTarget(name: "BPModelTests", dependencies: ["BPModel"]),
        .testTarget(name: "BPHostTests", dependencies: ["BPHost"]),
        .testTarget(name: "BPLogicTests", dependencies: ["BPLogic"]),
        .testTarget(name: "BPDataTests", dependencies: ["BPData"]),
        .testTarget(name: "BPSyncTests", dependencies: ["BPSync"]),
        .testTarget(name: "BPPlayTests", dependencies: ["BPPlay", "BPSync"], swiftSettings: ui),
        .testTarget(name: "BPThemeTests", dependencies: ["BPTheme"], swiftSettings: ui),
        .testTarget(name: "BPUITests", dependencies: ["BPUI"], swiftSettings: ui),
    ],
    swiftLanguageModes: [.v6]
)
