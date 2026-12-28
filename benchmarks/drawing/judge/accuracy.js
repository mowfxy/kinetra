/* Accuracy checks: the drawn picture against expectations worked out in Node from the model alone.
 * Each expectation is matched to the nearest suitable mark; the distance left over is the error. */
(() => {
  const J = (globalThis.KJ ??= {}), L = J.LIMITS;
  const around = (p, r = 8) => ({ x0: p.x - r, y0: p.y - r, x1: p.x + r, y1: p.y + r });
  const MISSING = 12; // px: farther than this from the expected place, the mark is reported as missing
  const strokesOf = (pic) => pic.strokes;
  const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

  function rec(ctx, check, what, value, unit, limit, box, missing) {
    ctx.measures.push({ check, value: missing ? null : value, unit });
    if (missing) J.fault(ctx.out, check, `${what}: not drawn where the model puts it`, box, MISSING);
    else if (value > limit) J.fault(ctx.out, check, `${what}: off by ${value.toFixed(2)} ${unit}`, box, value);
  }

  function places(ctx, pic) {
    for (const e of ctx.expect.places ?? []) {
      let best = Infinity, size = 0;
      if (e.kind === "centre") {
        for (const it of pic.items) for (const s of it.subs) {
          if (!s.closed || J.isBackdrop(pic, it)) continue;
          const b = J.bbox(s.pts), d = Math.hypot((b.x0 + b.x1) / 2 - e.x, (b.y0 + b.y1) / 2 - e.y);
          const ds = e.w === undefined ? 0 : Math.max(Math.abs(b.x1 - b.x0 - e.w), Math.abs(b.y1 - b.y0 - e.h));
          if (Math.max(d, ds) < Math.max(best, size)) { best = d; size = ds; }
        }
      } else for (const it of strokesOf(pic)) for (const s of it.subs) for (const p of e.kind === "vertex" ? s.pts : [s.pts[0], s.pts[s.pts.length - 1]]) best = Math.min(best, J.dist(p, e));
      const err = Math.max(best, size); rec(ctx, "placement", e.what, err, "px", L.place, around(e), err > MISSING);
    }
  }

  /** How far the straight run a-b strays from the ink that should cover it: the worst sample, and the share covered. */
  function covering(ctx, pic) {
    for (const e of ctx.expect.segments ?? []) {
      const probe = J.walk([e.a, e.b], 3), n = probe.length; let worst = 0, missed = 0;
      const u = { x: (e.b.x - e.a.x) / (J.dist(e.a, e.b) || 1), y: (e.b.y - e.a.y) / (J.dist(e.a, e.b) || 1) };
      const lines = strokesOf(pic).filter((it) => J.boxesMeet(it.box, J.bbox([e.a, e.b]), MISSING)).flatMap((it) => it.subs.flatMap((s) => s.pts.slice(1).map((q, i) => [s.pts[i], q]))).filter(([p, q]) => { const l = J.dist(p, q); return l > 0.01 && Math.abs(((q.x - p.x) * u.y - (q.y - p.y) * u.x) / l) < 0.2; });
      for (const p of probe) { const d = Math.min(MISSING + 1, ...lines.map(([a, b]) => J.pointSeg(p, a, b))); if (d > MISSING) missed++; else worst = Math.max(worst, d); }
      rec(ctx, e.check, e.what, worst, "px", L.place, J.bbox([e.a, e.b]), missed > 0.03 * n);
    }
  }

  function arrows(ctx, pic) {
    const err = (e, a, want, v) => {
      const drawn = J.dist(a.tail, a.tip), ang = Math.abs(angDiff((Math.atan2(a.tip.y - a.tail.y, a.tip.x - a.tail.x) * 180) / Math.PI, v)), box = J.bbox([a.tail, a.tip]);
      const off = Math.abs(drawn - want), bad = off > Math.max(L.arrow[0], L.arrow[1] * want);
      ctx.measures.push({ check: "arrow-length", value: (off / want) * 100, unit: "%" }, { check: "arrow-length", value: off, unit: "px" });
      if (bad) J.fault(ctx.out, "arrow-length", `${e.what}: ${drawn.toFixed(1)} px long, its value calls for ${want.toFixed(1)} px`, box, off);
      direction(ctx, e, ang, drawn, box);
    };
    const nearest = (tail, ok = () => true, r = 3) => pic.arrows.filter((a) => J.dist(a.tail, tail) < r && ok(a));
    for (const e of ctx.expect.arrows ?? []) {
      const deg = (Math.atan2(e.tip.y - e.tail.y, e.tip.x - e.tail.x) * 180) / Math.PI, want = J.dist(e.tail, e.tip);
      const near = nearest(e.tail).sort((a, b) => J.dist(a.end, e.tip) - J.dist(b.end, e.tip))[0];
      if (!near || J.dist(near.end, e.tip) > Math.max(MISSING, 0.3 * want)) { rec(ctx, "arrow-length", e.what, 0, "px", 1, J.bbox([e.tail, e.tip]), true); continue; }
      err(e, near, want, deg);
    }
    for (const set of ctx.expect.arrowSets ?? []) { // one unknown common scale: lengths must be proportional to values
      const found = [];
      for (const e of set.arrows) {
        const turn = (q) => angDiff((Math.atan2(-(q.tip.y - q.tail.y), q.tip.x - q.tail.x) * 180) / Math.PI, e.deg); // two forces may lie close together: take the closer
        const a = nearest(e.tail, (q) => q.dashed === !!e.dashed && turn(q) < 12).sort((p, q) => turn(p) - turn(q))[0];
        if (!a) { rec(ctx, "arrow-length", e.what, 0, "px", 1, around(e.tail, 14), true); continue; }
        found.push({ e, a, l: J.dist(a.tail, a.end) });
      }
      const ratio = found.map((f) => f.l / f.e.value).sort((a, b) => a - b), k = ratio[Math.floor(ratio.length / 2)];
      for (const f of found) err(f.e, f.a, k * f.e.value, -f.e.deg);
    }
    for (const p of ctx.expect.pairs ?? []) { // equal and opposite forces between two bodies
      const [a, b] = p.selectors.map((s) => pic.arrows.find((q) => q.item.el.matches(s)));
      if (!a || !b) { rec(ctx, "arrow-length", p.what, 0, "px", 1, { x0: 0, y0: 0, x1: pic.W, y1: pic.H }, true); continue; }
      const la = J.dist(a.tail, a.tip), lb = J.dist(b.tail, b.tip), va = Math.atan2(a.tip.y - a.tail.y, a.tip.x - a.tail.x), vb = Math.atan2(b.tip.y - b.tail.y, b.tip.x - b.tail.x), box = J.unite(J.bbox([a.tail, a.tip]), J.bbox([b.tail, b.tip]));
      rec(ctx, "arrow-length", `${p.what}: equal lengths`, (Math.abs(la - lb) / Math.max(la, lb)) * 100, "%", 2, box);
      rec(ctx, "angle", `${p.what}: opposite directions`, angDiff((va * 180) / Math.PI, (vb * 180) / Math.PI + 180), "deg", L.angle, box);
      const toward = J.dist(a.tip, b.tail) < J.dist(a.tail, b.tail);
      rec(ctx, "angle", `${p.what}: ${p.attract ? "attraction" : "repulsion"}`, toward === p.attract ? 0 : 180, "deg", L.angle, box);
    }
  }
  function direction(ctx, e, deg, len, box) {
    ctx.measures.push({ check: "angle", value: deg, unit: "deg" });
    if (deg > L.angle && len * Math.sin((Math.min(deg, 90) * Math.PI) / 180) > 1) J.fault(ctx.out, "angle", `${e.what}: direction off by ${deg.toFixed(1)} degrees`, box, deg);
  }

  /** Both ways: every expected point has ink near it, and the matched curve never leaves the expected one. */
  function curve(ctx, pic, e, pts) {
    const inside = pts.filter((p) => p && p.x >= 0 && p.y >= 0 && p.x <= pic.W && p.y <= pic.H); if (inside.length < 3) return;
    const box = J.bbox(inside), cands = strokesOf(pic).flatMap((it) => it.subs.map((s) => ({ it, s }))).filter(({ it, s }) => J.boxesMeet(J.bbox(s.pts), box, 4) && (e.pieces || J.polyLength(s.pts) > 8));
    const to = (p, s) => J.pointPolyline(p, s.pts, s.closed);
    let worst = 0, missed = 0;
    if (e.pieces) for (const p of inside) { const d = Math.min(...cands.map(({ s }) => to(p, s))); if (d > MISSING) missed++; else worst = Math.max(worst, d); }
    else {
      // The one drawn curve closest to the whole expected set; a curve may be split where it leaves the frame.
      const mean = cands.map((c) => ({ c, d: inside.reduce((s, p) => s + Math.min(40, to(p, c.s)), 0) / inside.length })).sort((a, b) => a.d - b.d)[0];
      if (!mean) missed = inside.length;
      else {
        const same = cands.filter((c) => c.it === mean.c.it);
        for (const p of inside) { const d = Math.min(...same.map(({ s }) => to(p, s))); if (d > MISSING) missed++; else worst = Math.max(worst, d); }
        const runs = []; let run = []; for (const p of pts) { if (p) run.push(p); else if (run.length) { runs.push(run); run = []; } } if (run.length) runs.push(run);
        if (e.both !== false) for (const { s } of same) for (const p of s.pts) if (p.x > box.x0 + 1 && p.x < box.x1 - 1) worst = Math.max(worst, Math.min(MISSING, ...runs.map((r) => J.pointPolyline(p, r, !!e.closed))));
      }
    }
    rec(ctx, e.check ?? "curve", e.what, worst, "px", e.tol ?? L.curve, box, missed > 0.02 * inside.length);
  }

  // Unicode minus, thousands exponent and SI prefixes, as a reader would read them.
  const numberIn = (s) => { const m = /[-−]?\d+(?:\.\d+)?(?:e[-+]?\d+)?/i.exec(s); return m ? { value: Number(m[0].replace("−", "-")), digits: (m[0].split("e")[0].split(".")[1] ?? "").length, exp: Number(/e([-+]?\d+)/i.exec(m[0])?.[1] ?? 0) } : null; };
  function numbers(ctx, pic) {
    for (const e of ctx.expect.numbers ?? []) {
      const t = pic.texts.map((x) => ({ x, m: new RegExp(e.re).exec(x.text) })).find((q) => q.m);
      if (!t) { rec(ctx, "values", e.what, 0, "", 0, { x0: 0, y0: 0, x1: pic.W, y1: 20 }, true); continue; }
      const n = numberIn(t.m[1]), f = { G: 1e9, M: 1e6, k: 1e3, m: 1e-3, "µ": 1e-6, n: 1e-9, p: 1e-12 }[t.m[2]] ?? 1;
      const step = e.sig ? Math.abs(e.value) * 10 ** (1 - e.sig) : 10 ** (n.exp - n.digits) * f; // half a unit in the last printed place is honest rounding
      const off = Math.abs(n.value * f - e.value); ctx.measures.push({ check: "values", value: e.value ? (off / Math.abs(e.value)) * 100 : off, unit: "%" });
      if (off > 0.5 * step * 1.001) J.fault(ctx.out, "values", `${e.what}: prints ${t.m[1]}${t.m[2] ?? ""}, should be ${e.value.toPrecision(5)}`, t.x.box, off);
    }
  }

  /** Axis calibration read off the picture: tick labels give the values, the tick marks beside them the pixels. */
  J.calibrate = (pic, axis, log = false) => {
    const num = pic.texts.map((t) => ({ t, v: /^[-−]?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(t.text.trim()) ? Number(t.text.trim().replace("−", "-")) : NaN })).filter((q) => Number.isFinite(q.v));
    const mid = (b) => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }), groups = [];
    for (const q of num) { const c = mid(q.t.box), k = axis === "x" ? q.t.box.y1 : q.t.box.x1; const g = groups.find((h) => Math.abs(h.k - k) < 2.5); if (g) g.list.push({ ...q, c }); else groups.push({ k, list: [{ ...q, c }] }); }
    const g = groups.filter((h) => h.list.length > 2).sort((a, b) => b.list.length - a.list.length)[0]; if (!g) return null;
    const marks = strokesOf(pic).flatMap((it) => it.subs.filter((s) => s.pts.length === 2).map((s) => s.pts)).filter(([a, b]) => Math.abs(axis === "x" ? a.x - b.x : a.y - b.y) < 0.01);
    const pts = g.list.map(({ v, c }) => { const near = marks.map(([a]) => a[axis]).filter((m) => Math.abs(m - c[axis]) < 3).sort((a, b) => Math.abs(a - c[axis]) - Math.abs(b - c[axis]))[0]; return { v: log ? Math.log10(v) : v, p: near ?? c[axis] }; });
    const n = pts.length, mv = pts.reduce((s, p) => s + p.v, 0) / n, mp = pts.reduce((s, p) => s + p.p, 0) / n, k = pts.reduce((s, p) => s + (p.v - mv) * (p.p - mp), 0) / pts.reduce((s, p) => s + (p.v - mv) ** 2, 0);
    if (!Number.isFinite(k)) return null;
    // Printed labels are rounded, so single ticks may miss the fit; the worst miss is itself a measurement.
    const worst = Math.max(...pts.map((p) => Math.abs(mp + k * (p.v - mv) - p.p)));
    return { px: (v) => mp + k * ((log ? Math.log10(v) : v) - mv), worst, box: g.list.map((q) => q.t.box).reduce(J.unite) };
  };
  function plot(ctx, pic) {
    const e = ctx.expect.plot; if (!e) return;
    const x = J.calibrate(pic, "x"), y = J.calibrate(pic, "y");
    if (!x || !y) return void ctx.notes.push("axis labels too few to calibrate");
    for (const [n, c] of [["x", x], ["y", y]]) rec(ctx, "placement", `${n}-axis tick labels against their marks`, c.worst, "px", L.place, c.box);
    for (const c of e.curves ?? []) curve(ctx, pic, c, c.data.map((p) => (p ? { x: x.px(p[0]), y: y.px(p[1]) } : null)));
    for (const p of e.points ?? []) { const q = { x: x.px(p[0]), y: y.px(p[1]) }, d = Math.min(...pic.items.filter((i) => i.tag === "circle").map((i) => Math.hypot((i.box.x0 + i.box.x1) / 2 - q.x, (i.box.y0 + i.box.y1) / 2 - q.y))); rec(ctx, "placement", `data point (${p})`, d, "px", L.place, around(q), d > MISSING); }
  }
  function timing(ctx, pic) {
    const e = ctx.expect.timing; if (!e) return;
    const x = J.calibrate(pic, "x"); if (!x) return void ctx.notes.push("time axis not readable");
    const verticals = pic.items.filter((i) => i.stroke && i.stroke[0] < 90 && !i.dashed).flatMap((i) => i.subs.map((s) => s.pts)).filter((p) => p.length === 2 && Math.abs(p[0].x - p[1].x) < 0.01 && Math.abs(p[0].y - p[1].y) > 4);
    for (const s of e.signals) {
      const label = pic.texts.find((t) => t.text.trim() === s.name && t.box.x0 < 60); if (!label) { rec(ctx, "placement", `signal ${s.name}`, 0, "px", 1, { x0: 0, y0: 0, x1: 40, y1: 40 }, true); continue; }
      const cy = (label.box.y0 + label.box.y1) / 2, mine = verticals.filter((v) => Math.min(v[0].y, v[1].y) - 6 < cy && Math.max(v[0].y, v[1].y) + 6 > cy);
      for (const t of s.edges) { const at = { x: x.px(t), y: cy }, d = Math.min(...mine.map((v) => Math.abs(v[0].x - at.x))); rec(ctx, "placement", `${s.name} edge at t = ${t}`, d, "px", L.place, around(at, 10), d > MISSING); }
      if (mine.length !== s.edges.length) J.fault(ctx.out, "connectivity", `${s.name}: ${mine.length} edges drawn, ${s.edges.length} in the model`, label.box, Math.abs(mine.length - s.edges.length));
    }
  }

  J.accuracy = (pic, out, measures, notes, expect) => {
    const ctx = { out, measures, notes, expect };
    places(ctx, pic); covering(ctx, pic); arrows(ctx, pic); numbers(ctx, pic); plot(ctx, pic); timing(ctx, pic);
    for (const c of expect.curves ?? []) curve(ctx, pic, c, c.pts);
    J.wiring(ctx, pic, rec);
  };
})();
