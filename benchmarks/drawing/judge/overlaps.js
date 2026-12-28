/* Overlap checks. Every threshold is stated and justified in LIMITS; the README repeats them. */
(() => {
  const J = (globalThis.KJ ??= {});
  J.LIMITS = {
    ink: 0.75,          // px one mark must enter another before it counts: less than this is antialiasing
    faint: 1.35,        // contrast with the page below which a line is a grid line that text may sit on (#eee is 1.16, #ddd 1.36)
    chord: 0.6,         // share of the text height a line may cross without touching a glyph (it runs through a gap between words)
    hidden: 4,          // px² of picture a backdrop may cover before it hides something visible
    symbolSpan: 0.35,   // a labelled box larger than this share of the canvas is a region, not a symbol
    symbolText: 0.03,   // text must fill this share of a closed shape for the shape to count as its box (one letter in a 50 px box does)
    canvas: 0.5,        // px past the canvas edge (half a pixel: antialiasing)
    lean: [0.5, 6, 5],  // a line is leaning if it misses the axis by 0.5..6 px and by less than 5 degrees
    align: [0.75, 4],   // equal-sized parts whose centres differ by this many px look like a mistake, not a choice
    spacing: [1.5, 0.15], // gaps in a row that differ by more than 1.5 px yet less than 15% of the gap
    centre: 0.1,        // content centre may sit this share of the canvas away from the canvas centre
    fill: 0.25,         // content box must cover this share of the canvas
    text: 9,            // px: 6.75 pt, about the smallest lettering journals accept
    script: 6.5,        // px: sub- and superscripts at 0.72 of the smallest text
    contrast: 4.5,      // WCAG 2 AA for small text
    join: 2,            // px within which two ends read as joined (about one stroke width)
    place: 1,           // px between where a thing should be and where it is
    arrow: [1.5, 0.02], // arrow length: 1.5 px (the head overshoots by 1) or 2%, whichever is larger
    angle: 1,           // degrees; also excused below 1 px of sideways miss at the tip
    curve: 1,           // px between a plotted curve and its function
  };
  const L = J.LIMITS;
  const opaque = (it) => it.fill && it.fill[3] >= 0.8; // leaves under a fifth of whatever is beneath
  const seen = (pic, c) => J.contrast(J.blend(c, pic.bg), pic.bg) >= L.faint;
  J.fault = (list, check, message, box, size = 0) => list.push({ check, message, box: [box.x0, box.y0, box.x1, box.y1].map((v) => Math.round(v * 10) / 10), size: Math.round(size * 100) / 100 });
  const short = (s) => (s.length > 28 ? s.slice(0, 27) + "…" : s);
  const name = (it) => (it.group ? `${it.tag} of ${it.group}` : it.tag);

  /** Whether point p, painted at depth z, is covered by something opaque painted later. */
  const covered = (pic, p, z, except) => pic.items.some((o) => o.z > z && o !== except && opaque(o) && p.x > o.box.x0 && p.x < o.box.x1 && p.y > o.box.y0 && p.y < o.box.y1 && o.subs.some((s) => s.closed && J.inPoly(p, s.pts)));
  J.covered = covered;

  /** Pixels of the text's own glyphs that lie within 1 px of the stroke. */
  function glyphHits(run, m, pieces, width) {
    const b = J.bbox(run.quad), x0 = Math.floor(b.x0) - 3, y0 = Math.floor(b.y0) - 3, w = Math.ceil(b.x1) + 3 - x0, h = Math.ceil(b.y1) + 3 - y0, S = 2;
    const layer = (draw) => { const c = new OffscreenCanvas(w * S, h * S), g = c.getContext("2d", { willReadFrequently: true }); g.scale(S, S); g.translate(-x0, -y0); draw(g); return g.getImageData(0, 0, w * S, h * S).data; };
    const glyphs = layer((g) => { g.transform(m.a, m.b, m.c, m.d, m.e, m.f); g.font = run.font; g.fillText(run.text, run.at.x, run.at.y); });
    const lines = layer((g) => { g.lineWidth = width + 1; for (const [p, q] of pieces) { g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); } });
    let n = 0; for (let i = 3; i < glyphs.length; i += 4) if (glyphs[i] > 100 && lines[i] > 100) n++;
    return n / (S * S);
  }

  function textOnInk(pic, out) {
    for (const t of pic.texts) for (const it of pic.items) {
      if (it.cell || !J.boxesMeet(it.box, t.box, 2)) continue;
      const strokeSeen = it.stroke && seen(pic, it.stroke);
      let done = false;
      if (strokeSeen) for (const s of it.subs) {
        if (done) break;
        const pts = s.closed ? [...s.pts, s.pts[0]] : s.pts;
        for (const r of t.runs) {
          if (done) break;
          const zone = J.grow(r.quad, it.sw / 2 - L.ink), box = J.bbox(zone);
          if (zone.length < 3 || box.x1 - box.x0 < 0.5 || box.y1 - box.y0 < 0.5) continue;
          const pieces = []; let run = 0;
          for (let i = 1; i < pts.length; i++) {
            if (!J.boxesMeet(J.bbox([pts[i - 1], pts[i]]), box, 0.01)) continue;
            const c = J.clipSeg(pts[i - 1], pts[i], zone); if (!c) continue;
            // Only the part that can still be seen: a backdrop between line and text clears it.
            const mid = J.walk(c, 1).filter((p) => !covered(pic, p, it.z));
            if (mid.length) { pieces.push(c); run += (J.dist(...c) * mid.length) / (J.walk(c, 1).length || 1); }
          }
          if (run < 1) continue;
          const b = r.quad, high = Math.min(J.dist(b[0], b[1]), J.dist(b[1], b[2])), hits = glyphHits(r, t.m, pieces, it.sw);
          if (hits < 0.5 && run < L.chord * high) continue;
          J.fault(out, s.closed ? "text-on-edge" : "text-on-line", `"${short(t.text)}" is crossed by a ${s.closed ? "shape edge" : "line"} (${name(it)}) for ${run.toFixed(1)} px`, J.bbox(r.quad), run); done = true;
        }
      }
      if (!done) for (const h of it.heads) for (const r of t.runs) {
        const d = done ? 0 : J.penetration(h.poly, r.quad);
        if (d > L.ink && !covered(pic, h.poly[1], it.z)) { J.fault(out, "text-on-line", `"${short(t.text)}" is crossed by an arrowhead`, J.bbox(r.quad), d); done = true; }
      }
    }
  }

  function textOnText(pic, out) {
    pic.texts.forEach((a, i) => pic.texts.slice(i + 1).forEach((b) => {
      if (!J.boxesMeet(a.box, b.box)) return;
      let d = 0; for (const r of a.runs) for (const q of b.runs) d = Math.max(d, J.penetration(r.quad, q.quad));
      if (d > L.ink) J.fault(out, "text-on-text", `"${short(a.text)}" overlaps "${short(b.text)}" by ${d.toFixed(1)} px`, J.unite(a.box, b.box), d);
    }));
    for (const t of pic.texts) {
      const b = t.box, probe = []; for (let i = 0; i < 7; i++) for (let k = 0; k < 3; k++) probe.push({ x: b.x0 + ((b.x1 - b.x0) * (i + 0.5)) / 7, y: b.y0 + ((b.y1 - b.y0) * (k + 0.5)) / 3 });
      const lost = probe.filter((p) => covered(pic, p, t.z)).length;
      if (lost >= 3) J.fault(out, "text-hidden", `"${short(t.text)}" is partly covered by a later shape`, b, lost);
    }
  }

  /** Is this rectangle a label's backdrop: no outline, flat fill, and a text painted later inside it? */
  J.isBackdrop = (pic, it) => it.tag === "rect" && !it.stroke && opaque(it) && !it.cell && it.box.y1 - it.box.y0 < 40 &&
    pic.texts.some((t) => t.z > it.z && t.z <= it.z + 3 && t.box.x0 >= it.box.x0 - 4 && t.box.x1 <= it.box.x1 + 4 && t.box.y0 >= it.box.y0 - 4 && t.box.y1 <= it.box.y1 + 4);

  async function backdrops(pic, out) {
    const backs = pic.items.filter((it) => J.isBackdrop(pic, it));
    const suspects = backs.filter((b) => pic.items.some((o) => o.z < b.z && !backs.includes(o) && J.boxesMeet(o.box, b.box) && ((o.stroke && seen(pic, o.stroke)) || o.heads.length || (o.fill && J.contrast(J.blend(o.fill, pic.bg), J.blend(b.fill, pic.bg)) > 1.08))) || pic.texts.some((t) => t.z < b.z && J.boxesMeet(t.box, b.box, -L.ink)));
    if (!suspects.length) return;
    const S = 2, whole = await J.raster(pic.root, [], S);
    for (const b of suspects) {
      const bare = await J.raster(pic.root, [b.el], S), w = whole.width; let n = 0; const hit = [];
      for (let y = Math.max(0, Math.floor(b.box.y0 * S) - 1); y < Math.min(whole.height, b.box.y1 * S + 1); y++) for (let x = Math.max(0, Math.floor(b.box.x0 * S) - 1); x < Math.min(w, b.box.x1 * S + 1); x++) {
        const k = (y * w + x) * 4; let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(whole.data[k + c] - bare.data[k + c]));
        // 40 of 255 levels: grid lines (#eee, 17 levels) may be hidden, drawn lines may not.
        if (d > 40) { n++; if (n % 7 === 1) hit.push({ x: x / S, y: y / S }); }
      }
      if (n / (S * S) >= L.hidden) J.fault(out, "backdrop-hides", `a label backdrop erases ${(n / (S * S)).toFixed(0)} px² of the drawing`, b.box, n / (S * S));
    }
  }

  /** Closed shapes that carry their own text, and circuit symbols: the things a line must not run through. */
  J.symbols = (pic) => {
    const out = [];
    for (const it of pic.items) {
      if (it.cell || it.group || !it.stroke || it.subs.length !== 1 || !it.subs[0].closed || J.isBackdrop(pic, it)) continue;
      const w = it.box.x1 - it.box.x0, h = it.box.y1 - it.box.y0;
      if (w < 12 || h < 12 || w > L.symbolSpan * pic.W || h > L.symbolSpan * pic.H) continue;
      const inside = pic.texts.filter((t) => t.box.x0 > it.box.x0 && t.box.x1 < it.box.x1 && t.box.y0 > it.box.y0 && t.box.y1 < it.box.y1 && J.inPoly({ x: (t.box.x0 + t.box.x1) / 2, y: (t.box.y0 + t.box.y1) / 2 }, it.subs[0].pts));
      const ink = inside.reduce((s, t) => s + (t.box.x1 - t.box.x0) * (t.box.y1 - t.box.y0), 0), poly = it.subs[0].pts;
      if (!inside.length || ink < L.symbolText * J.area(poly)) continue;
      out.push({ poly, hull: J.hull(poly), box: it.box, label: inside.map((t) => t.text).join(" "), items: [it], texts: inside, w, h, tag: it.tag });
    }
    const groups = new Map(); for (const it of pic.items) if (it.group) groups.set(it.group, [...(groups.get(it.group) ?? []), it]);
    for (const [g, its] of groups) { const pts = its.flatMap((i) => i.subs.flatMap((s) => s.pts)), hull = J.hull(pts), box = J.bbox(pts); if (hull.length > 2) out.push({ poly: hull, hull, box, label: g, items: its, texts: [], w: box.x1 - box.x0, h: box.y1 - box.y0, tag: "component" }); }
    return out;
  };

  function throughSymbols(pic, out) {
    const syms = J.symbols(pic);
    for (const s of syms) {
      const core = J.grow(s.hull, -2);
      for (const it of pic.strokes) {
        if (s.items.some((q) => it.parts.includes(q)) || !seen(pic, it.stroke) || !J.boxesMeet(it.box, s.box)) continue;
        for (const sub of it.subs) {
          if (sub.closed) continue;
          const inOrOn = (p) => J.inPoly(p, s.hull) || J.pointPolyline(p, s.hull, true) < 3;
          // Runs through: both ends of the line lie clear of the symbol, yet part of it is inside.
          const pts = sub.pts; if (inOrOn(pts[0]) || inOrOn(pts[pts.length - 1])) continue;
          // A corner exactly on the rim is a contact, not a crossing (a sampled curve has points there but no corner).
          if (pts.some((p, i) => i && i < pts.length - 1 && J.pointPolyline(p, s.hull, true) < 1 && Math.abs(Math.sin(Math.atan2(p.y - pts[i - 1].y, p.x - pts[i - 1].x) - Math.atan2(pts[i + 1].y - p.y, pts[i + 1].x - p.x))) > 0.35)) continue;
          let len = 0; for (let i = 1; i < pts.length; i++) { const c = J.clipSeg(pts[i - 1], pts[i], core); if (c) len += J.dist(...c); }
          if (len > 4) { J.fault(out, "line-through-symbol", `a line runs ${len.toFixed(0)} px through "${short(s.label)}"`, s.box, len); break; }
        }
      }
    }
    // A filled panel (a legend) painted over marks that were already there.
    for (const s of syms) { const p = s.items[0]; if (s.tag === "component" || !opaque(p)) continue; for (const o of pic.items) if (o.z < p.z && !o.cell && ((o.stroke && seen(pic, o.stroke)) || (o.fill && seen(pic, o.fill))) && o.box.x0 > s.box.x0 && o.box.x1 < s.box.x1 && o.box.y0 > s.box.y0 && o.box.y1 < s.box.y1) J.fault(out, "backdrop-hides", `a ${o.tag} is buried under the panel "${short(s.label)}"`, o.box, 1); }
    syms.forEach((a, i) => syms.slice(i + 1).forEach((b) => {
      const d = J.boxesMeet(a.box, b.box) ? J.penetration(a.hull, b.hull) : 0; if (d <= 1) return;
      const within = (p, q) => p.every((v) => J.inPoly(v, q) || J.pointPolyline(v, q, true) < 1);
      if (!within(a.hull, b.hull) && !within(b.hull, a.hull)) J.fault(out, "symbol-on-symbol", `"${short(a.label)}" and "${short(b.label)}" overlap by ${d.toFixed(1)} px`, J.unite(a.box, b.box), d);
    }));
  }

  function cutOff(pic, out) {
    const past = (b) => Math.max(-b.x0, -b.y0, b.x1 - pic.W, b.y1 - pic.H);
    for (const it of pic.items) { if (it.cell || J.isBackdrop(pic, it)) continue; const inked = (it.stroke && seen(pic, it.stroke)) || (it.fill && seen(pic, it.fill)) || it.heads.length; 
      const d = past(it.box); // a line that ends exactly on the edge only loses its round cap, which nobody sees
      if (inked && d > L.canvas) J.fault(out, "cut-off", `${name(it)} runs ${d.toFixed(1)} px past the canvas edge`, it.box, d); }
    for (const t of pic.texts) { const d = past(t.box); if (d > L.canvas) J.fault(out, "cut-off", `"${short(t.text)}" runs ${d.toFixed(1)} px past the canvas edge`, t.box, d); }
  }

  // crossingAllowed: the model itself lets every part cross every other (random tangles), so only text is protected.
  J.overlaps = async (pic, out, expect) => { textOnInk(pic, out); textOnText(pic, out); await backdrops(pic, out); if (!expect.crossingAllowed) throughSymbols(pic, out); cutOff(pic, out); };
})();
