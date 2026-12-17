import AppKit
import WebKit

/// The Help window: one shared window showing Resources/web/help.html.
/// Opened from the Help menu (⌘?) and by `:help [topic]` in the editor.
@MainActor
final class HelpWindowController: NSWindowController, WKNavigationDelegate, NSWindowDelegate {
    static let shared = HelpWindowController()

    private var webView: WKWebView?
    private var loaded = false
    private var pendingTopic: String?

    private init() {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 920, height: 680),
                              styleMask: [.titled, .closable, .miniaturizable, .resizable],
                              backing: .buffered, defer: false)
        window.title = "VimMarkdown Help"
        window.tabbingMode = .disallowed
        window.isReleasedWhenClosed = false
        window.minSize = NSSize(width: 560, height: 360)
        window.center()
        window.setFrameAutosaveName("VimMarkdownHelp")
        super.init(window: window)
        window.delegate = self
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    /// Shows the help, optionally at a topic (a section name, alias or search text).
    func show(topic: String? = nil) {
        let topic = topic?.trimmingCharacters(in: .whitespaces) ?? ""
        if let webView, loaded {
            go(to: topic, in: webView)
        } else if webView == nil,
                  let page = Bundle.main.url(forResource: "help", withExtension: "html", subdirectory: "web") {
            pendingTopic = topic
            let webView = WKWebView()
            webView.navigationDelegate = self
            window?.contentView = webView
            self.webView = webView
            webView.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
        } else {
            pendingTopic = topic
        }
        showWindow(nil)
        window?.makeKeyAndOrderFront(nil)
    }

    private func go(to topic: String, in webView: WKWebView) {
        guard let data = try? JSONSerialization.data(withJSONObject: [topic]),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.goTopic(\(json)[0])", completionHandler: nil)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded = true
        go(to: pendingTopic ?? "", in: webView)
        pendingTopic = nil
    }

    /// Closing the window frees its web view (and the web process behind it); it is made
    /// again the next time Help is opened.
    func windowWillClose(_ notification: Notification) {
        webView?.navigationDelegate = nil
        webView = nil
        window?.contentView = nil
        loaded = false
        pendingTopic = nil
    }

    /// Web links open in the default browser; the help page itself stays in the window.
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = navigationAction.request.url, !url.isFileURL {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }
}
