// HTML/XML tag text objects (it / at) for the Vim mode. CodeMirror 6's Vim adapter
// doesn't provide tag matching for Markdown, so this scans the document text.
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

/** Returns the `count`-th innermost tag pair around `index` (1 = innermost), or null. */
export function enclosingTag(text, index, count = 1) {
  const re = /<!--[\s\S]*?-->|<(\/?)([A-Za-z][\w:.-]*)\b(?:"[^"]*"|'[^']*'|[^'">])*?(\/?)>/g;
  const stack = [];
  const found = [];
  let m;
  while ((m = re.exec(text))) {
    if (!m[2]) continue; // comment
    const name = m[2].toLowerCase();
    const from = m.index, to = m.index + m[0].length;
    if (m[1]) {
      // closing tag: pop to the matching opener
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].name === name) {
          const open = stack[i];
          stack.length = i;
          if (open.from <= index && index < to) {
            found.push({ open: { from: open.from, to: open.to }, close: { from, to } });
          }
          break;
        }
      }
    } else if (!m[3] && !VOID.has(name)) {
      stack.push({ name, from, to });
    }
  }
  found.sort((a, b) => (a.close.to - a.open.from) - (b.close.to - b.open.from));
  return found[Math.max(1, count) - 1] || null;
}
