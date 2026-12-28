/**
 * Plot SVG renderer. Converts a PlotSpec + samples into a standalone SVG.
 *
 * The renderer is fully deterministic: given the same spec, the output is
 * byte-stable except for floating-point precision. No external charting
 * library is used.
 */

import type { PlotSpec } from "./spec.js";
import { sampleMulti, samplePlot } from "./sample.js";
import { italiciseVariables, labelMarkup, niceTicks, textExtent, tickText } from "../diagram/visual.js";
import { renderScriptTspans } from "../toolkit/text_metrics.js";

export interface RenderOptions {
  width?: number;
  height?: number;
  margin?: { top: number; right: number; bottom: number; left: number };
  showAxes?: boolean;
  showGrid?: boolean;
  showLegend?: boolean;
  fontFamily?: string;
  fontSize?: number;
  background?: string;
}

/** Distinct for colour-blind readers and stepped in lightness; a dash pattern repeats the distinction in greyscale. */
const DEFAULT_PALETTE = ["#1f4f8b", "#c0392b", "#2a8a6a", "#7a4a9c", "#c77700", "#2679a0", "#5d4037"];
const DASHES = ["", "8 4", "2.5 3.5", "10 3 2.5 3", "5 3", "", "8 4"];

export function renderPlotSvg(spec: PlotSpec, opts: RenderOptions = {}): string {
  const width = opts.width ?? spec.size?.width ?? 640;
  const height = opts.height ?? spec.size?.height ?? 400;
  const showAxes = opts.showAxes ?? true;
  const showGrid = opts.showGrid ?? true;
  const showLegend = opts.showLegend ?? spec.showLegend ?? true;
  const font = opts.fontFamily ?? "Arial, Helvetica, sans-serif";
  const fontSize = opts.fontSize ?? 12;
  const bg = opts.background ?? "#ffffff";

  // Compute scales.
  let xMin = spec.xRange[0];
  let xMax = spec.xRange[1];
  let yMin = spec.yRange?.[0] ?? Number.POSITIVE_INFINITY;
  let yMax = spec.yRange?.[1] ?? Number.NEGATIVE_INFINITY;
  const rows = spec.type === "function2d" || spec.type === "piecewise2d"
    ? sampleMulti(spec)
    : samplePlot(spec).map((p) => ({ x: p.x, series: [{ y: p.y, label: "" }] }));
  for (const r of rows) {
    for (const s of r.series) {
      if (Number.isFinite(s.y)) {
        if (s.y < yMin) yMin = s.y;
        if (s.y > yMax) yMax = s.y;
      }
    }
  }
  // Measured points belong on the axes too, including their error bars.
  if (!spec.yRange) for (const p of spec.data ?? []) {
    if (!Number.isFinite(p.y)) continue;
    const e = Number.isFinite(p.yerr) ? Math.abs(p.yerr!) : 0;
    yMin = Math.min(yMin, p.y - e); yMax = Math.max(yMax, p.y + e);
  }
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) { yMin = 0; yMax = 1; }
  if (yMin === yMax) { yMin -= 0.5; yMax += 0.5; }
  // Pad 5% top and bottom
  const pad = (yMax - yMin) * 0.05;
  yMin -= pad; yMax += pad;

  if (xMin === xMax) { xMin -= 0.5; xMax += 0.5; } // a zero-width range drew NaN coordinates
  // Margins follow the text they hold: wide tick numbers, axis names, and the key above the plot.
  const functions = spec.type === "scatter" ? [] : spec.functions ?? [];
  const points = (spec.data ?? []).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= xMin && p.x <= xMax);
  const styleOf = (i: number) => ({ color: functions[i]?.color ?? DEFAULT_PALETTE[i % DEFAULT_PALETTE.length]!, dash: functions[i]?.style === "dashed" ? "8 4" : functions[i]?.style === "dotted" ? "2.5 3.5" : functions[i]?.style === "solid" ? "" : DASHES[i % DASHES.length]! });
  const items: { label: string; color: string; dash?: string; marker?: boolean }[] = showLegend && (functions.length > 1 || (functions.length && points.length)) ? functions.map((f, i) => ({ label: labelMarkup(f.label), ...styleOf(i) })) : [];
  if (items.length && points.length) items.push({ label: "Measured", color: "#222", marker: true });
  const small = Math.max(9, fontSize - 1), yTicks = niceTicks(yMin, yMax, Math.max(3, Math.round(height / 70))), yText = yTicks.map(t => labelMarkup(tickText(t)));
  const yWide = showAxes ? Math.max(0, ...yText.map(t => textExtent(t, small))) : 0;
  // The key runs in rows above the plot, never over a curve.
  const keyW = (it: { label: string }) => 34 + textExtent(it.label, fontSize) + 18, rows2: (typeof items)[] = [];
  const auto = { top: 0, right: 24, bottom: showAxes ? (spec.xAxis.label ? 50 : 32) : 14, left: Math.ceil(yWide + 14 + (showAxes && spec.yAxis.label ? 24 : 8)) };
  const room = width - (opts.margin?.left ?? auto.left) - (opts.margin?.right ?? auto.right);
  for (const it of items) { const row = rows2.at(-1); if (row && row.reduce((w, q) => w + keyW(q), 0) + keyW(it) <= room) row.push(it); else rows2.push([it]); }
  auto.top = (spec.title ? 38 : 14) + rows2.length * 20;
  const margin = opts.margin ?? auto;
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  // The id states the area, so plots of different sizes on one page do not share a clip.
  const clipId = `plot-${[margin.left, margin.top, innerW, innerH].map(n => Math.round(n * 10)).join("-")}`;
  const xTicks = niceTicks(xMin, xMax, Math.max(2, Math.min(8, innerW / 70)));
  const xScale = (x: number) => margin.left + ((x - xMin) / (xMax - xMin)) * innerW;
  const yScale = (y: number) => margin.top + innerH - ((y - yMin) / (yMax - yMin)) * innerH;

  const elements: string[] = [];

  if (bg) {
    elements.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="${bg}"/>`);
  }
  elements.push(`<text x="${width / 2}" y="${opts.margin ? margin.top / 2 + 4 : 23}" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="${fontSize + 3}" font-weight="600" fill="#222">${escapeXml(spec.title)}</text>`);

  if (showGrid) {
    const gridLines: string[] = [];
    for (const t of xTicks) {
      const x = xScale(t);
      gridLines.push(`<line x1="${x.toFixed(2)}" y1="${margin.top}" x2="${x.toFixed(2)}" y2="${margin.top + innerH}" stroke="#eaeaea"/>`);
    }
    for (const t of yTicks) {
      const y = yScale(t);
      gridLines.push(`<line x1="${margin.left}" y1="${y.toFixed(2)}" x2="${margin.left + innerW}" y2="${y.toFixed(2)}" stroke="#eaeaea"/>`);
    }
    elements.push(...gridLines);
  }

  if (showAxes) {
    elements.push(`<line x1="${margin.left}" y1="${margin.top + innerH}" x2="${margin.left + innerW}" y2="${margin.top + innerH}" stroke="#444" stroke-width="1.2"/>`);
    elements.push(`<line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + innerH}" stroke="#444" stroke-width="1.2"/>`);

    for (const t of xTicks) {
      const x = xScale(t);
      elements.push(`<line x1="${x.toFixed(2)}" y1="${margin.top + innerH}" x2="${x.toFixed(2)}" y2="${margin.top + innerH + 5}" stroke="#444"/>`);
      elements.push(`<text x="${x.toFixed(2)}" y="${margin.top + innerH + 18}" font-size="${small}" font-family="${font}" text-anchor="middle" fill="#444">${labelMarkup(tickText(t))}</text>`);
    }
    for (const [i, t] of yTicks.entries()) {
      const y = yScale(t);
      elements.push(`<line x1="${margin.left - 5}" y1="${y.toFixed(2)}" x2="${margin.left}" y2="${y.toFixed(2)}" stroke="#444"/>`);
      elements.push(`<text x="${margin.left - 9}" y="${(y + 4).toFixed(2)}" font-size="${small}" font-family="${font}" text-anchor="end" fill="#444">${yText[i]}</text>`);
    }
    if (spec.xAxis.label) {
      elements.push(`<text x="${margin.left + innerW / 2}" y="${height - 9}" text-anchor="middle" font-size="${fontSize + 1}" font-family="${font}" fill="#222">${escapeXml(labelMarkup(spec.xAxis.label))}</text>`);
    }
    if (spec.yAxis.label) {
      elements.push(`<text x="17" y="${margin.top + innerH / 2}" text-anchor="middle" font-size="${fontSize + 1}" font-family="${font}" fill="#222" transform="rotate(-90 17 ${margin.top + innerH / 2})">${escapeXml(labelMarkup(spec.yAxis.label))}</text>`);
    }
  }

  // Draw series.
  // Scatter data is drawn as markers below, never joined by lines.
  const numSeries = spec.type === "scatter" ? 0 : rows[0]?.series.length ?? 0;
  for (let s = 0; s < numSeries; s++) {
    const { color, dash } = styleOf(s);
    const path: string[] = [];
    let started = false;
    for (const r of rows) {
      const yv = r.series[s]?.y;
      if (yv === undefined || !Number.isFinite(yv)) {
        // A gap starts a new segment; "Z" would draw a false line back to the start.
        started = false;
        continue;
      }
      const x = xScale(r.x);
      const y = yScale(yv);
      path.push(`${started ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`);
      started = true;
    }
    if (path.length > 0) {
      elements.push(`<path d="${path.join(" ")}" fill="none" stroke="${color}" stroke-width="2"${dash ? ` stroke-dasharray="${dash}"` : ""} stroke-linejoin="round" clip-path="url(#${clipId})"/>`);
    }
  }

  for (const p of points) {
    const x = xScale(p.x), y = yScale(p.y);
    if (Number.isFinite(p.yerr) && p.yerr) {
      const top = yScale(p.y + Math.abs(p.yerr!)), bottom = yScale(p.y - Math.abs(p.yerr!));
      elements.push(`<path d="M${x.toFixed(2)},${top.toFixed(2)} V${bottom.toFixed(2)} M${(x - 3).toFixed(2)},${top.toFixed(2)} H${(x + 3).toFixed(2)} M${(x - 3).toFixed(2)},${bottom.toFixed(2)} H${(x + 3).toFixed(2)}" stroke="#333" stroke-width="1" fill="none"/>`);
    }
    elements.push(`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="3.4" fill="#fff" stroke="#222" stroke-width="1.4"/>`);
  }
  rows2.forEach((row, k) => {
    const y = margin.top - rows2.length * 20 + k * 20 + 4;
    let x = margin.left + (innerW - row.reduce((w, it) => w + keyW(it), -18)) / 2;
    for (const it of row) {
      elements.push(it.marker ? `<circle cx="${(x + 13).toFixed(2)}" cy="${y}" r="3.4" fill="#fff" stroke="${it.color}" stroke-width="1.4"/>` : `<line x1="${x.toFixed(2)}" y1="${y}" x2="${(x + 26).toFixed(2)}" y2="${y}" stroke="${it.color}" stroke-width="2"${it.dash ? ` stroke-dasharray="${it.dash}"` : ""}/>`);
      elements.push(`<text x="${(x + 34).toFixed(2)}" y="${y + 4}" font-size="${fontSize}" font-family="${font}" text-anchor="start" fill="#222">${escapeXml(it.label)}</text>`);
      x += keyW(it);
    }
  });

  const clip = `<defs><clipPath id="${clipId}"><rect x="${margin.left}" y="${margin.top}" width="${innerW}" height="${innerH}"/></clipPath></defs>`;
  return italiciseVariables(renderScriptTspans(`<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">\n${clip}\n${elements.join("\n")}\n</svg>`));
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
