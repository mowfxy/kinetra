// The drawing benchmark. See README.md.
//   npm run benchmark:drawing                      quick run, about a minute
//   npm run benchmark:drawing -- --full            several times as many drawings
//   npm run benchmark:drawing -- --compare a.json b.json
import { execFileSync } from "node:child_process";
import { cpus } from "node:os";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openPool } from "./browser.mjs";
import { allCases } from "./cases/index.mjs";
import { ENGINE_FILES, loadEngine } from "./engine.mjs";
import { compareHtml, reportHtml } from "./report.mjs";
import { compare, score } from "./score.mjs";
import { validate } from "./validation/validate.mjs";

const HERE = dirname(fileURLToPath(import.meta.url)), REPO = resolve(HERE, "../..");
const SIZES = { quick: { templates: 16, parts: 2, random: 16, perKind: 8 }, full: { templates: 60, parts: 8, random: 60, perKind: 24 } };

function options(argv) {
  const o = { mode: "quick", seed: 1, root: REPO, out: null, compare: null, only: null, pages: null };
  for (let i = 0; i < argv.length; i++) { const a = argv[i], v = () => { const x = argv[++i]; if (x === undefined) throw new Error(`${a} needs a value`); return x; };
    if (a === "--full") o.mode = "full"; else if (a === "--quick") o.mode = "quick"; else if (a === "--seed") o.seed = Number(v()); else if (a === "--root") o.root = resolve(v()); else if (a === "--out") o.out = resolve(v()); else if (a === "--only") o.only = new RegExp(v()); else if (a === "--pages") o.pages = Number(v()); else if (a === "--compare") o.compare = [v(), v()]; else throw new Error(`Unknown option ${a}. Options: --quick --full --seed n --root folder --out folder --only pattern --pages n --compare before.json after.json`); }
  if (!Number.isInteger(o.seed)) throw new Error("--seed needs a whole number"); if (o.pages !== null && !(o.pages >= 1)) throw new Error("--pages needs a number of at least 1");
  return o;
}
const git = (root, ...a) => { try { return execFileSync("git", ["-C", root, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };

/** Draws one case and times it. The first call warms the code up; the middle of three more is the time reported
 * (one more for drawings over 60 ms, whose times vary little by comparison). */
function draw(c) {
  const should = c.mustRefuse ? "refuse" : c.mustDraw ? "draw" : "either", row = { id: c.id, group: c.group, family: c.family, should };
  try { const t1 = performance.now(), svg = c.render(), t = [], slow = performance.now() - t1 > 60; if (!c.untimed) { for (let i = 0; i < (slow ? 1 : 3); i++) { const s = performance.now(); c.render(); t.push(performance.now() - s); } row.renderMs = Math.round(t.sort((a, b) => a - b)[slow ? 0 : 1] * 1000) / 1000; } return { row, svg }; }
  // A plain Error with a message is how the templates decline; anything else is a bug surfacing.
  catch (e) { const plain = e.refusal || e.constructor === Error; return { row: { ...row, status: plain ? "refused" : "crashed", codes: e.refusal, reason: String(e.message ?? e).slice(0, 400) } }; }
}

export async function run(o, log = console.log) {
  const t0 = performance.now(), size = SIZES[o.mode], E = await loadEngine(o.root);
  // One core is left for this process and one for everything else on a 4-core machine.
  const pool = await openPool(o.pages ?? Math.max(1, Math.min(4, cpus().length - 1)));
  try {
    const cases = allCases(E, o.root, { seed: o.seed, ...size }).filter((c) => !o.only || o.only.test(c.id)), svgs = new Map(), rows = []; if (!cases.length) throw new Error("No case matches --only");
    log(`${cases.length} cases, ${pool.size} pages`);
    const sizeOf = new Map(cases.map((c) => { const m = c.model?.canvas ?? c.model?.opts ?? c.model; return [c.id, Number.isFinite(m?.width) && Number.isFinite(m?.height) ? [m.width, m.height] : c.asked ?? null]; })), asks = (id) => sizeOf.get(id);
    const drawn = []; for (const c of cases) { const { row, svg } = draw(c); rows.push(row); if (svg !== undefined) { svgs.set(c.id, svg); const expect = c.expect; drawn.push({ row, svg, expect }); } } // drawn before judging, so that timing is not disturbed
    log(`drawn in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    await Promise.all(drawn.map(async ({ row, svg, expect }) => {
      let r; try { r = await pool.judge(svg, expect); } catch (e) { throw new Error(`The judge failed on ${row.id}: ${e.message}`); }
      // A figure returned at another size than the one asked for has had its canvas cut to it, so how it fills and sits on that
      // canvas says nothing; those two checks are left out rather than counted as passed. (Netlists never take a size.)
      const want = asks(row.id), trimmed = !!want && (Math.abs(want[0] - r.width) > 1 || Math.abs(want[1] - r.height) > 1);
      if (trimmed) { r.faults = r.faults.filter((f) => f.check !== "poor-fill" && f.check !== "off-centre"); row.askedFor = want; }
      const wired = !!(expect.circuit || expect.contacts?.length);
      Object.assign(row, { status: "drawn", width: r.width, height: r.height, faults: r.faults, measures: r.measures, has: r.has, shape: { layout: !!expect.layout && !trimmed, ...(trimmed ? { trimmed } : {}), wired, circuit: !!expect.circuit, labels: !!expect.labels, visible: !!expect.visible?.length }, ...(expect.skipped ? { unchecked: expect.skipped } : {}), ...(r.notes.length ? { notes: r.notes } : {}) });
    }));
    log(`judged in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    const validation = await validate(pool, { perKind: size.perKind }); log(`judge validated in ${((performance.now() - t0) / 1000).toFixed(0)} s: ${validation.caught} of ${validation.planted} planted faults caught`);
    const meta = { version: 1, date: new Date().toISOString(), mode: o.mode, seed: o.seed, sizes: size, commit: git(o.root, "rev-parse", "HEAD"), engineCommit: git(o.root, "log", "-1", "--format=%H", "--", ...ENGINE_FILES) || "unknown", engineDirty: git(o.root, "status", "--porcelain", "--", ...ENGINE_FILES) !== "", judgeCommit: git(REPO, "log", "-1", "--format=%H", "--", "benchmarks/drawing") || "uncommitted", node: process.version, chromium: pool.version, pages: pool.size, seconds: Math.round((performance.now() - t0) / 1000) };
    return { result: { meta, summary: score(rows, validation), validation, cases: rows }, svgs };
  } finally { await pool.close(); }
}

/** One line per case keeps the file readable in a diff and small enough to commit. */
export const resultJson = (r) => { const { cases, ...rest } = r; return JSON.stringify(rest, null, 1).replace(/\n\}$/, ",\n") + ` "cases": [\n${cases.map((c) => JSON.stringify(c)).join(",\n")}\n ]\n}\n`; };

function printSummary(r) {
  const n = r.summary.named; if (n.length) console.log(`\nreported faults: ${n.filter((x) => x.state === "fixed").length} fixed, ${n.filter((x) => x.state !== "fixed").length} not (${n.filter((x) => x.state !== "fixed").map((x) => x.state === "present" ? x.name : `${x.name}: ${x.state}`).join(", ")})`);
  const d = r.summary.drawings.all; console.log(`\n${d.drawn} of ${d.asked} drawn, ${d.clean} without a fault; ${d.refusedNeedlessly} refused needlessly, ${d.crashed} crashed`);
  if (r.summary.trimmed.drawings) console.log(`${r.summary.trimmed.drawings} of ${r.summary.trimmed.of} figures came back at another size than asked for; canvas fill and centring are not judged on those`);
  for (const cat of ["overlap", "tidiness", "text", "placement", "physics"]) { console.log(`\n${cat}`); for (const [k, c] of Object.entries(r.summary.checks)) if (c.category === cat) console.log(`  ${k.padEnd(20)} ${c.withheld ? "withheld (check not validated)" : `${String(c.faulty).padStart(4)} of ${String(c.drawings).padEnd(5)} drawings, ${c.faults} faults`}`); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const o = options(process.argv.slice(2)), out = o.out ?? join(REPO, "out/benchmark-drawing"); mkdirSync(out, { recursive: true });
    if (o.compare) {
      const d = compare(...o.compare.map((f) => JSON.parse(readFileSync(f, "utf8")))); writeFileSync(join(out, "comparison.html"), compareHtml(d)); writeFileSync(join(out, "comparison.json"), JSON.stringify(d, null, 1) + "\n");
      for (const n of d.named) console.log(`${n.name.padEnd(24)} ${n.before} -> ${n.state}`); for (const r of d.rows) if (!r.withheld && (r.before.faulty || r.after.faulty)) console.log(`${r.check.padEnd(20)} ${r.before.faulty}/${r.before.drawings} -> ${r.after.faulty}/${r.after.drawings}${r.fixed ? `   fixed ${r.fixed.length}, newly broken ${r.broken.length}` : ""}`); console.log(`\n${join(out, "comparison.html")}`);
    } else { const { result, svgs } = await run(o); writeFileSync(join(out, "result.json"), resultJson(result)); writeFileSync(join(out, "report.html"), reportHtml(result, svgs)); printSummary(result); console.log(`\n${result.meta.seconds} s\n${join(out, "result.json")}\n${join(out, "report.html")}`); }
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
