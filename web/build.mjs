// Bundles the editor page into ../Resources/web/editor.js.
// Also patches @replit/codemirror-vim so searches use Vim regular expressions
// (see src/vimregex.js). Every patch must apply, or the build fails.
import * as esbuild from "esbuild";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const vimregex = path.join(here, "src/vimregex.js");
const vimtags = path.join(here, "src/vimtags.js");

function replaceBetween(src, startMarker, endMarker, replacement, label) {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a + 1);
  if (a < 0 || b < 0) throw new Error(`vim patch "${label}" did not apply (codemirror-vim changed?)`);
  return src.slice(0, a) + replacement + src.slice(b);
}
function replaceOnce(src, find, replacement, label) {
  const n = src.split(find).length - 1;
  if (n < 1) throw new Error(`vim patch "${label}" did not apply (codemirror-vim changed?)`);
  return src.split(find).join(replacement);
}

const vimPatch = {
  name: "vim-regex-patch",
  setup(build) {
    build.onLoad({ filter: /codemirror-vim-core[\\/]vim\.js$/ }, async (args) => {
      let src = await readFile(args.path, "utf8");
      src = `import * as __vmdRegex from ${JSON.stringify(vimregex)};\nimport * as __vmdTags from ${JSON.stringify(vimtags)};\n` + src;

      // 1. Vim pattern -> JS pattern.
      src = replaceBetween(src, "function translateRegex(str) {", "// Translates the replace part",
        "function translateRegex(str) { return __vmdRegex.translate(str); }\n\n  ", "translateRegex");

      // 2. Vim replacement -> JS replacement (with \\u \\U \\l \\L \\e case operators).
      src = replaceBetween(src, "function translateRegexReplace(str) {", "// Unescape \\ and / in the replace part",
        "function translateRegexReplace(str) { return __vmdRegex.translateReplace(str); }\n\n  ", "translateRegexReplace");
      src = replaceOnce(src, "      var unmodifiedLineNumber = searchCursor.to().line;\n      searchCursor.replace(newText);",
        "      newText = __vmdRegex.applyCaseOps(newText);\n      var unmodifiedLineNumber = searchCursor.to().line;\n      searchCursor.replace(newText);",
        "applyCaseOps");

      // 3. \\c / \\C flags and smartcase computed on the pattern as typed.
      src = replaceOnce(src,
        "    if (!getOption('pcre')) {\n      regexPart = translateRegex(regexPart);\n    }\n    if (smartCase) {\n      ignoreCase = (/^[^A-Z]*$/).test(regexPart);\n    }",
        "    if (!getOption('pcre')) {\n      var __t = __vmdRegex.translateWithFlags(regexPart);\n      regexPart = __t.source;\n      if (ignoreCase && smartCase) ignoreCase = !__t.hasUpper;\n      if (__t.ignoreCase !== null) { ignoreCase = __t.ignoreCase; forceIgnoreCase = false; }\n    } else if (smartCase) {\n      ignoreCase = (/^[^A-Z]*$/).test(regexPart);\n    }",
        "parseQuery flags");

      // 4. :s and :g follow 'ignorecase'/'smartcase' like Vim, instead of always ignoring case.
      src = replaceOnce(src,
        "updateSearchQuery(cm, regexPart, true /** ignoreCase */,\n            true /** smartCase */);",
        "updateSearchQuery(cm, regexPart, getOption('ignorecase'),\n            getOption('smartcase'));",
        ":s/:g case");
      // 5. :s with another separator (:s#a/b#x#): escape bare slashes so they aren't read as flags.
      src = replaceOnce(src,
        "        regexPart = tokens[0];\n        if (getOption('pcre') && regexPart !== '') {",
        "        regexPart = tokens[0].replace(/\\\\.|\\//g, function(m) { return m === '/' ? '\\\\/' : m; });\n        if (getOption('pcre') && regexPart !== '') {",
        ":s separator");
      src = replaceOnce(src,
        "            regexPart = regexPart.replace(/\\//g, \"\\\\/\") + '/' + flagsPart;",
        "            regexPart = regexPart + '/' + flagsPart;",
        ":s flags slash");

      // 6. P leaves the cursor on the last character of the pasted text, like Vim.
      src = replaceOnce(src,
        "curPosFinal.ch += text.length - (actionArgs.after ? 1 : 0);",
        "curPosFinal.ch += text.length - 1;",
        "P cursor");

      // 7. a" a' a` include the surrounding white space, like Vim.
      src = replaceOnce(src,
        "    // include the symbols\n    if (inclusive) {\n      --start; ++end;\n    }",
        "    // include the symbols\n    if (inclusive) {\n      --start; ++end;\n      var __e = end; while (__e < chars.length && /\\s/.test(chars[__e])) __e++;\n      if (__e > end) end = __e; else { while (start > 0 && /\\s/.test(chars[start - 1])) start--; }\n    }",
        "a-quote white space");

      // 8. Deleting lines through the end of the file (dG, 3dd on the last lines) removes the
      //    line break before them, so no empty line is left behind.
      src = replaceOnce(src,
        "        if (args.linewise &&\n            head.line != cm.firstLine() &&\n            anchor.line == cm.lastLine() &&\n            anchor.line == head.line - 1) {",
        "        if (args.linewise &&\n            head.line != cm.firstLine() &&\n            head.line > cm.lastLine()) {",
        "linewise delete at end");

      // 9. it / at tag text objects.
      src = replaceBetween(src, "function expandTagUnderCursor(cm, head, inclusive) {", "/** @arg {CodeMirror} cm @arg {Pos} oldCur @arg {Pos} newCur */",
        "function expandTagUnderCursor(cm, head, inclusive, repeat) {\n    var tags = __vmdTags.enclosingTag(cm.getValue(), cm.indexFromPos(head), repeat || 1);\n    if (!tags) return { start: head, end: head };\n    var p = function(i) { return cm.posFromIndex(i); };\n    return inclusive ? { start: p(tags.open.from), end: p(tags.close.to) } : { start: p(tags.open.to), end: p(tags.close.from) };\n  }\n\n  ",
        "tag objects");

      // 10. Counts on bracket text objects (d2i( , v3a{) select the enclosing pairs.
      src = replaceOnce(src,
        "            tmp = selectCompanionObject(cm, sc.from(), character, inclusive);\n          }\n        }",
        "            tmp = selectCompanionObject(cm, sc.from(), character, inclusive);\n          }\n        }\n        for (var __r = 1; tmp && __r < (motionArgs.repeat || 1); __r++) {\n          var __open = cm.indexFromPos(tmp.start) - (inclusive ? 0 : 1);\n          if (__open < 1) break;\n          var __outer = selectCompanionObject(cm, cm.posFromIndex(__open - 1), character, inclusive);\n          if (!__outer || cm.indexFromPos(__outer.start) >= cm.indexFromPos(tmp.start)) break;\n          tmp = __outer;\n        }",
        "text object counts");

      src = replaceOnce(src, "tmp = expandTagUnderCursor(cm, head, inclusive);",
        "tmp = expandTagUnderCursor(cm, head, inclusive, motionArgs.repeat);", "tag counts");

      // 11. 'ignorecase' / 'smartcase' options (off by default, as in Vim) used by / ? * # :s :g.
      src = replaceOnce(src, "  defineOption('pcre', true, 'boolean');",
        "  defineOption('pcre', true, 'boolean');\n  defineOption('ignorecase', false, 'boolean', ['ic']);\n  defineOption('smartcase', false, 'boolean', ['scs']);",
        "case options");
      src = replaceOnce(src, "handleQuery(query, true /** ignoreCase */, true /** smartCase */);",
        "handleQuery(query, getOption('ignorecase'), getOption('smartcase'));", "/ case");
      src = replaceOnce(src, "handleQuery(query || '', true /** ignoreCase */, false /** smartCase */);",
        "handleQuery(query || '', getOption('ignorecase'), false);", "macro search case");
      src = replaceOnce(src, "handleQuery(query, true /** ignoreCase */, false /** smartCase */);",
        "handleQuery(query, getOption('ignorecase'), false);", "* # case");

      // 12. Ex command names are letters only, so :m0, :t. and :co$ parse like in Vim.
      src = replaceOnce(src, "var commandMatch = inputStream.match(/^(\\w+|!!|@@|[!#&*<=>@~])/);",
        "var commandMatch = inputStream.match(/^([a-zA-Z]+|!!|@@|[!#&*<=>@~])/);", "ex command names");

      return { contents: src, loader: "js", resolveDir: path.dirname(args.path) };
    });
  },
};

await esbuild.build({
  entryPoints: [path.join(here, "src/main.js")],
  bundle: true,
  minify: true,
  format: "iife",
  target: "safari16",
  outfile: path.join(here, "../Resources/web/editor.js"),
  plugins: [vimPatch],
  logLevel: "warning",
});
console.log("built Resources/web/editor.js");
