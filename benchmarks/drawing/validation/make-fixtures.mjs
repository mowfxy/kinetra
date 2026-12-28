// Freezes the drawings used to validate the judge. Run by hand, only when the fixture list changes: every new
// drawing then has to be looked at and entered in eye.json before it counts.
//   node --experimental-strip-types --import ./scripts/_register.mjs benchmarks/drawing/validation/make-fixtures.mjs
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { allCases } from "../cases/index.mjs";
import { loadEngine } from "../engine.mjs";
const root = resolve(fileURLToPath(import.meta.url), "../../../.."), here = new URL("fixtures/", import.meta.url), E = await loadEngine(root);
const wanted = [/^gallery\/(?!charged-rods-rep|contours|diverging|movable)/, /^example\/toolkit\/(kcl|parts\/(beam|feedback|rc|half|fsm))/, /^example\/toolkit\/proof\/(01|02|04|06|07|08|11|12|13|17|20|22|24|25|26|27|28|30)/, /^template\/(optics|projectile|freebody|pulley|netlist|netlist-crowded|schematic|logic|timing|plot|scene3d)\/[0-2]$/, /^part\/(fieldGrid|magnet|table|legend|dimension|flipFlop)\/0$/, /^random\/(flow|flow-crowded|forces|points-crowded|assorted|plots|tangle)\/1$/];
const round = (k, v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v), index = [];
rmSync(here, { recursive: true, force: true }); mkdirSync(here, { recursive: true });
for (const c of allCases(E, root, { seed: 1, templates: 3, parts: 1, random: 2 })) {
  if (!wanted.some((w) => w.test(c.id))) continue;
  let svg; try { svg = c.render(); } catch { continue; }
  const file = c.id.replaceAll("/", "_"); writeFileSync(new URL(file + ".svg", here), svg); index.push({ id: c.id, file, expect: c.expect });
}
writeFileSync(new URL("index.json", here), "[\n" + index.map((i) => JSON.stringify(i, round)).join(",\n") + "\n]\n"); console.log(index.length, "fixtures");
