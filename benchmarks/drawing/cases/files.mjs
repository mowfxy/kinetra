// Example and proof diagrams, found by walking the folders, so diagrams added later are included by themselves.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { compositionCase } from "./toolkit.mjs";

const walk = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)])) : []);
export function fileCases(E, root) {
  const out = [];
  for (const f of walk(join(root, "examples")).filter((p) => p.endsWith(".json")).sort()) {
    const m = JSON.parse(readFileSync(f, "utf8")), id = relative(join(root, "examples"), f).split(sep).join("/").replace(/\.json$/, "");
    if (m.canvas && Array.isArray(m.elements)) out.push(compositionCase(E, `example/${id}`, id.includes("proof/") ? "proof" : "examples", id.includes("proof/") ? "proof" : "example", m, { mustDraw: true, layout: true }));
    else if (m.suspended && m.nearby) out.push({ id: `example/${id}`, group: "examples", family: "example", mustDraw: true, model: m, render: () => E.electrostatics.renderElectrostaticRods(m), expect: { layout: true } });
  }
  return out;
}
/** The template gallery exists only as a script; run it and read what it wrote. */
export function galleryCases(root) {
  const script = join(root, "examples/render-diagrams.mjs"), out = join(root, "out/diagrams"); if (!existsSync(script)) return [];
  const t = Date.now() - 2000;
  execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--import", "./scripts/_register.mjs", "examples/render-diagrams.mjs"], { cwd: root, stdio: "ignore" });
  return walk(out).filter((f) => f.endsWith(".svg") && statSync(f).mtimeMs >= t).sort().map((f) => { const svg = readFileSync(f, "utf8"), n = basename(f, ".svg"); return { id: `gallery/${n}`, group: "examples", family: "gallery", mustDraw: true, untimed: true, render: () => svg, asked: SIZES[n] ?? (/mirror|lens/.test(n) ? [800, 460] : null), expect: { layout: true, ...(GALLERY[n] ?? {}) } }; });
}
// The canvas sizes the script asks for, so that a figure returned at another size is noticed.
const SIZES = { "charged-rods": [900, 760], "charged-rods-repulsion": [900, 760], projectile: [800, 460], "incline-freebody": [800, 520], atwood: [600, 520], "movable-pulley": [600, 520], contours: [600, 500], "radial-field": [600, 500], "rc-circuit": [800, 460] };
// The one gallery figure whose netlist the script states in words (source, resistor and capacitor in one loop).
const GALLERY = { "rc-circuit": { circuit: { parts: [{ id: "V", kind: "voltage-source", from: "0", to: "in" }, { id: "R", kind: "resistor", from: "in", to: "out" }, { id: "C", kind: "capacitor", from: "0", to: "out" }] } } };
