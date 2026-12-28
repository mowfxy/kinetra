/* Reads a finished SVG back out of the browser: what is painted, where, in which order.
 * Everything comes from the rendered document (computed styles, transform matrices, path sampling and
 * glyph ink boxes); nothing comes from the engine. */
(() => {
  const J = (globalThis.KJ ??= {});
  const NS = "http://www.w3.org/2000/svg";
  const ctx2d = document.createElement("canvas").getContext("2d", { willReadFrequently: true });

  const colour = (v, root) => {
    if (!v || v === "none") return null;
    const u = /url\(["']?#([^"')]+)/.exec(v);
    if (u) { // a gradient: judged by its average stop
      const stops = [...(root.querySelector(`[id="${CSS.escape(u[1])}"]`)?.querySelectorAll("stop") ?? [])].map((s) => colour(getComputedStyle(s).stopColor, root)).filter(Boolean);
      return stops.length ? [...[0, 1, 2].map((i) => stops.reduce((s, c) => s + c[i], 0) / stops.length), 1] : null;
    }
    const m = /rgba?\(([^)]+)\)/.exec(v);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p[3] ?? 1];
  };

  /** Path data to subpaths in user units. Straight commands stay exact; curves are sampled. */
  function subpaths(d) {
    const tok = d.match(/[MLHVCSQTAZmlhvcsqtaz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
    const out = []; let cur = null, i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0, px = 0, py = 0, prev = "";
    const n = () => Number(tok[i++]);
    const to = (nx, ny) => { x = nx; y = ny; cur.pts.push({ x, y }); };
    const start = () => { if (!cur) { cur = { pts: [{ x, y }], closed: false, curved: false }; out.push(cur); } };
    const curve = (f, steps) => { start(); cur.curved = true; for (let k = 1; k <= steps; k++) cur.pts.push(f(k / steps)); };
    while (i < tok.length) {
      if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++];
      const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
      if (C === "Z") { if (cur) { cur.closed = true; } x = sx; y = sy; cur = null; prev = C; continue; }
      if (C === "M") { x = ox + n(); y = oy + n(); sx = x; sy = y; cur = null; start(); cmd = rel ? "l" : "L"; prev = C; continue; }
      start();
      if (C === "L") to(ox + n(), oy + n());
      else if (C === "H") to(ox + n(), y);
      else if (C === "V") to(x, oy + n());
      else if (C === "Q" || C === "T") {
        const ax = x, ay = y;
        if (C === "Q") { px = ox + n(); py = oy + n(); } else if ("QT".includes(prev)) { px = 2 * x - px; py = 2 * y - py; } else { px = x; py = y; }
        const ex = ox + n(), ey = oy + n(), qx = px, qy = py;
        curve((t) => ({ x: (1 - t) ** 2 * ax + 2 * t * (1 - t) * qx + t * t * ex, y: (1 - t) ** 2 * ay + 2 * t * (1 - t) * qy + t * t * ey }), 16); x = ex; y = ey;
      } else if (C === "C" || C === "S") {
        const ax = x, ay = y; let c1x, c1y;
        if (C === "C") { c1x = ox + n(); c1y = oy + n(); } else if ("CS".includes(prev)) { c1x = 2 * x - px; c1y = 2 * y - py; } else { c1x = x; c1y = y; }
        px = ox + n(); py = oy + n(); const ex = ox + n(), ey = oy + n(), qx = px, qy = py;
        curve((t) => ({ x: (1 - t) ** 3 * ax + 3 * t * (1 - t) ** 2 * c1x + 3 * t * t * (1 - t) * qx + t ** 3 * ex, y: (1 - t) ** 3 * ay + 3 * t * (1 - t) ** 2 * c1y + 3 * t * t * (1 - t) * qy + t ** 3 * ey }), 20); x = ex; y = ey;
      } else if (C === "A") {
        const a = [n(), n(), n(), n(), n()], ex = ox + n(), ey = oy + n(), p = document.createElementNS(NS, "path");
        p.setAttribute("d", `M ${x} ${y} A ${a.join(" ")} ${ex} ${ey}`);
        const L = p.getTotalLength();
        curve((t) => { const q = p.getPointAtLength(L * t); return { x: q.x, y: q.y }; }, 24); x = ex; y = ey;
      } else i++;
      prev = C;
    }
    return out.filter((s) => s.pts.length > 1);
  }
  const ring = (cx, cy, rx, ry) => ({ closed: true, curved: true, pts: Array.from({ length: 72 }, (_, k) => ({ x: cx + rx * Math.cos((k * Math.PI) / 36), y: cy + ry * Math.sin((k * Math.PI) / 36) })) });
  function shape(el) {
    const a = (k) => Number(el.getAttribute(k) || 0);
    switch (el.tagName) {
      case "line": return [{ pts: [{ x: a("x1"), y: a("y1") }, { x: a("x2"), y: a("y2") }], closed: false, curved: false }];
      case "polyline": case "polygon": return [{ pts: [...el.points].map((p) => ({ x: p.x, y: p.y })), closed: el.tagName === "polygon", curved: false }];
      case "circle": return [ring(a("cx"), a("cy"), a("r"), a("r"))];
      case "ellipse": return [ring(a("cx"), a("cy"), a("rx"), a("ry"))];
      case "rect": {
        const x = a("x"), y = a("y"), w = a("width"), h = a("height"); let r = Math.min(Math.max(a("rx"), a("ry")), w / 2, h / 2);
        if (!(r > 0)) return [{ closed: true, curved: false, pts: J.boxPts({ x0: x, y0: y, x1: x + w, y1: y + h }) }];
        const c = (cx, cy, s) => Array.from({ length: 9 }, (_, k) => ({ x: cx + r * Math.cos(((s + k * 11.25) * Math.PI) / 180), y: cy + r * Math.sin(((s + k * 11.25) * Math.PI) / 180) }));
        return [{ closed: true, curved: true, round: true, pts: [...c(x + w - r, y + h - r, 0), ...c(x + r, y + h - r, 90), ...c(x + r, y + r, 180), ...c(x + w - r, y + r, 270)] }];
      }
      case "path": return subpaths(el.getAttribute("d") ?? "");
    }
    return [];
  }
  const apply = (m, p) => ({ x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f });

  /** The ink of a <text>, one box per run of equal style: real glyph extents, not the font's line box. */
  function inkOf(el, m) {
    const runs = [];
    let base = 0; // index of the next addressable character
    const total = el.getNumberOfChars();
    const nodes = []; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); while (w.nextNode()) nodes.push(w.currentNode);
    // Collapse white space the way the renderer does, so indices match addressable characters.
    let text = "", open = false; const owned = [];
    for (const nd of nodes) for (const ch of nd.data) { const ws = /\s/.test(ch); if (ws && (!open)) continue; if (ws) { if (text.endsWith(" ")) continue; text += " "; owned.push(nd); } else { text += ch; owned.push(...Array.from({ length: ch.length }, () => nd)); open = true; } }
    if (text.endsWith(" ")) { text = text.slice(0, -1); owned.length = text.length; }
    const usable = total >= text.length && text.length > 0;
    for (base = 0; usable && base < text.length;) {
      let end = base + 1; while (end < text.length && owned[end] === owned[base]) end++;
      const s = text.slice(base, end), st = getComputedStyle(owned[base].parentElement), size = parseFloat(st.fontSize);
      if (s.trim()) {
        const lead = s.length - s.trimStart().length, at = el.getStartPositionOfChar(base + lead);
        ctx2d.font = `${st.fontStyle} ${st.fontWeight} ${size}px ${st.fontFamily}`;
        ctx2d.textAlign = "left";
        const t = s.trim(), k = ctx2d.measureText(t);
        // The canvas spaces long lines up to 2 px wider than SVG lays them out; the document's own positions decide.
        const laid = el.getEndPositionOfChar(base + lead + t.length - 1).x - at.x, fit = k.width > 0 && laid > 0 && Math.abs(laid / k.width - 1) < 0.1 ? laid / k.width : 1;
        const local = { x0: at.x - k.actualBoundingBoxLeft, x1: at.x + k.actualBoundingBoxRight * fit, y0: at.y - k.actualBoundingBoxAscent, y1: at.y + k.actualBoundingBoxDescent };
        runs.push({ text: t, size, font: ctx2d.font, at: { x: at.x, y: at.y }, quad: J.boxPts(local).map((p) => apply(m, p)) });
      }
      base = end;
    }
    return { text, runs };
  }

  J.mount = (svg) => {
    document.body.innerHTML = "";
    document.body.style.margin = "0";
    const doc = new DOMParser().parseFromString(svg.replace(/^\uFEFF/, ""), "image/svg+xml");
    if (doc.querySelector("parsererror")) throw new Error("not well-formed SVG");
    const root = document.importNode(doc.documentElement, true);
    root.style.display = "block";
    document.body.append(root);
    return root;
  };

  /** One dash and a gap as long as the line: a solid line that stops early (tucked under its arrowhead). It is measured where it stops.
   *  The dash must be shorter than the line: a dashed curve is drawn as many pieces, some shorter than one ordinary dash. */
  const soloDash = (el, st) => { const n = (st.strokeDasharray ?? "").match(/[\d.]+/g)?.map(Number) ?? [], L = el.getTotalLength?.() ?? 0; return n.length === 2 && n[0] < L && n[1] >= L && parseFloat(st.strokeDashoffset || 0) === 0 ? { ink: Math.min(n[0], L), L } : null; };
  const cutAt = (pts, len) => { const out = [pts[0]]; for (let i = 1; i < pts.length; i++) { const d = J.dist(pts[i - 1], pts[i]); if (len <= d) { out.push({ x: pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * len) / d, y: pts[i - 1].y + ((pts[i].y - pts[i - 1].y) * len) / d }); return out; } len -= d; out.push(pts[i]); } return out; };

  J.extract = (root) => {
    const vb = root.viewBox.baseVal, W = root.width.baseVal.value, H = root.height.baseVal.value;
    const items = [], texts = [], broken = [];
    let bg = [255, 255, 255];
    const visit = (el, group, alpha) => {
      if (["defs", "marker", "linearGradient", "radialGradient", "style", "title", "desc", "clipPath", "symbol"].includes(el.tagName)) return;
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden") return;
      const op = alpha * Number(st.opacity);
      if (el.tagName === "g" || el === root) { const g = el.getAttribute?.("data-component") ?? group; for (const c of el.children) visit(c, g, op); return; }
      const m = el.getCTM?.(); if (!m) return;
      const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
      if (/NaN|Infinity/.test([...el.attributes].map((a) => a.value).join(" "))) broken.push(el.tagName);
      const z = items.length + texts.length;
      if (el.tagName === "text") {
        const ink = inkOf(el, m), fill = colour(st.fill, root) ?? [0, 0, 0, 1];
        if (!ink.runs.length) return;
        const pts = ink.runs.flatMap((r) => r.quad);
        const main = Math.max(...ink.runs.map((r) => r.size));
        texts.push({ z, el, text: ink.text, runs: ink.runs, m, box: J.bbox(pts), size: main * scale, small: Math.min(...ink.runs.map((r) => r.size)) * scale, colour: [fill[0], fill[1], fill[2], fill[3] * op], rotated: Math.abs(m.b) > 1e-6, weight: st.fontWeight });
        return;
      }
      const raw = shape(el); if (!raw.length) return;
      const subs = raw.map((s) => ({ ...s, pts: s.pts.map((p) => apply(m, p)) }));
      const sw0 = parseFloat(st.strokeWidth), sc = colour(st.stroke, root), fc = colour(st.fill, root);
      const stroke = sc && sw0 > 0 ? [sc[0], sc[1], sc[2], sc[3] * Number(st.strokeOpacity) * op] : null;
      const fill = fc && el.tagName !== "line" ? [fc[0], fc[1], fc[2], fc[3] * Number(st.fillOpacity) * op] : null;
      const sw = stroke ? sw0 * (st.vectorEffect === "non-scaling-stroke" ? 1 : scale) : 0;
      const box = J.bbox(subs.flatMap((s) => s.pts));
      // The page background: a full-canvas rectangle painted before anything else.
      if (!items.length && !texts.length && el.tagName === "rect" && fill && box.x0 <= 0.5 && box.y0 <= 0.5 && box.x1 >= W - 0.5 && box.y1 >= H - 0.5) { bg = J.blend(fill, bg); return; }
      const it = { z, el, tag: el.tagName, subs, box, stroke, fill, sw, group, heads: [], dashed: !!st.strokeDasharray && st.strokeDasharray !== "none" && st.strokeDasharray !== "" && !soloDash(el, st), data: { ...el.dataset } };
      for (const [prop, where] of [["markerStart", 0], ["markerEnd", 1]]) {
        const id = /#([^"')]+)/.exec(st[prop] ?? "")?.[1]; if (!id) continue;
        const mk = root.querySelector(`marker[id="${CSS.escape(id)}"]`), line = subs[where ? subs.length - 1 : 0];
        if (!mk) { broken.push(`marker ${id}`); continue; }
        const child = mk.querySelector("path,polygon"); if (!child) continue;
        const pts = line.pts, tip = where ? pts[pts.length - 1] : pts[0], back = where ? pts[pts.length - 2] : pts[1];
        const reversed = !where && mk.getAttribute("orient") === "auto-start-reverse";
        const ang = where ? Math.atan2(tip.y - back.y, tip.x - back.x) : Math.atan2(back.y - tip.y, back.x - tip.x) + (reversed ? Math.PI : 0);
        const u = (mk.getAttribute("markerUnits") === "userSpaceOnUse" ? 1 : sw0) * scale, rx = Number(mk.getAttribute("refX") || 0), ry = Number(mk.getAttribute("refY") || 0);
        const head = shape(child)[0].pts.map((p) => { const x = (p.x - rx) * u, y = (p.y - ry) * u; return { x: tip.x + x * Math.cos(ang) - y * Math.sin(ang), y: tip.y + x * Math.sin(ang) + y * Math.cos(ang) }; });
        it.heads.push({ poly: head, colour: colour(getComputedStyle(child).fill, root) ?? [0, 0, 0, 1], where });
        if (it.box) it.box = J.unite(it.box, J.bbox(head));
      }
      const solo = stroke && !fill && subs.length === 1 && !subs[0].closed ? soloDash(el, st) : null;
      if (solo && solo.ink < solo.L - 0.01) { const whole = subs[0].pts; subs[0].pts = cutAt(whole, solo.ink * (J.polyLength(whole) / solo.L)); it.whole = whole; }
      if (stroke || fill || it.heads.length) items.push(it);
    };
    visit(root, null, 1);
    // A raster of equal cells (a scalar field) is one picture, not hundreds of shapes with edges.
    const sizes = new Map(); const key = (it) => `${(it.box.x1 - it.box.x0).toFixed(1)}x${(it.box.y1 - it.box.y0).toFixed(1)}`;
    for (const it of items) if (it.tag === "rect") sizes.set(key(it), (sizes.get(key(it)) ?? 0) + 1);
    for (const it of items) if (it.tag === "rect" && it.fill && sizes.get(key(it)) >= 100) it.cell = true;
    const pic = { root, W, H, vb: { x: vb.x, y: vb.y, w: vb.width || W, h: vb.height || H }, bg, items, texts, broken };
    pic.arrows = arrowsOf(pic);
    pic.strokes = chains(items);
    return pic;
  };

  /** Curves are often drawn as a run of separate short lines; joined end to end in paint order they are one stroke again. */
  function chains(items) {
    const out = []; let open = null;
    for (const it of items) {
      if (!it.stroke || it.cell) continue;
      const line = it.tag === "line" && !it.heads.length, a = it.subs[0].pts[0], style = `${it.stroke} ${it.sw} ${it.dashed} ${it.group}`;
      if (line && open && open.style === style && J.dist(open.last, a) < 0.05) { open.stroke.subs[0].pts.push(it.subs[0].pts[1]); open.stroke.box = J.unite(open.stroke.box, it.box); open.stroke.parts.push(it); open.last = it.subs[0].pts[1]; continue; }
      const s = { ...it, parts: [it], subs: it.subs.map((q) => ({ ...q, pts: [...q.pts] })) }; out.push(s);
      open = line ? { stroke: s, last: it.subs[0].pts[1], style } : null;
    }
    return out;
  }

  /** Arrows: a shaft with a marker, or a shaft whose end meets a small filled triangle. `tip` is the painted point. */
  function arrowsOf({ items }) {
    const out = [];
    const triangles = items.filter((t) => t.fill && t.subs.length === 1 && t.subs[0].closed && !t.subs[0].curved && t.subs[0].pts.length <= 4 && t.box.x1 - t.box.x0 < 24 && t.box.y1 - t.box.y0 < 24 && new Set(t.subs[0].pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)).size === 3);
    for (const it of items) {
      if (!it.stroke) continue;
      for (const h of it.heads) {
        const pts = it.whole ?? it.subs[h.where ? it.subs.length - 1 : 0].pts, end = h.where ? pts[pts.length - 1] : pts[0], back = h.where ? pts[pts.length - 2] : pts[1], tail = h.where ? pts[0] : pts[pts.length - 1];
        const l = J.dist(end, back) || 1, u = { x: (end.x - back.x) / l, y: (end.y - back.y) / l };
        const reach = Math.max(...h.poly.map((p) => (p.x - end.x) * u.x + (p.y - end.y) * u.y));
        out.push({ item: it, tail, tip: { x: end.x + u.x * reach, y: end.y + u.y * reach }, end, dir: u, straight: pts.length === 2, dashed: it.dashed, colour: it.stroke });
      }
      if (it.heads.length) continue;
      for (const s of it.subs) if (!s.closed) for (const [end, back, tail] of [[s.pts[s.pts.length - 1], s.pts[s.pts.length - 2], s.pts[0]], [s.pts[0], s.pts[1], s.pts[s.pts.length - 1]]]) {
        const t = triangles.find((q) => J.boxesMeet(q.box, { x0: end.x, y0: end.y, x1: end.x, y1: end.y }, 1.5));
        if (!t) continue;
        const l = J.dist(end, back) || 1, u = { x: (end.x - back.x) / l, y: (end.y - back.y) / l };
        const far = t.subs[0].pts.reduce((a, p) => ((p.x - end.x) * u.x + (p.y - end.y) * u.y > (a.x - end.x) * u.x + (a.y - end.y) * u.y ? p : a));
        out.push({ item: it, head: t, tail, tip: far, end, dir: u, straight: s.pts.length === 2, dashed: it.dashed, colour: it.stroke });
      }
    }
    return out;
  }

  /** Renders the mounted SVG to pixels, optionally with some elements hidden. */
  J.raster = async (root, hide = [], scale = 2) => {
    const old = hide.map((el) => el.style.visibility); hide.forEach((el) => (el.style.visibility = "hidden"));
    const xml = new XMLSerializer().serializeToString(root); hide.forEach((el, i) => (el.style.visibility = old[i]));
    const img = new Image(), W = root.width.baseVal.value, H = root.height.baseVal.value;
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml); await img.decode();
    const c = document.createElement("canvas"); c.width = Math.ceil(W * scale); c.height = Math.ceil(H * scale);
    const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, c.width, c.height);
    return g.getImageData(0, 0, c.width, c.height);
  };
})();
