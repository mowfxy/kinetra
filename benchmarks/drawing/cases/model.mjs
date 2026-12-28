// What a composition model says, worked out independently of the engine: its own reader for formulas with units,
// its own placement of simple parts and its own scales. Whatever this small reader cannot settle on its own is left
// unchecked (and counted), never filled in by asking the engine.
import { RAD, fit } from "./common.mjs";

// --- quantities ------------------------------------------------------------------------------------------------
const B = ["m", "kg", "s", "A", "K", "mol", "rad"], dim = (o = {}) => B.map((b) => o[b] ?? 0);
const U = { m: [1, { m: 1 }], kg: [1, { kg: 1 }], g: [1e-3, { kg: 1 }], s: [1, { s: 1 }], ms: [1e-3, { s: 1 }], A: [1, { A: 1 }], K: [1, { K: 1 }], mol: [1, { mol: 1 }], rad: [1, { rad: 1 }], deg: [RAD, { rad: 1 }], cm: [1e-2, { m: 1 }], mm: [1e-3, { m: 1 }], km: [1e3, { m: 1 }], nm: [1e-9, { m: 1 }], um: [1e-6, { m: 1 }],
  N: [1, { kg: 1, m: 1, s: -2 }], J: [1, { kg: 1, m: 2, s: -2 }], W: [1, { kg: 1, m: 2, s: -3 }], Pa: [1, { kg: 1, m: -1, s: -2 }], V: [1, { kg: 1, m: 2, s: -3, A: -1 }], ohm: [1, { kg: 1, m: 2, s: -3, A: -2 }], "Ω": [1, { kg: 1, m: 2, s: -3, A: -2 }], C: [1, { A: 1, s: 1 }], F: [1, { kg: -1, m: -2, s: 4, A: 2 }], H: [1, { kg: 1, m: 2, s: -2, A: -2 }], T: [1, { kg: 1, s: -2, A: -1 }], Hz: [1, { s: -1 }] };
for (const [p, f] of [["k", 1e3], ["M", 1e6], ["G", 1e9], ["m", 1e-3], ["u", 1e-6], ["µ", 1e-6], ["n", 1e-9]]) for (const b of ["N", "J", "W", "Pa", "V", "A", "ohm", "Ω", "C", "F", "H", "T", "Hz"]) U[p + b] ??= [f * U[b][0], U[b][1]];
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9), NONE = dim();
const ANG = dim({ rad: 1 }), LEN = dim({ m: 1 });
class Unknown extends Error {}

/** Compiles a formula to a function of named values {v, d}. */
export function formula(src) {
  const t = [...String(src).matchAll(/\s*(\d+\.?\d*(?:e[-+]?\d+)?|\.\d+|[A-Za-z_Ͱ-ϿΩµ][\wͰ-Ͽ]*(?:\.[A-Za-z_]\w*)*|\S)/g)].map((m) => m[1]); let i = 0;
  const isNum = (x) => /^[\d.]/.test(x ?? ""), name = (x) => /^[A-Za-z_Ͱ-ϿΩµ]/.test(x ?? "");
  const mul = (f, g, s) => (e) => { const a = f(e), b = g(e); return { v: s > 0 ? a.v * b.v : a.v / b.v, d: a.d.map((q, k) => q + s * b.d[k]) }; };
  const unitTail = () => { // units written straight after a number bind to it: "9.81 m/s^2"
    let f = null, sign = 1;
    for (;;) {
      if (!(name(t[i]) && U[t[i]] && t[i + 1] !== "(")) break;
      const [k, d] = U[t[i++]]; let p = 1; if (t[i] === "^") { i++; let s = 1; if (t[i] === "-") { s = -1; i++; } p = s * Number(t[i++]); }
      const q = { v: k ** (p * sign), d: dim(d).map((x) => x * p * sign) }; f = f ? { v: f.v * q.v, d: f.d.map((x, n) => x + q.d[n]) } : q;
      if ((t[i] === "/" || t[i] === "*") && U[t[i + 1]] && t[i + 2] !== "(") { sign = t[i] === "/" ? -1 : 1; i++; } else break;
    }
    return f;
  };
  const FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan }, INV = { asin: Math.asin, acos: Math.acos, atan: Math.atan }, PLAIN = { exp: Math.exp, ln: Math.log, log: Math.log10, log10: Math.log10, floor: Math.floor, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh };
  const prim = () => {
    const x = t[i++];
    if (x === "(") { const f = sum(); if (t[i++] !== ")") throw new Unknown("bracket"); return f; }
    if (isNum(x)) { const n = Number(x), u = unitTail(); const q = u ? { v: n * u.v, d: u.d } : { v: n, d: NONE }; return () => q; }
    if (!name(x)) throw new Unknown(`token ${x}`);
    if (t[i] === "(") {
      i++; const a = [sum()]; while (t[i] === ",") { i++; a.push(sum()); } if (t[i++] !== ")") throw new Unknown("bracket");
      return (e) => { const p = a.map((f) => f(e)), [q] = p; if (FN[x]) { if (!same(q.d, ANG)) throw new Unknown("angle"); return { v: FN[x](q.v), d: NONE }; } if (INV[x]) return { v: INV[x](q.v), d: ANG }; if (x === "atan2") return { v: Math.atan2(q.v, p[1].v), d: ANG }; if (PLAIN[x]) return { v: PLAIN[x](q.v), d: NONE }; if (x === "sqrt") return { v: Math.sqrt(q.v), d: q.d.map((z) => z / 2) }; if (x === "abs") return { v: Math.abs(q.v), d: q.d }; if (x === "min" || x === "max") return { v: Math[x](...p.map((z) => z.v)), d: q.d }; if (x === "mod") return { v: q.v - p[1].v * Math.floor(q.v / p[1].v), d: q.d }; throw new Unknown(`function ${x}`); };
    }
    return (e) => { if (e.has(x)) return e.get(x); if (U[x]) return { v: U[x][0], d: dim(U[x][1]) }; if (x === "pi" || x === "π") return { v: Math.PI, d: NONE }; if (x === "e") return { v: Math.E, d: NONE }; throw new Unknown(`name ${x}`); };
  };
  const power = () => { const b = prim(); if (t[i] !== "^") return b; i++; const p = unary(); return (e) => { const q = b(e), n = p(e).v; return { v: q.v ** n, d: q.d.map((z) => z * n) }; }; };
  const unary = () => { if (t[i] === "-") { i++; const f = unary(); return (e) => { const q = f(e); return { v: -q.v, d: q.d }; }; } if (t[i] === "+") i++; return power(); };
  const prod = () => { let f = unary(); while (t[i] === "*" || t[i] === "/") { const s = t[i++] === "*" ? 1 : -1; f = mul(f, unary(), s); } return f; };
  const sum = () => { let f = prod(); while (t[i] === "+" || t[i] === "-") { const s = t[i++] === "+" ? 1 : -1, a = f, b = prod(); f = (e) => { const p = a(e), q = b(e); if (!same(p.d, q.d)) throw new Unknown("units differ"); return { v: p.v + s * q.v, d: p.d }; }; } return f; };
  const f = sum(); if (i < t.length) throw new Unknown(`left over ${t[i]}`); return f;
}

// --- models ------------------------------------------------------------------------------------------------------
const BOX = new Set(["rect", "box", "block", "roundedBox", "panel", "tfBlock", "blockDiagramBlock", "mass", "weight"]), ROUND = new Set(["circle", "disc", "wheel", "circleNode", "node", "state", "fsmState", "pulley", "sheave", "spokedWheel"]);
const WIRES = new Set(["connector", "wireArrow", "link", "signal", "wire", "conductor"]), ARROW = new Set(["arrow", "vector", "force"]);

/**
 * Expectations for a composition. `report` (what the engine resolved) is used for one thing only: the points at which
 * the model joins wires to parts, so that the picture can be searched for a line end there.
 */
export function modelExpectations(m, report) {
  const env = new Map(), skipped = [], out = { places: [], arrows: [], curves: [], contacts: [], directions: [], visible: [], skipped: 0, layout: true };
  const attempt = (what, f) => { try { return f(); } catch (e) { if (!(e instanceof Unknown)) throw e; skipped.push(what); return null; } };
  let left = Object.entries(m.vars ?? {}); // variables may be given in any order
  for (let pass = 0; left.length && pass < 20; pass++) left = left.filter(([k, v]) => { try { env.set(k, typeof v === "number" ? { v, d: NONE } : formula(v)(env)); return false; } catch { return true; } });
  const unit = U[m.canvas.worldUnit ?? "m"]?.[0] ?? 1;
  const val = (x) => { if (x === undefined) throw new Unknown("missing"); return typeof x === "number" ? { v: x, d: NONE } : formula(x)(env); };
  const len = (x) => { const q = val(x); return same(q.d, LEN) ? q.v / unit : q.v; };
  const ang = (x) => { const q = val(x); return typeof x === "number" ? x : same(q.d, ANG) ? q.v / RAD : (() => { throw new Unknown("angle"); })(); };
  const world = Object.fromEntries(Object.entries(m.canvas.world).map(([k, v]) => [k, len(v)])), V = fit({ width: m.canvas.width, height: m.canvas.height, world });
  const els = new Map(m.elements.map((e) => [e.id, e])), memo = new Map();

  const size = (e) => { if (BOX.has(e.type)) { if (e.shape === "ball" || e.w === undefined) throw new Unknown("size"); return { w: len(e.w), h: len(e.h ?? (e.type === "mass" ? e.w : undefined)) }; } if (ROUND.has(e.type) && e.r !== undefined) return { w: 2 * len(e.r), h: 2 * len(e.r) }; throw new Unknown("size"); };
  const rot = (e) => (e.rotation === undefined ? 0 : ang(e.rotation));
  /** Centre of a part placed by a point or beside another part; anything subtler is left alone. */
  const centre = (id) => {
    if (memo.has(id)) { const c = memo.get(id); if (!c) throw new Unknown("unplaced"); return c; }
    memo.set(id, null); const e = els.get(id); if (!e || (!BOX.has(e.type) && !ROUND.has(e.type) && e.type !== "point")) throw new Unknown("part");
    let c; const rel = Array.isArray(e.place) ? (e.place.length === 1 ? e.place[0] : null) : e.place;
    if (e.at !== undefined) c = point(e.at); else if (rel?.at !== undefined && !rel.anchor) c = point(rel.at);
    else { const side = ["rightOf", "leftOf", "above", "below"].find((k) => rel?.[k]); if (!side || (rel.align ?? "center") !== "center" || rot(e)) throw new Unknown("relation"); const o = els.get(rel[side]), p = centre(rel[side]), a = size(e), b = size(o); if (rot(o)) throw new Unknown("rotated"); const g = rel.gap === undefined ? 0 : len(rel.gap), s = side === "rightOf" || side === "above" ? 1 : -1; c = side.endsWith("Of") ? { x: p.x + s * (b.w / 2 + g + a.w / 2), y: p.y } : { x: p.x, y: p.y + s * (b.h / 2 + g + a.h / 2) }; }
    memo.set(id, c); return c;
  };
  const point = (p) => {
    if (typeof p === "string") {
      const [id, a] = p.split("."), e = els.get(id); if (!e) throw new Unknown("reference"); if (/\(/.test(p)) throw new Unknown("anchor argument");
      if (["segment", "line", "beam", "bar"].includes(e.type) && ["start", "end", "mid"].includes(a)) { const u = point(e.from), v = point(e.to); return a === "start" ? u : a === "end" ? v : { x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 }; }
      const c = centre(id); if (!a || a === "center") return c;
      const at = { top: [0, 1], bottom: [0, -1], left: [-1, 0], right: [1, 0], topLeft: [-1, 1], topRight: [1, 1], bottomLeft: [-1, -1], bottomRight: [1, -1] }[a]; if (!at || (ROUND.has(e.type) && at[0] && at[1])) throw new Unknown("anchor");
      const s = size(e), t = rot(e) * RAD, x = (at[0] * s.w) / 2, y = (at[1] * s.h) / 2; return { x: c.x + x * Math.cos(t) - y * Math.sin(t), y: c.y + x * Math.sin(t) + y * Math.cos(t) };
    }
    if (p?.ref !== undefined) { const q = point(p.ref); return { x: q.x + (p.dx === undefined ? 0 : len(p.dx)), y: q.y + (p.dy === undefined ? 0 : len(p.dy)) }; }
    if (p?.x === undefined || p?.y === undefined) throw new Unknown("point"); return { x: len(p.x), y: len(p.y) };
  };
  const per = (e, q) => { const all = Object.entries(m.scales ?? {}); const s = e.quantity ? all.find(([k]) => k === e.quantity) : all.find(([, v]) => { try { return same(val(v.per).d, q.d); } catch { return false; } }); if (!s) throw new Unknown("scale"); return val(s[1].per).v; };
  const solved = (id) => report?.elements?.find((x) => x.id === id);

  for (const e of m.elements) {
    for (const k of ["angle", "rotation", "fromAngle", "toAngle", "aoa"]) if (e[k] !== undefined) attempt(k, () => { const a = ang(e[k]); out.directions.push(a, a + 90, -a); /* an angle of attack turns the other way */ });
    // Two literal end points are a slope the model asked for in so many words.
    const lit = (p) => p && typeof p === "object" && p.x !== undefined, list = e.points ?? e.joints ?? [e.from, e.to];
    if (Array.isArray(list)) for (let i = 1; i < list.length + (e.type === "polygon" ? 1 : 0); i++) { const a = list[i - 1], b = list[i % list.length]; if (lit(a) && lit(b)) attempt("slope", () => { const p = point(a), q = point(b); if (Math.hypot(p.x - q.x, p.y - q.y) > 1e-9) out.directions.push(Math.atan2(q.y - p.y, q.x - p.x) / RAD, Math.atan2(q.y - p.y, q.x - p.x) / RAD + 90); }); }
    if ((BOX.has(e.type) || ROUND.has(e.type)) && !e.background) attempt("place", () => { const c = centre(e.id), s = size(e), t = rot(e) * RAD, w = Math.abs(s.w * Math.cos(t)) + Math.abs(s.h * Math.sin(t)), h = Math.abs(s.w * Math.sin(t)) + Math.abs(s.h * Math.cos(t)); out.places.push({ kind: "centre", what: e.id, ...V(c), w: (ROUND.has(e.type) ? s.w : w) * V.k, h: (ROUND.has(e.type) ? s.h : h) * V.k }); });
    if (["hinge", "pin", "joint"].includes(e.type)) attempt("hinge", () => { out.visible.push({ what: `hinge ${e.id}`, ...V(point(e.at ?? e.place?.at)), r: (e.r === undefined ? 0.07 : len(e.r)) * V.k }); });
    if (e.type === "segment" || e.type === "line") attempt("segment", () => { for (const k of ["from", "to"]) out.places.push({ kind: "end", what: `${e.id} ${k}`, ...V(point(e[k])) }); });
    if (ARROW.has(e.type) || e.type === "pointLoad") attempt("arrow", () => {
      const load = e.type === "pointLoad", given = solved(e.id)?.points?.[load ? "tip" : "from"]; let base; try { base = point(load ? e.tip : e.from); } catch (x) { if (!(x instanceof Unknown) || !given) throw x; base = given; } // only finds the arrow; its length and angle are ours
      if (e.to !== undefined && !load) { out.arrows.push({ what: e.id, tail: V(base), tip: V(point(e.to)) }); return; }
      const a = ang(e.angle ?? (load ? -90 : undefined)) * RAD, q = e.magnitude !== undefined ? val(e.magnitude) : null, l = q ? q.v / per(e, q) : len(e.length), d = { x: l * Math.cos(a), y: l * Math.sin(a) };
      out.arrows.push(load ? { what: e.id, tail: V({ x: base.x - d.x, y: base.y - d.y }), tip: V(base) } : { what: e.id, tail: V(base), tip: V({ x: base.x + d.x, y: base.y + d.y }) });
    });
    if (e.type === "series" || e.type === "dataSeries" || e.type === "graph") attempt("series", () => {
      const ax = els.get(e.axes); if (!ax || !["axes", "plot", "chartAxes"].includes(ax.type) || e.style === "markers" || e.axis === "y2") throw new Unknown("axes");
      const o = point(ax.at ?? ax.place?.at), w = len(ax.w), h = len(ax.h), num = (x) => { const q = val(x); return same(q.d, ANG) ? q.v / RAD : q.v; };
      const map = (s, L) => { const lo = num(s.min), hi = num(s.max), g = s.scale === "log" ? Math.log10 : (x) => x; return (v) => ((g(v) - g(lo)) / (g(hi) - g(lo))) * L; }, X = map(ax.x, w), Y = map(ax.y, h);
      const at = (x, y) => { const p = { x: X(x), y: Y(y) }; return Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= -1e-6 && p.x <= w + 1e-6 && p.y >= -1e-6 && p.y <= h + 1e-6 ? V({ x: o.x + p.x, y: o.y + p.y }) : null; }; // nothing is drawn outside the frame
      let pts; const n = 400, x0 = e.domain ? num(e.domain[0]) : num(ax.x.min), x1 = e.domain ? num(e.domain[1]) : num(ax.x.max), log = ax.x.scale === "log";
      if (e.data) pts = e.data.map(([x, y]) => at(num(x), num(y)));
      else { if (!e.fn) throw new Unknown("parametric"); const f = formula(e.fn), E = new Map(env); pts = Array.from({ length: n + 1 }, (_, i) => { const x = log ? x0 * (x1 / x0) ** (i / n) : x0 + ((x1 - x0) * i) / n; E.set("x", { v: x, d: NONE }); const q = f(E); return at(x, same(q.d, ANG) ? q.v / RAD : q.v); }); }
      out.curves.push({ what: e.id, pts });
    });
    if (e.type === "curve" && e.fn && e.domain) attempt("curve", () => { const f = formula(e.fn), E = new Map(env), [a, b] = e.domain.map(len); out.curves.push({ what: e.id, pts: Array.from({ length: 401 }, (_, i) => { const x = a + ((b - a) * i) / 400; E.set("x", { v: x, d: NONE }); return V({ x, y: f(E).v }); }) }); });
    if (WIRES.has(e.type)) { // every end that names another part must be drawn there, and touch it
      const p = solved(e.id)?.points, ends = e.points ? [[e.points[0], p?.points?.[0]], [e.points[e.points.length - 1], p?.points?.at?.(-1)]] : [[e.from, p?.from], [e.to, p?.to]];
      for (const [ref, at] of ends) if (at && (typeof ref === "string" || ref?.ref)) out.contacts.push({ what: `${e.id} at ${typeof ref === "string" ? ref : ref.ref}`, ...V(at) });
    }
  }
  out.fieldArrows = m.elements.some((e) => e.type === "fieldGrid");
  out.slopes = m.elements.some((e) => ["compositeWall", "vehicle"].includes(e.type)); // a temperature profile; the sloping windows of a car
  out.skipped = skipped.length; return out;
}
