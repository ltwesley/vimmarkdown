# VimMarkdown release notes

## Next version (not released yet)

### New

- **Syntax highlighting for code files.** Shell scripts, Python, HTML, CSS, JavaScript, TypeScript, JSON, YAML, Swift, Go, Rust, Ruby, SQL, Dockerfiles and about 100 other languages are highlighted. The language comes from the file name or extension, or from the `#!` line for files with no extension. Dotfiles like `.zshrc` count as shell scripts. The status bar shows the language.
- `:set ft=python` (or any language name or extension) changes the language; `:set ft=text` turns highlighting off; `:set ft?` shows it.
- Indentation follows the language (4 spaces for Python, a tab for Go, 2 spaces for most others).
- Any text file can be opened, including files with no extension such as `Dockerfile`. Binary files are refused.
- Code and plain-text files open in the editor-only layout. ⌘2 shows a highlighted view of the code beside the editor.

## 1.2 (December 17, 2026)

### Improved

- **Uses less memory.** Measured on a Mac mini with a 2,760-line document (the app plus its web processes):

  | | 1.1 | 1.2 |
  |---|---|---|
  | 1 tab | 175 MB | 149 MB |
  | 5 tabs | 495 MB | 372 MB |
  | After typing, then 20 s idle | 250–290 MB | 159–171 MB |

- The preview updates in place. Only the parts of the document you changed are rebuilt, so images and highlighted code blocks aren't reloaded while you type.
- Tabs in the background release their preview after 30 seconds, and the editor-only layout (⌘1) releases it right away. It comes back as soon as you look at it.
- Closing the Help window frees its memory.
- Images in the preview load only when they scroll into view.

### For developers

- `--args -VMDMemTest N` types N characters after a document opens and logs the result (subsystem `local.vimmarkdown.app`). It runs only for files in `/tmp`. Launch test copies with `-ApplePersistenceIgnoreState YES` so macOS doesn't reopen your own documents in them.
- Page errors now go to the same log.

## 1.1 (December 16, 2026)

### Fixed

- **Searching for special characters.** Searching for `(` with `/(` used to fail with "Invalid regex: (". Searches now use Vim's own pattern rules instead of JavaScript's. This covers `/`, `?`, `*`, `#`, `n`/`N`, `:s` and `:g`.
  - `( ) | + ? { } = < >` are now literal characters. Their special forms are `\( \) \| \+ \? \{n,m} \= \< \>`, as in Vim.
  - These also work: very magic `\v`, very nomagic `\V`, `\c` and `\C`, `\zs` and `\ze`, `\{-}` (lazy), `\%(` groups, and classes such as `\s \w \d \a \u \l` and `[[:alpha:]]`.
  - In `:s`, the replacement understands `&`, `\0`–`\9`, `\r`, `\t` and the case operators `\u \U \l \L \e \E`. Separators other than `/` work too, for example `:s#/#-#`.
- `P` now leaves the cursor on the last pasted character.
- `a"`, `a'` and `` a` `` now take in the space around the quotes.
- `dG` on the last lines of a file no longer leaves an empty line behind.
- The tag text objects `it` and `at` now work in Markdown files, with counts.
- Counts now work on bracket text objects, for example `d2i(`.

### New

- **Ex commands:** `:m` (move lines), `:t` and `:co` (copy lines), and `:>` and `:<` (indent and unindent). They take ranges and addresses such as `:2,4m0`, `:t.` and `:'a,'b>`.
- **Help:** Help ▸ VimMarkdown Help (`⌘?`) opens a searchable guide to the editor, the preview, tabs, Vim keys, search patterns, ex commands and the startup file. In the editor, `:help` opens it and `:help topic` jumps to a topic, for example `:help tabs` or `:help regex`.
- **Startup file:** VimMarkdown runs the commands in `~/.vimmarkdownrc` every time it opens a file, for example `set ic scs` or `inoremap jk <Esc>`. Lines that start with `"` are comments.

### Changed

- **Searches are case-sensitive by default, as in Vim.** In 1.0, searches always ignored case. Use `:set ignorecase` (`:set ic`) to ignore case, or `:set ic scs` for smart case. You can put either in `~/.vimmarkdownrc`.

### Known limitations

- Vim lookaround patterns (`\@=`, `\@!`, `\@<=`, `\@<!`) are not supported.
- `~` (the previous substitute string) is not supported in search patterns.

### For developers

- A test suite covers about 250 Vim cases in headless Chrome: motions, operators, text objects, visual and block mode, registers, macros, marks, search, `:s`, `:g`, `:sort` and tabs. Run it with `cd web && npm install && CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm test`.
- `web/build.mjs` patches the bundled Vim library (`@replit/codemirror-vim`, pinned to 6.4.0) while it builds. If a patch no longer applies, the build stops with an error. Check this before you upgrade the library.

## 1.0 (December 15, 2026)

- First release. It is a Markdown and text editor with Vim keybindings and a live Markdown preview, with side-by-side, editor-only and preview-only layouts. The preview has scroll sync, syntax highlighting and task lists.
- Multiple files open in native macOS window tabs. `⌘T` opens a new tab, and the Vim commands `:tabnew`, `:tabe`, `:e`, `gt`/`gT`, `:tabn`, `:tabp` and `:tabc` work with them.
- Distributed as a signed, notarized DMG.
