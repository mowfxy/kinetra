# Kinetra

Kinetra is a local TypeScript workbench for physics diagrams, circuit and Boolean tools, and technical learning workflows. Its core library, CLI, and Codex plugin live in one repository.

This is a source-run prototype. The diagram workflow below is tested; the repository is not a finished desktop application or a published npm package.

## Diagram examples

Sixteen reviewed examples cover charged rods, optics, projectile motion, forces, pulleys, fields and a circuit schematic.

[![Full preview sheet of 16 Kinetra diagram examples](docs/assets/diagram-review.png)](docs/assets/diagram-review.png)

[Open the full-size preview](docs/assets/diagram-review.png) · [Review details and modeling assumptions](docs/diagrams.md#reviewed-examples--2026-09-07)

This is the saved visual review from September 7, 2026. Verification included 297 passing repository tests and nine passing accuracy probes; it does not certify every possible diagram input.

## Run a diagram

For textbook-style **straight-wire magnetic fields, solenoids and reactor-loop
cutaways**, use the [portable textbook diagram skill](packages/plugin/skills/kinetra-textbook-diagrams/SKILL.md).
It bundles a Python renderer, measured typography, original templates and visual
regression checks. Copy the entire skill folder into Codex's skills directory,
or import the Kinetra plugin. Install its Python dependencies before use.

```sh
python -m pip install -r packages/plugin/skills/kinetra-textbook-diagrams/scripts/requirements.txt
python packages/plugin/skills/kinetra-textbook-diagrams/scripts/render.py packages/plugin/skills/kinetra-textbook-diagrams/assets/solenoid.json out/textbook/solenoid.svg
npm run test:textbook
```

This writes SVG, PNG, an editable model and a geometry report. Templates have
documented parameter limits; custom subjects are not automatically verified.
The [model contract](packages/plugin/skills/kinetra-textbook-diagrams/references/models.md)
includes coverage, assumptions and reviewed reference images.

Use Node.js 25 or newer (verified on 25.8.1). The diagram renderer and tests run directly from TypeScript; they do not require a build or runtime dependency installation.

```sh
npm run diagram
```

This creates `out/diagrams/charged-rods.svg`: a shaded, suspended rubber rod and a nearby glass rod, with charge symbols and equal-and-opposite electric force arrows.

To edit the apparatus, change a copy of [the example JSON model](examples/charged-rods.json) and pass its path:

```sh
npm run diagram -- examples/charged-rods.json out/diagrams/custom.svg
npm run diagram -- --help
```

Generate the wider gallery:

```sh
npm run examples:diagrams
```

Open `out/diagrams/index.html` locally, or use the standalone SVGs. The gallery includes attraction and repulsion, lenses and mirrors, projectile motion, an incline FBD, fixed/movable pulley routes, fields and contours, and an RC schematic. Generated output belongs in the ignored `out/` directory; editable example input and generation code belong in `examples/`.

## Verify changes

```sh
npm test
npm run test:diagrams
npm run audit:diagrams
```

The audit checks actual SVG geometry, marker references, mirror signs, unsupported drag handling, and contours. It writes its results and examples to `out/diagram-audit/` and exits nonzero if any acceptance check fails.

For strict TypeScript checking of the diagram modules and their imported dependencies:

```sh
npm ci --ignore-scripts
npm run typecheck:diagrams
```

The npm lockfile pins development dependencies. The root uses Node's built-in test runner; the source loader in `scripts/` resolves `.js` import specifiers to their TypeScript source files. Package-level distribution builds are outside the verified source-run workflow.

## Diagram scope

These are model-driven renderers. They can illustrate the supported physical systems; they cannot infer arbitrary textbook scenes or prove a user-supplied set of forces is correct.

- Charged rods: qualitative distributed-charge interaction, shaded materials and suspension; no numerical electrostatic or torsion solver.
- Free-body diagrams: equal world-unit scaling, a common force-arrow scale, rotated frames and optional components.
- Projectiles: constant positive gravity, ground at y=0, no drag.
- Optics: ideal paraxial lenses and mirrors, principal rays, virtual extensions and image-at-infinity handling.
- Pulleys: defined fixed-wheel and single movable-wheel routes; unspecified compound routing is rejected.
- Fields: directional or magnitude arrows; scalar colors and piecewise-linear contours.
- Schematics: scaled component terminals and explicit wire routing; IEC-style logic symbols with distinct input pins.

See [diagram usage and assumptions](docs/diagrams.md). Correct calculations, SVG geometry and visual readability are separate checks; no universal accuracy percentage is claimed. Surface plots: [3D graphs](docs/graphs.md).

## Toolkit

When no template fits, an agent can compose a diagram from the toolkit's 103
part types (mechanics, structures, fields, fluids, thermodynamics, circuits,
logic, controls and plots). Values are formulas with units, parts are placed
by relationships, and every law the figure claims is a declared check.
`compose` renders only when the checks pass and nothing overlaps; otherwise it
returns errors naming the elements and the fix. The output uses the same
Scene2D pipeline and style as the templates.

```sh
npm run compose -- examples/toolkit/proof/02-truss-method-of-joints.json out/truss.svg
npm run proof:toolkit     # the 30-diagram proof set and its contact sheet
npm run test:toolkit
```

What it verifies: geometry and relations, units and dimensions, the declared
checks (equilibrium, conservation, KCL/KVL, points on curves, linked plots),
arrow scales, overlaps between everything drawn, canvas bounds and the SVG
style contract. What it cannot verify: whether the agent chose the right
physics, inputs or idealisations. A diagram that passes is consistent with its
own declared model, not proven correct for the problem.

See [docs/toolkit/index.md](docs/toolkit/index.md), the agent
[rules](docs/toolkit/rules.md) and the `kinetra-compose` plugin skill.

## Repository map

| Path | Purpose |
| --- | --- |
| `packages/core/src/` | Reusable engines; diagram code is in `diagram/` |
| `packages/core/test/` | Unit and regression tests |
| `packages/cli/src/` | CLI dispatch and workflows |
| `packages/plugin/` | Codex manifest, skills, metadata and plugin checks |
| `examples/` | Editable models and runnable example generation |
| `scripts/` | Source loader and reproducible diagram accuracy checks |
| `docs/` | Diagram usage, supported assumptions and the reviewed preview; `docs/toolkit/` for the composition toolkit |
| `out/` | Ignored generated diagrams, previews and check results |

## License

[MIT](LICENSE) © 2026 Mohamed Mowafy.
