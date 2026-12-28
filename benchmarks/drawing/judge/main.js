/* judge(svg, expect): faults and measurements for one finished picture. */
(() => {
  const J = (globalThis.KJ ??= {});
  /* Expectations are in the drawing's own coordinates, marks are measured on the page. A figure trimmed to its ink has a viewBox
   * that does not start at 0,0, so every expected point is moved by that corner. ("free" ends are moved where they are used.) */
  const onPage = (v, o) => Array.isArray(v) ? v.map((q) => onPage(q, o)) : v && Object.getPrototypeOf(v) === Object.prototype ? { ...Object.fromEntries(Object.entries(v).map(([k, q]) => [k, k === "free" ? q : onPage(q, o)])), ...(Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: v.x - o.x, y: v.y - o.y } : {}) } : v;
  J.judge = async (svg, expect = {}) => {
    const t0 = performance.now(), root = J.mount(svg), pic = J.extract(root), out = [], measures = [], notes = [];
    if (pic.vb.x || pic.vb.y) expect = onPage(expect, pic.vb);
    for (const b of pic.broken) J.fault(out, "broken-svg", `non-finite or unresolved: ${b}`, { x0: 0, y0: 0, x1: 20, y1: 20 });
    await J.overlaps(pic, out, expect); J.visible(pic, out, expect); J.tidiness(pic, out, measures, expect); J.lettering(pic, out, measures, expect); J.accuracy(pic, out, measures, notes, expect);
    // What could be checked at all in this picture: clean shares are taken over these, not over every drawing.
    const has = { text: pic.texts.length > 0, lines: pic.items.some((i) => i.stroke && !i.cell), backdrop: pic.items.some((i) => J.isBackdrop(pic, i)), symbols: J.symbols(pic).length, boxed: J.symbols(pic).filter((s) => s.tag !== "component" && s.texts.length === 1).length };
    return { width: pic.W, height: pic.H, faults: out, measures: measures.map((m) => ({ ...m, value: m.value === null ? null : Math.round(m.value * 1000) / 1000 })), has, notes, ms: Math.round(performance.now() - t0) };
  };
})();
