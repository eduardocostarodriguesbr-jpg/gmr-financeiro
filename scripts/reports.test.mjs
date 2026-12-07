import test from "node:test";
import {
  timeline,
  distribution,
  monthlyComparison,
  periodAverages,
} from "../shared/reportVisuals.ts";
import assert from "node:assert/strict";
import {
  summarize,
  groupReport,
  filterReport,
  reportCsv,
  validateReportData,
} from "../shared/reports.ts";
const row = {
  id: "op",
  number: 1,
  type: "income",
  movement_date: "2026-12-07",
  description: "Teste",
  amount_cents: 10001,
  account_id: "a",
  account_name: "Banco",
  box_id: "b",
  box_name: "Igreja",
  category_id: "c",
  category_name: "Ofertas",
  payment_method: "pix",
  source_batch_id: "batch",
  member_id: null,
  member_name: null,
  member_number: null,
};
const filters = {
  from: "2026-12-01",
  to: "2026-12-31",
  account_id: "",
  box_id: "",
  category_id: "",
  type: "",
  payment_method: "",
  member: "",
  worship_only: "",
  group: "",
  key: "",
};
test("totais em centavos separam aberturas e preservam centavos", () => {
  assert.deepEqual(
    summarize([
      row,
      { ...row, type: "expense", amount_cents: 1 },
      { ...row, type: "opening", amount_cents: -300 },
    ]),
    { income: 10001, expense: 1, opening: -300, net: 10000, count: 3 },
  );
  assert.throws(() => summarize([{ ...row, amount_cents: 0.1 }]));
  assert.throws(() =>
    summarize([{ ...row, amount_cents: Number.MAX_SAFE_INTEGER }, row]),
  );
});
test("agrupar por IDs não mistura nomes iguais e reconcilia totais", () => {
  const rows = [
    row,
    { ...row, id: "2", box_id: "b2" },
    { ...row, id: "3", type: "expense", amount_cents: 20 },
  ];
  const groups = groupReport(rows, "ministry");
  assert.equal(groups.length, 2);
  assert.equal(
    groups.reduce((n, g) => n + g.net, 0),
    summarize(rows).net,
  );
});
test("cultos distinguem data e lote e membros não informados", () => {
  const rows = [
    row,
    { ...row, movement_date: "2026-12-08" },
    { ...row, source_batch_id: "batch2" },
  ];
  assert.equal(groupReport(rows, "worship").length, 3);
  assert.equal(groupReport(rows, "member")[0].label, "Não informado");
});
test("filtros combinados e detalhamento usam o mesmo conjunto", () => {
  const rows = [
    row,
    { ...row, id: "2", box_id: "x" },
    { ...row, id: "3", type: "expense" },
  ];
  const f = {
    ...filters,
    box_id: "b",
    type: "income",
    group: "method",
    key: "pix",
  };
  assert.deepEqual(filterReport(rows, f), [row]);
  assert.equal(filterReport(rows, { ...f, member: "outro" }).length, 0);
});
test("CSV preserva caracteres, casas decimais e bloqueia fórmulas", () => {
  const csv = reportCsv(
    [{ ...row, description: '=HYPERLINK("ruim")\nç;"', amount_cents: 10001 }],
    false,
  );
  assert(csv.startsWith("\ufeff"));
  assert(csv.includes('"100,01"'));
  assert(csv.includes("'=HYPERLINK"));
  assert(!csv.includes("ID do membro"));
  assert(reportCsv([row], true).includes("ID do membro"));
});
test("gráficos completam dias sem movimento e preservam resultados negativos", () => {
  const t = timeline(
    [
      row,
      {
        ...row,
        type: "expense",
        amount_cents: 20000,
        movement_date: "2026-12-08",
      },
    ],
    { from: "2026-12-06", to: "2026-12-09" },
  );
  assert.equal(t.dimension, "day");
  assert.equal(t.groups.length, 4);
  assert.equal(t.groups[0].income, 0);
  assert.equal(t.groups[2].net, -20000);
  const m = timeline([row], { from: "2026-10-01", to: "2026-12-31" });
  assert.equal(m.dimension, "month");
  assert.equal(m.groups.length, 3);
  assert.equal(m.groups[0].count, 0);
});
test("rosca reconcilia Outros e exclui grupos sem valor positivo", () => {
  const groups = Array.from({ length: 12 }, (_, i) => ({
    key: String(i),
    label: String(i),
    income: i * 100,
    expense: 0,
    opening: 0,
    count: 1,
    net: i * 100,
  }));
  const slices = distribution(groups, "income");
  assert.equal(slices.length, 8);
  assert(slices.at(-1).other);
  assert.equal(
    slices.reduce((n, g) => n + g.value, 0),
    groups.reduce((n, g) => n + g.income, 0),
  );
  assert.deepEqual(distribution(groups, "expense"), []);
});
test("comparativo distingue subcategorias e médias incluem meses vazios", () => {
  const matrix = monthlyComparison([
    row,
    {
      ...row,
      type: "expense",
      amount_cents: 201,
      subcategory_id: "sub",
      subcategory_name: "Manutenção",
    },
  ]);
  assert.equal(matrix.length, 3);
  assert.equal(matrix.find((r) => r[3] === "Manutenção").at(-1), -2.01);
  const averages = periodAverages([row], {
    from: "2026-10-01",
    to: "2026-12-31",
  });
  assert.equal(averages.months, 3);
  assert.equal(averages.income, 3334);
});
test("contrato rejeita respostas incompletas e valores inválidos", () => {
  const data = {
    rows: [row],
    position: null,
    options: { accounts: [], ministries: [], categories: [], members: [] },
    member_access: true,
    snapshot: "x",
    generated_at: "2026-12-07T00:00:00Z",
    filters,
  };
  assert.equal(validateReportData(data), data);
  assert.throws(() =>
    validateReportData({
      ...data,
      rows: [{ ...row, movement_date: undefined }],
    }),
  );
  assert.throws(() => validateReportData({ ...data, options: {} }));
});
