import type { GigCategory } from "../types";
import type { PartyGroup } from "./pollie";

export interface AnalyticsRow {
  category: GigCategory;
  partyGroup: PartyGroup;
  decade: string;
}

export interface CategoryTotal {
  category: GigCategory;
  count: number;
}

export interface ColumnCell<Col extends string> {
  category: GigCategory;
  column: Col;
  count: number;
  proportion: number;
  columnTotal: number;
}

export interface AnalyticsData {
  categoryTotals: CategoryTotal[];
  byParty: ColumnCell<PartyGroup>[];
  byDecade: ColumnCell<string>[];
}

function buildColumnCells<Col extends string>(
  rows: AnalyticsRow[],
  columnOf: (row: AnalyticsRow) => Col,
  categoryOrder: GigCategory[],
): ColumnCell<Col>[] {
  const counts = new Map<Col, Map<GigCategory, number>>();
  const columnTotals = new Map<Col, number>();

  for (const row of rows) {
    const col = columnOf(row);
    const inner = counts.get(col) ?? new Map<GigCategory, number>();
    inner.set(row.category, (inner.get(row.category) ?? 0) + 1);
    counts.set(col, inner);
    columnTotals.set(col, (columnTotals.get(col) ?? 0) + 1);
  }

  const columns = Array.from(counts.keys()).sort((a, b) => String(a).localeCompare(String(b)));

  const cells: ColumnCell<Col>[] = [];
  for (const col of columns) {
    const total = columnTotals.get(col)!;
    const inner = counts.get(col)!;
    for (const category of categoryOrder) {
      const count = inner.get(category) ?? 0;
      if (count === 0) continue;
      cells.push({
        category,
        column: col,
        count,
        columnTotal: total,
        proportion: count / total,
      });
    }
  }

  return cells;
}

export function computeAnalytics(rows: AnalyticsRow[]): AnalyticsData {
  const categoryCounts = new Map<GigCategory, number>();
  for (const row of rows) {
    categoryCounts.set(row.category, (categoryCounts.get(row.category) ?? 0) + 1);
  }

  const categoryTotals: CategoryTotal[] = Array.from(categoryCounts.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.category.localeCompare(b.category);
    });

  const categoryOrder = categoryTotals.map((t) => t.category);

  return {
    categoryTotals,
    byParty: buildColumnCells(rows, (r) => r.partyGroup, categoryOrder),
    byDecade: buildColumnCells(rows, (r) => r.decade, categoryOrder),
  };
}

export interface ShareMatrix<Col extends string> {
  /** In the order the cells list them. */
  columns: { name: Col; total: number }[];
  cell(category: GigCategory, column: Col): ColumnCell<Col> | undefined;
  /** The column's share for a category; 0 where it has no gigs. */
  share(category: GigCategory, column: Col): number;
}

/** Indexes a list of cells for lookup by category and column. */
export function toMatrix<Col extends string>(cells: ColumnCell<Col>[]): ShareMatrix<Col> {
  const totals = new Map(cells.map((c) => [c.column, c.columnTotal]));
  const lookup = new Map(cells.map((c) => [`${c.category}|${c.column}`, c]));
  const cell = (category: GigCategory, column: Col) => lookup.get(`${category}|${column}`);
  return {
    columns: Array.from(totals, ([name, total]) => ({ name, total })),
    cell,
    share: (category, column) => cell(category, column)?.proportion ?? 0,
  };
}

export interface Trend {
  category: GigCategory;
  /** One share per column, in column order. */
  shares: number[];
  /** Last share minus first. */
  change: number;
}

/** Each category's share across the columns, from the biggest rise to the biggest fall. */
export function trends<Col extends string>(
  categories: GigCategory[],
  matrix: ShareMatrix<Col>,
): Trend[] {
  return categories
    .map((category) => {
      const shares = matrix.columns.map((column) => matrix.share(category, column.name));
      return { category, shares, change: (shares.at(-1) ?? 0) - (shares[0] ?? 0) };
    })
    .toSorted((a, b) => b.change - a.change);
}
