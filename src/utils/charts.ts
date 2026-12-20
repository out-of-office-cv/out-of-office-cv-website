import * as vega from "vega";
import { compile, type Config, type TopLevelSpec } from "vega-lite";
import type { GigCategory } from "../types";
import type { CategoryTotal, ColumnCell } from "./analytics";
import { categoryColourArray } from "./categoryColours";

// The charts are drawn at build time, where Vega has no canvas to measure text
// with and falls back to a wide guess. So nothing here is sized from Vega's
// own measurements: each layout has a fixed width, and the margins come from
// the label lengths and this average glyph width (in em) for the sans face.
const GLYPH_WIDTH = 0.5;
const TICK_AND_GAP = 12;
const LEGEND_WIDTH = 84;
// `labelLimit: 0` turns off truncation, which would cut labels at the over-wide
// estimate of their length.
const CATEGORY_AXIS = { title: null, labelLimit: 0 };

export interface ChartLayout {
  /** Width of the whole drawing, in SVG units. */
  width: number;
  /** Height of one category band. */
  step: number;
  fontSize: number;
  /** Break long category labels over two lines, and angle the column labels. */
  compact: boolean;
}

/** One drawing for wide containers and one for narrow; CSS shows the right one. */
export const CHART_LAYOUTS = {
  wide: { width: 1000, step: 22, fontSize: 12, compact: false },
  narrow: { width: 380, step: 32, fontSize: 11, compact: true },
} satisfies Record<string, ChartLayout>;

const textWidth = (characters: number, fontSize: number) =>
  Math.ceil(characters * fontSize * GLYPH_WIDTH);

const longest = (lines: string[]) => Math.max(0, ...lines.map((line) => line.length));

/** Breaks a long label into two lines at the space nearest its middle. */
export function wrapLabel(label: string): string {
  if (label.length <= 24) return label;
  const middle = label.length / 2;
  const spaces = Array.from(label.matchAll(/ /g), (match) => match.index);
  if (spaces.length === 0) return label;
  const at = spaces.reduce((best, i) =>
    Math.abs(i - middle) < Math.abs(best - middle) ? i : best,
  );
  return `${label.slice(0, at)}\n${label.slice(at + 1)}`;
}

/** The category axis for a layout: how to label a category, and the room the labels take. */
function categoryAxis(categories: GigCategory[], layout: ChartLayout) {
  const label = layout.compact ? wrapLabel : (category: string) => category;
  const lines = categories.flatMap((category) => label(category).split("\n"));
  return { label, margin: textWidth(longest(lines), layout.fontSize) + TICK_AND_GAP };
}

// Colours and fonts are the page's custom properties, so the drawings follow
// the stylesheet.
function config({ fontSize }: ChartLayout): Config {
  const ink = "var(--color-ink)";
  const ink2 = "var(--color-ink-2)";
  const rule = "var(--color-rule)";
  const sans = "var(--font-sans-stack)";
  return {
    // The charts are hidden from assistive technology; the data tables beside
    // them carry the same numbers.
    aria: false,
    background: "transparent",
    font: sans,
    axis: {
      labelColor: ink2,
      labelFont: sans,
      labelFontSize: fontSize,
      titleColor: ink,
      titleFont: sans,
      titleFontSize: fontSize + 1,
      titleFontWeight: 600,
      domainColor: rule,
      tickColor: rule,
      gridColor: rule,
      gridOpacity: 0.5,
    },
    legend: {
      labelColor: ink2,
      labelFont: sans,
      labelFontSize: fontSize,
      titleColor: ink,
      titleFont: sans,
      titleFontSize: fontSize,
      titleFontWeight: 600,
    },
    view: { stroke: "transparent" },
    style: {
      "guide-label": { fill: ink2, lineBreak: "\n" },
      "guide-title": { fill: ink },
      cell: { stroke: rule },
    },
  };
}

export function distributionSpec(data: CategoryTotal[], layout: ChartLayout): TopLevelSpec {
  const y = categoryAxis(
    data.map((d) => d.category),
    layout,
  );
  const values = data.map((d) => ({ category: y.label(d.category), count: d.count }));
  const categories = values.map((d) => d.category);
  const padding = { left: y.margin, right: 16, top: 5, bottom: 3 * layout.fontSize + 12 };
  return {
    $schema: "https://vega.github.io/schema/vega-lite/v6.json",
    data: { values },
    mark: "bar",
    encoding: {
      y: { field: "category", type: "nominal", sort: null, axis: CATEGORY_AXIS },
      x: {
        field: "count",
        type: "quantitative",
        axis: { title: "Gigs", tickMinStep: 1, tickCount: layout.compact ? 3 : 8 },
      },
      color: {
        field: "category",
        type: "nominal",
        scale: { domain: categories, range: categories.map((_, i) => categoryColourArray[i]) },
        legend: null,
      },
    },
    width: layout.width - padding.left - padding.right,
    height: { step: layout.step },
    autosize: "none",
    padding,
    config: config(layout),
  };
}

export function comparisonSpec<Col extends string>(
  cells: ColumnCell<Col>[],
  categoryOrder: GigCategory[],
  columnTitle: string,
  layout: ChartLayout,
): TopLevelSpec {
  const y = categoryAxis(categoryOrder, layout);
  const columnLabel = textWidth(longest(cells.map((c) => c.column)), layout.fontSize);
  const padding = {
    left: y.margin,
    right: LEGEND_WIDTH,
    top: 5,
    // Angled column labels need their height; level ones need a line, and
    // leave room for the axis title.
    bottom: layout.compact
      ? Math.ceil(columnLabel * Math.sin((40 * Math.PI) / 180)) + layout.fontSize + TICK_AND_GAP
      : 3 * layout.fontSize + 12,
  };
  return {
    $schema: "https://vega.github.io/schema/vega-lite/v6.json",
    data: { values: cells.map((cell) => ({ ...cell, category: y.label(cell.category) })) },
    mark: "rect",
    encoding: {
      y: {
        field: "category",
        type: "nominal",
        scale: { domain: categoryOrder.map(y.label) },
        sort: null,
        axis: CATEGORY_AXIS,
      },
      x: {
        field: "column",
        type: "nominal",
        axis: layout.compact
          ? { title: null, labelAngle: -40, labelAlign: "right", labelBaseline: "middle" }
          : { title: columnTitle, labelAngle: 0 },
      },
      color: {
        field: "proportion",
        type: "quantitative",
        scale: { scheme: "greens", domain: [0, 1] },
        legend: { title: "Share", format: ".0%" },
      },
    },
    width: layout.width - padding.left - padding.right,
    height: { step: layout.step },
    autosize: "none",
    padding,
    config: config(layout),
  };
}

export async function renderSvg(spec: TopLevelSpec): Promise<string> {
  const view = new vega.View(vega.parse(compile(spec).spec), { renderer: "none" });
  const svg = await view.toSVG();
  view.finalize();
  return svg;
}
