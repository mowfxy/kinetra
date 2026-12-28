// Every toolkit part, drawn from its own catalogue sample with varied sizes, alone in a 4 x 3 cell.
import { hash, rng } from "./common.mjs";
import { modelExpectations } from "./model.mjs";

/** A composition as a case: a refusal carries the engine's error codes; a drawing gets independent expectations. */
export function compositionCase(E, id, group, family, model, extra = {}) {
  const { layout = false, crossingAllowed = false, ...rest } = extra, c = { id, group, family, model, ...rest };
  c.render = () => { const r = E.toolkit.compose(structuredClone(model)); c.report = r.report; if (!r.ok) throw Object.assign(new Error(r.errors.map((e) => `${e.code}: ${e.message}`).join(" | ")), { refusal: r.errors.map((e) => e.code) }); return r.svg; };
  Object.defineProperty(c, "expect", { configurable: true, get: () => ({ ...modelExpectations(model, c.report), layout, crossingAllowed }) });
  return c;
}
export function partCases(E, seed, per) {
  const out = [], samples = E.toolkit.TOOLKIT_PART_SAMPLES;
  for (const type of [...samples.keys()].sort()) for (let i = 0; i < per; i++) {
    const id = `part/${type}/${i}`, r = rng(hash(`${seed}/${id}`));
    let elements; try { elements = samples.get(type)("p", { x: 2, y: 1.5 }, r); } catch (e) { elements = null; out.push({ id, group: "parts", family: type, mustDraw: true, render: () => { throw e; }, expect: {} }); continue; }
    out.push(compositionCase(E, id, "parts", type, { canvas: { width: 360, height: 270, world: { xMin: 0, xMax: 4, yMin: 0, yMax: 3 } }, elements }, { mustDraw: true }));
  }
  // The eleven basic shapes have no catalogue sample; these are the forms documented in docs/toolkit/engine.md.
  const P = (x, y) => ({ x, y }), basic = {
    point: (r) => [{ id: "p", type: "point", at: P(r.in(1, 3), 1.5), label: "P" }], rect: (r) => [{ id: "p", type: "rect", at: P(2, 1.5), w: r.in(1, 2.4), h: r.in(0.6, 1.6), rotation: r.of([0, 30]), label: "box" }], block: (r) => [{ id: "p", type: "block", at: P(2, 1.5), w: r.in(1, 2.4), h: r.in(0.6, 1.6), label: "m" }], circle: (r) => [{ id: "p", type: "circle", at: P(2, 1.5), r: r.in(0.4, 1.1), label: "C" }],
    segment: (r) => [{ id: "p", type: "segment", from: P(0.6, r.in(0.5, 1.2)), to: P(3.4, r.in(1.8, 2.4)), label: "L" }], polyline: (r) => [{ id: "p", type: "polyline", points: [P(0.6, 0.6), P(1.6, r.in(1.6, 2.4)), P(3.3, 1)] }], polygon: (r) => [{ id: "p", type: "polygon", points: [P(0.6, 0.6), P(3.2, 0.6), P(2, r.in(1.6, 2.4))], label: "A" }], arc: (r) => [{ id: "p", type: "arc", at: P(2, 1.2), r: r.in(0.6, 1), from: 20, to: r.in(100, 160) }],
    arrow: (r) => [{ id: "p", type: "arrow", from: P(1, 1), angle: r.in(15, 75), length: r.in(0.8, 1.6), label: "v" }], force: (r) => [{ id: "p", type: "force", from: P(1.8, 1.2), angle: r.in(100, 170), length: r.in(0.8, 1.3), label: "F_1" }], curve: (r) => [{ id: "p", type: "curve", fn: `0.3 + ${r.in(0.1, 0.2)}*x^2`, domain: [0.5, 3.4], label: "y(x)" }], text: () => [{ id: "p", type: "text", text: "x_1 = 3 m", at: P(2, 1.5) }] };
  for (const [type, make] of Object.entries(basic)) for (let i = 0; i < per; i++) { const id = `part/${type}/${i}`; out.push(compositionCase(E, id, "parts", type, { canvas: { width: 360, height: 270, world: { xMin: 0, xMax: 4, yMin: 0, yMax: 3 } }, elements: make(rng(hash(`${seed}/${id}`))) }, { mustDraw: true })); }
  return out;
}
