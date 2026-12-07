export type ReportRow = {
  id: string;
  number: number;
  type: "income" | "expense" | "opening";
  movement_date: string;
  description: string;
  amount_cents: number;
  account_id: string;
  account_name: string;
  box_id: string | null;
  box_name: string | null;
  category_id: string | null;
  category_name: string | null;
  subcategory_id?: string | null;
  subcategory_name?: string | null;
  payment_method: string | null;
  source_batch_id: string | null;
  member_id: string | null;
  member_name: string | null;
  member_number: string | null;
};
export type Dimension =
  "day" | "month" | "ministry" | "category" | "worship" | "member" | "method";
export type ReportFilters = {
  from: string;
  to: string;
  account_id: string;
  box_id: string;
  category_id: string;
  type: string;
  payment_method: string;
  member: string;
  worship_only: string;
  group: string;
  key: string;
};
export type ReportGroup = {
  key: string;
  label: string;
  income: number;
  expense: number;
  opening: number;
  count: number;
  net: number;
};
export type ReportData = {
  rows: ReportRow[];
  position: { initial: number; final: number } | null;
  options: {
    accounts: { id: string; name: string }[];
    ministries: { id: string; name: string }[];
    categories: { id: string; name: string }[];
    members: { id: string; name: string }[];
  };
  member_access: boolean;
  snapshot: string;
  generated_at: string;
  filters: ReportFilters;
};
export const reportMoney = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    v / 100,
  );
export const reportDate = (v: string) => v.split("-").reverse().join("/");
export const reportTypes: Record<string, string> = {
  income: "Entrada",
  expense: "Saída",
  opening: "Saldo de abertura",
};
export const reportMethods: Record<string, string> = {
  cash: "Dinheiro",
  pix: "Pix",
  credit: "Crédito",
  debit: "Débito",
};
export const reportPanels = {
  month: "Visão geral",
  ministry: "Ministérios",
  category: "Categorias",
  worship: "Cultos",
  member: "Membros",
};
export function memberKey(r: ReportRow) {
  return r.member_id || r.member_number || "__none";
}
export function groupIdentity(
  r: ReportRow,
  dimension: Dimension,
): [string, string] {
  switch (dimension) {
    case "day": return [r.movement_date,reportDate(r.movement_date)];
    case "month": {
      const m = r.movement_date.slice(0, 7);
      return [m, m.slice(5) + "/" + m.slice(0, 4)];
    }
    case "ministry":
      return [r.box_id || "__none", r.box_name || "Não apropriado"];
    case "category":
      return [r.category_id || "__none", r.category_name || "Sem categoria"];
    case "worship":
      return [
        r.source_batch_id
          ? r.movement_date + "|" + r.source_batch_id
          : "__none",
        r.source_batch_id
          ? `${reportDate(r.movement_date)} · lote ${r.source_batch_id.slice(0, 8)}`
          : "Fora de lote de culto",
      ];
    case "member":
      return [
        memberKey(r),
        memberKey(r) === "__none"
          ? "Não informado"
          : `${r.member_id || r.member_number} - ${r.member_name || "Nome não registrado"}`,
      ];
    case "method":
      return [
        r.payment_method || "__none",
        reportMethods[r.payment_method || ""] || "Não informado",
      ];
  }
}
function add(a: number, b: number) {
  const v = a + b;
  if (!Number.isSafeInteger(v))
    throw new Error("Total fora do limite seguro de cálculo.");
  return v;
}
export function summarize(rows: ReportRow[]) {
  let income = 0,
    expense = 0,
    opening = 0;
  for (const r of rows) {
    if (!Number.isSafeInteger(r.amount_cents))
      throw new Error("Valor financeiro inválido no relatório.");
    if (r.type === "income") income = add(income, r.amount_cents);
    else if (r.type === "expense") expense = add(expense, r.amount_cents);
    else opening = add(opening, r.amount_cents);
  }
  return {
    income,
    expense,
    opening,
    net: add(income, -expense),
    count: rows.length,
  };
}
export function groupReport(
  rows: ReportRow[],
  dimension: Dimension,
): ReportGroup[] {
  const map = new Map<string, ReportRow[]>(),
    labels = new Map<string, string>();
  for (const row of rows) {
    const [key, label] = groupIdentity(row, dimension);
    const list = map.get(key) || [];
    list.push(row);
    map.set(key, list);
    if (!labels.has(key)) labels.set(key, label);
  }
  return Array.from(map, ([key, list]) => ({
    key,
    label: labels.get(key)!,
    ...summarize(list),
  })).sort((a, b) =>
    dimension === "month"
      ? a.key.localeCompare(b.key)
      : b.income + b.expense - a.income - a.expense ||
        a.label.localeCompare(b.label, "pt-BR"),
  );
}
export function filterReport(rows: ReportRow[], f: ReportFilters) {
  return rows.filter(
    (r) =>
      (!f.account_id || r.account_id === f.account_id) &&
      (!f.box_id || r.box_id === f.box_id) &&
      (!f.category_id || r.category_id === f.category_id) &&
      (!f.type || r.type === f.type) &&
      (!f.payment_method || r.payment_method === f.payment_method) &&
      (!f.member || memberKey(r) === f.member) &&
      (!f.worship_only || !!r.source_batch_id) &&
      (!f.group || groupIdentity(r, f.group as Dimension)[0] === f.key),
  );
}
export function validateReportData(v: unknown): ReportData {
  const d = v as ReportData;
  if (
    !d ||
    !Array.isArray(d.rows) ||
    !(
      d.position === null ||
      (d.position &&
        Number.isSafeInteger(d.position.initial) &&
        Number.isSafeInteger(d.position.final))
    ) ||
    typeof d.snapshot !== "string" ||
    typeof d.member_access !== "boolean" ||
    typeof d.generated_at !== "string" ||
    !d.filters ||
    ![
      "from",
      "to",
      "account_id",
      "box_id",
      "category_id",
      "type",
      "payment_method",
      "member",
      "worship_only",
      "group",
      "key",
    ].every((k) => typeof d.filters[k as keyof ReportFilters] === "string") ||
    !d.options ||
    !["accounts", "ministries", "categories", "members"].every(
      (k) =>
        Array.isArray(d.options[k as keyof ReportData["options"]]) &&
        d.options[k as keyof ReportData["options"]].every(
          (x) => !!x && typeof x.id === "string" && typeof x.name === "string",
        ),
    ) ||
    !d.rows.every(
      (r) =>
        r &&
        typeof r.id === "string" &&
        Number.isSafeInteger(r.number) &&
        ["income", "expense", "opening"].includes(r.type) &&
        /^\d{4}-\d{2}-\d{2}$/.test(r.movement_date) &&
        typeof r.description === "string" &&
        Number.isSafeInteger(r.amount_cents) &&
        typeof r.account_name === "string" &&
        typeof r.account_id === "string" &&
        [
          r.box_id,
          r.category_id,
          r.box_name,
          r.category_name,
          r.member_name,
          r.member_number,
          r.member_id,
          r.source_batch_id,
          r.payment_method,
        ].every((x) => x === null || typeof x === "string"),
    )
  )
    throw new Error(
      "Resposta incompatível com os relatórios. Tente novamente.",
    );
  summarize(d.rows);
  return d;
}
export function csvCell(value: unknown) {
  let s = String(value ?? "");
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
export function detailTable(
  rows: ReportRow[],
  members: boolean,
): (string | number)[][] {
  return [
    [
      "Número",
      "Data",
      "Tipo",
      "Descrição",
      "Conta",
      "Ministério",
      "Categoria",
      "Forma de recebimento",
      "Valor (R$)",
      "Lote do culto",
      "Subcategoria",
      ...(members ? ["ID do membro", "Nome do membro"] : []),
    ],
    ...rows.map((r) => [
      r.number,
      reportDate(r.movement_date),
      reportTypes[r.type],
      r.description,
      r.account_name,
      r.box_name || "Não apropriado",
      r.category_name || "Sem categoria",
      reportMethods[r.payment_method || ""] || "Não informado",
      r.amount_cents / 100,
      r.source_batch_id || "",
      r.subcategory_name || "",
      ...(members
        ? [
            r.member_id || r.member_number || "Não informado",
            r.member_name || "Não informado",
          ]
        : []),
    ]),
  ];
}
export function reportCsv(rows: ReportRow[], members: boolean) {
  return (
    "\ufeff" +
    detailTable(rows, members)
      .map((r, i) =>
        r
          .map((c, j) =>
            i > 0 && j === 8
              ? '"' + Number(c).toFixed(2).replace(".", ",") + '"'
              : csvCell(c),
          )
          .join(";"),
      )
      .join("\r\n")
  );
}
