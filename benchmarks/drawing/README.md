# Drawing benchmark

Draws several hundred diagrams with Kinetra, opens each one in Chromium, and measures the finished picture. It never
asks the engine whether a drawing is good: the overlap gate, collision shapes and text metrics are not imported, and a
test enforces that.

(`npm run benchmark` is something else: it measures text retrieval.)

```sh
npm run benchmark:drawing                                  # quick run, about a minute on 4 cores
npm run benchmark:drawing -- --full                        # about four times as many drawings, several minutes
npm run benchmark:drawing -- --seed 7                      # other random drawings
npm run benchmark:drawing -- --only 'template/optics'      # part of the set
npm run benchmark:drawing -- --root ../other-checkout      # measure another copy of Kinetra with this judge
npm run benchmark:drawing -- --compare before.json after.json
```

Results go to `out/benchmark-drawing/` (`--out` changes that): `result.json`, and `report.html` with the scores, the
worst drawings and their faults marked. `--compare` writes `comparison.html`. Two runs with the same seed and mode are
paired drawing by drawing, so the comparison lists what was fixed and what broke.

It needs Playwright with Chromium. Kinetra does not depend on it: install it, or set `KINETRA_PLAYWRIGHT` to its folder
(and `KINETRA_CHROME` to a browser). Text widths depend on installed fonts, so compare runs from the same machine.

## Baseline

`baseline/` holds the results for engine commit f49938a, seed 1, in both modes. To see what a change did:

```sh
npm run benchmark:drawing
npm run benchmark:drawing -- --compare benchmarks/drawing/baseline/f49938a-quick.json out/benchmark-drawing/result.json
```

## What is drawn

| Group | Drawings |
| --- | --- |
| Templates | Every TypeScript template with varied, valid parameters. A refusal here counts against the engine. |
| Parts | Every toolkit part from its own catalogue sample, plus the basic shapes. |
| Examples, proof set | Every model found under `examples/`, and what `examples/render-diagrams.mjs` writes. New files are picked up by themselves. |
| Random, roomy | Flow charts, forces, points, assorted parts and plots with free space for every part and label. Refusing one is wrong. "Forced overlap" pushes two boxes together: drawing it is wrong. |
| Random, crowded | The same with little space to spare (still possible by construction), and tangles thrown together at random. Nobody has shown that a tangle can be drawn, so its refusals are recorded as undecided. |
| Text samples | 15 labels an AI typically writes (`$F_N = mg\cos\theta$`, `\frac{1}{2}mv^2` …) and a long sentence, through every renderer and every place that takes text. What each must read as is written by hand in `cases/text.mjs`. Refusing one is wrong: the notation is common. |
| Reported faults | One fixed drawing for each fault reported on f49938a (`cases/named.mjs`). Every run says of each: fixed or still there. |

Not covered: the Python textbook templates in `packages/plugin`, and the connectivity of circuits built from toolkit
parts (their wires cannot be told from symbol strokes in the SVG; their wire ends are checked).

Text samples and reported faults are the same for every seed and are kept out of the overlap, tidiness, placement and
physics rates. A plain fault such as a legend over a curve would otherwise count once per label.

## What is measured

Expectations are worked out in `cases/` from the model alone: thin-lens and projectile equations, tangent points, a
pinhole camera, a separate reader for formulas with units. What that reader cannot settle is left unchecked and counted
(`unchecked` in the result). One thing comes from the engine: for a wire or arrow attached to a part, its report says
where the end should be, and the picture is searched for it there.

Thresholds were chosen for what a reader can see, before scores were compared, and live in `judge/overlaps.js`:

| Threshold | Value | Why |
| --- | --- | --- |
| Overlap depth | 0.75 px | Less is antialiasing. |
| Line contrast | 1.35:1 | Paler lines are grid lines, which may pass under text. |
| Line through text | touches a glyph, or crosses 60% of the text height | A clipped empty corner of the box is not an overlap. |
| Hidden by a backdrop | 4 px² | Measured by drawing the picture with and without the backdrop. |
| Symbol | closed, under 35% of the canvas, text fills 3% | Larger shapes are regions that lines may cross. |
| Past the canvas edge | 0.5 px | Half a pixel is antialiasing. |
| Leaning line | 0.5–6 px off axis and under 5° | Steeper looks intended. Angles the model asks for are exempt. |
| Nearly aligned parts | 0.75–4 px | Closer looks aligned, farther looks deliberate. |
| Uneven gaps | over 1.5 px and under 15% | As above. |
| Off centre | over 10% of the canvas | |
| Poor fill | content box under 25% of the canvas | |
| Text size | 9 px; scripts 6.5 px | 6.75 pt, about the smallest lettering journals accept. |
| Formula pieces | 1 px of overlap | The hook of an f leans up to 0.9 px over the next letter. |
| Text in a box | 3 px across, 5 px up or down | Letter shapes alone account for about 2. Only for boxes holding nothing else. |
| Label from its point | 45 px | About three lines of text. |
| Raw markup | a command, `$`, brace, or `_`/`^` joining two characters | Never meant to be read. |
| Text contrast | 4.5:1 | WCAG 2 AA. |
| Joined ends | 2 px | About one stroke width. |
| Placement, rays, tangency, curves | 1 px | The smallest shift a reader can see on a screen. |
| Arrow length | 1.5 px or 2%, whichever is larger | Arrowheads reach 1 px past the point. |
| Arrow direction | 1° and 1 px at the tip | |
| Printed values | half a unit in the last digit | Honest rounding. |

Canvas checks (off centre, poor fill) apply only where the engine or an author chose the canvas, not the benchmark.

## How far to trust it

Every run also tests the judge (`validation/`):

- **Catch rate.** One known fault at a time is planted in 154 frozen drawings (a label moved onto a line, a line tilted
  by 2 px, an arrow 5% too long, a missing wire and so on), and the right check has to notice it at the right place.
- **False alarms.** `eye.json` records what a person or agent looking at the pictures found in each frozen drawing, and
  in a sample from a seed that was not used while the checks were being written.

"Judge is right" in the report counts marks the present judge still makes. False alarms found by eye were corrected at
their cause, so expect new kinds of drawing to turn up new ones: look at the pictures before trusting a surprising number.

A check that catches under 80% of its planted faults, or is right less than 80% of the time, is **withheld**: the
report says so and gives no score. The catch rate describes planted faults, which are cleaner than natural ones.

Known blind spots: marks that touch without entering each other; one filled shape partly covering another; a label that
is clear of everything but nearer to the wrong object; whether a layout is pleasant.

There is no overall score. A drawing can be exact and unreadable, or tidy and wrong, and one number would hide that.

## Files

`run.mjs` command line · `cases/` what is drawn and what it should look like · `judge/` runs in the page ·
`score.mjs`, `report.mjs` · `validation/` frozen drawings, planted faults, findings by eye · `test/` runs with
`npm test` (the browser tests are skipped where Playwright is missing)

After changing a check, run the tests. After changing the frozen drawings (`validation/make-fixtures.mjs`), look at
every new picture and record it in `eye.json`.
