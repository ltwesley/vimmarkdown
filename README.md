# VimMarkdown

A native macOS text editor with Vim keybindings and a live Markdown preview.

- **Editor:** CodeMirror 6 with full Vim emulation (`@replit/codemirror-vim`): normal/insert/visual/V-line/V-block, text objects, registers, macros, marks, `/` search, `:s` substitute, `:g`, `.` repeat, and more.
- **Ex commands wired to the Mac document:** `:w` saves, `:wq` / `:x` save and close, `:q` closes (refuses if there are unsaved changes), `:q!` closes and discards, `:preview` toggles the preview.
- **Preview:** GitHub-style Markdown (tables, task lists, fenced code with syntax highlighting, autolinks, inline HTML). Follows the editor as you scroll; relative images load from the file's folder; links open in your browser.
- **Mac-native:** opens/saves `.md`, `.txt`, source, JSON and YAML files; tabs, recent files, autosave/versions, light and dark mode.

## Help

Help ▸ VimMarkdown Help (`⌘?`) opens a searchable guide (`Resources/web/help.html`). In the editor, `:help` opens it, and `:help topic` jumps to a topic such as `tabs`, `search`, `regex`, `vimrc` or `ex`. Any other word fills in the help search box.

## Code files

Files that aren't Markdown are highlighted by language, picked from the file name, extension or `#!` line (shell, Python, HTML, CSS, JavaScript, TypeScript, JSON, YAML, Swift, Go, Rust, Ruby, SQL, Dockerfile and about 100 more). The language shows in the status bar, and `:set ft=python` changes it (`:set ft=text` turns highlighting off). Code files open in the editor-only layout; ⌘2 shows a highlighted view beside the editor.

## Vim search and substitute

Search (`/`, `?`, `*`, `#`, `gn`), `:s` and `:g` use **Vim's regex syntax**, not JavaScript's:

- `( ) | { } + ? = < >` are literal, so `/(` finds a parenthesis. Use `\( \) \| \{n,m} \+ \? \= \< \>` for groups, alternation, counts and word boundaries.
- `\v` (very magic), `\m`, `\M` and `\V` (very nomagic) switch modes, for example `/\v(ab)+`.
- Also: `\{-}` lazy counts, `\%(` non-capturing groups, `\zs` / `\ze`, `\c` / `\C`, classes like `\a \l \u \x \h \s \d \w`, `\_s` (with newline) and `[[:digit:]]`.
- In `:s` replacements: `&` and `\0` (whole match), `\1`…`\9`, `\r` (new line), `\t`, and the case operators `\u \l \U \L \e`.
- Case: searches are case-sensitive by default, as in Vim. `:set ic` ignores case, and `:set ic scs` gives smart case.

Not supported: lookarounds (`\@=`, `\@!`, `\@<=`) and `~` (last substitute string).

## Startup commands (~/.vimmarkdownrc)

Put ex commands in `~/.vimmarkdownrc`, one per line, to run them in every window. Lines starting with `"` are comments. For example:

```vim
set ignorecase
set smartcase
inoremap jk <Esc>
nnoremap Y y$
```

## Tabs

Every file opens as a tab in one window, and the tab bar is always visible. Each tab is its own document, with its own save state and undo history.

| Command | Action |
|---|---|
| `:tabnew` or ⌘T | New empty tab |
| `:tabnew file`, `:tabe file`, `:e file` | Open a file in a new tab. Relative paths start from the current file's folder, and `~` works. A name that doesn't exist yet creates the file. |
| `gt` / `gT` | Next / previous tab |
| `{n}gt` or `:tabn {n}` | Go to tab *n* |
| `:tabn` / `:tabp` / `:tablast` / `:tabfirst` | Next / previous / last / first tab |
| `:tabc` / `:tabc!` | Close the tab (`!` discards unsaved changes) |
| ⇧⌘] / ⇧⌘[ | Next / previous tab (standard Mac shortcut) |

Files opened from Finder or with ⌘O also open as tabs. Drag a tab out of the bar if you want it in its own window.

## Shortcuts

| Shortcut | Action |
|---|---|
| ⌘1 / ⌘2 / ⌘3 | Editor only / editor + preview / preview only |
| ⇧⌘V | Turn Vim mode on or off |
| ⌘= / ⌘- / ⌘0 | Bigger / smaller / actual text size |

Drag the divider to resize the panes. Settings are remembered.

## Build

Requires macOS 13+ and the Swift toolchain (`xcode-select --install` is enough; full Xcode not needed).

```sh
./build.sh            # builds build/VimMarkdown.app
./build.sh install    # also copies it to /Applications
```

The editor's JavaScript is prebuilt in `Resources/web/editor.js`. To rebuild it after changing `web/src` (needs Node.js):

```sh
cd web && npm ci && npm run build
```

The build also applies small patches to the Vim emulation (Vim regex syntax, Vim-accurate cursor and text-object behaviour, extra ex commands). They are listed in `web/build.mjs`, and the build stops if one no longer applies.

## Tests

`web/test/vim.test.mjs` runs about 250 Vim scenarios (motions, operators, text objects, visual and block mode, insert mode, registers, macros, marks, search and regex, `:s`, `:g`, `:sort`, `:m`, `:t` and more) against the real editor page in headless Chrome:

```sh
cd web && npm ci && CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm test
```

## Share it (signed and notarized DMG)

With an Apple Developer account, `./release.sh` builds a universal app (if full Xcode is installed), signs it with your Developer ID, packages it as a DMG, notarizes it with Apple and staples the ticket, so other people can open it without Gatekeeper warnings. The one-time setup (certificate and `notarytool store-credentials`) is described at the top of `release.sh`.
