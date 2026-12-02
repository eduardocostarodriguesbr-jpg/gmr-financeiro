import { parseDelimited } from "./worship.ts";
import { memberKey, normalizeMember, type Member } from "./memberData.ts";
export const MAX_MEMBER_IMPORT = 500;
export const MEMBER_CSV_HEADER = "id;nome";
export type MemberImportRow = { id: string; name: string };
export type MemberImportCheck = {
  line: number;
  id: string;
  name: string;
  action: "create" | "update" | "skip";
  before: Member | null;
  errors: string[];
};
export function parseMembersCsv(text: string): MemberImportRow[] {
  const rows = parseDelimited(text, ";", MAX_MEMBER_IMPORT);
  const header = rows.shift()?.map((s) => memberKey(s));
  if (
    !header ||
    header.length !== 2 ||
    new Set(header).size !== 2 ||
    !header.includes("id") ||
    !header.includes("nome")
  )
    throw new Error("Use o modelo CSV com as colunas id;nome.");
  if (!rows.length || rows.length > MAX_MEMBER_IMPORT)
    throw new Error(`Inclua de 1 a ${MAX_MEMBER_IMPORT} membros por arquivo.`);
  return rows.map((row, i) => {
    if (row.length !== 2)
      throw new Error(`Linha ${i + 1}: são esperadas 2 colunas.`);
    return { id: row[header.indexOf("id")], name: row[header.indexOf("nome")] };
  });
}
export function validateMemberImport(
  rows: unknown,
  current: Member[],
  allowUpdates: boolean,
): MemberImportCheck[] {
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_MEMBER_IMPORT)
    throw new Error(
      `Inclua de 1 a ${MAX_MEMBER_IMPORT} membros por importação.`,
    );
  const seen = new Set<string>();
  return rows.map((raw, line) => {
    let member: MemberImportRow = {
      id: typeof raw?.id === "string" ? raw.id : "",
      name: typeof raw?.name === "string" ? raw.name : "",
    };
    const errors: string[] = [];
    try {
      member = normalizeMember(raw);
    } catch (e) {
      errors.push((e as Error).message);
    }
    const key = memberKey(member.id);
    if (seen.has(key)) errors.push("ID repetido neste arquivo.");
    seen.add(key);
    const before = current.find((m) => memberKey(m.id) === key) ?? null;
    let action: MemberImportCheck["action"] = "create";
    if (before) {
      member.id = before.id;
      if (!before.active)
        errors.push("Membro inativo. Reative no cadastro antes de importar.");
      if (before.name === member.name) action = "skip";
      else {
        action = "update";
        if (!allowUpdates)
          errors.push(
            "ID já cadastrado com outro nome. Habilite a atualização de nomes ou corrija a linha.",
          );
      }
    }
    return { line: line + 1, ...member, action, before, errors };
  });
}
