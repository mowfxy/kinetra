// Seeded random compositions. Each kind states beforehand what a correct engine should do with it:
//   draw     a clear arrangement exists by construction (every part and label has its own free space), so refusing is wrong
//   refuse   two opaque parts overlap by construction, so drawing it is wrong
//   either   crowded at random; nobody has shown that it can be drawn, so a refusal is recorded but not held against the engine
import { hash, rng } from "./common.mjs";
import { compositionCase } from "./toolkit.mjs";
const WORDS = ["pump", "tank", "valve", "sensor", "motor", "filter", "mixer", "drive", "load", "relay", "buffer", "clock"], NAMES = ["A", "B", "C", "D", "P", "Q", "R", "S"], K = 50;
const canvas = (w, h) => ({ width: w * K, height: h * K, world: { xMin: 0, xMax: w, yMin: 0, yMax: h } });
const P = (x, y) => ({ x: Number(x.toFixed(3)), y: Number(y.toFixed(3)) });

function flow(r, crowded) { // boxes in a grid joined to neighbours; box text is centred, gaps are free
  const cols = crowded ? 6 : r.int(3, 4), rows = crowded ? 5 : r.int(2, 3), W = 16, H = 10, cw = W / cols, ch = (H - 1) / rows, w = cw * (crowded ? 0.55 : 0.5), h = ch * 0.42, elements = [];
  const at = (i, j) => P((i + 0.5) * cw, (j + 0.5) * ch + 0.3), id = (i, j) => `b${i}${j}`;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) elements.push({ id: id(i, j), type: "roundedBox", at: at(i, j), w: Number(w.toFixed(3)), h: Number(h.toFixed(3)), text: r.of(WORDS) });
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { if (i + 1 < cols && r() < 0.8) elements.push({ id: `h${i}${j}`, type: "connector", from: `${id(i, j)}.right`, to: `${id(i + 1, j)}.left` }); if (j + 1 < rows && r() < 0.5) elements.push({ id: `v${i}${j}`, type: "connector", from: `${id(i, j)}.top`, to: `${id(i, j + 1)}.bottom` }); }
  return { canvas: canvas(W, H), title: "Process", elements };
}
function forces(r) { // arrows from one point, at least 40 degrees apart, each with free space beyond its tip
  const n = r.int(3, 6), start = r.in(0, 360), elements = [{ id: "o", type: "point", at: P(8, 5) }], ids = [], vars = {};
  for (let i = 0; i < n; i++) { const a = start + (360 / n) * i + r.in(-8, 8), id = `F${i}`; ids.push(id); vars[`F${i}`] = `${r.in(20, 60, 1)} N`; elements.push({ id, type: "force", from: P(8, 5), angle: Number((a % 360).toFixed(2)), magnitude: `F${i}`, label: `F_${i + 1}`, mayTouch: ["o", ...ids] }); }
  return { canvas: canvas(16, 10), title: "Concurrent forces", vars, scales: { force: { per: "20 N" } }, elements };
}
function scatter(r, crowded) { // labelled points, one per cell; a cell always has room for its label on the right
  const cols = crowded ? 11 : 6, rows = crowded ? 9 : 5, W = 16, H = 10, elements = [];
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if (r() < 0.85) elements.push({ id: `p${i}_${j}`, type: "point", at: P((i + 0.18 + 0.12 * r()) * (W / cols), (j + 0.35 + 0.3 * r()) * ((H - 0.8) / rows) + 0.1), label: `${r.of(NAMES)}_${r.int(1, 9)}` });
  return { canvas: canvas(W, H), title: "Points", elements };
}
function mixed(r) { // one part per large cell, each labelled, nothing between cells
  const elements = [], W = 16, H = 10; let k = 0;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const c = P((i + 0.5) * 4, (j + 0.5) * 3.1 + 0.2), id = `e${k++}`, label = `${r.of(NAMES)}_{${r.int(1, 12)}}`; elements.push(r.of([() => ({ id, type: "circle", at: c, r: r.in(0.4, 0.8), label }), () => ({ id, type: "rect", at: c, w: r.in(1, 2), h: r.in(0.7, 1.2), rotation: r.of([0, 0, 25]), label }), () => ({ id, type: "arrow", from: P(c.x - 0.6, c.y - 0.4), angle: r.in(0, 80), length: r.in(0.8, 1.4), label }), () => ({ id, type: "charge", at: c, sign: r.of(["+", "-"]), r: 0.3, label }), () => ({ id, type: "mass", at: c, w: 0.9, h: 0.7, text: "m" })])()); }
  return { canvas: canvas(W, H), title: "Assorted parts", elements };
}
function tangle(r) { // lines, arrows, points and labels thrown on the page
  const elements = [], n = r.int(8, 16), p = () => P(r.in(1, 15), r.in(1, 9)), ids = [];
  for (let i = 0; i < n; i++) { const id = `t${i}`, label = `${r.of(NAMES)}_{${i}}`; elements.push({ ...r.of([() => ({ type: "segment", from: p(), to: p(), label }), () => ({ type: "arrow", from: p(), angle: r.in(0, 360), length: r.in(1.5, 5), label }), () => ({ type: "point", at: p(), label }), () => ({ type: "circle", at: p(), r: r.in(0.4, 1), label })])(), id, mayTouch: [...ids] }); ids.push(id); }
  return { canvas: canvas(16, 10), title: "Crowded page", elements };
}
function collide(r) { // a second box pushed 20 to 80% into the first, with no permission to touch
  const w = 2.4, h = 1.4, k = r.in(0.2, 0.8), c = P(r.in(4, 10), r.in(3, 6));
  return { canvas: canvas(16, 10), elements: [{ id: "a", type: "roundedBox", at: c, w, h, text: "one" }, { id: "b", type: "roundedBox", at: P(c.x + w * (1 - k), c.y + h * r.in(0, 0.4)), w, h, text: "two" }] };
}
function plots(r) { // axes with one or two smooth curves and a labelled point
  const a = r.in(0.5, 2), b = r.in(0.5, 1.5), f = r.of([[`${a}*exp(-x/${b})`, a], [`${a}*(1 - exp(-x*${b}))`, a], [`${a}*x/(${b} + x)`, a], [`${a}*sin(x*${b}*1 rad)`, a]]), low = f[0].includes("sin") ? -a : 0;
  const elements = [{ id: "ax", type: "axes", at: P(2, 2), w: 12, h: 6, x: { min: 0, max: 6, ticks: 6, label: "t", unit: "s" }, y: { min: Number((1.2 * low).toFixed(3)), max: Number((1.2 * a).toFixed(3)), ticks: 4, label: "y" } }, { id: "s", type: "series", axes: "ax", fn: f[0], color: "rayAlt" }];
  return { canvas: canvas(16, 10), title: "Response", elements };
}
export const RANDOM = { "flow": [flow, "draw"], "flow-crowded": [(r) => flow(r, true), "draw"], "forces": [forces, "draw"], "points": [scatter, "draw"], "points-crowded": [(r) => scatter(r, true), "draw"], "assorted": [mixed, "draw"], "plots": [plots, "draw"], "tangle": [tangle, "either"], "forced-overlap": [collide, "refuse"] };
export function randomCases(E, seed, per) {
  return Object.entries(RANDOM).flatMap(([family, [make, should]]) => Array.from({ length: per }, (_, i) => { const id = `random/${family}/${i}`; return compositionCase(E, id, family === "tangle" || family.includes("crowded") ? "random-crowded" : "random", family, make(rng(hash(`${seed}/${id}`))), { crossingAllowed: family === "tangle", mustDraw: should === "draw", mustRefuse: should === "refuse" }); }));
}
