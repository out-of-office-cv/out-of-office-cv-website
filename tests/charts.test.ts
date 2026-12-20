import { describe, it, expect } from "vitest";
import { GIG_CATEGORIES } from "../src/types";
import type { ColumnCell } from "../src/utils/analytics";
import {
  CHART_LAYOUTS,
  comparisonSpec,
  distributionSpec,
  renderSvg,
  wrapLabel,
} from "../src/utils/charts";

const totals = GIG_CATEGORIES.map((category, i) => ({ category, count: 100 - i }));
const escaped = (text: string) => text.replaceAll("&", "&amp;");

describe("wrapLabel", () => {
  it("leaves short labels on one line", () => {
    expect(wrapLabel("Legal & Judicial")).toBe("Legal & Judicial");
  });

  it("breaks long labels into two lines of similar length", () => {
    for (const category of GIG_CATEGORIES.filter((c) => c.length > 24)) {
      const lines = wrapLabel(category).split("\n");
      expect(lines).toHaveLength(2);
      expect(lines.join(" ")).toBe(category);
      expect(Math.max(...lines.map((line) => line.length))).toBeLessThan(category.length * 0.75);
    }
  });
});

describe("renderSvg", () => {
  it("draws the distribution at the layout's width with every label in full", async () => {
    const svg = await renderSvg(distributionSpec(totals, CHART_LAYOUTS.wide));
    expect(svg).toContain(`viewBox="0 0 ${CHART_LAYOUTS.wide.width} `);
    for (const category of GIG_CATEGORIES) {
      expect(svg).toContain(`>${escaped(category)}</text>`);
    }
  });

  it("wraps labels in the narrow layout", async () => {
    const svg = await renderSvg(distributionSpec(totals, CHART_LAYOUTS.narrow));
    const [first, second] = wrapLabel("Financial Services and Banking").split("\n");
    expect(svg).toContain(`>${first}</tspan>`);
    expect(svg).toContain(`>${second}</tspan>`);
  });

  it("draws one cell per category and column in the comparison", async () => {
    const cells: ColumnCell<string>[] = ["1990s", "2000s"].flatMap((column) =>
      totals.map(({ category, count }) => ({
        category,
        column,
        count,
        columnTotal: 1000,
        proportion: count / 1000,
      })),
    );
    const categories = totals.map((t) => t.category);
    const svg = await renderSvg(comparisonSpec(cells, categories, "Decade", CHART_LAYOUTS.wide));
    const marks = svg.slice(svg.indexOf("role-mark"), svg.indexOf("role-legend"));
    expect(marks.match(/<path /g)).toHaveLength(cells.length);
    expect(svg).toContain(">Decade</text>");
  });
});
