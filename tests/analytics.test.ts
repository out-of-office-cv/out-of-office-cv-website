import { describe, it, expect } from "vitest";
import { computeAnalytics, toMatrix, trends, type AnalyticsRow } from "../src/utils/analytics";

describe("computeAnalytics", () => {
  it("returns empty totals for empty input", () => {
    const result = computeAnalytics([]);
    expect(result.categoryTotals).toEqual([]);
    expect(result.byParty).toEqual([]);
    expect(result.byDecade).toEqual([]);
  });

  it("aggregates a single row across all three views", () => {
    const result = computeAnalytics([
      { category: "Legal & Judicial", partyGroup: "ALP", decade: "2010s" },
    ]);
    expect(result.categoryTotals).toEqual([{ category: "Legal & Judicial", count: 1 }]);
    expect(result.byParty).toEqual([
      {
        category: "Legal & Judicial",
        column: "ALP",
        count: 1,
        proportion: 1,
        columnTotal: 1,
      },
    ]);
    expect(result.byDecade).toEqual([
      {
        category: "Legal & Judicial",
        column: "2010s",
        count: 1,
        proportion: 1,
        columnTotal: 1,
      },
    ]);
  });

  it("sorts categoryTotals desc by count, ties broken alphabetically", () => {
    const result = computeAnalytics([
      { category: "Legal & Judicial", partyGroup: "ALP", decade: "2010s" },
      { category: "Legal & Judicial", partyGroup: "ALP", decade: "2010s" },
      { category: "Retired", partyGroup: "ALP", decade: "2010s" },
      { category: "Retired", partyGroup: "ALP", decade: "2010s" },
      {
        category: "Media, Communications & Public Relations",
        partyGroup: "ALP",
        decade: "2010s",
      },
    ]);
    expect(result.categoryTotals.map((t) => t.category)).toEqual([
      "Legal & Judicial",
      "Retired",
      "Media, Communications & Public Relations",
    ]);
  });

  it("computes per-column proportions that sum to 1 within float tolerance", () => {
    const result = computeAnalytics([
      { category: "Legal & Judicial", partyGroup: "ALP", decade: "2010s" },
      { category: "Legal & Judicial", partyGroup: "Liberal", decade: "2010s" },
      {
        category: "Media, Communications & Public Relations",
        partyGroup: "ALP",
        decade: "2020s",
      },
    ]);

    const sumPerColumn = (cells: { column: string; proportion: number }[]) => {
      const sums = new Map<string, number>();
      for (const c of cells) {
        sums.set(c.column, (sums.get(c.column) ?? 0) + c.proportion);
      }
      return sums;
    };

    for (const sum of sumPerColumn(result.byParty).values()) {
      expect(sum).toBeCloseTo(1, 10);
    }
    for (const sum of sumPerColumn(result.byDecade).values()) {
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it("ensures columnTotal matches sum of count over each column", () => {
    const result = computeAnalytics([
      { category: "Legal & Judicial", partyGroup: "ALP", decade: "2010s" },
      { category: "Legal & Judicial", partyGroup: "ALP", decade: "2010s" },
      {
        category: "Media, Communications & Public Relations",
        partyGroup: "ALP",
        decade: "2010s",
      },
      {
        category: "Media, Communications & Public Relations",
        partyGroup: "Liberal",
        decade: "2020s",
      },
    ]);

    const totalByCol = new Map<string, number>();
    for (const cell of result.byParty) {
      totalByCol.set(cell.column, (totalByCol.get(cell.column) ?? 0) + cell.count);
      expect(cell.columnTotal).toBe(
        result.byParty.filter((c) => c.column === cell.column).reduce((acc, c) => acc + c.count, 0),
      );
    }
    expect(totalByCol.get("ALP")).toBe(3);
    expect(totalByCol.get("Liberal")).toBe(1);
  });

  it("drops categories with zero gigs (impossible by construction — covered by empty input)", () => {
    // Placeholder: every row contributes a category, so no category can appear
    // with zero count in the output. The `categoryTotals: []` from empty input
    // already covers the "zero gigs across the dataset" case.
    const result = computeAnalytics([]);
    expect(result.categoryTotals).toEqual([]);
  });

  it("does not emit cells for column/category pairs with zero gigs", () => {
    const result = computeAnalytics([
      { category: "Legal & Judicial", partyGroup: "ALP", decade: "2010s" },
      { category: "Retired", partyGroup: "Liberal", decade: "2010s" },
    ]);
    // ALP has Legal but not Retired; Liberal has Retired but not Legal.
    expect(
      result.byParty.find((c) => c.column === "ALP" && c.category === "Retired"),
    ).toBeUndefined();
    expect(
      result.byParty.find((c) => c.column === "Liberal" && c.category === "Legal & Judicial"),
    ).toBeUndefined();
  });

  it("does not emit cells for party groups or decades with zero gigs", () => {
    const result = computeAnalytics([
      { category: "Legal & Judicial", partyGroup: "ALP", decade: "2010s" },
    ]);
    const partyColumns = new Set(result.byParty.map((c) => c.column));
    const decadeColumns = new Set(result.byDecade.map((c) => c.column));
    expect(partyColumns).toEqual(new Set(["ALP"]));
    expect(decadeColumns).toEqual(new Set(["2010s"]));
  });
});

describe("toMatrix and trends", () => {
  const row = (category: AnalyticsRow["category"], decade: string): AnalyticsRow => ({
    category,
    partyGroup: "ALP",
    decade,
  });
  // Legal: 3 of 4 gigs in the 1980s, 1 of 4 in the 2020s. Retired: the reverse.
  const rows = [
    ...Array.from({ length: 3 }, () => row("Legal & Judicial", "1980s")),
    row("Retired", "1980s"),
    row("Legal & Judicial", "2020s"),
    ...Array.from({ length: 3 }, () => row("Retired", "2020s")),
    row("Retired", "2000s"),
  ];
  const matrix = toMatrix(computeAnalytics(rows).byDecade);

  it("lists the columns in order with their totals", () => {
    expect(matrix.columns).toEqual([
      { name: "1980s", total: 4 },
      { name: "2000s", total: 1 },
      { name: "2020s", total: 4 },
    ]);
  });

  it("gives a share of zero where a column has no gigs in a category", () => {
    expect(matrix.share("Legal & Judicial", "1980s")).toBe(0.75);
    expect(matrix.share("Legal & Judicial", "2000s")).toBe(0);
    expect(matrix.cell("Legal & Judicial", "2000s")).toBeUndefined();
  });

  it("orders trends from the biggest rise to the biggest fall", () => {
    const result = trends(["Legal & Judicial", "Retired"], matrix);
    expect(result.map((t) => t.category)).toEqual(["Retired", "Legal & Judicial"]);
    expect(result[0].shares).toEqual([0.25, 1, 0.75]);
    expect(result[0].change).toBe(0.5);
    expect(result[1].change).toBe(-0.5);
  });
});
