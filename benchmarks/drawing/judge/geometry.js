/* Plane geometry for the picture judge. Runs in the page; every length is a CSS pixel of the finished picture. */
(() => {
  const J = (globalThis.KJ ??= {});
  const hyp = Math.hypot;
  J.dist = (a, b) => hyp(a.x - b.x, a.y - b.y);
  J.closestOnSeg = (p, a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    return { x: a.x + t * dx, y: a.y + t * dy, t };
  };
  J.pointSeg = (p, a, b) => J.dist(p, J.closestOnSeg(p, a, b));
  J.pointPolyline = (p, pts, closed = false) => {
    let d = pts.length === 1 ? J.dist(p, pts[0]) : Infinity;
    for (let i = 1; i < pts.length; i++) d = Math.min(d, J.pointSeg(p, pts[i - 1], pts[i]));
    if (closed && pts.length > 2) d = Math.min(d, J.pointSeg(p, pts[pts.length - 1], pts[0]));
    return d;
  };
  J.inPoly = (p, pts) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i], b = pts[j];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  };
  J.bbox = (pts) => {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const p of pts) { if (p.x < b.x0) b.x0 = p.x; if (p.x > b.x1) b.x1 = p.x; if (p.y < b.y0) b.y0 = p.y; if (p.y > b.y1) b.y1 = p.y; }
    return b;
  };
  J.unite = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
  J.boxesMeet = (a, b, gap = 0) => a.x0 - gap < b.x1 && b.x0 - gap < a.x1 && a.y0 - gap < b.y1 && b.y0 - gap < a.y1;
  J.boxPts = (b) => [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }];
  J.hull = (pts) => {
    const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
    if (p.length < 3) return p;
    const cr = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const half = (list) => { const h = []; for (const q of list) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
    return [...half(p), ...half(p.reverse())];
  };
  J.area = (pts) => { let s = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += pts[j].x * pts[i].y - pts[i].x * pts[j].y; return Math.abs(s) / 2; };
  /** How deep two convex polygons overlap (separating axes); 0 or less when apart. */
  J.penetration = (A, B) => {
    let best = Infinity;
    for (const poly of [A, B]) for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], l = hyp(b.x - a.x, b.y - a.y);
      if (l < 1e-9) continue;
      const n = { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const p of A) { const d = p.x * n.x + p.y * n.y; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
      for (const p of B) { const d = p.x * n.x + p.y * n.y; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
      best = Math.min(best, Math.min(a1, b1) - Math.max(a0, b0));
      if (best <= 0) return best;
    }
    return best;
  };
  /** The part of segment ab inside a convex polygon, or null. */
  J.clipSeg = (a, b, poly) => {
    let lo = 0, hi = 1, sign = 0;
    for (let i = 0; i < poly.length && !sign; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], r = poly[(i + 2) % poly.length]; sign = Math.sign((q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x)); }
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], ex = (q.x - p.x) * sign, ey = (q.y - p.y) * sign;
      const f = (u) => ex * (u.y - p.y) - ey * (u.x - p.x);
      const fa = f(a), fb = f(b);
      if (fa < 0 && fb < 0) return null;
      if (fa < 0) lo = Math.max(lo, fa / (fa - fb)); else if (fb < 0) hi = Math.min(hi, fa / (fa - fb));
    }
    if (lo >= hi) return null;
    const at = (t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    return [at(lo), at(hi)];
  };
  J.grow = (poly, d) => { // offset a convex polygon outward (d < 0: inward) by moving each edge
    const c = { x: poly.reduce((s, p) => s + p.x, 0) / poly.length, y: poly.reduce((s, p) => s + p.y, 0) / poly.length };
    const n = poly.length, edges = poly.map((p, i) => { const q = poly[(i + 1) % n], l = hyp(q.x - p.x, q.y - p.y) || 1; let nx = (q.y - p.y) / l, ny = -(q.x - p.x) / l; if ((p.x - c.x) * nx + (p.y - c.y) * ny < 0) { nx = -nx; ny = -ny; } return { p: { x: p.x + nx * d, y: p.y + ny * d }, v: { x: q.x - p.x, y: q.y - p.y } }; });
    return edges.map((e, i) => { const f = edges[(i + n - 1) % n], den = f.v.x * e.v.y - f.v.y * e.v.x; if (Math.abs(den) < 1e-9) return e.p; const t = ((e.p.x - f.p.x) * e.v.y - (e.p.y - f.p.y) * e.v.x) / den; return { x: f.p.x + f.v.x * t, y: f.p.y + f.v.y * t }; });
  };
  J.walk = (pts, step = 1) => { // points every `step` px along a polyline
    const out = [];
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(J.dist(a, b) / step)); for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }); }
    return out;
  };
  J.polyLength = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += J.dist(pts[i - 1], pts[i]); return s; };
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  /** WCAG 2 contrast ratio between two rgb colours, 1..21. */
  J.contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  J.blend = (c, under) => [0, 1, 2].map((i) => c[i] * c[3] + under[i] * (1 - c[3]));
})();
