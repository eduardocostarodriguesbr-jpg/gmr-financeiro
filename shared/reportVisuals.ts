import {
  groupReport,
  summarize,
  type ReportRow,
  type ReportGroup,
  type ReportFilters,
  type Dimension,
  reportTypes,
} from "./reports.ts";
export type ChartKind = "line" | "donut" | "bar";
export type ChartMetric = "income" | "expense";
export const palette = [
  "#1257c9",
  "#0f8b8d",
  "#e5a22a",
  "#9b59b6",
  "#dc6155",
  "#557086",
  "#60a678",
  "#a1aabc",
];
export function timeline(
  rows: ReportRow[],
  filters: Pick<ReportFilters, "from" | "to">,
): { dimension: "day" | "month"; groups: ReportGroup[] } {
  const days =
    (Date.parse(filters.to + "T00:00:00Z") -
      Date.parse(filters.from + "T00:00:00Z")) /
    86400000;
  const dimension = days <= 62 ? "day" : "month",
    map = new Map(groupReport(rows, dimension).map((g) => [g.key, g]));
  const start = new Date(filters.from + "T00:00:00Z"),
    end = new Date(filters.to + "T00:00:00Z");
  if (dimension === "month") start.setUTCDate(1);
  const groups: ReportGroup[] = [];
  for (
    let d = start;
    d <= end;
    dimension === "day"
      ? d.setUTCDate(d.getUTCDate() + 1)
      : d.setUTCMonth(d.getUTCMonth() + 1)
  ) {
    const key = d.toISOString().slice(0, dimension === "day" ? 10 : 7),
      label =
        dimension === "day"
          ? key.slice(8) + "/" + key.slice(5, 7)
          : key.slice(5) + "/" + key.slice(0, 4);
    groups.push(
      map.get(key) || {
        key,
        label,
        income: 0,
        expense: 0,
        opening: 0,
        net: 0,
        count: 0,
      },
    );
  }
  return { dimension, groups };
}
export function distribution(groups: ReportGroup[], metric: ChartMetric) {
  const sorted = groups
    .filter((g) => g[metric] > 0)
    .sort((a, b) => b[metric] - a[metric]);
  const top = sorted
    .slice(0, 7)
    .map((g) => ({ ...g, value: g[metric], other: false }));
  if (sorted.length > 7) {
    const rest = sorted.slice(7);
    top.push({
      key: "__other_chart__",
      label: `Outros (${rest.length} grupos)`,
      ...summarize([]),
      income: rest.reduce((n, g) => n + g.income, 0),
      expense: rest.reduce((n, g) => n + g.expense, 0),
      value: rest.reduce((n, g) => n + g[metric], 0),
      other: true,
    });
  }
  return top;
}
export function monthlyComparison(rows: ReportRow[]): (string | number)[][] {
  const months = [
    ...new Set(rows.map((r) => r.movement_date.slice(0, 7))),
  ].sort();
  const map = new Map<
    string,
    { label: string[]; values: Map<string, number> }
  >();
  for (const r of rows) {
    const key = JSON.stringify([
      r.box_id,
      r.type,
      r.category_id,
      r.subcategory_id || null,
    ]);
    let item = map.get(key);
    if (!item) {
      item = {
        label: [
          r.box_name || "Não apropriado",
          reportTypes[r.type],
          r.category_name || "Sem categoria",
          r.subcategory_name || "—",
        ],
        values: new Map(),
      };
      map.set(key, item);
    }
    const m = r.movement_date.slice(0, 7);
    item.values.set(
      m,
      (item.values.get(m) || 0) +
        (r.type === "expense" ? -r.amount_cents : r.amount_cents),
    );
  }
  return [
    [
      "Ministério",
      "Tipo",
      "Categoria",
      "Subcategoria",
      ...months.map((m) => m.slice(5) + "/" + m.slice(0, 4)),
      "Total (R$)",
    ],
    ...[...map.values()]
      .sort((a, b) => a.label.join().localeCompare(b.label.join(), "pt-BR"))
      .map((g) => [
        ...g.label,
        ...months.map((m) => (g.values.get(m) || 0) / 100),
        [...g.values.values()].reduce((a, b) => a + b, 0) / 100,
      ]),
  ];
}
export function periodAverages(
  rows: ReportRow[],
  filters: Pick<ReportFilters, "from" | "to">,
) {
  const from = filters.from.split("-").map(Number),
    to = filters.to.split("-").map(Number);
  const months = (to[0] - from[0]) * 12 + to[1] - from[1] + 1;
  const totals = summarize(rows);
  return {
    months,
    income: Math.round(totals.income / months),
    expense: Math.round(totals.expense / months),
  };
}
