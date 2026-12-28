import { fileCases, galleryCases } from "./files.mjs";
import { namedCases } from "./named.mjs";
import { randomCases } from "./random.mjs";
import { templateCases } from "./templates.mjs";
import { textCases } from "./text.mjs";
import { partCases } from "./toolkit.mjs";
/** All cases for a seed; the numbers say how many of each family. Text and named cases are the same for every seed. */
export const allCases = (E, root, { seed, templates, parts, random }) => { const gallery = galleryCases(root); return [...templateCases(E, seed, templates), ...partCases(E, seed, parts), ...fileCases(E, root), ...gallery, ...randomCases(E, seed, random), ...textCases(E), ...namedCases(E, root, gallery)]; };
