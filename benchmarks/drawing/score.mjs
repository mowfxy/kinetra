// Turns judged drawings into scores by category. There is deliberately no overall number.
export const CHECKS = {
  "text-on-text": ["overlap", "text on text", (h) => h.text], "text-on-line": ["overlap", "text on lines", (h) => h.text && h.lines], "text-on-edge": ["overlap", "text on shape edges", (h) => h.text && h.lines], "text-hidden": ["overlap", "text covered by a shape", (h) => h.text],
  "backdrop-hides": ["overlap", "backdrops and panels hiding the drawing", (h) => h.backdrop || h.symbols > 0], "line-through-symbol": ["overlap", "lines through symbols or labelled boxes", (h) => h.symbols > 0 && h.lines], "symbol-on-symbol": ["overlap", "symbols overlapping", (h) => h.symbols > 1], "cut-off": ["overlap", "cut off at the canvas edge", () => true],
  "leaning-line": ["tidiness", "lines that almost, but not quite, follow an axis", (h) => h.lines], "near-aligned": ["tidiness", "equal parts that nearly line up", (h) => h.symbols > 1], "uneven-spacing": ["tidiness", "nearly even spacing", (h) => h.symbols > 2], "dangling-end": ["tidiness", "loose line ends", (h, e) => e.wired], "wire-loop": ["tidiness", "wire loops with no part", (h, e) => e.circuit],
  "off-centre": ["tidiness", "figure off centre", (h, e) => e.layout], "poor-fill": ["tidiness", "canvas poorly filled", (h, e) => e.layout], "small-text": ["tidiness", "text under 9 px", (h) => h.text], "low-contrast": ["tidiness", "text contrast under 4.5:1", (h) => h.text],
  placement: ["placement", "parts away from where the model puts them", null],
  "arrow-length": ["physics", "arrow length against value", null], angle: ["physics", "arrow direction", null], rays: ["physics", "ray paths", null], tangency: ["physics", "rope tangency", null], curve: ["physics", "plotted curves against their function", null], values: ["physics", "printed values against an independent calculation", null], connectivity: ["physics", "circuit connections rebuilt from the drawn wires", null],
  "broken-svg": ["overlap", "invalid coordinates or references", () => true], empty: ["overlap", "nothing drawn", () => true],
};
const NOT_PLANTED = new Set(["broken-svg", "empty"]); // plain facts about the file, not judgements
const quantile = (s, q) => (s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : null), r3 = (v) => (v === null ? null : Math.round(v * 1000) / 1000);
const spread = (list) => { const s = [...list].sort((a, b) => a - b); return { n: s.length, median: r3(quantile(s, 0.5)), p95: r3(quantile(s, 0.95)), max: r3(s.at(-1) ?? null) }; };
const applies = (c, check) => { const f = CHECKS[check][2]; return f ? !!f(c.has, c.shape) : c.measures.some((m) => m.check === check); };

export function score(cases, validation) {
  const trusted = (k) => NOT_PLANTED.has(k) || !!validation?.checks[k]?.trusted, groups = [...new Set(cases.map((c) => c.group))], drawn = cases.filter((c) => c.status === "drawn");
  const count = (list, k) => { const on = list.filter((c) => applies(c, k)), bad = on.filter((c) => c.faults.some((f) => f.check === k)); return { drawings: on.length, faulty: bad.length, faults: bad.reduce((s, c) => s + c.faults.filter((f) => f.check === k).length, 0) }; };
  const checks = {};
  for (const [k, [category, title]] of Object.entries(CHECKS)) checks[k] = { category, title, ...(trusted(k) ? { ...count(drawn, k), groups: Object.fromEntries(groups.map((g) => [g, count(drawn.filter((c) => c.group === g), k)])) } : { withheld: true }) };
  const accuracy = {};
  for (const m of drawn.flatMap((c) => c.measures)) { const k = `${m.check} (${m.unit || "abs"})`; const a = (accuracy[k] ??= { list: [], missing: 0, check: m.check }); if (m.value === null) a.missing++; else a.list.push(m.value); }
  for (const [k, a] of Object.entries(accuracy)) { if (CHECKS[a.check] && !trusted(a.check)) delete accuracy[k]; else accuracy[k] = { ...spread(a.list), missing: a.missing }; }
  const tally = (list) => { const n = (f) => list.filter(f).length; return { asked: list.length, drawn: n((c) => c.status === "drawn"), clean: n((c) => c.status === "drawn" && !c.faults.some((f) => trusted(f.check))), crashed: n((c) => c.status === "crashed"), refusedNeedlessly: n((c) => c.status === "refused" && c.should === "draw"), refusedRightly: n((c) => c.status === "refused" && c.should === "refuse"), refusedUndecided: n((c) => c.status === "refused" && c.should === "either"), drewWhatItShouldRefuse: n((c) => c.status === "drawn" && c.should === "refuse") }; };
  const families = {}; for (const c of cases) (families[`${c.group}/${c.group === "parts" ? "all parts" : c.family}`] ??= []).push(c);
  return { drawings: Object.fromEntries([...groups.map((g) => [g, tally(cases.filter((c) => c.group === g))]), ["all", tally(cases)]]), checks, accuracy, renderMs: Object.fromEntries(Object.entries(families).filter(([, l]) => l.some((c) => c.renderMs != null)).map(([k, l]) => [k, spread(l.filter((c) => c.renderMs != null).map((c) => c.renderMs))])) };
}

/** What changed between two results. With the same seed, both are scored again on the drawings they share, so that a
 *  quick and a full run, or a run with new examples, still compare like with like. */
export function compare(a, b) {
  const paired = a.meta.seed === b.meta.seed;
  const ids = (r) => new Set(r.cases.map((c) => c.id)), inA = ids(a), inB = ids(b), dropped = paired ? [...inA].filter((i) => !inB.has(i)) : [], added = paired ? [...inB].filter((i) => !inA.has(i)) : [];
  if (paired && (dropped.length || added.length)) [a, b] = [[a, inB], [b, inA]].map(([r, other]) => { const cases = r.cases.filter((c) => other.has(c.id)); return { ...r, cases, summary: score(cases, r.validation) }; });
  const A = new Map(a.cases.map((c) => [c.id, c])), both = b.cases.filter((c) => A.has(c.id)), rows = [], moved = [];
  for (const k of Object.keys(CHECKS)) {
    const x = a.summary.checks[k], y = b.summary.checks[k]; if (!x || !y) continue;
    if (x.withheld || y.withheld) { rows.push({ check: k, title: y.title, withheld: true }); continue; }
    const has = (c) => c.faults.some((f) => f.check === k), row = { check: k, title: y.title, before: x, after: y };
    if (paired) { const live = both.filter((c) => c.status === "drawn" && A.get(c.id).status === "drawn"); row.fixed = live.filter((c) => has(A.get(c.id)) && !has(c)).map((c) => c.id); row.broken = live.filter((c) => !has(A.get(c.id)) && has(c)).map((c) => c.id); }
    rows.push(row);
  }
  if (paired) for (const c of both) if (A.get(c.id).status !== c.status) moved.push({ id: c.id, before: A.get(c.id).status, after: c.status });
  return { paired, before: a.meta, after: b.meta, rows, moved, dropped, added, accuracy: Object.fromEntries([...new Set([...Object.keys(a.summary.accuracy), ...Object.keys(b.summary.accuracy)])].map((k) => [k, [a.summary.accuracy[k] ?? null, b.summary.accuracy[k] ?? null]])), drawings: [a.summary.drawings, b.summary.drawings], renderMs: [a.summary.renderMs, b.summary.renderMs] };
}
