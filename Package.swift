// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "VimMarkdown",
    platforms: [.macOS(.v13)],
    targets: [
        .executableTarget(name: "VimMarkdown", path: "Sources/VimMarkdown")
    ]
)
