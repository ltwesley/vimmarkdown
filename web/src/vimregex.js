// Translates Vim regular expressions (as typed after / ? :s :g) into JavaScript RegExp source.
//
// Follows Vim's 'magic' rules by default: ( ) | { } + ? = < > are literal unless
// backslashed, while . * [ ] ^ $ ~ are special. \v (very magic), \m, \M (nomagic)
// and \V (very nomagic) switch modes. Also supports \{n,m} and \{-n,m} (lazy), \%(,
// \< \>, \zs \ze, \c \C, character classes (\a \l \u \x \o \h \s \d \w and their
// negations) and \_x (class + newline). The output is valid in unicode ('u') mode,
// which is how CodeMirror's search runs it.

const SYNTAX = "^$\\.*+?()[]{}|/";
const lit = (c) => (SYNTAX.includes(c) ? "\\" + c : c);

const CLASSES = {
  a: "[A-Za-z]", A: "[^A-Za-z]",
  l: "[a-z]", L: "[^a-z]",
  u: "[A-Z]", U: "[^A-Z]",
  x: "[0-9A-Fa-f]", X: "[^0-9A-Fa-f]",
  o: "[0-7]", O: "[^0-7]",
  h: "[A-Za-z_]", H: "[^A-Za-z_]",
  d: "\\d", D: "\\D", s: "[ \\t]", S: "[^ \\t]", w: "[0-9A-Za-z_]", W: "[^0-9A-Za-z_]",
  e: "\\x1b", t: "\\t", r: "\\r", n: "\\n",
};

// Characters with a meaning in some mode. In each mode, the ones listed are special
// when NOT escaped; the rest of METACHARS are special only when escaped.
const METACHARS = "^$.*[~()|{+?=@<>%&";
const UNESCAPED_SPECIAL = { v: "^$.*[~()|{+?=@<>%&", m: "^$.*[~", M: "^$", V: "" };

const ZS = "\u0000zs\u0000";
const ZE = "\u0000ze\u0000";

/** @returns {{source: string, ignoreCase: boolean|null, hasUpper: boolean}} */
export function translateWithFlags(str) {
  let mode = "m";
  let ignoreCase = null;
  let out = "";
  let i = 0;
  // Is the output position at the start of a branch (for ^)?
  const atBranchStart = () => out === "" || /(\(\?:|\(|\|)$/.test(out);

  // What comes next is the end of a branch (for $)?
  const atBranchEnd = (j) => {
    if (j >= str.length) return true;
    const rest = str.slice(j);
    if (mode === "v") return /^[|)]/.test(rest);
    return /^\\[|)]/.test(rest);
  };

  while (i < str.length) {
    let c = str[i];
    let escaped = false;
    if (c === "\\") {
      if (i + 1 >= str.length) { out += "\\\\"; i++; continue; }
      escaped = true;
      c = str[i + 1];
      i += 2;
    } else {
      i += 1;
    }

    if (escaped) {
      // Mode switches and case flags.
      if ("vmMV".includes(c)) { mode = c; continue; }
      if (c === "c") { ignoreCase = true; continue; }
      if (c === "C") { ignoreCase = false; continue; }
      if (c === "z" && (str[i] === "s" || str[i] === "e")) {
        out += str[i] === "s" ? ZS : ZE;
        i++;
        continue;
      }
      if (c === "_" && i < str.length) {
        const k = str[i++];
        if (k === ".") out += "[^]";
        else if (k === "^") out += "^";
        else if (k === "$") out += "$";
        else if (CLASSES[k]) out += "(?:" + CLASSES[k] + "|\\n)";
        else out += "(?:" + lit(k) + "|\\n)";
        continue;
      }
      if (CLASSES[c]) { out += CLASSES[c]; continue; }
      if (/[1-9]/.test(c)) { out += "\\" + c; continue; }
      // \b: the editor's own * and # commands use it for word boundaries.
      if (c === "b") { out += "\\b"; continue; }
    }

    if (!METACHARS.includes(c)) {
      out += lit(c);
      continue;
    }

    const special = UNESCAPED_SPECIAL[mode].includes(c) !== escaped;
    if (!special) {
      // In \V mode, ^ at the very start and $ at the very end are still anchors.
      if (mode === "V" && !escaped && c === "^" && out === "") { out += "^"; continue; }
      if (mode === "V" && !escaped && c === "$" && i >= str.length) { out += "$"; continue; }
      out += lit(c);
      continue;
    }

    switch (c) {
      case "^": out += atBranchStart() ? "^" : "\\^"; break;
      case "$": out += atBranchEnd(i) ? "$" : "\\$"; break;
      case ".": out += "."; break;
      case "*": out += "*"; break;
      case "~": out += "~"; break;
      case "(": out += "("; break;
      case ")": out += ")"; break;
      case "|": out += "|"; break;
      case "&": out += ""; break; // \& (concat) behaves like plain concatenation here
      case "+": out += "+"; break;
      case "?": case "=": out += "?"; break;
      case "<": out += "\\b(?=[0-9A-Za-z_])"; break;
      case ">": out += "\\b(?![0-9A-Za-z_])"; break;
      case "@": out += "@"; break; // lookaround suffixes are not supported
      case "%": {
        const k = str[i];
        if (k === "(") { out += "(?:"; i++; }
        else if (k === "^") { out += "^"; i++; }
        else if (k === "$") { out += "$"; i++; }
        else if (k === "d") {
          const m = /^d(\d+)/.exec(str.slice(i));
          if (m) { out += lit(String.fromCodePoint(+m[1])); i += m[0].length; } else out += "%";
        } else if (k === "x" || k === "u") {
          const m = (k === "x" ? /^x([0-9a-fA-F]{1,2})/ : /^u([0-9a-fA-F]{1,4})/).exec(str.slice(i));
          if (m) { out += lit(String.fromCodePoint(parseInt(m[1], 16))); i += m[0].length; } else out += "%";
        } else out += "%";
        break;
      }
      case "{": {
        // Multi: \{n,m}  \{-n,m}  closed by } or \}
        let j = i, body = "";
        while (j < str.length && str[j] !== "}") {
          if (str[j] === "\\" && str[j + 1] === "}") break;
          body += str[j++];
        }
        if (j >= str.length || !/^-?\d*(,\d*)?$/.test(body)) { out += "\\{"; break; }
        i = str[j] === "\\" ? j + 2 : j + 1;
        const lazy = body.startsWith("-");
        if (lazy) body = body.slice(1);
        let q;
        if (body === "" || body === ",") q = "*";
        else if (!body.includes(",")) q = "{" + body + "}";
        else {
          const [a, b] = body.split(",");
          q = "{" + (a || "0") + "," + (b || "") + "}";
        }
        out += q + (lazy ? "?" : "");
        break;
      }
      case "[": {
        // Copy a bracket expression; fall back to a literal [ if it isn't closed.
        let j = i, body = "";
        if (str[j] === "^") body += str[j++];
        if (str[j] === "]") { body += "\\]"; j++; }
        let closed = false;
        while (j < str.length) {
          const ch = str[j];
          if (ch === "]") { closed = true; j++; break; }
          if (ch === "\\" && j + 1 < str.length) {
            const n = str[j + 1];
            body += n === "e" ? "\\x1b" : "tnr]^-\\".includes(n) ? "\\" + n : lit(n);
            j += 2;
            continue;
          }
          if (ch === "[" && str[j + 1] === ":") {
            const m = /^\[:(\w+):\]/.exec(str.slice(j));
            const POSIX = { alpha: "A-Za-z", digit: "0-9", alnum: "0-9A-Za-z", lower: "a-z", upper: "A-Z",
              space: " \\t\\n\\r\\f\\v", blank: " \\t", punct: "!-\\/:-@\\[-`{-~", xdigit: "0-9A-Fa-f", word: "0-9A-Za-z_" };
            if (m && POSIX[m[1]]) { body += POSIX[m[1]]; j += m[0].length; continue; }
          }
          body += "[(){}|/".includes(ch) ? "\\" + ch : ch;
          j++;
        }
        if (!closed) { out += "\\["; break; }
        i = j;
        out += "[" + body + "]";
        break;
      }
    }
  }

  let si = out.indexOf(ZS);
  if (si !== -1) out = "(?<=" + out.slice(0, si) + ")" + out.slice(si + ZS.length);
  let ei = out.indexOf(ZE);
  if (ei !== -1) out = out.slice(0, ei) + "(?=" + out.slice(ei + ZE.length) + ")";

  // smartcase looks at the pattern the user typed, ignoring backslash items like \S.
  const hasUpper = /[A-Z]/.test(str.replace(/\\./g, ""));
  return { source: out, ignoreCase, hasUpper };
}

export function translate(str) {
  return translateWithFlags(str).source;
}

// ---------------------------------------------------------------------------
// Replacement strings (:s/pat/REPLACEMENT/)
//
// Vim: & and \0 = whole match, \1..\9 = groups, \& = literal &, \r and \n = newline,
// \t = tab, \u \l = next char upper/lower, \U \L ... \e or \E = case for a run.
// Output uses JavaScript $-syntax plus private-use markers for the case operators,
// which applyCaseOps() resolves after the groups are substituted.
export const CASE = { u: "", l: "", U: "", L: "", e: "", E: "" };

export function translateReplace(str) {
  let out = "";
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (c === "\\" && i + 1 < str.length) {
      const n = str[++i];
      if (n === "0") out += "$&";
      else if (/[1-9]/.test(n)) out += "$" + n;
      else if (n === "r" || n === "n") out += "\n";
      else if (n === "t") out += "\t";
      else if (CASE[n]) out += CASE[n];
      else if (n === "$") out += "$$";
      else out += n; // \& \\ \/ and anything else: literal
    } else if (c === "&") out += "$&";
    else if (c === "$") out += "$$";
    else out += c;
  }
  return out;
}

export function applyCaseOps(text) {
  if (!/[-]/.test(text)) return text;
  let out = "", run = null, once = null;
  for (const ch of text) {
    if (ch === CASE.u || ch === CASE.l) { once = ch; continue; }
    if (ch === CASE.U || ch === CASE.L) { run = ch; continue; }
    if (ch === CASE.e) { run = null; continue; }
    let c = ch;
    if (run === CASE.U) c = c.toUpperCase();
    else if (run === CASE.L) c = c.toLowerCase();
    if (once) { c = once === CASE.u ? c.toUpperCase() : c.toLowerCase(); once = null; }
    out += c;
  }
  return out;
}
