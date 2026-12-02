import {
  isUninformedMember,
  resolveMember,
  type Member,
} from "./memberData.ts";
import { parseCents } from "../src/money.ts";
export const MAX_WORSHIP_ROWS = 100;
export const WORSHIP_FIELDS = [
  "date",
  "ministry",
  "category",
  "subcategory",
  "value",
  "method",
  "member",
  "details",
] as const;
export type WorshipField = (typeof WORSHIP_FIELDS)[number];
export type WorshipRow = Record<WorshipField, string>;
export type Reference = {
  id: string;
  name: string;
  active: number;
  type?: string;
  movement_type?: string;
  all_boxes?: number;
  box_ids?: string[];
  category_id?: string;
};
export type WorshipOptions = {
  accounts: Reference[];
  ministries: Reference[];
  categories: Reference[];
  subcategories: Reference[];
  members: Member[];
};
export type NormalizedContribution = {
  movement_date: string;
  account_id: string;
  account_name: string;
  box_id: string;
  box_name: string;
  category_id: string;
  category_name: string;
  subcategory_id: string | null;
  subcategory_name: string | null;
  amount_cents: number;
  payment_method: "pix" | "cash";
  member_number: string | null;
  member_id: string | null;
  member_name: string | null;
  contribution_details: string;
  description: string;
};
export type WorshipValidation = {
  line: number;
  errors: Partial<Record<WorshipField, string>>;
  entry?: NormalizedContribution;
};
export const blankContribution = (date = ""): WorshipRow => ({
  date,
  ministry: "",
  category: "",
  subcategory: "",
  value: "",
  method: "",
  member: "",
  details: "",
});
export function contributionDescription(
  details: string,
  member: string | null,
  fallback: string,
  memberName?: string | null,
) {
  return (
    [
      details,
      member ? "Membro " + member + (memberName ? " — " + memberName : "") : "",
    ]
      .filter(Boolean)
      .join(" - ") || fallback
  );
}
export function contributionDate(value: string): string | null {
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  const iso = br ? `${br[3]}-${br[2]}-${br[1]}` : value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const time = Date.parse(iso + "T12:00:00Z");
  return Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === iso
    ? iso
    : null;
}
const nameKey = (v: string) =>
  v.normalize("NFC").trim().toLocaleLowerCase("pt-BR");
function reference(value: string, rows: Reference[]) {
  const exact = rows.find((r) => r.id === value && r.active);
  if (exact) return exact;
  const found = rows.filter(
    (r) => r.active && nameKey(r.name) === nameKey(value),
  );
  return found.length === 1 ? found[0] : undefined;
}
export function validateContributions(
  rows: unknown,
  options: WorshipOptions,
  bankId: string,
  cashId: string,
): WorshipValidation[] {
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_WORSHIP_ROWS)
    throw new Error(`Inclua de 1 a ${MAX_WORSHIP_ROWS} linhas por lote.`);
  return rows.map((input, index) => {
    const errors: WorshipValidation["errors"] = {},
      raw = blankContribution();
    for (const field of WORSHIP_FIELDS) {
      const value =
        input && typeof input === "object" ? input[field] : undefined;
      if (value != null && typeof value !== "string")
        errors[field] = "Informe texto neste campo.";
      raw[field] = typeof value === "string" ? value.trim() : "";
    }
    const date = contributionDate(raw.date);
    if (!date) errors.date = "Informe uma data válida (DD/MM/AAAA).";
    const ministry = reference(raw.ministry, options.ministries);
    if (!ministry)
      errors.ministry =
        "Ministério inexistente, inativo ou fora do seu acesso.";
    const category = reference(raw.category, options.categories);
    if (!category) errors.category = "Categoria inexistente ou inativa.";
    else if (
      category.movement_type !== "income" &&
      category.movement_type !== "both"
    )
      errors.category = "Esta categoria não aceita entradas.";
    else if (
      ministry &&
      category.all_boxes === 0 &&
      !category.box_ids?.includes(ministry.id)
    )
      errors.category = "Categoria não disponível para este ministério.";
    const sub =
      raw.subcategory && category
        ? reference(
            raw.subcategory,
            options.subcategories.filter((s) => s.category_id === category.id),
          )
        : undefined;
    if (raw.subcategory && !sub)
      errors.subcategory =
        "Subcategoria inexistente, inativa ou incompatível com a categoria.";
    const amount = parseCents(raw.value);
    if (
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      amount > 100_000_000_000
    )
      errors.value = "Informe um valor positivo válido no padrão brasileiro.";
    const method = ["pix"].includes(nameKey(raw.method))
      ? "pix"
      : ["cash", "dinheiro", "dinheiro físico", "dinheiro fisico"].includes(
            nameKey(raw.method),
          )
        ? "cash"
        : null;
    if (!method) errors.method = "Selecione PIX ou dinheiro físico.";
    const account = method
      ? options.accounts.find(
          (a) => a.id === (method === "pix" ? bankId : cashId) && a.active,
        )
      : undefined;
    if (
      method &&
      (!account || account.type !== (method === "pix" ? "bank" : "cash"))
    )
      errors.method =
        method === "pix"
          ? "Selecione uma conta bancária ativa para PIX no início do lote."
          : "Selecione uma conta de espécie ativa no início do lote.";
    const member = resolveMember(raw.member, options.members);
    if (!isUninformedMember(raw.member) && !member)
      errors.member =
        "Membro não cadastrado ou inativo. Selecione o ID e nome ou Não informado.";
    if (raw.details.length > 1000)
      errors.details = "Use no máximo 1.000 caracteres nos detalhes.";
    const result: WorshipValidation = { line: index + 1, errors };
    if (
      !Object.keys(errors).length &&
      ministry &&
      category &&
      account &&
      method &&
      date
    ) {
      result.entry = {
        movement_date: date,
        account_id: account.id,
        account_name: account.name,
        box_id: ministry.id,
        box_name: ministry.name,
        category_id: category.id,
        category_name: category.name,
        subcategory_id: sub?.id ?? null,
        subcategory_name: sub?.name ?? null,
        amount_cents: amount,
        payment_method: method,
        member_number: member?.id ?? null,
        member_id: member?.id ?? null,
        member_name: member?.name ?? null,
        contribution_details: raw.details,
        description: contributionDescription(
          raw.details,
          member?.id ?? null,
          category.name + (sub ? " / " + sub.name : ""),
          member?.name ?? null,
        ),
      };
    }
    return result;
  });
}
// Quoted fields, semicolons/tabs inside quotes, embedded newlines, escaped quotes and BOM.
export function parseDelimited(
  input: string,
  delimiter: string,
  maxRows = MAX_WORSHIP_ROWS,
): string[][] {
  if (input.length > 1_048_576)
    throw new Error("O arquivo ou a colagem excede 1 MB.");
  const text = input.replace(/^\uFEFF/, ""),
    rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false,
    closed = false;
  const finishCell = () => {
    row.push(cell);
    cell = "";
    closed = false;
  };
  const finishRow = () => {
    finishCell();
    if (row.some((v) => v.trim() !== "")) rows.push(row);
    row = [];
    if (rows.length > maxRows + 1)
      throw new Error(`O limite é de ${maxRows} linhas por lote.`);
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += c;
      continue;
    }
    if (c === delimiter) {
      finishCell();
      continue;
    }
    if (c === "\r" || c === "\n") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      finishRow();
      continue;
    }
    if (c === '"') {
      if (cell || closed)
        throw new Error("Aspas inválidas. Use o modelo CSV fornecido.");
      quoted = true;
      continue;
    }
    if (closed) {
      if (c === " " || c === "\t") continue;
      throw new Error("Conteúdo inesperado após um campo entre aspas.");
    }
    cell += c;
  }
  if (quoted) throw new Error("Existe um campo com aspas não fechadas.");
  if (cell || row.length || closed) finishRow();
  return rows;
}
const header = [
  "data",
  "conta",
  "categoria",
  "subcategoria",
  "valor",
  "forma",
  "numero_membro",
  "detalhes",
];
export const WORSHIP_CSV_HEADER = header.join(";");
export function importContributions(
  text: string,
  format: "csv" | "clipboard",
): WorshipRow[] {
  const matrix = parseDelimited(text, format === "csv" ? ";" : "\t");
  if (!matrix.length) throw new Error("Não há linhas para importar.");
  let order = header;
  const first = matrix[0]
    .map(nameKey)
    .map((h) => (h === "ministerio" || h === "ministério" ? "conta" : h));
  if (format === "csv" || first[0] === "data") {
    if (
      first.length !== 8 ||
      new Set(first).size !== 8 ||
      header.some((h) => !first.includes(h))
    )
      throw new Error(
        "Cabeçalho inválido. Use as 8 colunas do modelo fornecido.",
      );
    order = first;
    matrix.shift();
  }
  if (!matrix.length || matrix.length > MAX_WORSHIP_ROWS)
    throw new Error(`Inclua de 1 a ${MAX_WORSHIP_ROWS} linhas por lote.`);
  return matrix.map((values, index) => {
    if (values.length !== 8)
      throw new Error(
        `Linha ${index + 1}: são esperadas 8 colunas; recebidas ${values.length}.`,
      );
    const row = blankContribution();
    WORSHIP_FIELDS.forEach((field, i) => {
      row[field] = values[order.indexOf(header[i])] ?? "";
    });
    return row;
  });
}
