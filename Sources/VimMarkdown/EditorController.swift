import AppKit
import SwiftUI
import WebKit

enum EditorLayout: String, CaseIterable {
    case editor, split, preview
}

/// Owns one window's web view and the editor preferences, and talks to the page.
final class EditorController: ObservableObject {
    weak var webView: WKWebView?
    var isReady = false

    @Published var layout: EditorLayout {
        didSet { defaults.set(layout.rawValue, forKey: "layout"); call("setLayout", layout.rawValue) }
    }
    @Published var vimEnabled: Bool {
        didSet { defaults.set(vimEnabled, forKey: "vimEnabled"); call("setVim", vimEnabled) }
    }
    @Published var fontSize: Int {
        didSet { defaults.set(fontSize, forKey: "fontSize"); call("setFontSize", fontSize) }
    }
    var split: String {
        get { defaults.string(forKey: "split") ?? "50%" }
        set { defaults.set(newValue, forKey: "split") }
    }

    private let defaults = UserDefaults.standard

    init() {
        layout = EditorLayout(rawValue: defaults.string(forKey: "layout") ?? "") ?? .split
        vimEnabled = defaults.object(forKey: "vimEnabled") as? Bool ?? true
        let size = defaults.integer(forKey: "fontSize")
        fontSize = size == 0 ? 14 : size
    }

    func cycleLayout() {
        switch layout {
        case .editor: layout = .split
        case .split: layout = .preview
        case .preview: layout = .editor
        }
    }

    func biggerFont() { fontSize = min(fontSize + 1, 36) }
    func smallerFont() { fontSize = max(fontSize - 1, 9) }
    func resetFont() { fontSize = 14 }

    /// Calls `window.editorAPI.<name>(<args>)` in the page, JSON-encoding the arguments.
    func call(_ name: String, _ args: Any...) {
        guard isReady, let webView else { return }
        let encoded = args.map { Self.json($0) }.joined(separator: ",")
        webView.evaluateJavaScript("window.editorAPI.\(name)(\(encoded))", completionHandler: nil)
    }

    static func json(_ value: Any) -> String {
        // Wrap in an array so fragments (strings, numbers, bools) encode, then strip the brackets.
        guard let data = try? JSONSerialization.data(withJSONObject: [value], options: [.fragmentsAllowed]),
              let s = String(data: data, encoding: .utf8) else { return "null" }
        return String(s.dropFirst().dropLast())
    }

    // MARK: Document actions triggered from Vim ex commands

    private var document: NSDocument? {
        guard let window = webView?.window else { return nil }
        return NSDocumentController.shared.document(for: window)
    }

    /// Removes the full-text undo copies SwiftUI registers on the document for each change.
    func dropDocumentUndo() {
        guard let doc = document, let undo = doc.undoManager, undo.canUndo || undo.canRedo else { return }
        let wasEdited = doc.isDocumentEdited
        undo.removeAllActions()
        // Removing the undo steps also clears the unsaved-changes mark; put it back so the
        // window still shows the edit, autosave runs and closing asks to save.
        if wasEdited && !doc.isDocumentEdited { doc.updateChangeCount(.changeDone) }
    }

    /// `:w` / `:wq` / `:x`
    func save(thenClose: Bool) {
        guard let doc = document else {
            NSApp.sendAction(#selector(NSDocument.save(_:)), to: nil, from: nil)
            return
        }
        guard let url = doc.fileURL, let type = doc.fileType else {
            // Untitled: show the regular save panel. Closing waits until the file has a name.
            doc.save(nil)
            return
        }
        doc.save(to: url, ofType: type, for: .saveOperation) { [weak self] error in
            if let error {
                self?.call("message", "E: " + error.localizedDescription)
            } else if thenClose {
                doc.close()
            } else {
                self?.call("message", "\"\(url.lastPathComponent)\" written")
            }
        }
    }

    /// `:q` / `:q!`
    func close(force: Bool) {
        guard let doc = document else { webView?.window?.performClose(nil); return }
        if doc.isDocumentEdited && !force {
            call("message", "E37: No write since last change (add ! to override)")
        } else {
            doc.close()
        }
    }
}

// MARK: Tabs (every document window is a tab in one window)

extension EditorController {
    /// `:tabnew [file]`, `:tabe file`, `:e file`
    func open(path: String) {
        guard !path.isEmpty else {
            NSDocumentController.shared.newDocument(nil)
            return
        }
        let url = resolve(path)
        let fm = FileManager.default
        var isDir: ObjCBool = false
        if fm.fileExists(atPath: url.path, isDirectory: &isDir) {
            if isDir.boolValue { call("message", "E: \(path) is a folder"); return }
        } else {
            // Like Vim, editing a new name starts a new file; create it so it can be opened and saved.
            do {
                try fm.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
                try Data().write(to: url)
            } catch {
                call("message", "E: can't create \(path): \(error.localizedDescription)")
                return
            }
        }
        NSDocumentController.shared.openDocument(withContentsOf: url, display: true) { [weak self] _, _, error in
            if let error { self?.call("message", "E: " + error.localizedDescription) }
        }
    }

    private func resolve(_ path: String) -> URL {
        let expanded = (path as NSString).expandingTildeInPath
        if expanded.hasPrefix("/") { return URL(fileURLWithPath: expanded).standardizedFileURL }
        let base = webView?.window.flatMap { NSDocumentController.shared.document(for: $0)?.fileURL?.deletingLastPathComponent() }
            ?? FileManager.default.homeDirectoryForCurrentUser
        return base.appendingPathComponent(expanded).standardizedFileURL
    }

    /// `gt`, `{n}gt`, `gT`, `{n}gT`, `:tabn [n]`, `:tabp`, `:tablast`
    func switchTab(direction: String, index: Int?, count: Int) {
        guard let window = webView?.window else { return }
        let tabs = window.tabbedWindows ?? [window]
        guard tabs.count > 1, let current = tabs.firstIndex(of: window) else { return }
        var target: Int
        switch direction {
        case "last": target = tabs.count - 1
        case "prev": target = ((current - count) % tabs.count + tabs.count) % tabs.count
        default:
            if let index { target = min(max(index, 1), tabs.count) - 1 }
            else { target = (current + 1) % tabs.count }
        }
        tabs[target].makeKeyAndOrderFront(nil)
    }
}

struct EditorControllerKey: FocusedValueKey {
    typealias Value = EditorController
}

extension FocusedValues {
    var editorController: EditorController? {
        get { self[EditorControllerKey.self] }
        set { self[EditorControllerKey.self] = newValue }
    }
}
