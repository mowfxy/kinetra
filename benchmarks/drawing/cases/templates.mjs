// Every fixed template with varied parameters. Each expectation below is worked out here, from the physics or the
// published model contract, never by asking the engine.
import { RAD, fit, hash, rayInBox, rng } from "./common.mjs";

const OPTICS_PAD = { left: 24, right: 24, top: 32, bottom: 38 }; // documented margins of the template figures
const PULLEY_PAD = { left: 18, right: 18, top: 28, bottom: 32 };
const FIELD_PAD = { left: 30, right: 30, top: 42, bottom: 34 };

function optics(E, r) {
  const kind = r.of(["plane-mirror", "concave-mirror", "convex-mirror", "thin-lens-converging", "thin-lens-diverging"]);
  const world = { xMin: -6, xMax: 6, yMin: -3.5, yMax: 3.5 }, u = r.in(0.7, 4.6), h = r.in(0.5, 1.4), f0 = r.in(0.6, 2);
  // Stay clear of u = f, where the image leaves the page for a reason.
  const f = Math.abs(u - f0) < 0.25 ? f0 + 0.5 : f0, positive = kind === "concave-mirror" || kind === "thin-lens-converging", focal = positive ? f : -f;
  const mirror = kind.includes("mirror");
  const element = kind === "plane-mirror" ? { kind, x: 0, yMin: -2, yMax: 2 } : mirror ? { kind, x: 0, y: 0, focal, radius: 2 * f } : { kind, x: 0, y: 0, focal };
  const m = { width: 800, height: 460, world, objectBase: { x: -u, y: 0 }, objectHeight: h, element, title: kind.replaceAll("-", " ") };
  const V = fit({ ...m, padding: OPTICS_PAD });
  // 1/f = 1/u + 1/v; a mirror folds the image back to the object's side.
  const v = kind === "plane-mirror" ? -u : 1 / (1 / focal - 1 / u), xi = mirror ? -v : v, hi = kind === "plane-mirror" ? h : (-v / u) * h;
  const arrows = [{ what: "object", tail: V({ x: -u, y: 0 }), tip: V({ x: -u, y: h }) }], segments = [];
  const visible = Math.abs(xi) <= 6 && Math.abs(hi) <= 3.5;
  if (visible) arrows.push({ what: "image", tail: V({ x: xi, y: 0 }), tip: V({ x: xi, y: hi }) });
  if (kind !== "plane-mirror") {
    // After the element every principal ray runs on the line through the image point; real rays leave to the exit side.
    for (const [what, hit] of [["ray parallel to the axis", { x: 0, y: h }], ["ray through the vertex", { x: 0, y: 0 }]]) {
      segments.push({ check: "rays", what: `${what}, incoming`, a: V({ x: -u, y: h }), b: V(hit) });
      const s = (hi - hit.y) / xi, out = mirror ? -1 : 1, c = rayInBox(hit, { x: out, y: hit.y + s * out }, world);
      if (c) segments.push({ check: "rays", what: `${what}, outgoing`, a: V(c[0]), b: V(c[1]) });
      if (v < 0 && visible) segments.push({ check: "rays", what: `${what}, traced back to the virtual image`, a: V(hit), b: V({ x: xi, y: hi }) });
    }
  }
  return { model: m, render: () => E.optics.renderOptics(m), expect: { arrows, segments, fans: [V({ x: -u, y: h }), V({ x: xi, y: hi })], layout: true } };
}

function projectile(E, r) {
  const x0 = 0, y0 = r.of([0, r.in(1, 25)]), v0 = r.in(8, 30), a = r.in(y0 ? -10 : 20, 75), g = r.of([9.81, 1.62, 3.71]);
  const vx = v0 * Math.cos(a * RAD), vy = v0 * Math.sin(a * RAD), T = (vy + Math.sqrt(vy * vy + 2 * g * y0)) / g, R = vx * T, ta = Math.max(0, vy / g), top = y0 + (vy > 0 ? (vy * vy) / (2 * g) : 0);
  const world = r() < 0.5 ? { xMin: -0.08 * R, xMax: 1.1 * R, yMin: -0.1 * top, yMax: 1.2 * top } : undefined;
  const m = { width: 800, height: 460, initialPosition: { x: x0, y: y0 }, initialSpeed: v0, launchAngleDeg: a, gravity: g, ...(world ? { world } : {}) };
  const expect = { layout: true, directions: [a], numbers: [{ what: "range", re: "range = ([-−\\d.]+)", value: R }] };
  if (vy > 0.5) expect.numbers.push({ what: "apex x", re: "apex \\(([-−\\d.]+)", value: vx * ta }, { what: "apex height", re: "apex \\([-−\\d.]+, ([-−\\d.]+)", value: top });
  if (world) {
    const V = fit(m), pts = Array.from({ length: 121 }, (_, i) => { const t = (T * i) / 120; return V({ x: vx * t, y: y0 + vy * t - 0.5 * g * t * t }); });
    expect.curves = [{ what: "trajectory", pts }];
  }
  return { model: m, render: () => E.projectile.renderProjectile(m), expect };
}

function freebody(E, r) {
  const mass = r.in(1, 20, 1), g = 9.81, th = r.of([0, r.in(12, 40)]), W = mass * g, s = Math.sin(th * RAD), c = Math.cos(th * RAD);
  const at = { x: 0, y: 0 }, F = [["W", 0, -W], ["N", -W * c * s, W * c * c]];
  if (th) F.push(["f", W * s * c, W * s * s]); else F.push(["P", r.in(0.4, 0.9) * W, 0]);
  if (r() < 0.4) F.push(["T", -0.6 * W * Math.cos(40 * RAD), 0.6 * W * Math.sin(40 * RAD)]);
  const forces = F.map(([label, x, y]) => ({ point: at, components: { x, y }, magnitude: Math.hypot(x, y), unit: "N", label }));
  const m = { width: 800, height: 520, world: { xMin: -6, xMax: 6, yMin: -4, yMax: 4 }, bodyPosition: at, bodySize: { w: 1.6, h: 0.9 }, bodyAngleDeg: th, bodyLabel: `${mass} kg`, frameAngleDeg: th, showComponents: r() < 0.5, forces };
  if (r() < 0.3) m.forceScale = 2 / W;
  const V = fit(m), deg = (f) => Math.atan2(f.components.y, f.components.x) / RAD;
  const expect = { layout: true, directions: [th, th + 90, ...forces.map(deg)], numbers: forces.map((f) => ({ what: `size of ${f.label}`, re: `^${f.label} = ([\\d.]+) N`, value: f.magnitude })) };
  if (m.forceScale) expect.arrows = forces.map((f) => ({ what: f.label, tail: V(at), tip: V({ x: f.components.x * m.forceScale, y: f.components.y * m.forceScale }) }));
  else expect.arrowSets = [{ arrows: forces.map((f) => ({ what: f.label, tail: V(at), deg: deg(f), value: f.magnitude })) }];
  return { model: m, render: () => E.freebody.renderFBD(m), expect };
}

/** Tangent point on circle (c, R) for a line from p, on the given side. */
function tangent(p, c, R, side) { const d = Math.hypot(p.x - c.x, p.y - c.y), base = Math.atan2(p.y - c.y, p.x - c.x), a = Math.acos(R / d); return [base + a, base - a].map((t) => ({ x: c.x + R * Math.cos(t), y: c.y + R * Math.sin(t) })).sort((q, s) => (q.x - s.x) * side)[0]; }
function pulley(E, r) {
  const world = { xMin: -3, xMax: 3, yMin: -2, yMax: 5 }, R = r.in(0.4, 0.9), size = { w: 0.65, h: 0.8 }, mode = r.of(["atwood", "atwood", "two", "movable", "single"]), g = 9.81;
  const m1 = r.in(1, 5, 1), m2 = r.in(1, 5, 1), m = { width: 600, height: 520, world }, seg = [], V = fit({ ...m, padding: PULLEY_PAD });
  const line = (what, a, b) => seg.push({ check: "tangency", what, a: V(a), b: V(b) });
  const hang = (x, y, kg) => ({ mass: kg, position: { x, y }, size, label: `${kg} kg` });
  let T;
  if (mode === "movable") { T = (m1 * g) / 2; m.configuration = "movable"; m.pulleys = [{ center: { x: 0, y: 1.5 }, radius: R, fixed: false }]; m.masses = [hang(0, 1.5 - R - r.in(0.7, 1.5), m1)]; line("left strand", { x: -R, y: 1.5 }, { x: -R, y: 4.4 }); line("right strand", { x: R, y: 1.5 }, { x: R, y: 4 }); }
  else if (mode === "two") {
    T = (2 * m1 * m2 * g) / (m1 + m2); const cx = r.in(1.1, 1.7), cy = 3.2, off = r.in(0, 0.35); m.pulleys = [{ center: { x: -cx, y: cy }, radius: R * 0.8, fixed: true }, { center: { x: cx, y: cy }, radius: R * 0.8, fixed: true }]; const q = R * 0.8;
    m.masses = [hang(-cx - q - off, r.in(-0.5, 1), m1), hang(cx + q + off, r.in(-0.5, 1), m2)]; line("top strand", { x: -cx, y: cy + q }, { x: cx, y: cy + q });
    for (const [i, side] of [[0, 1], [1, -1]]) { const p = { x: m.masses[i].position.x, y: m.masses[i].position.y + 0.4 }; line("hanging strand", p, tangent(p, m.pulleys[i].center, q, side)); }
  } else {
    const c = { x: 0, y: 3 }, off = r.of([0, 0, r.in(0.05, 0.5)]); m.pulleys = [{ center: c, radius: R, fixed: true }];
    m.masses = mode === "single" ? [hang(-R - off, r.in(-0.8, 1), m1)] : [hang(-R - off, r.in(-0.8, 1), m1), hang(R + off, r.in(-0.8, 1), m2)]; T = mode === "single" ? m1 * g : (2 * m1 * m2 * g) / (m1 + m2);
    m.masses.forEach((q, i) => { const p = { x: q.position.x, y: q.position.y + 0.4 }; line("hanging strand", p, tangent(p, c, R, i ? -1 : 1)); });
  }
  m.tension = T;
  const places = m.masses.map((q) => ({ kind: "centre", what: q.label, ...V(q.position), w: size.w * V.k, h: size.h * V.k })).concat(m.pulleys.map((p) => ({ kind: "centre", what: "wheel", ...V(p.center), w: 2 * p.radius * V.k, h: 2 * p.radius * V.k })));
  // The slope of a strand to an offset mass is geometry the model asks for.
  const directions = seg.map((s) => -Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x) / RAD);
  return { model: m, render: () => E.pulley.renderPulley(m), expect: { layout: true, segments: seg, places, directions, numbers: [{ what: "tension", re: "T = ([\\d.]+) N", value: T }] } };
}

function vectorField(E, r) {
  const [name, field] = r.of([["radial", (p) => ({ x: p.x, y: p.y })], ["vortex", (p) => ({ x: -p.y, y: p.x })], ["saddle", (p) => ({ x: p.x, y: -p.y })], ["shear", (p) => ({ x: 1 + 0.4 * p.y, y: 0.3 * p.x })]]);
  const n = r.int(8, 14), m = { type: "vector", width: 600, height: 500, world: { xMin: -3, xMax: 3, yMin: -3, yMax: 3 }, cols: n, rows: n, field, title: `${name} field` }, V = fit({ ...m, padding: FIELD_PAD }), d = 6 / n;
  if (r() < 0.4) { m.encoding = "magnitude"; m.scale = 0.8 * d / 5; }
  const arrows = [], directions = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const p = { x: -3 + (i + 0.5) * d, y: -3 + (j + 0.5) * d }, v = field(p), mag = Math.hypot(v.x, v.y); if (mag < 1e-9) continue; directions.push(Math.atan2(v.y, v.x) / RAD);
    const l = m.scale ? m.scale * mag : 0.4 * d; if (l * V.k < 8) continue; // shorter arrows are all head
    arrows.push({ what: "field arrow", tail: V(p), tip: V({ x: p.x + (v.x / mag) * l, y: p.y + (v.y / mag) * l }) });
  }
  return { model: { ...m, field: name }, render: () => E.fields.renderVectorField(m), expect: { layout: true, arrows, directions } };
}
function scalarField(E, r) {
  const [name, field, level] = r.of([["bowl", (p) => p.x ** 2 + p.y ** 2, (c) => (t) => ({ x: Math.sqrt(c) * Math.cos(t), y: Math.sqrt(c) * Math.sin(t) })], ["ellipse", (p) => p.x ** 2 / 4 + p.y ** 2, (c) => (t) => ({ x: 2 * Math.sqrt(c) * Math.cos(t), y: Math.sqrt(c) * Math.sin(t) })]]);
  const levels = [0.5, 1, 2].map((c) => Number((c * r.in(0.8, 1.05)).toFixed(3))), n = r.int(30, 44), m = { type: "scalar", width: 600, height: 500, world: { xMin: -3, xMax: 3, yMin: -3, yMax: 3 }, cols: n, rows: n, field, contours: levels, title: `${name} potential` }, V = fit({ ...m, padding: FIELD_PAD });
  return { model: { ...m, field: name }, render: () => E.fields.renderScalarField(m), expect: { layout: true, curves: levels.map((c) => ({ what: `contour ${c}`, pieces: true, pts: Array.from({ length: 120 }, (_, i) => V(level(c)((i * Math.PI) / 60))) })) } };
}

function rods(E, r) {
  const m = structuredClone(E.electrostatics.defaultElectrostaticRods()), move = (rod, dx, dy) => { rod.from.x += dx; rod.to.x += dx; rod.from.y += dy; rod.to.y += dy; };
  move(m.nearby, r.in(-60, 80, 0), r.in(-30, 25, 0)); m.nearby.charge = r.of([-1, 1]); m.suspended.charge = r.of([-1, 1]);
  m.nearby.material = r.of(["glass", "rubber", "metal"]); m.nearby.label = m.nearby.material[0].toUpperCase() + m.nearby.material.slice(1); m.nearby.chargeCount = r.int(4, 12);
  return { model: m, render: () => E.electrostatics.renderElectrostaticRods(m), expect: { layout: true, fieldArrows: true, pairs: [{ what: "force pair", selectors: ["[data-force=on-suspended]", "[data-force=on-nearby]"], attract: m.nearby.charge !== m.suspended.charge }] } };
}

const UNITS = { resistor: ["ohm", [100, 220, 470, 1000, 2200, 4700, 10000], "R"], capacitor: ["F", [1e-6, 4.7e-6, 1e-8, 2.2e-7], "C"], inductor: ["H", [0.001, 0.01, 0.0047], "L"], "voltage-source": ["V", [5, 9, 12, 24], "V"], "current-source": ["A", [0.002, 0.5, 1], "I"], diode: [null, [], "D"], lamp: [null, [], "X"], switch: [null, [], "S"] };
function netlist(E, r, crowded = false) {
  const n = crowded ? r.int(5, 7) : r.int(2, 4), nodes = Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i)), count = {}, elements = [];
  const add = (kind, from, to) => { const [unit, values, letter] = UNITS[kind]; count[letter] = (count[letter] ?? 0) + 1; const e = { id: `${letter}${count[letter]}`, kind, from, to, label: `${letter}_${count[letter]}` }; if (unit) { e.value = r.of(values); e.unit = unit; } if (r() < 0.25) e.current = `i_${count[letter]}`; else if (r() < 0.2) e.voltage = `v_${count[letter]}`; elements.push(e); };
  const passive = () => r.of(["resistor", "resistor", "resistor", "capacitor", "inductor", "diode", "lamp", "switch"]);
  add("voltage-source", "0", nodes[0]); for (let i = 1; i < n; i++) add(passive(), nodes[i - 1], nodes[i]); add(passive(), nodes[n - 1], "0");
  for (let k = 0; k < (crowded ? 5 : r.int(0, 2)); k++) { const a = r.of(nodes), b = r.of([...nodes, "0"].filter((q) => q !== a)); add(r() < 0.12 ? "current-source" : passive(), a, b); }
  const spec = { title: "Circuit", elements };
  const numbers = elements.filter((e) => e.unit).slice(0, 1).map((e) => ({ what: `value of ${e.id}`, re: `^([\\d.]+) ?([GMkmµnp]?)${{ ohm: "Ω" }[e.unit] ?? e.unit}$`, value: e.value, single: true }));
  const same = elements.filter((e) => e.unit === elements[0].unit).length === 1;
  return { model: spec, render: () => E.circuits.renderCircuit(spec), expect: { layout: true, numbers: same ? numbers : [], circuit: { parts: elements.map(({ id, kind, from, to }) => ({ id, kind, from, to })) } } };
}
function schematic(E, r) { // placed parts on a rectangular loop, wired from pin to pin
  const w = r.in(3.4, 5, 1), h = r.in(1.6, 2.4, 1), top = r.of(["resistor", "inductor"]), side = r.of(["capacitor", "resistor", "inductor", "lamp"]), mid = r() < 0.5, via = r() < 0.6;
  const C = [["V", "voltage-source", 0, h / 2, 90], ["A", top, (mid ? w / 4 : w / 2), h, 0], ["B", side, w, h / 2, 90]]; if (mid) C.push(["D", "resistor", w / 2, h / 2, 90], ["E", "resistor", 0.75 * w, h, 0]);
  const components = C.map(([id, kind, x, y, rotationDeg]) => ({ id, kind, position: { x, y }, rotationDeg, label: id })).concat({ id: "G", kind: "ground", position: { x: w / 2, y: -0.6 } });
  const W = (a, p, b, q, pts) => ({ from: { componentId: a, pin: p }, to: { componentId: b, pin: q }, ...(via && pts ? { via: pts } : {}) });
  const wires = [W("V", 1, "A", 0, [{ x: 0, y: h }]), mid ? W("A", 1, "E", 0) : W("A", 1, "B", 1, [{ x: w, y: h }])]; if (mid) wires.push(W("E", 1, "B", 1, [{ x: w, y: h }]), W("D", 1, "A", 1, [{ x: w / 2, y: h }]), W("D", 0, "G", 0));
  wires.push(W("B", 0, "G", 0, [{ x: w, y: -0.6 }]), W("V", 0, "G", 0, [{ x: 0, y: -0.6 }]));
  const m = { width: 800, height: 460, world: { xMin: -1.5, xMax: w + 1.5, yMin: -1.6, yMax: h + 1 }, title: "Placed circuit", components, wires };
  const N = { V: ["g", "in"], A: ["in", mid ? "m" : "out"], B: ["g", "out"], D: ["g", "m"], E: ["m", "out"] };
  return { model: m, render: () => E.circuits.renderSchematic(m), expect: { layout: true, circuit: { parts: C.map(([id, kind]) => ({ id, kind, from: N[id][0], to: N[id][1] })) } } };
}

function logic(E, r) {
  const ins = r.int(2, 4), gates = Array.from({ length: ins }, (_, i) => ({ id: `in${i}`, kind: "INPUT", inputs: [], output: String.fromCharCode(65 + i) })), nets = gates.map((g) => g.output), n = r.int(2, 6);
  for (let i = 0; i < n; i++) { const kind = r.of(["AND", "OR", "NAND", "NOR", "XOR", "NOT"]), k = kind === "NOT" ? 1 : 2, inputs = r.shuffle(nets).slice(0, k); gates.push({ id: `g${i}`, kind, inputs, output: `n${i}` }); nets.push(`n${i}`); }
  const circuit = { id: "c", name: "c", inputs: gates.slice(0, ins).map((g) => ({ id: g.id, label: g.output })), outputs: [], gates, nets: [], metadata: {} }, m = { circuit, width: 900, height: 480, title: "Logic" };
  const wires = gates.filter((g) => g.kind !== "INPUT").flatMap((g) => g.inputs.map((net, i) => ({ net, input: `${g.id}:${i}` })));
  return { model: m, render: () => E.logic.renderLogicSchematic(m), expect: { layout: true, logic: { wires, names: Object.fromEntries(gates.slice(0, ins).map((g) => [g.output, g.output])), drivers: Object.fromEntries(gates.map((g) => [g.output, g.id])) } } };
}
function timing(E, r) {
  const names = ["CLK", "D", "EN", "Q"].slice(0, r.int(2, 4)), duration = 8, transitions = [], signals = [];
  for (const name of names) { const edges = []; let v = 0; if (name === "CLK") for (let t = 1; t < duration; t++) edges.push(t); else for (let t = r.in(0.3, 1.5, 1); t < duration - 0.2; t = Number((t + r.in(0.7, 3, 1)).toFixed(1))) edges.push(t); for (const time of edges) transitions.push({ time, signal: name, to: (v = 1 - v) }); signals.push({ name, edges }); }
  const spec = { name: "t", signals: names, transitions, annotations: r() < 0.5 ? [{ time: 3, text: "sample" }] : [], duration }, opts = { width: 760, height: 90 + 60 * names.length, title: "Timing" };
  return { model: { spec, opts }, render: () => E.timing.renderTimingDiagram(spec, opts), expect: { layout: true, timing: { signals } } };
}

const FUNCTIONS = [["sin(x)", Math.sin, [0, 6.5]], ["x^2 - 2*x", (x) => x * x - 2 * x, [-2, 4]], ["exp(-x/3)*cos(2*x)", (x) => Math.exp(-x / 3) * Math.cos(2 * x), [0, 9]], ["x^3/10 - x", (x) => x ** 3 / 10 - x, [-4, 4]], ["sqrt(x)", Math.sqrt, [0, 16]], ["1000*x/(2 + x)", (x) => (1000 * x) / (2 + x), [0, 20]]];
function plot(E, r) {
  const picks = r.shuffle(FUNCTIONS).slice(0, 1).concat(r() < 0.5 ? [["0.5*x", (x) => 0.5 * x, null]] : []), xRange = picks[0][2], data = r() < 0.4 ? Array.from({ length: 6 }, (_, i) => { const x = xRange[0] + ((i + 0.5) * (xRange[1] - xRange[0])) / 6; return { x, y: picks[0][1](x) * (1 + r.in(-0.05, 0.05)) }; }) : undefined;
  const spec = { id: "p", title: `y = ${picks[0][0]}`, type: "function2d", xRange, xAxis: { label: "x" }, yAxis: { label: "y" }, functions: picks.map(([e]) => ({ expression: E.expression.parseExpr(e), label: e })), ...(data ? { data } : {}) };
  const curves = picks.map(([e, f]) => ({ what: `curve y = ${e}`, data: Array.from({ length: 301 }, (_, i) => { const x = xRange[0] + ((xRange[1] - xRange[0]) * i) / 300; return [x, f(x)]; }) }));
  return { model: { ...spec, functions: picks.map((p) => p[0]) }, render: () => E.plot.renderPlotSvg(spec), expect: { layout: true, plot: { curves, points: data?.map((p) => [p.x, p.y]) } } };
}

const hull = (pts) => { const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y), cr = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x), half = (l) => { const h = []; for (const q of l) { while (h.length > 1 && cr(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q); } h.pop(); return h; }; return [...half(p), ...half(p.reverse())]; };
function scene3d(E, r, box = false) {
  const W = 640, H = 480, cam = { position: { x: r.in(3, 6), y: r.in(2, 4), z: r.in(4, 7) }, target: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, fovDeg: 45, near: 0.1, far: 1000 };
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }), dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z, cr = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }), un = (a) => { const l = Math.sqrt(dot(a, a)); return { x: a.x / l, y: a.y / l, z: a.z / l }; };
  const f = un(sub(cam.target, cam.position)), s = un(cr(f, cam.up)), u = cr(s, f), F = H / 2 / Math.tan((cam.fovDeg / 2) * RAD); // pinhole camera, vertical field of view
  const P = (p) => { const q = sub(p, cam.position), d = dot(q, f); return { x: W / 2 + (F * dot(q, s)) / d, y: H / 2 - (F * dot(q, u)) / d, d }; };
  const ball = { x: r.in(-1.2, 1.2), y: r.in(0.2, 1.2), z: r.in(-1, 1) }, R = r.in(0.2, 0.5), tip = { x: r.in(0.8, 1.6), y: r.in(0.6, 1.4), z: r.in(-0.5, 0.8) }, O = { x: 0, y: 0, z: 0 };
  const axes = { origin: O, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 }, z: { x: 0, y: 0, z: 1 }, labels: { x: "x", y: "y", z: "z" }, length: 1.8 };
  const m = { camera: cam, axes, objects: [{ id: "s", kind: "sphere", position: ball, radius: R, label: "ball" }, { id: "v", kind: "vector", position: O, to: tip, label: "r", color: "#1f4f8b" }], labels: [], annotations: [], width: W, height: H, title: "Position vector" };
  const arrows = [["x axis", { x: 1.8, y: 0, z: 0 }], ["y axis", { x: 0, y: 1.8, z: 0 }], ["z axis", { x: 0, y: 0, z: 1.8 }], ["position vector", tip]].map(([what, t]) => ({ what, tail: P(O), tip: P(t) })), D = Math.sqrt(dot(sub(ball, cam.position), sub(ball, cam.position)));
  // The outline of a ball is the circle where sight lines graze it, seen in perspective: an ellipse away from the middle.
  const toEye = un(sub(cam.position, ball)), e1 = un(cr(toEye, u)), e2 = cr(toEye, e1), rim = Array.from({ length: 180 }, (_, i) => { const t = i * 2 * RAD, q = (R * R) / D, w = R * Math.sqrt(1 - (R * R) / (D * D)); return P({ x: ball.x + toEye.x * q + w * (Math.cos(t) * e1.x + Math.sin(t) * e2.x), y: ball.y + toEye.y * q + w * (Math.cos(t) * e1.y + Math.sin(t) * e2.y), z: ball.z + toEye.z * q + w * (Math.cos(t) * e1.z + Math.sin(t) * e2.z) }); });
  const [bx0, bx1, by0, by1] = [Math.min(...rim.map((p) => p.x)), Math.max(...rim.map((p) => p.x)), Math.min(...rim.map((p) => p.y)), Math.max(...rim.map((p) => p.y))];
  if (box) { // a solid box shows its whole outline: the convex hull of its eight projected corners
    const c = { x: r.in(-0.4, 0.8), y: r.in(0, 0.6), z: r.in(-0.4, 0.6) }, d = { w: r.in(0.7, 1.4), h: r.in(0.6, 1.2), d: r.in(0.7, 1.4) }, corners = [-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [-1, 1].map((k) => P({ x: c.x + (i * d.w) / 2, y: c.y + (j * d.h) / 2, z: c.z + (k * d.d) / 2 }))));
    m.objects = [{ id: "b", kind: "box", position: c, size: d, label: "crate" }]; const rim = hull(corners);
    const segments = rim.map((a, i) => ({ check: "placement", what: "edge of the box", a, b: rim[(i + 1) % rim.length] }));
    return { model: m, render: () => E.scene3d.renderScene3D(m), expect: { layout: true, directions: [...arrows.map((a) => [a.tail, a.tip]), ...corners.flatMap((a) => corners.map((b) => [a, b]))].map(([a, b]) => -Math.atan2(b.y - a.y, b.x - a.x) / RAD), arrows: arrows.slice(0, 3), segments } };
  }
  return { model: m, render: () => E.scene3d.renderScene3D(m), expect: { layout: true, directions: arrows.map((a) => -Math.atan2(a.tip.y - a.tail.y, a.tip.x - a.tail.x) / RAD), arrows, places: [{ kind: "centre", what: "sphere outline", x: (bx0 + bx1) / 2, y: (by0 + by1) / 2, w: bx1 - bx0, h: by1 - by0 }] } };
}

export const FAMILIES = { optics, projectile, freebody, pulley, "vector-field": vectorField, "scalar-field": scalarField, "charged-rods": rods, netlist, "netlist-crowded": (E, r) => netlist(E, r, true), schematic, logic, timing, plot, scene3d, "scene3d-box": (E, r) => scene3d(E, r, true) };
export function templateCases(E, seed, per) {
  const out = [];
  for (const [family, make] of Object.entries(FAMILIES)) for (let i = 0; i < per; i++) {
    const c = make(E, rng(hash(`${seed}/${family}/${i}`)));
    // Every model here lies inside the documented contract, so a refusal is the engine's fault.
    out.push({ id: `template/${family}/${i}`, group: "templates", family, mustDraw: true, ...c });
  }
  return out;
}
