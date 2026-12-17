// End-to-end Vim behaviour tests for the VimMarkdown editor page.
// Runs the real bundled page (Resources/web/editor.html) in headless Chrome and drives it with keystrokes.
// Usage: CHROME=/path/to/chrome node test/vim.test.mjs [filter]
//
// Each case: [name, startText, keys, expectedText, expectedCursor?]
//  - "|" in startText marks the cursor (and is removed). In expectedText it marks where the cursor must be.
//  - keys use Vim notation: <Esc> <CR> <BS> <Tab> <C-x> (Ctrl+x).
import puppeteer from "puppeteer-core";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const page_url = "file://" + (process.env.EDITOR_HTML || path.resolve(here, "../../Resources/web/editor.html"));
const filter = process.argv[2];

const T = [];
const t = (...a) => T.push(a);

// ---------- motions ----------
t("h l", "ab|cd", "hhl", "a|bcd");
t("j k keep column", "abc|d\nxy\nabcdef", "jj", "abcd\nxy\nabc|def");
t("w", "|foo bar.baz qux", "www", "foo bar.|baz qux");
t("W", "|foo bar.baz qux", "WW", "foo bar.baz |qux");
t("b B", "foo bar.baz qu|x", "bbB", "foo |bar.baz qux");
t("e E", "|foo bar.baz qux", "eeE", "foo bar.ba|z qux");
t("ge", "foo bar ba|z", "ge", "foo ba|r baz");
t("0 ^ $", "   ab|c def", "0", "|   abc def");
t("^", "   ab|c def", "^", "   |abc def");
t("$", "   |abc def", "$", "   abc de|f");
t("gg G", "a\nb\n|c\nd", "ggG", "a\nb\nc\n|d");
t("{count}G", "a\nb\nc\nd", "3G", "a\nb\n|c\nd");
t(":{n}", "a\nb\nc\nd", ":2<CR>", "a\n|b\nc\nd");
t("f t F T", "|a(b)c(d)e", "f(", "a|(b)c(d)e");
t("f ;", "|a(b)c(d)e", "f(;", "a(b)c|(d)e");
t("f ; ,", "|a(b)c(d)e", "f(;,", "a|(b)c(d)e");
t("t", "|a(b)c", "t)", "a(|b)c");
t("F", "a(b)c|d", "F(", "a|(b)cd");
t("T", "a(b)c|d", "T(", "a(|b)cd");
t("%", "|if (a[1]) {x}", "f(%", "if (a[1]|) {x}");
t("} {", "|a\nb\n\nc\n\nd", "}}", "a\nb\n\nc\n|\nd");
t("count w", "|a b c d e", "3w", "a b c |d e");
t("H M L exist", "|a\nb\nc", "L", "a\nb\n|c");

// ---------- documented in Help (checked so the help page stays accurate) ----------
t("help: '' jumps back", "|a\nb\nc\nd", "G''", "|a\nb\nc\nd");
t("help: :g! deletes non-matching", "ax\nb\ncx", ":g!/x/d<CR>", "ax\ncx");
t("help: :v deletes non-matching", "ax\nb\ncx", ":v/x/d<CR>", "ax\ncx");
t("help: :sort n", "10\n9\n100", ":sort n<CR>", "9\n10\n100");
t("help: :sort u", "b\na\nb", ":sort u<CR>", "a\nb");
t("help: insert C-w", "foo bar|", "a<C-w><Esc>", "foo| ");
t("help: insert C-t indents", "|ab", "i<C-t><Esc>", " | ab");
t("help: g* partial", "|ab x abc", "g*", "ab x |abc");
t("help: ]p", "  |x\nfoo", "jyyk]p", "  x\n  |foo\nfoo");
t("help: swap words :s", "one two", ":%s/\\(\\w\\+\\) \\(\\w\\+\\)/\\2 \\1/<CR>", "two one");
t("help: :t. duplicates", "|a\nb", ":t.<CR>", "a\na\nb");
t("help: gqq wraps", "|aaa bbb ccc", ":set tw=8<CR>gqq", "aaa bbb\nccc");
t("help: :m+1", "|a\nb\nc", ":m+1<CR>", "b\na\nc");

// ---------- operators ----------
t("x", "a|bc", "x", "a|c");
t("count x", "a|bcdef", "3x", "a|ef");
t("X", "ab|c", "X", "a|c");
t("dw", "|foo bar baz", "dw", "|bar baz");
t("2dw", "|foo bar baz", "2dw", "|baz");
t("d2w", "|foo bar baz", "d2w", "|baz");
t("de", "|foo bar", "de", "| bar");
t("db", "foo |bar", "db", "|bar");
t("d$ D", "ab|cd", "D", "a|b");
t("d0", "ab|cd", "d0", "|cd");
t("dd", "a\n|b\nc", "dd", "a\n|c");
t("3dd", "|a\nb\nc\nd", "3dd", "|d");
t("dj", "|a\nb\nc", "dj", "|c");
t("dG", "a\n|b\nc", "dG", "|a");
t("dgg", "a\nb\n|c", "dgg", "|");
t("dt", "|foo(bar)", "dt(", "|(bar)");
t("df", "|foo(bar)", "df(", "|bar)");
t("cw", "|foo bar", "cwxy<Esc>", "x|y bar");
t("cc keeps indent (autoindent)", "  |foo\nbar", "ccz<Esc>", "  |z\nbar");
t("C", "ab|cd", "Cx<Esc>", "ab|x");
t("s", "a|bc", "sXY<Esc>", "aX|Yc");
t("S", "a|bc\nd", "Sz<Esc>", "|z\nd");
t("r", "a|bc", "rX", "a|Xc");
t("3r", "|abcd", "3rX", "XX|Xd");
t("R", "|abcd", "RXY<Esc>", "X|Ycd");
t("~", "|abc", "~~", "AB|c");
t("g~w", "|abc def", "g~w", "|ABC def");
t("gUw guw", "|abc DEF", "gUwwguw", "ABC |def");
t("gUU", "a|bc", "gUU", "|ABC");
t("J", "|a\n  b", "J", "a| b");
t("3J", "|a\nb\nc", "3J", "a b| c");
t(">> <<", "|a", ">>", "  |a");
t("<<", "    |a", "<<", "  |a");
t("yy p", "|a\nb", "yyp", "a\n|a\nb");
t("yy P", "a\n|b", "yyP", "a\n|b\nb");
t("yw P", "|foo bar", "ywP", "foo| foo bar");
t("yiw p", "|foo bar", "yiwwP", "foo fo|obar");
t("ddp swap", "|a\nb", "ddp", "b\n|a");
t("xp swap", "|ab", "xp", "b|a");
t("count p", "|a", "yl3p", "aaa|a");
t("Y yanks to end of line (y$)", "|ab\ncd", "Yjp", "ab\nca|bd");

// ---------- text objects ----------
t("diw", "foo b|ar baz", "diw", "foo | baz");
t("daw", "foo b|ar baz", "daw", "foo |baz");
t("ciw", "foo b|ar baz", "ciwX<Esc>", "foo |X baz");
t("di(", "f(a, |b)", "di(", "f(|)");
t("da(", "f(a, |b)", "da(", "|f");
t("dib", "f(a|b)", "dib", "f(|)");
t("ci{", "x {a|b}", "ci{z<Esc>", "x {|z}");
t("di[", "[a|b]", "di[", "[|]");
t("di\"", 'say "he|llo" ok', 'di"', 'say "|" ok');
t("da\"", 'say "he|llo" ok', 'da"', 'say |ok');
t("ci'", "x 'a|b' y", "ci'z<Esc>", "x '|z' y");
t("di`", "x `a|b` y", "di`", "x `|` y");
t("dit", "<b>he|llo</b>", "dit", "<b>|</b>");
t("dat", "x <b>he|llo</b> y", "dat", "x | y");
t("dip", "a\n|b\n\nc", "dip", "|\nc");
t("d2i(", "f(a(b|c)d)", "d2i(", "f(|)");
t("di( from before", "|f(abc)", "di(", "f(|)");

// ---------- visual ----------
t("v d", "|abcdef", "vlld", "|def");
t("v iw y P", "|foo bar", "viwy$p", "foo barfo|o");
t("V d", "a\n|b\nc", "Vd", "a\n|c");
t("V j d", "|a\nb\nc", "Vjd", "|c");
t("v ~", "|abc", "vl~", "|ABc");
t("v U", "|abc", "vlU", "|ABc");
t("V >", "|a\nb", "Vj>", "  |a\n  b");
t("v o", "a|bcd", "vlohd", "|d");
t("gv", "|abc", "vl<Esc>gvd", "|c");
t("block insert", "|ab\ncd\nef", "<C-v>jjIX<Esc>", "|Xab\nXcd\nXef");
t("block delete", "|abc\ndef", "<C-v>jld", "|c\nf");
t("block append", "|ab\ncd", "<C-v>j$AZ<Esc>", "ab|Z\ncdZ");
t("v r", "|abc", "vlrx", "|xxc");
t("v J", "|a\nb\nc", "VjjJ", "a b| c");
t("v c", "|abcd", "vlcX<Esc>", "|Xcd");

// ---------- insert mode ----------
t("i a", "a|c", "ib<Esc>", "a|bc");
t("a", "a|c", "ab<Esc>", "ac|b");
t("I A", "  a|b", "Ix<Esc>Ay<Esc>", "  xab|y");
t("o O", "|a", "ob<Esc>Oc<Esc>", "a\n|c\nb");
t("gi", "a|bc\nd", "iX<Esc>jgiY<Esc>", "aX|Ybc\nd");
t("C-w", "|", "ifoo bar<C-w><Esc>", "foo| ");
t("C-u", "|", "ifoo bar<C-u><Esc>", "|");
t("backspace", "|", "iabc<BS><Esc>", "a|b");
t("count insert", "|", "3ia<Esc>", "aa|a");
t("C-o", "|abc", "iX<C-o>$Y<Esc>", "Xabc|Y");
t("C-r register", "|foo", "yiwA <C-r>0<Esc>", "foo fo|o");

// ---------- repeat / undo ----------
t(". after dw", "|a b c d", "dw..", "|d");
t(". after ciw", "|foo foo", "ciwx<Esc>w.", "x |x");
t(". after A", "|a\nb", "A;<Esc>j.", "a;\nb|;");
t("u", "|abc", "xxu", "|bc");
t("C-r redo", "|abc", "xxuu<C-r>", "|bc");
t("U-like multiple undo", "|abc", "x2u", "|abc");
t("count .", "|abcdef", "x3.", "|ef");

// ---------- registers / macros / marks ----------
t("named register", "|a\nb", "\"ayyj\"ap", "a\nb\n|a");
t("append register", "|a\nb", "\"ayyj\"Ayy\"ap", "a\nb\n|a\nb");
t("black hole", "|a\nb", "yyj\"_ddP", "|a\na");
t("macro", "|1\n2\n3", "qaA.<Esc>jq2@a", "1.\n2.\n3|.");
t("@@", "|1\n2\n3", "qaA!<Esc>jq@a@@", "1!\n2!\n3|!");
t("marks", "|a\nb\nc", "majj'a", "|a\nb\nc");
t("mark backtick", "a|bc\nd", "mbj`bx", "a|c\nd");
t("d'mark", "|a\nb\nc", "majjd'a", "|");

// ---------- search ----------
t("/ literal (", "|x f(a) g(b)", "/(<CR>", "x f|(a) g(b)");
t("/ ( then n", "|x f(a) g(b)", "/(<CR>n", "x f(a) g|(b)");
t("/ literal )", "|x f(a)", "/)<CR>", "x f(a|)");
t("/ literal {", "|x {a}", "/{<CR>", "x |{a}");
t("/ literal +", "|a1+2", "/+<CR>", "a1|+2");
t("/ literal ?", "|why?", "/?<CR>", "why|?");
t("/ literal |", "|a|b", "/|<CR>", "a||b");
t("/ dot is any char", "|axb", "/a.b<CR>", "|axb");
t("/ escaped dot", "|axb a.b", "/a\\.b<CR>", "axb |a.b");
t("/ \\( group \\)", "|abab x", "/\\(ab\\)\\{2}<CR>", "|abab x");
t("/ alternation \\|", "|x foo bar", "/bar\\|foo<CR>", "x |foo bar");
t("/ \\+", "|a aaa", "/a\\+<CR>", "a |aaa");
t("/ \\=", "|colr color", "/colou\\=r<CR>", "colr |color");
t("/ \\? optional", "|xcolor", "/colou\\?r<CR>", "x|color");
t("/ word boundary", "|cat concat cat", "/\\<cat\\><CR>", "cat concat |cat");
t("/ \\d \\s", "|ab 12", "/\\s\\d<CR>", "ab| 12");
t("/ [class]", "|x1a", "/[a-z]<CR>", "x1|a");
t("/ ^ anchor", "a\n|b a", "/^a<CR>", "|a\nb a");
t("/ $ anchor", "|ab\nb", "/b$<CR>", "a|b\nb");
t("/ * star", "|xaaab", "/a*b<CR>", "x|aaab");
t("/ \\{-} lazy", "|xaaab", "/xa\\{-1,}<CR>x", "|aaab");
t("/ \\c ignore case", "|x FOO", "/\\cfoo<CR>", "x |FOO");
t("/ \\v very magic", "|x f(a)", "/\\v\\(a\\)<CR>", "x f|(a)");
t("/ \\v groups", "|xab ab", "/\\v(ab)+<CR>", "x|ab ab");
t("/ smart wrap", "a |b a", "/a<CR>", "a b |a");
t("/ wraps around", "a b |c", "/a<CR>", "|a b c");
t("?", "a b a |c", "?a<CR>", "a b |a c");
t("? n N", "a a a |c", "?a<CR>nN", "a a |a c");
t("*", "|foo bar foo", "*", "foo bar |foo");
t("#", "foo bar |foo", "#", "|foo bar foo");
t("* whole word", "|foo foobar foo", "*", "foo foobar |foo");
t("vimrc set ic", "|x FOO", "/foo<CR>", "x |FOO", "set ignorecase");
t("vimrc map", "|abc", "Q", "|bc", "\" comment\nnnoremap Q x");
t("d/", "|abc(def", "d/(<CR>", "|(def");
t("c/", "|abc(def", "c/(<CR>X<Esc>", "|X(def");
t("gn", "|x foo foo", "/foo<CR>cgnbar<Esc>", "x ba|r foo");
t("/ empty repeats", "|a b a b", "/b<CR>/<CR>", "a b a |b");

// ---------- ex commands ----------
t(":s", "|a.b.c", ":s/\\./-/<CR>", "a-b.c");
t(":s g", "|a.b.c", ":s/\\./-/g<CR>", "a-b-c");
t(":s literal (", "|f(x)", ":s/(/[/<CR>", "f[x)");
t(":s group backref", "|john smith", ":s/\\(\\w\\+\\) \\(\\w\\+\\)/\\2 \\1/<CR>", "smith john");
t(":s &", "|foo", ":s/foo/[&]/<CR>", "[foo]");
t(":s \\0", "|foo", ":s/o/<\\0>/g<CR>", "f<o><o>");
t(":%s", "a\nb a\na", ":%s/a/x/g<CR>", "x\nb x\nx");
t(":%s \\n in replace", "|a,b", ":s/,/\\r/<CR>", "a\nb");
t(":s \\v", "|f(x)", ":s/\\v\\((x)\\)/[\\1]/<CR>", "f[x]");
t(":s case \\u", "|foo bar", ":s/\\w\\+/\\u&/g<CR>", "Foo Bar");
t(":s \\U", "|foo bar", ":s/foo/\\U&/<CR>", "FOO bar");
t(":s / in pattern", "|a/b", ":s#/#-#<CR>", "a-b");
t(":range s", "a\na\na\na", ":2,3s/a/b/<CR>", "a\nb\nb\na");
t(":g d", "a1\nb\na2\nc", ":g/a/d<CR>", "b\nc");
t(":v d", "a1\nb\na2\nc", ":v/a/d<CR>", "a1\na2");
t(":g normal", "a\nb", ":g/./normal A;<CR>", "a;\nb;");
t(":sort", "c\na\nb", ":sort<CR>", "a\nb\nc");
t(":sort n", "10\n9\n100", ":sort n<CR>", "9\n10\n100");
t(":d range", "a\nb\nc\nd", ":2,3d<CR>", "a\nd");
t(":m", "|a\nb\nc", ":m$<CR>", "b\nc\n|a");
t(":t / :copy", "|a\nb", ":t.<CR>", "a\n|a\nb");
t(":normal", "|a\nb", ":%normal Ax<CR>", "ax\nbx");
t(":noh no error", "|a a", "/a<CR>:noh<CR>", "a |a");
t(":set ic", "|x FOO", ":set ic<CR>/foo<CR>", "x FOO");
t(":undo", "|abc", "x:undo<CR>", "|abc");
t(":registers", "|a", ":reg<CR><Esc>", "|a");
t(":nnoremap", "|abc", ":nnoremap Q x<CR>Q", "|bc");
t(":>", "|a", ":><CR>", "  |a");
t(":j", "|a\nb", ":j<CR>", "a| b");
t(":y and p", "|a\nb", ":2y<CR>p", "a\n|b\nb");

// ---------- more regex ----------
t("/ \\%( non-capturing", "|x abab", "/\\%(ab\\)\\{2}<CR>", "x |abab");
t("/ \\{n}", "|a aaa", "/a\\{3}<CR>", "a |aaa");
t("/ \\{n,m}", "|ab abbb", "/ab\\{2,3}<CR>", "ab |abbb");
t("/ [[:digit:]]", "|ab 7", "/[[:digit:]]<CR>", "ab |7");
t("/ [] with ( inside", "|x (y", "/[(]<CR>", "x |(y");
t("/ \\V very nomagic", "|xa-b a.b", "/\\Va.b<CR>", "xa-b |a.b");
t("/ \\M nomagic", "|xa*b", "/\\Ma*b<CR>", "x|a*b");
t("/ \\zs", "|foobar bar", "/foo\\zsbar<CR>", "foo|bar bar");
t("/ \\ze", "|x foobar", "/foo\\zebar<CR>", "x |foobar");
t("/ ^ mid-pattern literal", "|x a^b", "/a^b<CR>", "x |a^b");
t("/ $ mid-pattern literal", "|x a$b", "/a$b<CR>", "x |a$b");
t("/ ~ literal", "|x a~b", "/a~b<CR>", "x |a~b");
t("/ \\/ slash", "|x a/b", "/a\\/b<CR>", "x |a/b");
t("/ \\a class", "|12 ab", "/\\a<CR>", "12 |ab");
t("/ \\u upper", "|ab C", "/\\u<CR>", "ab |C");
t("/ \\_s newline", "|a\nb", "/a\\_sb<CR>", "|a\nb");
t("/ unmatched [ literal", "|x [a", "/[a<CR>", "x |[a");
t("/ \\c anywhere", "|x FOO", "/foo\\c<CR>", "x |FOO");
t("/ smartcase off by default", "|x FOO foo", "/foo<CR>", "x FOO |foo");
t(":set ic scs", "|x Foo foo", ":set ic<CR>:set scs<CR>/Foo<CR>", "x |Foo foo");
t(":s no ic by default", "|FOO foo", ":s/foo/x/<CR>", "FOO x");
t(":s literal ) and +", "|a+b)", ":s/+\\(b\\))/-\\1/<CR>", "a-b");
t(":s \\= optional", "|colr colour", ":s/colou\\=r/X/g<CR>", "colr X");
t(":s \\L ... \\e", "|ABC DEF", ":s/\\(ABC\\) \\(DEF\\)/\\L\\1\\e \\2/<CR>", "abc DEF");
t(":s \\& literal", "|a", ":s/a/x\\&y/<CR>", "x&y");
t(":s $ literal in replace", "|a", ":s/a/$1/<CR>", "$1");
t(":g with (", "f(x)\nb\ng(y)", ":g/(/d<CR>", "b");

// ---------- more text objects / ex ----------
t("d2a(", "f(a(b|c)d)", "d2a(", "|f");
t("ci( nested inner", "f(a(b|c)d)", "ci(X<Esc>", "f(a(|X)d)");
t("dit nested", "<a><b>x|y</b></a>", "dit", "<a><b>|</b></a>");
t("d2it", "<a><b>x|y</b></a>", "d2it", "<a>|</a>");
t("dit with attributes", '<p class="x">he|y</p>', "dit", '<p class="x">|</p>');
t(":m0", "a\nb\n|c", ":m0<CR>", "|c\na\nb");
t(":m+1", "|a\nb\nc", ":m+1<CR>", "b\n|a\nc");
t(":2,3m0", "a\nb\nc\nd", ":2,3m0<CR>", "b\n|c\na\nd");
t(":m into itself errors", "|a\nb\nc", ":1,2m1<CR>", "|a\nb\nc");
t(":t$", "|a\nb", ":t$<CR>", "a\nb\n|a");
t(":co0", "a\n|b", ":co0<CR>", "|b\na\nb");
t(":<", "    |a", ":<<CR>", "  |a");
t(":>>", "|a", ":>><CR>", "    |a");
t(":2,3>", "a\nb\nc", ":2,3><CR>", "a\n  b\n  c");

// ---------- numbers / misc ----------
t("C-a", "x |9 y", "<C-a>", "x 1|0 y");
t("C-a finds number", "|x 9 y", "<C-a>", "x 1|0 y");
t("count C-x", "x |10", "3<C-x>", "x |7");
t("C-a negative", "x |-1", "2<C-a>", "x |1");
t("zz does not change text", "|a", "zz", "|a");
t("insert with arrows ok", "|ab", "i<Right>X<Esc>", "a|Xb");
t("Esc from visual", "|ab", "vl<Esc>x", "|a");
t("dot repeat visual", "|abcdef", "vld.", "|ef");
t("unicode word", "|héllo wörld", "dw", "|wörld");
t("markdown list o", "- |a", "ob<Esc>", "- a\n|b");

// =================================================================
const keyMap = { Esc: "Escape", CR: "Enter", BS: "Backspace", Tab: "Tab", Right: "ArrowRight", Left: "ArrowLeft", Up: "ArrowUp", Down: "ArrowDown" };
function tokenize(keys) {
  const out = [];
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] === "<") {
      const j = keys.indexOf(">", i);
      const name = j > i ? keys.slice(i + 1, j) : null;
      if (name && (keyMap[name] || /^C-.$/.test(name))) { out.push({ special: name }); i = j; continue; }
    }
    out.push({ ch: keys[i] });
  }
  return out;
}

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || "/usr/bin/google-chrome",
  args: ["--no-sandbox"],
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(page_url);
await page.evaluate(() => editorAPI.init({ text: "", vim: true, layout: "editor" }));

let pass = 0, fail = 0;
const failures = [];
for (const [name, start, keys, expected, vimrc] of T) {
  if (filter && !name.includes(filter)) continue;
  const cursor = start.indexOf("|");
  const text = start.replace("|", "");
  // Fresh page per case, so no Vim state (marks, search, registers) leaks between cases.
  await page.goto(page_url);
  await page.evaluate((vimrc) => editorAPI.init({ text: "", vim: true, layout: "editor", vimrc }), vimrc || "");
  await page.evaluate((text, cursor) => window.__vmdTest.reset(text, cursor), text, Math.max(cursor, 0));
  await new Promise((r) => setTimeout(r, 60)); // let init's deferred focus() run first
  for (const k of tokenize(keys)) {
    if (k.ch !== undefined) {
      // Hold Shift for characters that need it on a US keyboard, like a real Mac keyboard does.
      if (/[A-Z~!@#$%^&*()_+{}|:"<>?]/.test(k.ch)) {
        await page.keyboard.down("Shift"); await page.keyboard.type(k.ch); await page.keyboard.up("Shift");
      } else await page.keyboard.type(k.ch);
    }
    else if (k.special.startsWith("C-")) {
      await page.keyboard.down("Control"); await page.keyboard.press(k.special[2]); await page.keyboard.up("Control");
    } else await page.keyboard.press(keyMap[k.special]);
    // The : / ? prompts open asynchronously; wait for the prompt to take focus like a person would.
    const inPrompt = () => page.evaluate(() => !!document.activeElement?.closest?.(".cm-vim-panel"));
    if (k.ch && ":/?".includes(k.ch)) {
      for (let n = 0; n < 50 && !(await inPrompt()); n++) await new Promise((r) => setTimeout(r, 10));
    } else if (k.special === "CR" || k.special === "Esc") {
      for (let n = 0; n < 50 && (await inPrompt()); n++) await new Promise((r) => setTimeout(r, 10));
    }
  }
  await new Promise((r) => setTimeout(r, 15));
  const got = await page.evaluate(() => window.__vmdTest.state());
  const gotStr = got.text.slice(0, got.head) + "|" + got.text.slice(got.head);
  const expectCursor = expected.includes("|");
  const ok = expectCursor ? gotStr === expected : got.text === expected;
  if (ok) pass++;
  else { fail++; failures.push({ name, keys, expected, got: gotStr, msg: got.msg }); }
}
for (const f of failures) {
  console.log(`FAIL ${f.name}  keys=${JSON.stringify(f.keys)}\n   expected ${JSON.stringify(f.expected)}\n   got      ${JSON.stringify(f.got)}${f.msg ? "  [" + f.msg + "]" : ""}`);
}
if (errors.length) console.log("Page errors:\n  " + errors.join("\n  "));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail || errors.length ? 1 : 0);
