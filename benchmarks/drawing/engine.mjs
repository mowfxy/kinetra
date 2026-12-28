// Loads the engine under test. Only its public drawing entry points are used; the overlap gate, collision shapes
// and text metrics are never imported (test/judge.test.ts enforces this).
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
/** What decides how a drawing comes out; a result is labelled with the last commit that touched these. */
export const ENGINE_FILES = ["packages/core/src", "examples"];
export async function loadEngine(root) {
  const at = (p) => import(pathToFileURL(resolve(root, "packages/core/src", p)).href);
  const [optics, projectile, freebody, pulley, fields, electrostatics, circuits, logic, timing, plot, expression, scene3d, toolkit] = await Promise.all(["diagram/optics.ts", "diagram/projectile.ts", "diagram/freebody.ts", "diagram/pulley.ts", "diagram/fields.ts", "diagram/electrostatics.ts", "diagram/circuit_schematic.ts", "diagram/logic_schematic.ts", "diagram/timing_render.ts", "graph/render_svg.ts", "math/expression.ts", "scene3d/render_svg.ts", "toolkit/index.ts"].map(at));
  return { optics, projectile, freebody, pulley, fields, electrostatics, circuits, logic, timing, plot, expression, scene3d, toolkit };
}
