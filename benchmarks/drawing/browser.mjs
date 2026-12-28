// A small pool of Chromium pages that run the judge. Uses the Playwright already on the machine.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const PARTS = ["geometry", "extract", "overlaps", "tidiness", "lettering", "accuracy", "wiring", "main"];
const source = () => PARTS.map((p) => readFileSync(new URL(`judge/${p}.js`, import.meta.url), "utf8")).join("\n");

/** Playwright is not a dependency of Kinetra; returns null where it is not installed. */
export function findPlaywright() { const need = createRequire(import.meta.url); for (const n of [process.env.KINETRA_PLAYWRIGHT, "playwright", "playwright-core"]) { if (!n) continue; try { return need(n); } catch { /* try the next */ } } return null; }

export async function openPool(size) {
  const pw = findPlaywright(); if (!pw) throw new Error("Playwright with Chromium is needed: install it, or set KINETRA_PLAYWRIGHT to its folder.");
  const browser = await pw.chromium.launch(process.env.KINETRA_CHROME ? { executablePath: process.env.KINETRA_CHROME } : {});
  const code = source();
  const fresh = async () => { const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 }); await page.setContent("<!doctype html><body></body>"); await page.addScriptTag({ content: code }); return page; };
  const free = await Promise.all(Array.from({ length: size }, fresh)), waiting = [];
  const take = () => (free.length ? Promise.resolve(free.pop()) : new Promise((r) => waiting.push(r)));
  const give = (p) => (waiting.length ? waiting.shift()(p) : free.push(p));
  return {
    version: browser.version(),
    size,
    async use(fn) { const page = await take(); try { return await fn(page); } finally { give(page); } },
    judge(svg, expect) { return this.use((page) => page.evaluate(([s, e]) => KJ.judge(s, e), [svg, expect ?? {}])); },
    close: () => browser.close(),
  };
}
