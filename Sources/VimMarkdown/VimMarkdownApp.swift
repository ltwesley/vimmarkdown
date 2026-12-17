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
    static var readableContentTypes: [UTType] { [.markdownText, .plainText, .sourceCode, .json, .yaml] }

    var text: String

    init(text: String = "") { self.text = text }

    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents else {
            throw CocoaError(.fileReadCorruptFile)
        }
        text = String(decoding: data, as: UTF8.self)
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: Data(text.utf8))
    }
}
