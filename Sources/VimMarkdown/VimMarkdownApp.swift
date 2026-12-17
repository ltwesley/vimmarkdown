import AppKit
import SwiftUI
import UniformTypeIdentifiers

@main
struct VimMarkdownApp: App {
    var body: some Scene {
        DocumentGroup(newDocument: TextDocument()) { file in
            EditorView(document: file.$document, fileURL: file.fileURL)
        }
        .commands {
            CommandGroup(after: .newItem) {
                Button("New Tab") { NSDocumentController.shared.newDocument(nil) }
                    .keyboardShortcut("t", modifiers: .command)
            }
            EditorCommands()
            CommandGroup(replacing: .help) {
                Button("VimMarkdown Help") { HelpWindowController.shared.show() }
                    .keyboardShortcut("?", modifiers: .command)
                Button("Vim Commands") { HelpWindowController.shared.show(topic: "motions") }
                Button("Search and Replace") { HelpWindowController.shared.show(topic: "search") }
                Divider()
                Button("What's New in VimMarkdown") { HelpWindowController.shared.show(topic: "whats-new") }
            }
        }
    }
}

extension UTType {
    static var markdownText: UTType { UTType(importedAs: "net.daringfireball.markdown") }
}

/// A plain UTF-8 text document. Markdown is the default type for new files.
struct TextDocument: FileDocument {
    // Any text file: Markdown, plain text, source code, scripts, HTML, CSS, JSON, YAML, XML…
    // plus files macOS has no type for (Dockerfile, .zshrc, …), which are checked for text.
    static var readableContentTypes: [UTType] { [.markdownText, .text, .sourceCode, .json, .yaml, .data] }

    static let markdownExtensions: Set<String> = ["md", "markdown", "mdown", "mkd", "mdx"]

    /// New documents and Markdown files get the Markdown preview; other files are code or plain text.
    static func isMarkdown(_ url: URL?) -> Bool {
        guard let url else { return true }
        return markdownExtensions.contains(url.pathExtension.lowercased())
    }

    var text: String

    init(text: String = "") { self.text = text }

    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents else {
            throw CocoaError(.fileReadCorruptFile)
        }
        // Refuse binary files (images, archives, …) that come in as generic data.
        if data.prefix(8192).contains(0) { throw CocoaError(.fileReadCorruptFile) }
        text = String(decoding: data, as: UTF8.self)
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: Data(text.utf8))
    }
}
