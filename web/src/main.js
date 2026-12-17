// VimMarkdown editor page: CodeMirror 6 with Vim keybindings + live Markdown preview.
// Talks to the native Swift shell through window.webkit.messageHandlers.bridge.

import {
  EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter,
  drawSelection, dropCursor, rectangularSelection, crosshairCursor, highlightSpecialChars
} from "@codemirror/view";
import { EditorState, Compartment } from "@codemirror/state";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import {
  syntaxHighlighting, defaultHighlightStyle, bracketMatching, indentOnInput,
  foldGutter, foldKeymap
} from "@codemirror/language";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { oneDark } from "@codemirror/theme-one-dark";
import { vim, Vim, getCM } from "@replit/codemirror-vim";
import MarkdownIt from "markdown-it";
import taskLists from "markdown-it-task-lists";
import hljs from "highlight.js/lib/common";

// ---------- bridge ----------
function post(msg) {
  const h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.bridge;
  if (h) h.postMessage(msg);
  else console.log("[bridge]", JSON.stringify(msg).slice(0, 200));
}

// Report page errors to the app's log (Console.app, subsystem local.vimmarkdown.app).
window.addEventListener("error", (e) => post({ type: "log", message: "error: " + e.message }));
window.addEventListener("unhandledrejection", (e) => post({ type: "log", message: "rejection: " + (e.reason && e.reason.message || e.reason) }));

// ---------- state ----------
const $ = (id) => document.getElementById(id);
const editorHost = $("editor");
const previewEl = $("preview");
const statusMode = $("status-mode");
const statusMsg = $("status-msg");
const statusPos = $("status-pos");
const statusWords = $("status-words");

let baseURL = null;          // directory of the open file, for relative images
let suppressChange = false;  // true while the shell pushes text in
let vimOn = true;
let layout = "split";

const vimCompartment = new Compartment();
const themeCompartment = new Compartment();
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

// ---------- markdown ----------
const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
  highlight(code, lang) {
    if (lang && hljs.getLanguage(lang)) {
      try { return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value; } catch (_) {}
    }
    return ""; // fall back to markdown-it's escaping
  }
}).use(taskLists, { enabled: false, label: true });

// Resolve relative image paths against the document's folder.
const defaultImage = md.renderer.rules.image;
md.renderer.rules.image = (tokens, idx, opts, env, self) => {
  const t = tokens[idx];
  const src = t.attrGet("src");
  if (baseURL && src && !/^[a-z][a-z0-9+.-]*:/i.test(src) && !src.startsWith("/")) {
    try { t.attrSet("src", new URL(src, baseURL).href); } catch (_) {}
  }
  t.attrSet("loading", "lazy");
  t.attrSet("decoding", "async");
  return defaultImage(tokens, idx, opts, env, self);
};

let renderTimer = null;
let previewDirty = true;    // the preview doesn't show the current text
let releaseTimer = null;
function scheduleRender() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(renderPreview, 120);
}
function renderPreview() {
  clearTimeout(renderTimer);
  // Hidden tabs and the editor-only layout skip rendering until the preview is seen again.
  if (layout === "editor" || document.hidden) { previewDirty = true; return; }
  previewDirty = false;
  patchPreview(view.state.doc.toString());
  syncPreviewScroll();
}

// The preview is kept as one entry per top-level Markdown block (heading, paragraph, list,
// table, code block, ...): its HTML and the DOM nodes made from it. On each update only the
// blocks whose HTML changed get new DOM nodes; the rest are kept as they are, so images and
// highlighted code aren't rebuilt. Rebuilding the whole preview on every pause in typing
// made the web process grow by more than 100 MB over a few minutes of typing.
let blocks = [];   // [{ html, nodes: Node[] }]
function clearPreview() {
  previewEl.textContent = "";
  blocks = [];
}
function parseBlocks(src) {
  const env = {};
  const tokens = md.parse(src, env);
  const out = [];
  for (let i = 0; i < tokens.length;) {
    let j = i;
    if (tokens[i].nesting === 1) {
      for (let depth = 0; j < tokens.length; j++) { depth += tokens[j].nesting; if (depth === 0) break; }
    }
    const slice = tokens.slice(i, j + 1);
    out.push({ line: slice[0].map ? slice[0].map[0] : null, html: md.renderer.render(slice, md.options, env) });
    i = j + 1;
  }
  return out;
}
function setLine(nodes, line) {
  const el = nodes.find((n) => n.nodeType === 1);
  if (el && line !== null && el.getAttribute("data-line") !== String(line)) el.setAttribute("data-line", String(line));
}
function patchPreview(src) {
  const next = parseBlocks(src);
  let start = 0;
  while (start < next.length && start < blocks.length && blocks[start].html === next[start].html) {
    setLine(blocks[start].nodes, next[start].line);
    start++;
  }
  let endN = next.length - 1, endC = blocks.length - 1;
  while (endN >= start && endC >= start && blocks[endC].html === next[endN].html) {
    setLine(blocks[endC].nodes, next[endN].line);
    endN--; endC--;
  }
  // Insert before the first node of the first kept block after the changed run.
  let ref = null;
  for (let i = endC + 1; i < blocks.length && !ref; i++) ref = blocks[i].nodes[0] || null;
  for (let i = start; i <= endC; i++) for (const n of blocks[i].nodes) n.remove();
  const made = [];
  if (endN >= start) {
    const frag = document.createDocumentFragment();
    const tpl = document.createElement("template");
    for (let i = start; i <= endN; i++) {
      tpl.innerHTML = next[i].html;
      const nodes = Array.from(tpl.content.childNodes);
      setLine(nodes, next[i].line);
      for (const n of nodes) frag.appendChild(n);
      made.push({ html: next[i].html, nodes });
    }
    previewEl.insertBefore(frag, ref);
  }
  blocks.splice(start, endC - start + 1, ...made);
}

// Free the preview of a tab that has been in the background for a while; it is rebuilt
// as soon as the tab is shown again.
let savedPreviewScroll = null;
function releasePreview() {
  if (!document.hidden || !previewEl.firstChild) return;
  savedPreviewScroll = previewEl.scrollTop;
  clearPreview();
  previewDirty = true;
}
document.addEventListener("visibilitychange", () => {
  clearTimeout(releaseTimer);
  if (document.hidden) {
    releaseTimer = setTimeout(releasePreview, 30000);
  } else if (previewDirty) {
    renderPreview();
    if (savedPreviewScroll !== null && layout === "preview") previewEl.scrollTop = savedPreviewScroll;
    savedPreviewScroll = null;
  }
});

// ---------- editor ----------
function themeFor(dark) { return dark ? oneDark : []; }

let changeTimer = null;
function flushChange() {
  clearTimeout(changeTimer);
  changeTimer = null;
  post({ type: "change", text: view.state.doc.toString() });
}

const updateListener = EditorView.updateListener.of((u) => {
  if (u.docChanged) {
    scheduleRender();
    updateWordCount();
    if (!suppressChange) {
      clearTimeout(changeTimer);
      changeTimer = setTimeout(flushChange, 300);
    }
  }
  if (u.selectionSet || u.docChanged) updatePosition();
});

const extensions = () => [
      vimCompartment.of(vimOn ? vim({ status: true }) : []),
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightSpecialChars(),
      history(),
      foldGutter(),
      drawSelection(),
      dropCursor(),
      EditorState.allowMultipleSelections.of(true),
      indentOnInput(),
      syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
      bracketMatching(),
      rectangularSelection(),
      crosshairCursor(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      EditorView.lineWrapping,
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      keymap.of([...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, indentWithTab]),
      themeCompartment.of(themeFor(darkQuery.matches)),
      updateListener
];

const view = new EditorView({
  parent: editorHost,
  state: EditorState.create({ doc: "", extensions: extensions() })
});

darkQuery.addEventListener("change", (e) => {
  view.dispatch({ effects: themeCompartment.reconfigure(themeFor(e.matches)) });
});

// ---------- vim ----------
function attachVimListeners() {
  const cm = getCM(view);
  if (!cm || cm.__vmdHooked) return;
  cm.__vmdHooked = true;
  cm.on("vim-mode-change", (e) => setMode(e.mode, e.subMode));
}
function setMode(mode, subMode) {
  const label = !vimOn ? "EDIT"
    : mode === "visual" ? (subMode === "linewise" ? "V-LINE" : subMode === "blockwise" ? "V-BLOCK" : "VISUAL")
    : (mode || "normal").toUpperCase();
  statusMode.textContent = label;
  statusMode.className = "mode mode-" + (vimOn ? (mode || "normal") : "off");
}
function flash(text) {
  statusMsg.textContent = text;
  clearTimeout(flash.t);
  flash.t = setTimeout(() => (statusMsg.textContent = ""), 3000);
}

function saveCmd(close) {
  if (changeTimer) clearTimeout(changeTimer);
  post({ type: "save", text: view.state.doc.toString(), close: !!close });
}
Vim.defineEx("write", "w", () => saveCmd(false));
Vim.defineEx("wq", "wq", () => saveCmd(true));
Vim.defineEx("xit", "x", () => saveCmd(true));
Vim.defineEx("quit", "q", (_cm, params) => {
  post({ type: "close", force: (params.argString || "").trim() === "!" });
});
Vim.defineEx("preview", "prev", () => post({ type: "toggleLayout" }));
Vim.defineEx("help", "h", (_cm, params) => post({ type: "help", topic: (params.argString || "").trim() }));

// ---------- tabs (each file is a native macOS window tab) ----------
const fileArg = (params) => (params.argString || "").trim();
const openCmd = (_cm, params) => post({ type: "open", path: fileArg(params) });
Vim.defineEx("tabnew", "tabnew", openCmd);
Vim.defineEx("tabedit", "tabe", openCmd);
Vim.defineEx("edit", "e", (_cm, params) => {
  const path = fileArg(params);
  if (!path) { flash("E32: No file name (use :tabnew for an empty tab)"); return; }
  post({ type: "open", path });
});
Vim.defineEx("tabnext", "tabn", (_cm, params) => {
  const n = parseInt(fileArg(params), 10);
  post({ type: "tab", dir: "next", index: isNaN(n) ? null : n });
});
Vim.defineEx("tabprevious", "tabp", () => post({ type: "tab", dir: "prev", count: 1 }));
Vim.defineEx("tabNext", "tabN", () => post({ type: "tab", dir: "prev", count: 1 }));
Vim.defineEx("tabfirst", "tabfir", () => post({ type: "tab", dir: "next", index: 1 }));
Vim.defineEx("tablast", "tabl", () => post({ type: "tab", dir: "last" }));
Vim.defineEx("tabclose", "tabc", (_cm, params) => {
  post({ type: "close", force: fileArg(params) === "!" });
});
// gt = next tab ({count}gt = go to tab {count}); gT = previous tab ({count}gT = back {count}).
Vim.defineAction("vmdNextTab", (_cm, args) => {
  post({ type: "tab", dir: "next", index: args.repeatIsExplicit ? args.repeat : null });
});
Vim.defineAction("vmdPrevTab", (_cm, args) => {
  post({ type: "tab", dir: "prev", count: args.repeat || 1 });
});
Vim.mapCommand("gt", "action", "vmdNextTab", {}, { context: "normal" });
Vim.mapCommand("gT", "action", "vmdPrevTab", {}, { context: "normal" });
// ---------- extra ex commands: :m[ove], :t / :co[py], :> and :< ----------
// Line numbers in params are 0-based; addresses typed by the user are 1-based.
function exRange(cm, params) {
  const cur = cm.getCursor().line;
  const a = params.line !== undefined ? params.line : cur;
  const b = params.lineEnd !== undefined ? params.lineEnd : a;
  return [Math.min(a, b), Math.max(a, b)];
}
// Parses a target address like 0, $, ., 12, .+2, $-1, 'a. Returns a 1-based line (0 = before line 1).
function exAddress(cm, s) {
  s = (s || "").trim();
  const m = /^(\d+|\$|\.|'[a-z<>])?\s*([+-]\d*)?$/.exec(s);
  if (!m) return null;
  const last = view.state.doc.lines;
  let n = cm.getCursor().line + 1;
  if (m[1] === "$") n = last;
  else if (m[1] && m[1][0] === "'") {
    const mark = cm.state.vim && cm.state.vim.marks && cm.state.vim.marks[m[1][1]];
    const pos = mark && mark.find && mark.find();
    if (!pos) return null;
    n = pos.line + 1;
  } else if (m[1] && m[1] !== ".") n = parseInt(m[1], 10);
  if (m[2]) n += m[2].length === 1 ? (m[2] === "+" ? 1 : -1) : parseInt(m[2], 10);
  return n >= 0 && n <= last ? n : null;
}
function lineText(from, to) { // 0-based, inclusive
  const doc = view.state.doc;
  return doc.sliceString(doc.line(from + 1).from, doc.line(to + 1).to);
}
function moveOrCopy(cm, params, copy) {
  const [a, b] = exRange(cm, params);
  const dest = exAddress(cm, params.argString);
  if (dest === null) { flash("E14: Invalid address"); return; }
  if (!copy && dest > a && dest <= b + 1 && dest !== b + 1) { flash("E134: Cannot move a range of lines into itself"); return; }
  const doc = view.state.doc;
  const text = lineText(a, b);
  const count = b - a + 1;
  const insertAt = dest === 0 ? 0 : doc.line(dest).to;
  const insert = dest === 0 ? text + "\n" : "\n" + text;
  const changes = [{ from: insertAt, insert }];
  if (!copy) {
    const from = doc.line(a + 1).from, to = doc.line(b + 1).to;
    // Remove the lines together with one adjacent line break.
    changes.push(b + 1 < doc.lines ? { from, to: to + 1 } : { from: a > 0 ? from - 1 : from, to });
  }
  view.dispatch({ changes });
  // Cursor goes to the last moved/copied line.
  let lastLine = copy ? dest + count : (dest > b ? dest : dest + count);
  lastLine = Math.min(Math.max(lastLine, 1), view.state.doc.lines);
  const line = view.state.doc.line(lastLine);
  const firstNonBlank = line.text.search(/\S|$/);
  view.dispatch({ selection: { anchor: line.from + firstNonBlank } });
}
// Named "m" (not "move"): the editor uses an ex command called "move" for ":{n}" line jumps.
Vim.defineEx("m", "m", (cm, params) => moveOrCopy(cm, params, false));
Vim.defineEx("copy", "co", (cm, params) => moveOrCopy(cm, params, true));
Vim.defineEx("t", "t", (cm, params) => moveOrCopy(cm, params, true));
function shiftLines(cm, params, dir) {
  const [a, b] = exRange(cm, params);
  const times = 1 + ((params.argString || "").match(dir === ">" ? />/g : /</g) || []).length;
  Vim.handleEx(cm, `${a + 1},${b + 1}normal ${(dir + dir).repeat(times)}`);
}
// The ex parser reads ">" and "<" as command names on their own.
Vim.defineEx(">", ">", (cm, params) => shiftLines(cm, params, ">"));
Vim.defineEx("<", "<", (cm, params) => shiftLines(cm, params, "<"));

// Searches and :s use Vim's own regex syntax (so /( finds a literal parenthesis).
Vim.setOption("pcre", false);
// Make Y behave like y$ (common modern Vim default).
Vim.map("Y", "y$", "normal");

// ---------- status bar ----------
function updatePosition() {
  const head = view.state.selection.main.head;
  const line = view.state.doc.lineAt(head);
  statusPos.textContent = `Ln ${line.number}, Col ${head - line.from + 1}`;
}
let wcTimer = null;
function countWords(doc) {
  let n = 0, inWord = false;
  for (const it = doc.iter(); !it.next().done;) {
    const s = it.value;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      const space = c === 32 || (c >= 9 && c <= 13) || c === 160 || c === 0x2028 || c === 0x2029 || c === 0x3000 || c === 0xfeff;
      if (space) inWord = false;
      else if (!inWord) { inWord = true; n++; }
    }
  }
  return n;
}
function updateWordCount() {
  clearTimeout(wcTimer);
  wcTimer = setTimeout(() => {
    const words = countWords(view.state.doc);
    statusWords.textContent = `${words} word${words === 1 ? "" : "s"}`;
  }, 300);
}

// ---------- scroll sync (editor -> preview) ----------
function syncPreviewScroll() {
  if (layout !== "split") return;
  const scroller = view.scrollDOM;
  if (scroller.scrollTop <= 1) { previewEl.scrollTop = 0; return; }
  if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) {
    previewEl.scrollTop = previewEl.scrollHeight;
    return;
  }
  const block = view.lineBlockAtHeight(scroller.scrollTop);
  const topLine = view.state.doc.lineAt(block.from).number - 1;
  const els = previewEl.querySelectorAll("[data-line]");
  if (!els.length) return;
  let before = null, after = null;
  for (const el of els) {
    const l = +el.dataset.line;
    if (l <= topLine) before = { l, el };
    else { after = { l, el }; break; }
  }
  if (!before) { previewEl.scrollTop = 0; return; }
  let y = before.el.offsetTop;
  if (after) {
    const frac = (topLine - before.l) / Math.max(1, after.l - before.l);
    y += (after.el.offsetTop - before.el.offsetTop) * frac;
  }
  previewEl.scrollTop = y - 12;
}
view.scrollDOM.addEventListener("scroll", () => requestAnimationFrame(syncPreviewScroll), { passive: true });

// Links in the preview open in the default browser (the shell intercepts navigation).
previewEl.addEventListener("click", (e) => {
  const a = e.target.closest("a[href]");
  if (!a) return;
  const href = a.getAttribute("href");
  if (href.startsWith("#")) {
    e.preventDefault();
    const target = previewEl.querySelector(`[id="${CSS.escape(href.slice(1))}"]`);
    if (target) target.scrollIntoView();
    return;
  }
  e.preventDefault();
  let url = href;
  try { url = new URL(href, baseURL || undefined).href; } catch (_) {}
  post({ type: "openURL", url });
});

// ---------- splitter ----------
const divider = $("divider");
divider.addEventListener("mousedown", (e) => {
  e.preventDefault();
  const main = $("main");
  const move = (ev) => {
    const r = main.getBoundingClientRect();
    const pct = Math.min(85, Math.max(15, ((ev.clientX - r.left) / r.width) * 100));
    main.style.setProperty("--split", pct + "%");
  };
  const up = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
    document.body.classList.remove("dragging");
    post({ type: "split", value: main.style.getPropertyValue("--split") });
  };
  document.body.classList.add("dragging");
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
});

// ---------- ~/.vimmarkdownrc: ex commands run at startup (set, map, noremap, ...) ----------
function runVimrc(text) {
  const cm = getCM(view);
  if (!cm) return;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^:+/, "");
    if (!line || line.startsWith('"')) continue;
    try { Vim.handleEx(cm, line); } catch (e) { console.warn("vimrc:", line, e); }
  }
}

// ---------- memory benchmark (launch with: --args -VMDMemTest <characters>) ----------
// Types <characters> characters in the middle of the document like a person would, with a
// short pause after each word (so the preview re-renders and the text is sent to the app),
// then reports to the app's log.
function memtest(n) {
  const words = "the quick brown fox jumps over the lazy dog and keeps on typing ".split(" ");
  const line = view.state.doc.line(Math.max(1, Math.floor(view.state.doc.lines / 2)));
  let pos = line.to, typed = 0, w = 0;
  view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
  const word = () => {
    if (typed >= n) { post({ type: "log", message: "memtest done: " + n + " characters", memtest: true }); return; }
    const text = words[w++ % words.length] + " ";
    for (const ch of text) {
      view.dispatch({ changes: { from: pos, insert: ch }, selection: { anchor: pos + 1 } });
      pos++; typed++;
    }
    if (changeTimer) flushChange();   // what a pause in typing triggers
    renderPreview();
    setTimeout(word, 20);
  };
  word();
}

// ---------- API for the native shell ----------
window.editorAPI = {
  init(opts) {
    if (opts.vimrc) runVimrc(opts.vimrc);
    if (opts.baseURL !== undefined) baseURL = opts.baseURL;
    if (opts.fontSize) this.setFontSize(opts.fontSize);
    if (opts.split) $("main").style.setProperty("--split", opts.split);
    this.setLayout(opts.layout || "split");
    this.setVim(opts.vim !== false);
    this.setText(opts.text || "", true);
    view.focus();
    if (opts.memtest > 0) memtest(opts.memtest);
  },
  setText(text, resetCursor) {
    if (text === view.state.doc.toString()) return;
    suppressChange = true;
    const sel = view.state.selection.main.head;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text },
      selection: { anchor: resetCursor ? 0 : Math.min(sel, text.length) }
    });
    suppressChange = false;
    renderPreview();
  },
  getText() { return view.state.doc.toString(); },
  setBaseURL(url) { baseURL = url; renderPreview(); },
  setLayout(l) {
    layout = l;
    document.body.dataset.layout = l;
    if (l !== "editor") renderPreview();
    else { clearPreview(); previewDirty = true; }
    if (l !== "preview") requestAnimationFrame(() => view.focus());
  },
  setVim(on) {
    vimOn = on;
    view.dispatch({ effects: vimCompartment.reconfigure(on ? vim({ status: true }) : []) });
    if (on) attachVimListeners();
    setMode("normal");
  },
  setFontSize(px) { document.documentElement.style.setProperty("--font-size", px + "px"); },
  message(text) { flash(text); },
  flush() { if (changeTimer) flushChange(); },
  focus() { view.focus(); }
};

// Hook for the automated tests in web/test (fresh document + undo history, cursor placed).
window.__vmdTest = {
  reset(text, cursor) {
    view.setState(EditorState.create({ doc: text, extensions: extensions(), selection: { anchor: cursor } }));
    attachVimListeners();
    view.focus();
  },
  state() {
    const panel = document.querySelector(".cm-vim-panel");
    return { text: view.state.doc.toString(), head: view.state.selection.main.head, msg: panel ? panel.textContent : "" };
  }
};

attachVimListeners();
setMode("normal");
updatePosition();
updateWordCount();
post({ type: "ready" });
