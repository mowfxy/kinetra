import { NAMED, namedState } from "./cases/named.mjs";
// Turns judged drawings into scores by category. There is deliberately no overall number.
export const CHECKS = {
  "text-on-text": ["overlap", "text on text", (h) => h.text], "text-on-line": ["overlap", "text on lines", (h) => h.text && h.lines], "text-on-edge": ["overlap", "text on shape edges", (h) => h.text && h.lines], "text-hidden": ["overlap", "text covered by a shape", (h) => h.text],
  "backdrop-hides": ["overlap", "backdrops and panels hiding the drawing", (h) => h.backdrop || h.symbols > 0], "line-through-symbol": ["overlap", "lines through symbols or labelled boxes", (h) => h.symbols > 0 && h.lines], "symbol-on-symbol": ["overlap", "symbols overlapping", (h) => h.symbols > 1], "cut-off": ["overlap", "cut off at the canvas edge", () => true],
  "leaning-line": ["tidiness", "lines that almost, but not quite, follow an axis", (h) => h.lines], "near-aligned": ["tidiness", "equal parts that nearly line up", (h) => h.symbols > 1], "uneven-spacing": ["tidiness", "nearly even spacing", (h) => h.symbols > 2], "dangling-end": ["tidiness", "loose line ends", (h, e) => e.wired], "wire-loop": ["tidiness", "wire loops with no part", (h, e) => e.circuit],
  "off-centre": ["tidiness", "figure off centre", (h, e) => e.layout], "poor-fill": ["tidiness", "canvas poorly filled", (h, e) => e.layout], "small-text": ["tidiness", "text under 9 px", (h) => h.text], "low-contrast": ["tidiness", "text contrast under 4.5:1", (h) => h.text],
  placement: ["placement", "parts away from where the model puts them", null],
  "arrow-length": ["physics", "arrow length against value", null], angle: ["physics", "arrow direction", null], rays: ["physics", "ray paths", null], tangency: ["physics", "rope tangency", null], curve: ["physics", "plotted curves against their function", null], values: ["physics", "printed values against an independent calculation", null], connectivity: ["physics", "circuit connections rebuilt from the drawn wires", null],
  "text-refused": ["text", "common notation refused", null], "markup-visible": ["text", "raw markup visible", (h) => h.text], "text-wrong": ["text", "label does not read as asked", (h, e) => e.labels], "glyph-missing": ["text", "missing characters", (h) => h.text], "formula-collides": ["text", "parts of a formula run into each other", (h) => h.text], "label-off-centre": ["text", "text off the middle of its box", (h) => h.boxed > 0], "label-collides": ["text", "label overlaps, spills or shrinks where other labels fit", null], "label-stray": ["text", "label far from what it names", null],
  "part-covered": ["overlap", "small part painted over", (h, e) => e.visible],
  "broken-svg": ["overlap", "invalid coordinates or references", () => true], empty: ["overlap", "nothing drawn", () => true],
};
const NOT_PLANTED = new Set(["broken-svg", "empty", "text-refused", "label-collides"]); // plain facts about the file, not judgements
/** Checks that can only speak when the model gave them something to compare; the others look at every picture. */
const needed = (c, k) => (CHECKS[k][2] === null || ["part-covered", "dangling-end", "wire-loop"].includes(k) ? applies(c, k) : true);
const quantile = (s, q) => (s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : null), r3 = (v) => (v === null ? null : Math.round(v * 1000) / 1000);
const spread = (list) => { const s = [...list].sort((a, b) => a - b); return { n: s.length, median: r3(quantile(s, 0.5)), p95: r3(quantile(s, 0.95)), max: r3(s.at(-1) ?? null) }; };
const applies = (c, check) => { const f = CHECKS[check][2]; return f ? !!f(c.has, c.shape) : c.measures.some((m) => m.check === check); };

export function score(every, validation) {
  // Named cases repeat drawings that showed a fault, so they are reported by name and kept out of the rates.
  const cases = every.filter((c) => c.group !== "named"), byId = new Map(every.map((c) => [c.id, c]));
  const trusted = (k) => NOT_PLANTED.has(k) || !!validation?.checks[k]?.trusted, groups = [...new Set(cases.map((c) => c.group))], drawn = cases.filter((c) => c.status === "drawn"), general = drawn.filter((c) => c.group !== "text"); // text samples repeat a few base drawings, so they count only for text
  const count = (list, k) => { const on = list.filter((c) => applies(c, k)), bad = on.filter((c) => c.faults.some((f) => f.check === k)); return { drawings: on.length, faulty: bad.length, faults: bad.reduce((s, c) => s + c.faults.filter((f) => f.check === k).length, 0) }; };
  const checks = {};
  for (const [k, [category, title]] of Object.entries(CHECKS)) checks[k] = { category, title, ...(trusted(k) ? { ...count(category === "text" ? drawn : general, k), groups: Object.fromEntries(groups.map((g) => [g, count(drawn.filter((c) => c.group === g), k)])) } : { withheld: true }) };
  const written = cases.filter((c) => c.group === "text"), no = written.filter((c) => c.status !== "drawn"); // the one fault that leaves no drawing
  checks["text-refused"] = { category: "text", title: CHECKS["text-refused"][1], drawings: written.length, faulty: no.length, faults: no.length, groups: {} };
  // A fault most labels in the same place share belongs to the base drawing; the rest are this label's doing.
  const bump = new Set(["text-on-text", "text-on-line", "text-on-edge", "text-hidden", "backdrop-hides", "cut-off", "small-text"]), shared = new Map(), bySlot = {}; for (const c of written) if (c.status === "drawn") (bySlot[c.family] ??= []).push(c);
  for (const [f, l] of Object.entries(bySlot)) { const n = new Map(); for (const c of l) for (const m of new Set(c.faults.map((q) => q.message))) n.set(m, (n.get(m) ?? 0) + 1); shared.set(f, new Set([...n].filter(([, k]) => k > 0.6 * l.length && l.length > 2).map(([m]) => m))); }
  const hits = Object.values(bySlot).flat().map((c) => c.faults.filter((q) => bump.has(q.check) && !shared.get(c.family).has(q.message)).length);
  checks["label-collides"] = { category: "text", title: CHECKS["label-collides"][1], drawings: hits.length, faulty: hits.filter(Boolean).length, faults: hits.reduce((s, n) => s + n, 0), groups: {} };
  const slots = {}; for (const c of written) { const s = (slots[c.family] ??= { asked: 0, refused: 0, markup: 0, wrong: 0, good: 0 }); s.asked++; if (c.status !== "drawn") s.refused++; else { const has = (k) => c.faults.some((f) => f.check === k); if (has("markup-visible")) s.markup++; else if (has("text-wrong") || has("glyph-missing")) s.wrong++; else s.good++; } }
  const named = byId.size && [...byId.keys()].some((k) => k.startsWith("named/")) ? NAMED.map((n) => ({ name: n.name, title: n.title, state: namedState(n, byId.get(`named/${n.name}`), needed) })) : [];
  const accuracy = {};
  for (const m of drawn.flatMap((c) => c.measures)) { const k = `${m.check} (${m.unit || "abs"})`; const a = (accuracy[k] ??= { list: [], missing: 0, check: m.check }); if (m.value === null) a.missing++; else a.list.push(m.value); }
  for (const [k, a] of Object.entries(accuracy)) { if (CHECKS[a.check] && !trusted(a.check)) delete accuracy[k]; else accuracy[k] = { ...spread(a.list), missing: a.missing }; }
  const tally = (list) => { const n = (f) => list.filter(f).length; return { asked: list.length, drawn: n((c) => c.status === "drawn"), clean: n((c) => c.status === "drawn" && !c.faults.some((f) => trusted(f.check))), crashed: n((c) => c.status === "crashed"), refusedNeedlessly: n((c) => c.status === "refused" && c.should === "draw"), refusedRightly: n((c) => c.status === "refused" && c.should === "refuse"), refusedUndecided: n((c) => c.status === "refused" && c.should === "either"), drewWhatItShouldRefuse: n((c) => c.status === "drawn" && c.should === "refuse") }; };
  const families = {}; for (const c of cases) (families[`${c.group}/${c.group === "parts" ? "all parts" : c.family}`] ??= []).push(c);
  const cut = general.filter((c) => c.shape.trimmed).length;
  return { named, slots, trimmed: { drawings: cut, of: general.filter((c) => c.shape.layout || c.shape.trimmed).length }, drawings: Object.fromEntries([...groups.map((g) => [g, tally(cases.filter((c) => c.group === g))]), ["all", tally(cases)]]), checks, accuracy, renderMs: Object.fromEntries(Object.entries(families).filter(([, l]) => l.some((c) => c.renderMs != null)).map(([k, l]) => [k, spread(l.filter((c) => c.renderMs != null).map((c) => c.renderMs))])) };
}

/** What changed between two results. With the same seed, both are scored again on the drawings they share, so that a
 *  quick and a full run, or a run with new examples, still compare like with like. */
export function compare(a, b) {
  const paired = a.meta.seed === b.meta.seed;
  const ids = (r) => new Set(r.cases.map((c) => c.id)), inA = ids(a), inB = ids(b), dropped = paired ? [...inA].filter((i) => !inB.has(i)) : [], added = paired ? [...inB].filter((i) => !inA.has(i)) : [];
  if (paired && (dropped.length || added.length)) [a, b] = [[a, inB], [b, inA]].map(([r, other]) => { const cases = r.cases.filter((c) => other.has(c.id)); return { ...r, cases, summary: score(cases, r.validation) }; });
  const was = new Map((a.summary.named ?? []).map((n) => [n.name, n.state])), named = (b.summary.named ?? []).map((n) => ({ ...n, before: was.get(n.name) ?? "not measured" }));
  const A = new Map(a.cases.map((c) => [c.id, c])), both = b.cases.filter((c) => A.has(c.id)), rows = [], moved = [];
  for (const k of Object.keys(CHECKS)) {
    const x = a.summary.checks[k], y = b.summary.checks[k]; if (!x || !y) continue;
    if (x.withheld || y.withheld) { rows.push({ check: k, title: y.title, withheld: true }); continue; }
    const has = (c) => c.faults.some((f) => f.check === k), row = { check: k, title: y.title, before: x, after: y };
    if (paired) { const live = both.filter((c) => c.group !== "named" && (CHECKS[k][0] === "text" || c.group !== "text") && c.status === "drawn" && A.get(c.id).status === "drawn"); row.fixed = live.filter((c) => has(A.get(c.id)) && !has(c)).map((c) => c.id); row.broken = live.filter((c) => !has(A.get(c.id)) && has(c)).map((c) => c.id); }
    if (paired && k === "text-refused") { const turned = (x, y) => both.filter((c) => c.group === "text" && (A.get(c.id).status === "drawn") === x && (c.status === "drawn") === y).map((c) => c.id); row.fixed = turned(false, true); row.broken = turned(true, false); }
    if (k === "label-collides") delete row.fixed, delete row.broken; // worked out per place, not per drawing
    rows.push(row);
  }
  if (paired) for (const c of both) if (A.get(c.id).status !== c.status) moved.push({ id: c.id, before: A.get(c.id).status, after: c.status });
  return { trimmed: [a.summary.trimmed, b.summary.trimmed], named, paired, before: a.meta, after: b.meta, rows, moved, dropped, added, accuracy: Object.fromEntries([...new Set([...Object.keys(a.summary.accuracy), ...Object.keys(b.summary.accuracy)])].map((k) => [k, [a.summary.accuracy[k] ?? null, b.summary.accuracy[k] ?? null]])), drawings: [a.summary.drawings, b.summary.drawings], renderMs: [a.summary.renderMs, b.summary.renderMs] };
}
