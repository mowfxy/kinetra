/* Text quality: is what the picture says what was asked for, set as a reader expects, in the right place? */
(() => {
  const J = (globalThis.KJ ??= {}), L = J.LIMITS;
  Object.assign(L, {
    offCentre: [3, 5],  // px a lone label may sit off the middle of its box, across and up (glyph shapes alone account for about 2)
    pieces: 0.4,        // px² of ink two pieces of a formula may share: a spot about 0.6 px wide, where they visibly touch. Boxes do not count: a slanted V leans over its subscript without touching it
    stray: 45,          // px from a label to the point it names: about three line heights, beyond which it reads as something else's
  });
  // A command, a dollar sign, a brace, or an underscore or caret joining two characters: never meant to be read.
  const MARKUP = /\\[A-Za-z]|\$|[{}]|[^\s_^][_^][^\s_^]/;
  const SCRIPT = /[\u00B2\u00B3\u00B9\u2070-\u209F\u1D2C-\u1D6A\u2C7C]/;
  const short = (s) => (s.length > 40 ? s.slice(0, 39) + "…" : s);
  /** Letters and signs only: script characters to plain ones, no spaces, dots, brackets or accents. */
  const plain = (s) => s.normalize("NFKD").replace(/\p{M}|[\s·⋅∙×*()\u2061-\u2064]/gu, "").replace(/[−–]/g, "-").replace(/\u2044/g, "/").replace(/∑/g, "Σ").replace(/∆/g, "Δ").replace(/µ/g, "μ").replace(/ϴ|ϑ/g, "θ");
  const missing = new Map(), c = document.createElement("canvas"); c.width = c.height = 48; const g = c.getContext("2d", { willReadFrequently: true });
  const shot = (ch, font) => { g.clearRect(0, 0, 48, 48); g.font = font.replace(/[\d.]+px/, "28px"); g.fillText(ch, 8, 34); return g.getImageData(0, 0, 48, 48).data.join(); };
  /** A character no installed font has is drawn as the same empty box as an unassigned code point. */
  const noGlyph = (ch, font) => { const k = ch + font; if (!missing.has(k)) missing.set(k, /[\uE000-\uF8FF\uFFFD]/.test(ch) || (!/[\p{M}\s]/u.test(ch) && shot(ch, font) === shot("\u{E0FFF}", font)) || shot(ch, font) === shot("\u0378", font) && !/[\p{M}\s]/u.test(ch)); return missing.get(k); };

  /** Ink that two runs of one text have in common, in px². */
  const shared = (t, a, b) => {
    const p = J.bbox(a.quad), q = J.bbox(b.quad), x0 = Math.floor(Math.max(p.x0, q.x0)) - 2, y0 = Math.floor(Math.max(p.y0, q.y0)) - 2, w = Math.ceil(Math.min(p.x1, q.x1)) + 2 - x0, h = Math.ceil(Math.min(p.y1, q.y1)) + 2 - y0, S = 4; if (w <= 0 || h <= 0) return 0;
    const [A, B] = [a, b].map((r) => { const k = new OffscreenCanvas(w * S, h * S).getContext("2d", { willReadFrequently: true }); k.scale(S, S); k.translate(-x0, -y0); k.transform(t.m.a, t.m.b, t.m.c, t.m.d, t.m.e, t.m.f); k.font = r.font; k.fillText(r.text, r.at.x, r.at.y); return k.getImageData(0, 0, w * S, h * S).data; });
    let n = 0; for (let i = 3; i < A.length; i += 4) if (A[i] > 127 && B[i] > 127) n++; return n / (S * S);
  };
  /** Whether a box holds nothing but its text. */
  J.alone = (pic, s) => {
    const inner = { x0: s.box.x0 + 3, y0: s.box.y0 + 3, x1: s.box.x1 - 3, y1: s.box.y1 - 3 }, within = (p) => p.x > inner.x0 && p.x < inner.x1 && p.y > inner.y0 && p.y < inner.y1 && J.inPoly(p, s.poly);
    const around = (b) => b.x0 <= s.box.x0 && b.x1 >= s.box.x1 && b.y0 <= s.box.y0 && b.y1 >= s.box.y1;
    return !pic.items.some((i) => !s.items.includes(i) && !J.isBackdrop(pic, i) && !i.cell && J.boxesMeet(i.box, inner) && !around(i.box) && (i.subs.some((q) => J.walk(q.pts, 2).some(within)) || i.heads.some((h) => h.poly.some(within))));
  };

  J.lettering = (pic, out, measures, expect) => {
    for (const t of pic.texts) {
      if (MARKUP.test(t.text)) J.fault(out, "markup-visible", `"${short(t.text)}" shows its markup`, t.box, 1);
      const lost = t.runs.flatMap((r) => [...r.text].filter((ch) => noGlyph(ch, r.font))); if (lost.length) J.fault(out, "glyph-missing", `no glyph for ${lost.map((ch) => "U+" + ch.codePointAt(0).toString(16).toUpperCase()).join(", ")} in "${short(t.text)}"`, t.box, lost.length);
    }
    // The pieces of one formula (letters, scripts, accents, numerator and denominator) must not run into each other.
    for (const t of pic.texts) {
      let d = 0; t.runs.forEach((a, i) => t.runs.slice(i + 1).forEach((b) => { if (!/^\p{M}+$/u.test(a.text) && !/^\p{M}+$/u.test(b.text) && J.penetration(a.quad, b.quad) > 0.2) d = Math.max(d, shared(t, a, b)); }));
      if (d > L.pieces) J.fault(out, "formula-collides", `parts of "${short(t.text)}" touch or overlap over ${d.toFixed(1)} px²`, t.box, d);
    }
    // A box or circle holding one piece of text is a label for the whole box, so it belongs in the middle.
    for (const s of J.symbols(pic)) {
      if (s.tag === "component" || expect.crossingAllowed) continue; // on a strewn page a label may have to step aside
      // Formulas may be set as several texts; they count as one label where the case says a label belongs here.
      const asked = (expect.labels ?? []).some((e) => e.near && J.inPoly(e.near, s.poly)); if (s.texts.length !== 1 && !asked) continue;
      const t = { ...s.texts[0], box: s.texts.map((q) => q.box).reduce(J.unite) }; if (t.rotated) continue;
      // Something else drawn inside means the text may be naming that, or making room for it.
      if (!asked && !J.alone(pic, s)) continue;
      const dx = Math.abs((t.box.x0 + t.box.x1 - s.box.x0 - s.box.x1) / 2), dy = Math.abs((t.box.y0 + t.box.y1 - s.box.y0 - s.box.y1) / 2); measures.push({ check: "label-off-centre", value: dx, unit: "px" });
      if (dx > L.offCentre[0] || dy > L.offCentre[1]) J.fault(out, "label-off-centre", `"${short(t.text)}" sits ${dx.toFixed(1)} px across and ${dy.toFixed(1)} px up or down from the middle of its box`, t.box, Math.max(dx, dy));
    }
    const all = pic.texts.map((t) => plain(t.text)).join("");
    for (const e of expect.labels ?? []) {
      const mine = pic.texts.find((t) => e.reads.some((r) => plain(t.text).includes(plain(r)))), whole = { x0: 0, y0: 0, x1: pic.W, y1: pic.H };
      const bag = (s) => { const m = {}; for (const ch of s) m[ch] = (m[ch] ?? 0) + 1; return m; }, has = bag(all), ok = mine || e.reads.some((r) => all.includes(plain(r))) || (e.parts && Object.entries(bag(plain(e.parts))).every(([ch, n]) => (has[ch] ?? 0) >= n) && !pic.texts.some((t) => MARKUP.test(t.text)));
      if (!ok) { J.fault(out, "text-wrong", `"${short(e.source)}" does not read as "${e.reads[0]}"`, whole, 1); place(e, pic.texts.find((t) => t.text.includes(e.source))); continue; }
      const set = mine ? [mine] : pic.texts, scripted = (t) => SCRIPT.test(t.text) || t.runs.some((r) => r.size < 0.9 * Math.max(...t.runs.map((q) => q.size))) || new Set(t.runs.map((r) => Math.round(r.at.y))).size > 1;
      if (e.scripts && !set.some(scripted) && !(e.parts && pic.texts.length > 1 && new Set(pic.texts.map((t) => Math.round(t.size))).size > 1)) J.fault(out, "text-wrong", `"${short(e.source)}" is set without its raised or lowered characters`, mine?.box ?? whole, 1);
      place(e, mine);
    }
    function place(e, mine) {
      if (e.near && mine) { const b = mine.box, d = Math.hypot(Math.max(b.x0 - e.near.x, 0, e.near.x - b.x1), Math.max(b.y0 - e.near.y, 0, e.near.y - b.y1)); measures.push({ check: "label-stray", value: d, unit: "px" }); if (d > L.stray) J.fault(out, "label-stray", `"${short(mine.text)}" is ${d.toFixed(0)} px from what it names`, b, d); }
    }
  };

  /** Shapes the model needs seen whole, such as a hinge pin, must not be painted over. */
  J.visible = (pic, out, expect) => {
    for (const e of expect.visible ?? []) {
      const it = pic.items.find((i) => i.subs[0].closed && Math.hypot((i.box.x0 + i.box.x1) / 2 - e.x, (i.box.y0 + i.box.y1) / 2 - e.y) < 1.5 && Math.abs(i.box.x1 - i.box.x0 - 2 * e.r) < 2); if (!it) { J.fault(out, "part-covered", `${e.what} cannot be found`, { x0: e.x - e.r, y0: e.y - e.r, x1: e.x + e.r, y1: e.y + e.r }, 1); continue; }
      const rim = it.subs[0].pts, lost = rim.filter((p) => J.covered(pic, p, it.z, it)).length / rim.length; if (lost > 0.1) J.fault(out, "part-covered", `${e.what} is ${(lost * 100).toFixed(0)}% painted over`, it.box, lost);
    }
  };
})();
