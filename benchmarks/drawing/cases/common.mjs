// Shared helpers for the case generators: seeded numbers and the benchmark's own coordinate map.
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  next.in = (lo, hi, digits = 3) => Number((lo + (hi - lo) * next()).toFixed(digits));
  next.int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  next.of = (list) => list[Math.floor(next() * list.length)];
  next.shuffle = (list) => { const o = [...list]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
  return next;
}
export const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
export const RAD = Math.PI / 180;
/** World to pixels, from the documented contract: equal scale on both axes, centred in the canvas less its padding. */
export function fit({ width, height, world: w, padding: p = { left: 0, right: 0, top: 0, bottom: 0 } }) {
  const iw = width - p.left - p.right, ih = height - p.top - p.bottom, k = Math.min(iw / (w.xMax - w.xMin), ih / (w.yMax - w.yMin));
  const cx = p.left + iw / 2, cy = p.top + ih / 2, mx = (w.xMin + w.xMax) / 2, my = (w.yMin + w.yMax) / 2;
  const f = (q) => ({ x: cx + (q.x - mx) * k, y: cy - (q.y - my) * k }); f.k = k; return f;
}
/** Clips the ray from a through b, extended without end, to the world box; null when it misses. */
export function rayInBox(a, b, w, extend = true) {
  const dx = b.x - a.x, dy = b.y - a.y; let lo = 0, hi = extend ? 1e9 : 1;
  for (const [p, d, min, max] of [[a.x, dx, w.xMin, w.xMax], [a.y, dy, w.yMin, w.yMax]]) { if (Math.abs(d) < 1e-12) { if (p < min || p > max) return null; } else { const s = (min - p) / d, t = (max - p) / d; lo = Math.max(lo, Math.min(s, t)); hi = Math.min(hi, Math.max(s, t)); } }
  return hi - lo < 1e-9 ? null : [{ x: a.x + lo * dx, y: a.y + lo * dy }, { x: a.x + hi * dx, y: a.y + hi * dy }];
}
