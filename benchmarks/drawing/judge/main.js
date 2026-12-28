/* judge(svg, expect): faults and measurements for one finished picture. */
(() => {
  const J = (globalThis.KJ ??= {});
  /* Expected places are in the drawing's own coordinates; marks are measured on the page. A figure trimmed to its content has a
   * viewBox that starts elsewhere, so expectations go through the same window. Only the window the file itself declares is used:
   * a part drawn in the wrong place stays wrong. ("free" wire ends are moved where they are used.) */
  const onPage = (v, o) => Array.isArray(v) ? v.map((q) => onPage(q, o)) : v && typeof v === "object" ? { ...Object.fromEntries(Object.entries(v).map(([k, q]) => [k, k === "free" ? q : onPage(q, o)])), ...(Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: (v.x - o.x) * o.k, y: (v.y - o.y) * o.k, ...Object.fromEntries(["w", "h", "r"].filter((k) => Number.isFinite(v[k])).map((k) => [k, v[k] * o.k])) } : {}) } : v;
  J.onPage = (pic, expect) => { const o = { x: pic.vb.x, y: pic.vb.y, k: pic.W / pic.vb.w }; return o.x || o.y || Math.abs(o.k - 1) > 1e-6 ? onPage(expect, o) : expect; };
  J.judge = async (svg, asked = {}) => {
    const t0 = performance.now(), root = J.mount(svg), pic = J.extract(root), out = [], measures = [], notes = [], expect = J.onPage(pic, asked);
    for (const b of pic.broken) J.fault(out, "broken-svg", `non-finite or unresolved: ${b}`, { x0: 0, y0: 0, x1: 20, y1: 20 });
    await J.overlaps(pic, out, expect); J.visible(pic, out, expect); J.tidiness(pic, out, measures, expect); J.lettering(pic, out, measures, expect); J.accuracy(pic, out, measures, notes, expect);
    // What could be checked at all in this picture: clean shares are taken over these, not over every drawing.
    const has = { text: pic.texts.length > 0, lines: pic.items.some((i) => i.stroke && !i.cell), backdrop: pic.items.some((i) => J.isBackdrop(pic, i)), symbols: J.symbols(pic).length, boxed: J.symbols(pic).filter((s) => s.tag !== "component" && s.texts.length === 1).length };
    return { width: pic.W, height: pic.H, corner: [pic.vb.x, pic.vb.y], faults: out, measures: measures.map((m) => ({ ...m, value: m.value === null ? null : Math.round(m.value * 1000) / 1000 })), has, notes, ms: Math.round(performance.now() - t0) };
  };
})();
