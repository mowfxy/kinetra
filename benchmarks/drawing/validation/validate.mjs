// How good is the judge? Two measurements on drawings whose pictures were checked by eye:
//   catch rate   plant one known fault at a time and see whether the right check notices it, at the right place
//   false alarms compare what the judge says about the untouched drawings with what the eye found (eye.json)
import { readFileSync } from "node:fs";
const here = (p) => new URL(p, import.meta.url), json = (p) => JSON.parse(readFileSync(here(p), "utf8"));
export const fixtures = () => json("fixtures/index.json").map((f) => ({ ...f, svg: readFileSync(here(`fixtures/${f.file}.svg`), "utf8") }));
/** A check may be scored only if it passes both tests. Fixed before any score was looked at. */
export const PASS = { caught: 0.8, precision: 0.8, trials: 5 };
const meets = (a, b) => a[0] < b.x1 + 4 && b.x0 - 4 < a[2] && a[1] < b.y1 + 4 && b.y0 - 4 < a[3];

export async function validate(pool, { perKind = 24, only } = {}) {
  const set = fixtures().filter((f) => !only || only.test(f.id)), eye = json("eye.json");
  const prep = (page) => page.evaluate((code) => { if (!KJ.plant) (0, eval)(code); return KJ.PLANTS; }, readFileSync(here("plant.js"), "utf8"));
  const base = await Promise.all(set.map((f) => pool.judge(f.svg, f.expect)));
  const kinds = await pool.use(prep), rows = [];
  for (const k of kinds) {
    const tries = [], results = [];
    for (let round = 0; round < 6; round++) set.forEach((f, i) => tries.push({ f, i, seed: 7919 * (round + 1) + 104729 * i }));
    // Work through the drawings until enough of them have had a suitable victim.
    for (let at = 0; at < tries.length && results.length < perKind; at += pool.size * 4) {
      const got = await Promise.all(tries.slice(at, at + pool.size * 4).map(({ f, i, seed }) => pool.use(async (page) => {
        await prep(page); const p = await page.evaluate(([s, e, kind, sd]) => KJ.plant(s, e, kind, sd), [f.svg, f.expect, k.kind, seed]); if (!p) return null;
        const r = await page.evaluate(([s, e]) => KJ.judge(s, e), [p.svg, f.expect]), was = base[i].faults, count = (list) => list.filter((q) => p.check.includes(q.check)).length;
        const here = r.faults.filter((q) => p.check.includes(q.check) && meets(q.box, p.box));
        // Either one more fault of the right kind, or a fault at the spot that was not there before.
        const caught = here.length > 0 && (count(r.faults) > count(was) || here.some((q) => !was.some((w) => w.check === q.check && w.message === q.message)));
        return { id: f.id, caught, seed };
      })));
      results.push(...got.filter(Boolean));
    }
    const used = results.slice(0, perKind); rows.push({ kind: k.kind, checks: k.check, planted: used.length, caught: used.filter((q) => q.caught).length, missed: used.filter((q) => !q.caught).map((q) => `${q.id}#${q.seed}`) });
  }
  // The eye's verdict: for each drawing, how many faults of each kind are really there.
  const checks = {}, at = (c) => (checks[c] ??= { flagged: 0, confirmed: 0, overlooked: 0, planted: 0, caught: 0 }), wrong = [];
  set.forEach((f, i) => {
    const seen = {}; for (const q of base[i].faults) seen[q.check] = (seen[q.check] ?? 0) + 1;
    const truth = eye.drawings[f.id] ?? {};
    for (const c of new Set([...Object.keys(seen), ...Object.keys(truth)])) { const s = seen[c] ?? 0, t = truth[c] ?? 0; at(c).flagged += s; at(c).confirmed += Math.min(s, t); at(c).overlooked += Math.max(0, t - s); if (s > t) wrong.push(`${f.id}: ${s - t} × ${c}`); }
  });
  for (const r of rows) for (const c of r.checks) { at(c).planted += r.planted; at(c).caught += r.caught; }
  // Drawings judged on 'near', not 'after the fact': the held-out sample was drawn after the thresholds were frozen.
  for (const [c, h] of Object.entries(eye.heldOut?.checks ?? {})) { at(c).flagged += h.flagged; at(c).confirmed += h.confirmed; }
  for (const c of Object.values(checks)) { c.catchRate = c.planted ? c.caught / c.planted : null; c.precision = c.flagged ? c.confirmed / c.flagged : null; c.trusted = c.planted >= PASS.trials && c.catchRate >= PASS.caught && (c.precision === null || c.precision >= PASS.precision); }
  const clean = set.map((f, i) => [f, base[i]]).filter(([f]) => !Object.keys(eye.drawings[f.id] ?? {}).length), alarms = clean.filter(([, r]) => r.faults.length).length;
  return { drawings: set.length, planted: rows.reduce((s, r) => s + r.planted, 0), caught: rows.reduce((s, r) => s + r.caught, 0), kinds: rows, checks, cleanDrawings: clean.length, cleanWithAlarm: alarms, falseAlarms: wrong, heldOut: eye.heldOut ?? null, rule: PASS };
}
