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

test("edits made for new drawing styles do not hide faults", { skip }, async () => {
  const page = (body: string, vb = "0 0 300 200", w = 300, h = 200) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${vb}"><rect x="0" y="0" width="300" height="200" fill="#fff"/>${body}</svg>`;
  const kinds = async (svg: string, expect: object) => (await pool!.judge(svg, expect)).faults.map((f: { check: string }) => f.check);
  // A trimmed or scaled figure is read through its own window, and a part that is off stays off.
  const box = (x: number) => `<rect x="${x}" y="80" width="60" height="40" fill="none" stroke="#222"/>`, places = { places: [{ kind: "centre", what: "box", x: 130, y: 100, w: 60, h: 40 }] };
  for (const [vb, w, h] of [["0 0 300 200", 300, 200], ["50 40 200 120", 200, 120], ["50 40 200 120", 400, 240]] as const) { assert.deepEqual(await kinds(page(box(100), vb, w, h), places), [], vb); assert.deepEqual(await kinds(page(box(104), vb, w, h), places), ["placement"], vb); }
  // A line that its dash pattern stops early is measured where it stops.
  const ray = { segments: [{ check: "rays", what: "ray", a: { x: 20, y: 50 }, b: { x: 220, y: 50 } }] }, line = (dash: string) => page(`<line x1="20" y1="50" x2="220" y2="50" stroke="#222" stroke-dasharray="${dash}"/>`);
  assert.deepEqual(await kinds(line("199 200"), ray), []); assert.deepEqual(await kinds(line("120 200"), ray), ["rays"]);
  const pieces = Array.from({ length: 60 }, (_, i) => `<line x1="${20 + 3 * i}" y1="50" x2="${23 + 3 * i}" y2="50" stroke="#222" stroke-dasharray="4 4"/>`).join("");
  assert.deepEqual(await pool!.use((p) => p.evaluate((s: string) => { const J = (globalThis as any).KJ; return J.extract(J.mount(s)).strokes.map((q: any) => [q.dashed, q.subs[0].pts.length]); }, page(pieces))), [[true, 61]], "short pieces of a dashed curve stay one dashed curve");
  // A gate input fed from a written name counts only when it is that signal's own name.
  const gate = (name: string) => page(`<path data-net="A" data-input="g:0" d="M 60 100 H 140" fill="none" stroke="#333"/><rect x="140" y="80" width="50" height="40" fill="#fff" stroke="#333"/><text x="46" y="104" font-size="12" font-family="Arial" fill="#222">${name}</text>`);
  const logic = { logic: { wires: [{ net: "A", input: "g:0" }], names: { A: "A" }, drivers: { A: "in" } } };
  assert.deepEqual(await kinds(gate("A"), logic), []); assert.deepEqual(await kinds(gate("B"), logic), ["connectivity"]);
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
