// Keeps the picture judge working without running the whole benchmark. The parts that need a browser are skipped,
// with the reason, on machines where Playwright is not installed.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { findPlaywright, openPool } from "../browser.mjs";
import { formula, modelExpectations } from "../cases/model.mjs";
import { rayInBox, rng } from "../cases/common.mjs";
import { randomCases } from "../cases/random.mjs";
import { loadEngine } from "../engine.mjs";
import { compare, score } from "../score.mjs";
import { validate } from "../validation/validate.mjs";

const here = fileURLToPath(new URL("../", import.meta.url));
const skip = findPlaywright() ? false : "Playwright is not installed on this machine";
let pool: Awaited<ReturnType<typeof openPool>> | undefined;
before(async () => { if (!skip) pool = await openPool(2); });
after(async () => { await pool?.close(); });

test("the benchmark never imports the engine's gate, collision shapes or text metrics", () => {
  const files = (readdirSync(here, { recursive: true }) as string[]).filter((f) => /\.(mjs|js)$/.test(f));
  assert.ok(files.length > 10);
  for (const f of files) {
    const src = readFileSync(resolve(here, f), "utf8");
    assert.doesNotMatch(src, /toolkit\/(gate|geometry|text_metrics|labels|checks|backdrops|style)|schematic_kit|\.gate\b|labelsClear|measureLabelWidth|checkToolkitStyle/, f);
    if (f !== "engine.mjs") assert.doesNotMatch(src, /packages\/core\/src/, `${f} reaches into the engine`);
  }
});

test("its own formula reader handles units, precedence and functions", () => {
  const env = new Map([["m", { v: 4, d: [0, 1, 0, 0, 0, 0, 0] }]]), v = (s: string) => formula(s)(env).v, near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
  near(v("m*9.81 m/s^2*sin(30 deg)"), 19.62); near(v("-3^2"), -9); near(v("2^3^2"), 512); near(v("150 cm"), 1.5); near(v("4/2 m"), 2); near(v("sqrt(16)/2 - 1"), 1); near(v("12 kN"), 12000);
  assert.throws(() => v("sin(30)")); assert.throws(() => v("3 m + 2 s")); assert.throws(() => v("nothing*2"));
});

test("placement and arrow lengths are worked out from the model alone", () => {
  const e = modelExpectations({ canvas: { width: 400, height: 200, world: { xMin: 0, xMax: 8, yMin: 0, yMax: 4 } }, vars: { F: "30 N" }, scales: { force: { per: "10 N" } }, elements: [{ id: "a", type: "roundedBox", at: { x: 1, y: 2 }, w: 1, h: 1 }, { id: "b", type: "roundedBox", place: { rightOf: "a", gap: 0.5 }, w: 2, h: 1 }, { id: "f", type: "force", from: "b.right", angle: 0, magnitude: "F" }] }, undefined);
  assert.deepEqual(e.places.map((p: { x: number }) => p.x), [50, 150]);
  assert.deepEqual([e.arrows[0].tail, e.arrows[0].tip], [{ x: 200, y: 100 }, { x: 350, y: 100 }]);
  assert.deepEqual(rayInBox({ x: 0, y: 0 }, { x: 1, y: 1 }, { xMin: -1, xMax: 4, yMin: -1, yMax: 2 }), [{ x: 0, y: 0 }, { x: 2, y: 2 }]);
});

test("the same seed gives the same cases, another seed others", async () => {
  const E = await loadEngine(resolve(here, "../..")), models = (s: number) => JSON.stringify(randomCases(E, s, 2).map((c) => c.model));
  assert.equal(models(5), models(5)); assert.notEqual(models(5), models(6)); assert.equal(rng(3)(), rng(3)());
});

test("scores keep refusals apart and withhold checks that failed validation", () => {
  const has = { text: true, lines: true, backdrop: false, symbols: 0 }, base = { group: "g", family: "f", has, shape: { layout: true }, measures: [] }, bad = { check: "text-on-line", message: "", box: [0, 0, 1, 1], size: 1 };
  const run = (faults: object[], trusted: boolean) => { const cases = [{ ...base, id: "a", status: "drawn", should: "draw", faults }, { ...base, id: "b", status: "refused", should: "draw", reason: "" }, { ...base, id: "c", status: "refused", should: "either", reason: "" }]; return { meta: { seed: 1 }, cases, summary: score(cases, { checks: { "text-on-line": { trusted } } }) }; };
  const x = run([bad], true), y = run([], true);
  assert.equal(x.summary.checks["text-on-line"].faulty, 1); assert.equal(x.summary.drawings.all.refusedNeedlessly, 1); assert.equal(x.summary.drawings.all.refusedUndecided, 1);
  assert.equal(run([bad], false).summary.checks["text-on-line"].withheld, true);
  const d = compare(x, y); assert.deepEqual(d.rows.find((r) => r.check === "text-on-line")!.fixed, ["a"]);
});

test("a clean drawing passes and each kind of overlap is named", { skip }, async () => {
  const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200"><rect x="0" y="0" width="300" height="200" fill="#fff"/>${body}</svg>`;
  const line = `<line x1="20" y1="100" x2="280" y2="100" stroke="#222" stroke-width="1.5"/>`, text = (x: number, y: number) => `<text x="${x}" y="${y}" font-size="12" font-family="Arial" fill="#222">label</text>`;
  const kinds = async (body: string) => (await pool!.judge(svg(body), {})).faults.map((f: { check: string }) => f.check);
  assert.deepEqual(await kinds(line + text(100, 90)), []);
  assert.deepEqual(await kinds(line + text(100, 104)), ["text-on-line"]);
  assert.deepEqual(await kinds(line + `<rect x="98" y="94" width="40" height="14" fill="#fff" stroke="none"/>` + text(100, 104)), ["backdrop-hides"]);
  assert.deepEqual(await kinds(text(100, 90) + text(104, 92)), ["text-on-text"]);
  assert.deepEqual(await kinds(text(290, 90)), ["cut-off"]);
  assert.deepEqual(await kinds(`<line x1="20" y1="100" x2="280" y2="102" stroke="#222"/>`), ["leaning-line"]);
  assert.deepEqual(await kinds(`<line x1="20" y1="100" x2="280" y2="100" stroke="#eee"/>` + text(100, 104)), [], "text may sit on a grid line");
});

test("planted faults are caught and drawings checked by eye raise no false alarm", { skip }, async () => {
  const v = await validate(pool!, { perKind: 2, only: /^(gallery\/(projectile|rc-circuit|concave)|example\/toolkit\/proof\/(02|24|27)|template\/(optics|pulley|logic|timing|plot|netlist)\/0|random\/(flow|forces)\/1)/ });
  assert.deepEqual(v.falseAlarms, []);
  assert.ok(v.planted >= 40, `only ${v.planted} faults planted`); assert.ok(v.caught / v.planted >= 0.9, JSON.stringify(v.kinds.filter((k) => k.caught < k.planted)));
  // The four faults that were known before the judge was written.
  const seen = async (id: string) => { const { fixtures } = await import("../validation/validate.mjs"), f = fixtures().find((q) => q.id === id)!; return new Set((await pool!.judge(f.svg, f.expect)).faults.map((q: { check: string }) => q.check)); };
  assert.ok((await seen("example/toolkit/proof/27-cpu-datapath")).has("leaning-line")); assert.ok((await seen("gallery/concave-mirror")).has("backdrop-hides"));
  assert.ok((await seen("gallery/projectile")).has("text-on-line")); assert.ok((await seen("gallery/rc-circuit")).has("dangling-end"));
});
