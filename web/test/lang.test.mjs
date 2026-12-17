// Checks that files get the right syntax highlighting, and :set ft / renaming.
// Usage: CHROME=/path/to/chrome node test/lang.test.mjs
import puppeteer from "puppeteer-core";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const page_ = process.env.EDITOR_HTML || path.resolve(here, "../../Resources/web/editor.html");
const b = await puppeteer.launch({ executablePath: process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--no-sandbox", "--allow-file-access-from-files"] });
const cases = [
  ["notes.md", "# hi", "Markdown"], ["", "# hi", "Markdown"], ["run.sh", "if [ -f x ]; then\n  echo \"hi\" # note\nfi", "Shell"], ["script", "#!/usr/bin/env python3\nprint(1)", "Python"],
  ["tool", "#!/bin/zsh\necho", "Shell"], [".zshrc", "export A=1", "Shell"], ["a.py", "x=1", "Python"], ["index.html", "<p>x</p>", "HTML"],
  ["style.css", "a{color:red}", "CSS"], ["app.js", "let a=1", "JavaScript"], ["a.ts", "let a:number", "TypeScript"], ["data.json", "{}", "JSON"],
  ["c.yaml", "a: 1", "YAML"], ["Dockerfile", "FROM x", "Dockerfile"], ["main.go", "package main", "Go"], ["a.swift", "let x", "Swift"],
  ["readme.txt", "plain", null], ["Makefile", "all:", null], ["x.rb", "puts 1", "Ruby"], ["x.zsh", "echo", "Shell"],
];
let fail = 0;
for (const [name, text, want] of cases) {
  const p = await b.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.goto("file://" + page_); await p.waitForFunction(() => window.editorAPI);
  await p.evaluate((t, n) => editorAPI.init({ text: t, vim: true, layout: "split", fileName: n }), text, name);
  await new Promise(r => setTimeout(r, 400));
  const r = await p.evaluate(() => ({ lang: editorAPI.language(), label: document.getElementById("status-lang").textContent, tokens: document.querySelectorAll(".cm-content span[class]").length, preview: document.getElementById("preview").innerHTML.slice(0, 60) }));
  const ok = r.lang === want && errs.length === 0;
  if (!ok) fail++;
  console.log(ok ? "ok  " : "FAIL", (name || "(untitled)").padEnd(12), "->", String(r.lang).padEnd(10), "label", r.label.padEnd(10), "spans", r.tokens, errs.join(";"), r.preview.replace(/\n/g, " "));
  await p.close();
}
// :set ft
const p = await b.newPage(); await p.goto("file://" + page_); await p.waitForFunction(() => window.editorAPI);
await p.evaluate(() => editorAPI.init({ text: "x = 1", vim: true, layout: "split", fileName: "notes.txt" }));
await p.focus(".cm-content");
for (const cmd of ["set ft=python", "set ft?"]) { await p.keyboard.type(":"); await new Promise(r => setTimeout(r, 100)); await p.keyboard.type(cmd); await p.keyboard.press("Enter"); await new Promise(r => setTimeout(r, 400)); }
const ft = await p.evaluate(() => editorAPI.language());
if (ft !== "Python") fail++;
console.log(ft === "Python" ? "ok  " : "FAIL", ":set ft=python ->", ft);
await p.keyboard.type(":"); await new Promise(r => setTimeout(r, 100)); await p.keyboard.type("set ft=nosuch"); await p.keyboard.press("Enter"); await new Promise(r => setTimeout(r, 300));
const bad = await p.evaluate(() => [editorAPI.language(), document.getElementById("status-msg").textContent]);
if (bad[0] !== "Python" || !bad[1].includes("unknown filetype")) fail++;
console.log(bad[0] === "Python" ? "ok  " : "FAIL", ":set ft=nosuch ->", bad.join(" | "));
await p.evaluate(() => editorAPI.setFileName("renamed.sh")); await new Promise(r => setTimeout(r, 300));
const renamed = await p.evaluate(() => editorAPI.language());
if (renamed !== "Shell") fail++;
console.log(renamed === "Shell" ? "ok  " : "FAIL", "rename to renamed.sh ->", renamed);
await b.close();
console.log(fail ? fail + " failed" : "all language checks passed");
process.exit(fail ? 1 : 0);
