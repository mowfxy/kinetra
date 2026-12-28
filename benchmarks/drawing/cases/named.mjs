// Every fault reported from the first baseline, pinned to one fixed drawing that showed it on engine f49938a.
// These run in every mode with any seed, so each later result says of each fault: fixed or not.
import { hash, rng } from "./common.mjs";
import { fileCases, galleryCases } from "./files.mjs";
import { FAMILIES } from "./templates.mjs";
import { textCases } from "./text.mjs";
import { partCases } from "./toolkit.mjs";

const T = (family, seed, i) => ({ template: [family, seed, i] }), F = (file) => ({ file });
/** name, what was wrong, the drawing, and what shows that it is still wrong: a fault of these kinds, or a measurement over a limit. */
export const NAMED = [
  ["3d-box-faces", "3D box is missing faces", T("scene3d-box", 1, 0), { checks: ["placement"] }], ["3d-sphere-size", "3D sphere is far too small", T("scene3d", 1, 1), { checks: ["placement"] }], ["3d-labels", "3D labels sit on axes and arrowheads", T("scene3d", 1, 0), { checks: ["text-on-line", "text-on-text"] }], ["3d-arrow-tip", "3D arrowheads end past the point", T("scene3d", 1, 0), { checks: ["arrow-length"] }],
  ["circuit-junction-dot", "four wires meet without a junction dot", T("netlist-crowded", 3, 10), { checks: ["connectivity"] }], ["circuit-junction-dot-2", "four wires meet without a junction dot (second circuit)", T("netlist-crowded", 1, 3), { checks: ["connectivity"] }], ["circuit-labels-crowded", "crowded netlist: labels on wires and symbols", T("netlist-crowded", 1, 5), { checks: ["text-on-line", "text-on-edge", "text-on-text"] }], ["circuit-stray-wire", "RC circuit has a stray wire end", F("gallery/rc-circuit"), { checks: ["dangling-end"] }], ["circuit-wire-loop", "placed circuit has a wire loop with no part", T("schematic", 1, 0), { checks: ["wire-loop"] }], ["circuit-slow", "crowded netlist takes over 150 ms", T("netlist-crowded", 1, 0), { ms: 150 }],
  ["logic-behind-gates", "logic wires run behind gates", T("logic", 1, 0), { checks: ["line-through-symbol"] }], ["logic-nets-merge", "different logic nets drawn on top of each other", T("logic", 1, 2), { checks: ["connectivity"] }], ["logic-canvas", "logic figure is small and pushed aside", T("logic", 1, 1), { checks: ["poor-fill", "off-centre"] }],
  ["datapath-lean", "CPU datapath lines lean", F("example/toolkit/proof/27-cpu-datapath"), { checks: ["leaning-line"] }], ["relation-drift", "rightOf gaps drift by 1 px a step", F("example/toolkit/proof/27-cpu-datapath"), { checks: ["placement"] }], ["pipe-lean", "pump-and-tank pipe leans", F("example/toolkit/proof/11-pump-tank-system"), { checks: ["leaning-line"] }], ["hinge-covered", "hinge painted over by the beams it joins", F("part/hinge/0"), { checks: ["part-covered"] }],
  ["projectile-labels", "projectile curve and axis run through labels", F("gallery/projectile"), { checks: ["text-on-line"] }], ["projectile-launch", "\"launch\" lands on the y-axis label", T("projectile", 3, 15), { checks: ["text-on-text"] }], ["mirror-erased", "\"real image\" backdrop erases the mirror", F("gallery/concave-mirror"), { checks: ["backdrop-hides"] }], ["field-axis-letter", "field arrows cover the axis letter", F("gallery/radial-field"), { checks: ["text-on-line"] }], ["contour-coarse", "contours visibly cornered", T("scalar-field", 1, 6), { checks: ["curve"] }],
  ["legend-over-curve", "plot legend covers the curve", T("plot", 1, 2), { checks: ["line-through-symbol"] }], ["legend-over-points", "plot legend covers data points", T("plot", 1, 1), { checks: ["backdrop-hides"] }], ["rod-force-label", "\"F\" sits on the rod's edge", T("charged-rods", 1, 12), { checks: ["text-on-edge"] }], ["free-body-canvas", "free-body figure is small", F("gallery/incline-freebody"), { checks: ["poor-fill"] }], ["arrow-tip", "arrowheads end 1 px past the point", T("vector-field", 1, 0), { measure: ["arrow-length", "px", 0.5] }],
  ["contrast-magnet", "magnet letters too dark on their poles", F("part/magnet/0"), { checks: ["low-contrast"] }], ["contrast-glass", "charge signs too pale on glass", F("gallery/charged-rods"), { checks: ["low-contrast"] }], ["contrast-venturi", "velocity labels too pale on water", F("example/toolkit/proof/12-venturi-bernoulli"), { checks: ["low-contrast"] }], ["contrast-axis", "axis letters just under 4.5:1", F("example/toolkit/proof/30-minkowski-diagram"), { checks: ["low-contrast"] }],
  ["markup-free-body", "free-body labels print markup", F("text/free-body-force/normal"), { checks: ["markup-visible"] }], ["markup-plot", "plot titles print markup", F("text/plot-title/kinetic"), { checks: ["markup-visible"] }], ["markup-circuit-title", "circuit titles print markup", F("text/circuit-title/ohms"), { checks: ["markup-visible"] }],
  ["refuses-cos", "compose refuses \\cos", F("text/force-label/normal"), { refused: true }], ["refuses-frac", "compose refuses \\frac", F("text/box-text/kinetic"), { refused: true }], ["refuses-vec", "compose refuses \\vec", F("text/arrow-label/vector"), { refused: true }],
].map(([name, title, from, still]) => ({ name, title, from, still }));

export function namedCases(E, root, gallery = galleryCases(root)) {
  const files = new Map([...fileCases(E, root), ...gallery, ...partCases(E, 1, 1), ...textCases(E)].map((c) => [c.id, c]));
  return NAMED.map((n) => {
    let c; if (n.from.template) { const [family, seed, i] = n.from.template; c = { family, mustDraw: true, ...FAMILIES[family](E, rng(hash(`${seed}/${family}/${i}`))) }; } else { const f = files.get(n.from.file); if (!f) return { id: `named/${n.name}`, group: "named", family: n.name, mustDraw: true, gone: true, render: () => { throw new Error(`${n.from.file} no longer exists`); }, expect: {} }; c = Object.defineProperties({}, Object.getOwnPropertyDescriptors(f)); }
    return Object.assign(c, { id: `named/${n.name}`, group: "named", family: n.name });
  });
}
/** present, fixed, trimmed, unchecked, refused, or gone. A drawing that is now refused has not been fixed. */
export function namedState(n, c, applies) {
  if (!c) return "gone"; if (n.still.refused) return c.status === "drawn" ? "fixed" : "present"; if (c.status !== "drawn") return c.reason?.endsWith("no longer exists") ? "gone" : "refused";
  if (n.still.ms) return c.renderMs > n.still.ms ? "present" : "fixed"; if (n.still.measure) { const [k, u, max] = n.still.measure; return c.measures.some((m) => m.check === k && m.unit === u && (m.value === null || m.value > max)) ? "present" : "fixed"; }
  if (c.faults.some((f) => n.still.checks.includes(f.check))) return "present";
  if (n.still.checks.every((k) => k === "poor-fill" || k === "off-centre") && c.shape.trimmed) return "trimmed"; // the canvas shrank to the figure; whether the figure is laid out better was not measured
  return n.still.checks.some((k) => applies(c, k)) ? "fixed" : "unchecked"; // nothing to complain about is not the same as nothing looked at
}
