import SwiftUI

struct EditorView: View {
    @Binding var document: TextDocument
    let fileURL: URL?
    @StateObject private var controller = EditorController()

    var body: some View {
        WebEditor(text: $document.text, fileURL: fileURL, controller: controller)
            .frame(minWidth: 640, minHeight: 420)
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Toggle(isOn: $controller.vimEnabled) {
                        Label("Vim", systemImage: "keyboard")
                    }
                    .help("Toggle Vim keybindings (⇧⌘V)")
                }
                ToolbarItem(placement: .primaryAction) {
                    Picker("Layout", selection: $controller.layout) {
                        Image(systemName: "doc.plaintext").help("Editor only (⌘1)").tag(EditorLayout.editor)
                        Image(systemName: "rectangle.split.2x1").help("Editor and preview (⌘2)").tag(EditorLayout.split)
                        Image(systemName: "eye").help("Preview only (⌘3)").tag(EditorLayout.preview)
                    }
                    .pickerStyle(.segmented)
                }
            }
            .focusedSceneValue(\.editorController, controller)
    }
}

struct EditorCommands: Commands {
    @FocusedValue(\.editorController) private var controller

    var body: some Commands {
        CommandMenu("Editor") {
            Button("Editor Only") { controller?.layout = .editor }
                .keyboardShortcut("1", modifiers: .command)
            Button("Editor and Preview") { controller?.layout = .split }
                .keyboardShortcut("2", modifiers: .command)
            Button("Preview Only") { controller?.layout = .preview }
                .keyboardShortcut("3", modifiers: .command)
            Divider()
            Button("Toggle Vim Mode") {
                controller?.vimEnabled.toggle()
            }
            .keyboardShortcut("v", modifiers: [.command, .shift])
            Divider()
            Button("Bigger Text") { controller?.biggerFont() }
                .keyboardShortcut("=", modifiers: .command)
            Button("Smaller Text") { controller?.smallerFont() }
                .keyboardShortcut("-", modifiers: .command)
            Button("Actual Size") { controller?.resetFont() }
                .keyboardShortcut("0", modifiers: .command)
        }
    }
}
