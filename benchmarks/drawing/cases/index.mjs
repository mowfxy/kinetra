import { fileCases, galleryCases } from "./files.mjs";
import { randomCases } from "./random.mjs";
import { templateCases } from "./templates.mjs";
import { partCases } from "./toolkit.mjs";
/** All cases for a seed; the numbers say how many of each family. */
export const allCases = (E, root, { seed, templates, parts, random }) => [...templateCases(E, seed, templates), ...partCases(E, seed, parts), ...fileCases(E, root), ...galleryCases(root), ...randomCases(E, seed, random)];
