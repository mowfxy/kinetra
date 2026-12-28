/* judge(svg, expect): faults and measurements for one finished picture. */
(() => {
  const J = (globalThis.KJ ??= {});
  // Expected places are canvas pixels. A figure may be trimmed to a window onto its canvas (viewBox "x y w h"), and
  // what is drawn is measured from that window's corner, so the expectations move there too.
  const POINTS = ["places", "segments", "arrows", "arrowSets", "contacts", "fans", "curves", "labels"];
  const shifted = (v, x, y) => {
    if (Array.isArray(v)) return v.map((q) => shifted(q, x, y));
    if (!v || typeof v !== "object") return v;
    const o = Object.fromEntries(Object.entries(v).map(([k, q]) => [k, shifted(q, x, y)]));
    if (typeof o.x === "number" && typeof o.y === "number") { o.x -= x; o.y -= y; }
    return o;
  };
  J.judge = async (svg, asked = {}) => {
    const t0 = performance.now(), root = J.mount(svg), vb = root.viewBox.baseVal;
    const expect = vb && (vb.x || vb.y) ? { ...asked, ...Object.fromEntries(POINTS.filter((k) => asked[k]).map((k) => [k, shifted(asked[k], vb.x, vb.y)])) } : asked, pic = J.extract(root), out = [], measures = [], notes = [];
    for (const b of pic.broken) J.fault(out, "broken-svg", `non-finite or unresolved: ${b}`, { x0: 0, y0: 0, x1: 20, y1: 20 });
    await J.overlaps(pic, out, expect); J.visible(pic, out, expect); J.tidiness(pic, out, measures, expect); J.lettering(pic, out, measures, expect); J.accuracy(pic, out, measures, notes, expect);
    // What could be checked at all in this picture: clean shares are taken over these, not over every drawing.
    const has = { text: pic.texts.length > 0, lines: pic.items.some((i) => i.stroke && !i.cell), backdrop: pic.items.some((i) => J.isBackdrop(pic, i)), symbols: J.symbols(pic).length, boxed: J.symbols(pic).filter((s) => s.tag !== "component" && s.texts.length === 1).length };
    return { width: pic.W, height: pic.H, faults: out, measures: measures.map((m) => ({ ...m, value: m.value === null ? null : Math.round(m.value * 1000) / 1000 })), has, notes, ms: Math.round(performance.now() - t0) };
  };
})();
