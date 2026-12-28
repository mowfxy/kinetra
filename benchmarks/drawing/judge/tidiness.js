/* Tidiness checks: lines that lean, parts that nearly line up, loose wire ends, spacing, use of the canvas, lettering. */
(() => {
  const J = (globalThis.KJ ??= {}), L = J.LIMITS;
  const seen = (pic, c) => J.contrast(J.blend(c, pic.bg), pic.bg) >= L.faint;
  const short = (s) => (s.length > 28 ? s.slice(0, 27) + "…" : s);

  function leaning(pic, out, expect) {
    if ((expect.curves ?? []).some((c) => c.pieces)) return; // a contour map is all short pieces of curves, in no order
    const meant = (expect.directions ?? []).map((a) => ((a % 180) + 180) % 180); // angles the model asks for outright
    for (const it of pic.strokes) {
      if (!seen(pic, it.stroke) || it.group) continue;
      if (expect.slopes && it.subs.some((q) => !q.closed)) continue; // the slopes are the physics being shown
      if (expect.fieldArrows && pic.arrows.some((a) => it.parts.includes(a.item))) continue; // these arrows point wherever the field or the force does
      for (const s of it.subs) {
        if (s.curved) continue;
        const pts = s.closed ? [...s.pts, s.pts[0]] : s.pts;
        if (s.closed && pts.length > 16) continue; // the outline of a drawn thing (a car, a gear), not a box someone meant to be square
        // A piece that turns gently into its neighbour belongs to a sampled curve, whose pieces may point anywhere.
        const way = (i) => Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x), bends = (i, k) => { if (k < 1 || k >= pts.length || J.dist(pts[k], pts[k - 1]) < 0.01) return false; const t = Math.abs(Math.atan2(Math.sin(way(i) - way(k)), Math.cos(way(i) - way(k)))); return t > 0.004 && t < 0.35; };
        for (let i = 1; i < pts.length; i++) {
          const dx = Math.abs(pts[i].x - pts[i - 1].x), dy = Math.abs(pts[i].y - pts[i - 1].y), off = Math.min(dx, dy), len = Math.max(dx, dy);
          if (len < 12 || off < L.lean[0] || off > L.lean[1] || bends(i, i - 1) || bends(i, i + 1)) continue;
          const deg = (Math.atan2(off, len) * 180) / Math.PI; if (deg >= L.lean[2]) continue;
          const dir = ((Math.atan2(-(pts[i].y - pts[i - 1].y), pts[i].x - pts[i - 1].x) * 180) / Math.PI + 180) % 180;
          if (meant.some((m) => Math.min(Math.abs(m - dir), 180 - Math.abs(m - dir)) < 0.2)) continue;
          // Light rays fan out from a point; a shallow one is shallow because of where it goes.
          if ((expect.fans ?? []).some((f) => { const l = Math.hypot(dx, dy); return Math.abs((pts[i].x - pts[i - 1].x) * (f.y - pts[i].y) - (pts[i].y - pts[i - 1].y) * (f.x - pts[i].x)) / l < 1; })) continue;
          J.fault(out, "leaning-line", `a line meant to be ${dx < dy ? "vertical" : "horizontal"} leans ${off.toFixed(1)} px over ${len.toFixed(0)} px`, J.bbox([pts[i - 1], pts[i]]), off);
        }
      }
    }
  }

  function alignment(pic, out) {
    const s = J.symbols(pic).filter((x) => x.tag !== "component");
    const c = (b, k) => (b[k + "0"] + b[k + "1"]) / 2;
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
      const a = s[i], b = s[j]; if (a.tag !== b.tag || Math.abs(a.w - b.w) > 1 || Math.abs(a.h - b.h) > 1) continue;
      for (const [k, o] of [["x", "y"], ["y", "x"]]) {
        const d = Math.abs(c(a.box, k) - c(b.box, k));
        if (d > L.align[0] && d < L.align[1] && Math.abs(c(a.box, o) - c(b.box, o)) > 12) J.fault(out, "near-aligned", `"${short(a.label)}" and "${short(b.label)}" miss a common ${k === "x" ? "column" : "row"} by ${d.toFixed(1)} px`, J.unite(a.box, b.box), d);
      }
    }
    for (const [k, o, size] of [["x", "y", "w"], ["y", "x", "h"]]) {
      const used = new Set();
      for (const a of s) {
        if (used.has(a)) continue;
        const row = s.filter((b) => b.tag === a.tag && Math.abs(b[size] - a[size]) <= 1 && Math.abs(c(b.box, o) - c(a.box, o)) < 0.5).sort((p, q) => p.box[k + "0"] - q.box[k + "0"]);
        row.forEach((b) => used.add(b)); if (row.length < 3) continue;
        const gaps = row.slice(1).map((b, i) => b.box[k + "0"] - row[i].box[k + "1"]), hi = Math.max(...gaps), lo = Math.min(...gaps);
        if (lo > 2 && hi - lo > L.spacing[0] && hi - lo < L.spacing[1] * hi) J.fault(out, "uneven-spacing", `a ${k === "x" ? "row" : "column"} of ${row.length} equal parts has gaps from ${lo.toFixed(1)} to ${hi.toFixed(1)} px`, row.map((r) => r.box).reduce(J.unite), hi - lo);
      }
    }
  }

  function canvas(pic, out, measures, expect) {
    const inked = pic.items.filter((it) => !it.cell && ((it.stroke && seen(pic, it.stroke)) || (it.fill && seen(pic, it.fill)))).map((it) => it.box).concat(pic.items.filter((i) => i.cell).map((i) => i.box));
    // Titles and captions belong to the page, not to the figure: texts in the top or bottom 26 px centred on the canvas.
    const page = (t) => Math.abs((t.box.x0 + t.box.x1) / 2 - pic.W / 2) < 3 && (t.box.y1 < 28 || t.box.y0 > pic.H - 26);
    const all = [...inked, ...pic.texts.filter((t) => !page(t)).map((t) => t.box)];
    if (!all.length) return void J.fault(out, "empty", "nothing is drawn", { x0: 0, y0: 0, x1: pic.W, y1: pic.H });
    const b = all.reduce(J.unite), fill = ((b.x1 - b.x0) * (b.y1 - b.y0)) / (pic.W * pic.H);
    const ox = ((b.x0 + b.x1) / 2 - pic.W / 2) / pic.W, oy = ((b.y0 + b.y1) / 2 - pic.H / 2) / pic.H;
    measures.push({ check: "canvas-fill", value: fill, unit: "share" }, { check: "centre-offset", value: Math.max(Math.abs(ox), Math.abs(oy)), unit: "share" });
    if (!expect.layout) return; // the benchmark, not the engine or an author, chose this canvas
    if (Math.max(Math.abs(ox), Math.abs(oy)) > L.centre) J.fault(out, "off-centre", `the figure sits ${(ox * 100).toFixed(0)}% across and ${(oy * 100).toFixed(0)}% down from the canvas centre`, b, Math.max(Math.abs(ox), Math.abs(oy)) * 100);
    if (fill < L.fill) J.fault(out, "poor-fill", `the figure covers only ${(fill * 100).toFixed(0)}% of the canvas`, b, fill * 100);
  }

  function lettering(pic, out, measures) {
    if (!pic.texts.length) return;
    let least = Infinity, weak = Infinity; const pale = new Map();
    for (const t of pic.texts) {
      least = Math.min(least, t.size);
      if (t.size < L.text || t.small < L.script) J.fault(out, "small-text", `"${short(t.text)}" is ${Math.min(t.size, t.small).toFixed(1)} px`, t.box, t.size);
      // What the text sits on: the last opaque or translucent fill painted before it under its centre.
      const mid = { x: (t.box.x0 + t.box.x1) / 2, y: (t.box.y0 + t.box.y1) / 2 }; let under = pic.bg;
      for (const it of pic.items) if (it.z < t.z && it.fill && mid.x > it.box.x0 && mid.x < it.box.x1 && mid.y > it.box.y0 && mid.y < it.box.y1 && it.subs.some((s) => J.inPoly(mid, s.pts))) under = J.blend(it.fill, under);
      const c = J.contrast(J.blend(t.colour, under), under); weak = Math.min(weak, c);
      if (c < L.contrast) { const k = [...t.colour, ...under].map(Math.round).join(); pale.set(k, { t, c, n: (pale.get(k)?.n ?? 0) + 1 }); }
    }
    // One fault per colour pair: nine equal charge signs are one choice of colour, not nine mistakes.
    for (const { t, c, n } of pale.values()) J.fault(out, "low-contrast", `"${short(t.text)}"${n > 1 ? ` and ${n - 1} more like it have` : " has"} contrast ${c.toFixed(2)}:1`, t.box, c);
    measures.push({ check: "smallest-text", value: least, unit: "px" }, { check: "least-text-contrast", value: weak, unit: ":1" });
  }

  /** Every place the model says a wire or connector ends must hold that end, and something for it to end on. */
  function contacts(pic, out, expect) {
    for (const c of expect.contacts ?? []) {
      // A line may end in its own arrowhead, whose point then does the touching.
      const heads = pic.arrows.filter((a) => a.head && J.dist(a.tip, c) < L.join + 1).map((a) => a.head);
      const enders = heads.length ? pic.strokes.filter((s) => pic.arrows.some((a) => a.head === heads[0] && s.parts.includes(a.item))) : pic.strokes.filter((it) => it.subs.some((s) => !s.closed && (J.dist(s.pts[0], c) < L.join || J.dist(s.pts[s.pts.length - 1], c) < L.join)));
      const box = { x0: c.x - 6, y0: c.y - 6, x1: c.x + 6, y1: c.y + 6 };
      if (!enders.length) { J.fault(out, "dangling-end", `${c.what}: no line end is drawn where the model joins it`, box, 0); continue; }
      // Another line that ends at the same spot is touching it, even where both seem to own the arrowhead between them.
      const rival = enders.slice(1).some((s) => s.subs.some((q) => !q.closed && (J.dist(q.pts[0], c) < L.join || J.dist(q.pts[q.pts.length - 1], c) < L.join)));
      const touched = rival || pic.items.some((it) => !enders[0].parts.includes(it) && !heads.includes(it) && !J.isBackdrop(pic, it) && !it.cell && J.boxesMeet(it.box, box, 0) && it.subs.some((s) => (it.fill && s.closed && J.inPoly(c, s.pts)) || (it.stroke && J.pointPolyline(c, s.pts, s.closed) < L.join + it.sw / 2)));
      if (!touched) J.fault(out, "dangling-end", `${c.what}: the line ends in empty space`, box, 0);
    }
  }

  J.tidiness = (pic, out, measures, expect) => { leaning(pic, out, expect); if (!expect.crossingAllowed) alignment(pic, out); /* parts strewn at random line up by chance */ canvas(pic, out, measures, expect); lettering(pic, out, measures); contacts(pic, out, expect); };
})();
