import AppKit
import SwiftUI
import WebKit
import os

let vmdLog = Logger(subsystem: "local.vimmarkdown.app", category: "editor")

/// Hosts the CodeMirror/Vim editor page and keeps it in sync with the document text.
struct WebEditor: NSViewRepresentable {
    @Binding var text: String
    let fileURL: URL?
    @ObservedObject var controller: EditorController

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeNSView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.userContentController.add(WeakMessageHandler(context.coordinator), name: "bridge")
        config.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")

        let webView = EditorWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.setValue(false, forKey: "drawsBackground")
        if #available(macOS 13.3, *) { webView.isInspectable = true }

        controller.webView = webView
        context.coordinator.lastText = text
        context.coordinator.lastBase = baseURLString
        context.coordinator.lastName = fileURL?.lastPathComponent

        if let page = Bundle.main.url(forResource: "editor", withExtension: "html", subdirectory: "web") {
            // Read access to the whole disk lets the preview show images next to the document.
            webView.loadFileURL(page, allowingReadAccessTo: URL(fileURLWithPath: "/"))
        } else {
            webView.loadHTMLString("<p style='font:14px -apple-system;padding:2em'>Editor resources are missing from the app bundle.</p>", baseURL: nil)
        }
        return webView
    }

    func updateNSView(_ webView: WKWebView, context: Context) {
        let c = context.coordinator
        c.parent = self
        guard controller.isReady else { return }
        if text != c.lastText {
            c.lastText = text
            controller.call("setText", text, false)
        }
        let base = baseURLString
        if base != c.lastBase {
            c.lastBase = base
            controller.call("setBaseURL", base.map { $0 as Any } ?? NSNull())
        }
        let name = fileURL?.lastPathComponent
        if name != c.lastName {
            c.lastName = name
            controller.call("setFileName", name ?? "")
        }
    }

    var baseURLString: String? {
        fileURL?.deletingLastPathComponent().absoluteString
    }

    final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
        var parent: WebEditor
        var lastText = ""
        var lastBase: String?
        var lastName: String?

        init(_ parent: WebEditor) { self.parent = parent }

        private var controller: EditorController { parent.controller }

        func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
            guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
            switch type {
            case "ready":
                vmdLog.notice("editor ready")
                controller.isReady = true
                var opts: [String: Any] = [
                    "text": parent.text,
                    "vim": controller.vimEnabled,
                    "layout": controller.layout.rawValue,
                    "fontSize": controller.fontSize,
                    "split": controller.split,
                ]
                if let base = parent.baseURLString { opts["baseURL"] = base }
                if let name = parent.fileURL?.lastPathComponent { opts["fileName"] = name }
                // Code and plain-text files open without the Markdown preview (⌘2 still shows it).
                if !TextDocument.isMarkdown(parent.fileURL), controller.layout == .split {
                    controller.useLayout(.editor, remember: false)
                    opts["layout"] = EditorLayout.editor.rawValue
                }
                // Optional startup ex commands, like a .vimrc (set ic, nnoremap ..., etc.).
                let rc = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".vimmarkdownrc")
                if let vimrc = try? String(contentsOf: rc, encoding: .utf8) { opts["vimrc"] = vimrc }
                // Memory benchmark: `open -n -a VimMarkdown.app file.md --args -VMDMemTest 300`.
                let memtest = UserDefaults.standard.integer(forKey: "VMDMemTest")
                // Only ever for scratch files in /tmp, so the benchmark can't type into real documents.
                if memtest > 0, let path = parent.fileURL?.resolvingSymlinksInPath().path,
                   path.hasPrefix("/tmp/") || path.hasPrefix("/private/tmp/") {
                    opts["memtest"] = memtest
                }
                lastText = parent.text
                controller.call("init", opts)
                // Like TextEdit: opening a file replaces the empty Untitled document that macOS
                // makes at launch (or any untouched one), instead of leaving it as an extra tab.
                if parent.fileURL != nil {
                    DispatchQueue.main.async { [weak webView = controller.webView] in
                        let own = webView?.window.flatMap { NSDocumentController.shared.document(for: $0) }
                        for doc in NSDocumentController.shared.documents
                        where doc !== own && doc.fileURL == nil && !doc.isDocumentEdited
                            && !(doc.undoManager?.canUndo ?? false) {
                            doc.close()
                        }
                    }
                }
                // Give the editor keyboard focus.
                if let webView = controller.webView { webView.window?.makeFirstResponder(webView) }
            case "change":
                if let text = body["text"] as? String { apply(text) }
            case "save":
                if let text = body["text"] as? String { apply(text) }
                let close = body["close"] as? Bool ?? false
                // Let SwiftUI hand the new text to the document before saving.
                DispatchQueue.main.async { [controller] in controller.save(thenClose: close) }
            case "close":
                controller.close(force: body["force"] as? Bool ?? false)
            case "open":
                controller.open(path: body["path"] as? String ?? "")
            case "tab":
                controller.switchTab(direction: body["dir"] as? String ?? "next",
                                     index: body["index"] as? Int,
                                     count: body["count"] as? Int ?? 1)
            case "toggleLayout":
                controller.layout = controller.layout == .editor ? .split : .editor
            case "split":
                if let value = body["value"] as? String, !value.isEmpty { controller.split = value }
            case "help":
                HelpWindowController.shared.show(topic: body["topic"] as? String)
            case "log":
                let text = body["message"] as? String ?? ""
                if body["memtest"] as? Bool == true {
                    let doc = controller.webView?.window.flatMap { NSDocumentController.shared.document(for: $0) }
                    vmdLog.notice("\(text, privacy: .public); edited=\(doc?.isDocumentEdited ?? false, privacy: .public) undo=\(doc?.undoManager?.canUndo ?? false, privacy: .public)")
                } else {
                    vmdLog.notice("page: \(text, privacy: .public)")
                }
            case "openURL":
                if let s = body["url"] as? String, let url = URL(string: s) { NSWorkspace.shared.open(url) }
            default:
                break
            }
        }

        private func apply(_ text: String) {
            guard text != lastText else { return }
            lastText = text
            parent.text = text
        }

        // Never navigate away from the editor page; open links externally instead.
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if action.navigationType == .linkActivated, let url = action.request.url {
                NSWorkspace.shared.open(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            controller.isReady = false
            webView.reload()
        }
    }
}

/// Avoids the retain cycle between WKUserContentController and its handler.
final class WeakMessageHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(ucc, didReceive: message)
    }
}

/// Joins its window to the app's single tabbed window and keeps the tab bar visible.
final class EditorWebView: WKWebView {
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        guard let window else { return }
        window.tabbingIdentifier = "VimMarkdownEditor"
        window.tabbingMode = .preferred
        // The window joins the tab group when it is first shown, so check the tab bar afterwards.
        DispatchQueue.main.async { [weak window] in
            guard let window, let group = window.tabGroup, !group.isTabBarVisible else { return }
            window.toggleTabBar(nil)
        }
    }
}
