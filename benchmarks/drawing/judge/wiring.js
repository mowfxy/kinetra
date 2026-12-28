/* Rebuilds what a circuit drawing says is connected, from the drawn lines alone, and compares it with the netlist. */
(() => {
  const J = (globalThis.KJ ??= {}), L = J.LIMITS;
  const TOUCH = 1.2; // px: ends this close are joined to any reader (stroke width is 1.6)
  const union = (n) => { const p = Array.from({ length: n }, (_, i) => i); const f = (i) => (p[i] === i ? i : (p[i] = f(p[i]))); return { f, u: (a, b) => { p[f(a)] = f(b); } }; };

  function schematic(ctx, pic, rec, e) {
    const loose = pic.items.filter((i) => !i.group && i.stroke && i.stroke[3] > 0.5 && !i.heads.length);
    const segs = [];
    // Polarity marks and earth bars are small and stand alone; conductors are everything else that is open.
    for (const it of loose) { const small = it.box.x1 - it.box.x0 < 30 && it.box.y1 - it.box.y0 < 30 && it.subs.length <= 3; for (const s of it.subs) if (!s.closed) for (let i = 1; i < s.pts.length; i++) if (J.dist(s.pts[i - 1], s.pts[i]) > 0.3) segs.push({ a: s.pts[i - 1], b: s.pts[i], small }); }
    const dots = pic.items.filter((i) => i.tag === "circle" && i.fill && !i.group && i.box.x1 - i.box.x0 < 12).map((i) => ({ x: (i.box.x0 + i.box.x1) / 2, y: (i.box.y0 + i.box.y1) / 2 }));
    const nets = union(segs.length);
    segs.forEach((s, i) => segs.forEach((t, k) => {
      if (k <= i) return;
      const touch = [s.a, s.b].some((p) => J.pointSeg(p, t.a, t.b) < TOUCH) || [t.a, t.b].some((p) => J.pointSeg(p, s.a, s.b) < TOUCH);
      if (touch || dots.some((d) => J.pointSeg(d, s.a, s.b) < TOUCH && J.pointSeg(d, t.a, t.b) < TOUCH)) nets.u(i, k); // a bare crossing is not a connection
    }));
    // Terminals: conductor ends that land on a symbol.
    const comps = new Map();
    for (const it of pic.items) if (it.group) comps.set(it.group, [...(comps.get(it.group) ?? []), it]);
    const ends = segs.flatMap((s, i) => (s.small ? [] : [{ p: s.a, i }, { p: s.b, i }]));
    const onComp = (p, its) => its.some((it) => it.subs.some((s) => J.pointPolyline(p, s.pts, s.closed) < L.join + it.sw / 2));
    const terminals = new Map();
    for (const [id, its] of comps) { const t = []; for (const { p, i } of ends) if (onComp(p, its) && !t.some((q) => J.dist(q.p, p) < 3)) t.push({ p, net: nets.f(i) }); terminals.set(id, t); }

    // Loose ends: a conductor end with nothing to go on to. A wire that doubles back on itself has one too.
    for (const { p } of ends.filter((q, k) => ends.findIndex((r) => J.dist(r.p, q.p) < 0.3) === k)) {
      if ([...comps.values()].some((its) => onComp(p, its)) || dots.some((d) => J.dist(d, p) < 4) || (e.free ?? []).some((f) => J.dist({ x: f.x - pic.vb.x, y: f.y - pic.vb.y }, p) < L.join)) continue;
      const dirs = []; for (const s of segs) { if (J.pointSeg(p, s.a, s.b) > TOUCH) continue; for (const q of [s.a, s.b]) if (J.dist(q, p) > 2) { const a = Math.atan2(q.y - p.y, q.x - p.x); if (!dirs.some((d) => Math.abs(Math.sin((d - a) / 2)) < 0.03)) dirs.push(a); } }
      if (dirs.length < 2) J.fault(ctx.out, "dangling-end", "a wire ends in empty space", { x0: p.x - 6, y0: p.y - 6, x1: p.x + 6, y1: p.y + 6 }, 1);
    }

    // A closed loop made of nothing but wire carries no information: the router went round twice.
    const real2 = segs.filter((s) => !s.small), nodes = [], node = (p) => { let k = nodes.findIndex((q) => J.dist(q, p) < TOUCH); if (k < 0) k = nodes.push(p) - 1; return k; }, edges = new Set();
    for (const s of real2) { node(s.a); node(s.b); }
    for (const s of real2) { const on = nodes.map((p, k) => ({ k, c: J.closestOnSeg(p, s.a, s.b), p })).filter((q) => J.dist(q.c, q.p) < TOUCH).sort((a, b) => a.c.t - b.c.t); for (let i = 1; i < on.length; i++) edges.add([on[i - 1].k, on[i].k].sort((a, b) => a - b).join()); }
    const g = union(nodes.length); let loops = 0; for (const q of edges) { const [a, b] = q.split(",").map(Number); if (g.f(a) === g.f(b)) { loops++; const at = J.bbox([nodes[a], nodes[b]]); J.fault(ctx.out, "wire-loop", "the wires close a loop with no part in it", { x0: at.x0 - 8, y0: at.y0 - 8, x1: at.x1 + 8, y1: at.y1 + 8 }, 1); } else g.u(a, b); }

    const parts = e.parts.filter((c) => c.kind !== "wire"), alias = new Map(), real = (n) => (alias.has(n) ? real(alias.get(n)) : n);
    for (const w of e.parts.filter((c) => c.kind === "wire")) if (real(w.from) !== real(w.to)) alias.set(real(w.from), real(w.to));
    let missing = 0;
    const box = (id) => (comps.get(id) ?? []).map((i) => i.box).reduce(J.unite, { x0: pic.W / 2, y0: pic.H / 2, x1: pic.W / 2, y1: pic.H / 2 });
    for (const c of parts) { const t = terminals.get(c.id) ?? []; if (new Set(t.map((q) => `${q.p.x.toFixed()},${q.p.y.toFixed()}`)).size !== 2) { missing++; J.fault(ctx.out, "connectivity", `${c.id} has ${t.length} connected terminals, not 2`, box(c.id), 1); } }
    ctx.measures.push({ check: "connectivity", value: missing, unit: "faults" });
    if (missing) return;
    // Is there one way to name the drawn nets so that every part joins the nodes the netlist gives it?
    const fits = (k, map, back) => {
      if (k === parts.length) return true;
      const c = parts[k], [p, q] = terminals.get(c.id);
      for (const [x, y] of [[p.net, q.net], [q.net, p.net]]) {
        const m = new Map(map), b = new Map(back); let ok = true;
        for (const [d, n] of [[x, real(c.from)], [y, real(c.to)]]) { if ((m.has(d) && m.get(d) !== n) || (b.has(n) && b.get(n) !== d)) { ok = false; break; } m.set(d, n); b.set(n, d); }
        if (ok && fits(k + 1, m, b)) return true;
      }
      return false;
    };
    const ok = fits(0, new Map(), new Map()); ctx.measures.push({ check: "connectivity", value: ok ? 0 : 1, unit: "faults" });
    if (!ok) J.fault(ctx.out, "connectivity", "the drawn wires join different nodes from the netlist", segs.map((s) => J.bbox([s.a, s.b])).reduce(J.unite), 1);
  }

  /** Gate diagrams: each named wire must run from its driver's box to the input it feeds, and stay apart from other nets. */
  function logic(ctx, pic, e) {
    // A signal entering the circuit may be written at the end of its wire instead of boxed: only its own name counts, and only
    // where the wire starts. Any other text nearby leaves the wire unconnected.
    const named = (net, p) => pic.texts.find((t) => e.names?.[net] && t.text.trim() === e.names[net] && Math.hypot(Math.max(t.box.x0 - p.x, 0, p.x - t.box.x1), Math.max(t.box.y0 - p.y, 0, p.y - t.box.y1)) < 12);
    const wires = pic.items.filter((i) => i.data.net), boxes = pic.items.filter((i) => i.tag === "rect" && i.stroke);
    const lines = pic.items.filter((i) => i.stroke && !i.data.net && i.tag !== "rect");
    // The box a pin belongs to: follow the short stub (and the inversion bubble) from the wire's end.
    const owner = (p) => { const touching = (q) => boxes.find((b) => J.pointPolyline(q, b.subs[0].pts, true) < TOUCH); let at = [p], seen = new Set(); for (let hop = 0; hop < 3; hop++) { const hit = at.map(touching).find(Boolean); if (hit) return hit; const next = lines.filter((l) => !seen.has(l) && at.some((q) => J.pointPolyline(q, l.subs[0].pts, l.subs[0].closed) < TOUCH)); next.forEach((l) => seen.add(l)); at = next.flatMap((l) => l.subs[0].pts); } return null; };
    let faults = 0; const bad = (msg, box) => { faults++; J.fault(ctx.out, "connectivity", msg, box, 1); };
    const driver = new Map(), gateBox = new Map();
    // A wire may branch off another wire of the same net, if its end truly lies on it.
    const source = (w, seen) => { const p = w.subs[0].pts[0]; return owner(p) ?? named(w.data.net, p) ?? wires.filter((o) => !seen.includes(o) && o.data.net === w.data.net && J.pointPolyline(p, o.subs[0].pts) < TOUCH).map((o) => source(o, [...seen, o])).find(Boolean) ?? null; };
    for (const w of e.wires) {
      const it = wires.find((i) => i.data.net === w.net && i.data.input === w.input); if (!it) { bad(`net ${w.net} to ${w.input} is not drawn`, { x0: 0, y0: 0, x1: 30, y1: 30 }); continue; }
      const p = it.subs[0].pts, from = source(it, [it]), to = owner(p[p.length - 1]), g = w.input.split(":")[0];
      if (!from || !to) { bad(`net ${w.net} to ${w.input} does not reach a gate at both ends`, it.box); continue; }
      if ((driver.get(w.net) ?? from) !== from) bad(`net ${w.net} starts at two different gates`, it.box); driver.set(w.net, from);
      if ((gateBox.get(g) ?? to) !== to) bad(`inputs of ${g} reach different boxes`, it.box); gateBox.set(g, to);
    }
    for (const [net, g] of Object.entries(e.drivers)) if (driver.has(net) && gateBox.has(g) && driver.get(net) !== gateBox.get(g)) bad(`net ${net} leaves the wrong gate`, driver.get(net).box);
    // Two different nets drawn on top of each other read as one.
    for (let i = 0; i < wires.length; i++) for (let j = i + 1; j < wires.length; j++) {
      if (wires[i].data.net === wires[j].data.net) continue; let run = 0, at = null;
      const S = (w) => w.subs[0].pts.slice(1).map((q, k) => [w.subs[0].pts[k], q]);
      for (const [a, b] of S(wires[i])) for (const [c, d] of S(wires[j])) {
        const v = Math.abs(a.x - b.x) < 0.01 && Math.abs(c.x - d.x) < 0.01 && Math.abs(a.x - c.x) < 1.5, h = Math.abs(a.y - b.y) < 0.01 && Math.abs(c.y - d.y) < 0.01 && Math.abs(a.y - c.y) < 1.5; if (!v && !h) continue; const k = v ? "y" : "x";
        const lo = Math.max(Math.min(a[k], b[k]), Math.min(c[k], d[k])), hi = Math.min(Math.max(a[k], b[k]), Math.max(c[k], d[k])); if (hi - lo > 3) { run += hi - lo; at = J.bbox([a, b]); }
      }
      if (run) bad(`nets ${wires[i].data.net} and ${wires[j].data.net} are drawn on top of each other for ${run.toFixed(0)} px, so they read as joined`, at);
    }
    ctx.measures.push({ check: "connectivity", value: faults, unit: "faults" });
  }

  J.wiring = (ctx, pic, rec) => { if (ctx.expect.circuit) schematic(ctx, pic, rec, ctx.expect.circuit); if (ctx.expect.logic) logic(ctx, pic, ctx.expect.logic); };
})();
