export type Member = {
  id: string;
  name: string;
  active: number;
  version: number;
};
export const memberKey = (id: string) =>
  id.normalize("NFC").trim().toLocaleLowerCase("pt-BR");
export function normalizeMember(input: unknown): { id: string; name: string } {
  const row = input as Record<string, unknown> | null;
  if (!row || typeof row.id !== "string" || typeof row.name !== "string")
    throw new Error("Informe ID e nome como texto.");
  const id = row.id.normalize("NFC").trim(),
    name = row.name.normalize("NFC").trim();
  if (!id || Array.from(id).length > 4 || /[\u0000-\u001f\u007f]/.test(id))
    throw new Error("O ID deve ter de 1 a 4 caracteres de texto.");
  if (
    !name ||
    Array.from(name).length > 120 ||
    /[\u0000-\u001f\u007f]/.test(name)
  )
    throw new Error(
      "O nome deve ter de 1 a 120 caracteres, sem quebras de linha.",
    );
  return { id, name };
}
export const isUninformedMember = (value: string) =>
  !value.trim() ||
  ["não informado", "nao informado"].includes(memberKey(value));
export function resolveMember(
  value: string,
  members: Member[],
): Member | undefined {
  if (isUninformedMember(value)) return undefined;
  const key = memberKey(value);
  return members.find(
    (m) =>
      m.active &&
      (memberKey(m.id) === key ||
        memberKey(m.id + " — " + m.name) === key ||
        memberKey(m.id + " - " + m.name) === key),
  );
}
export const memberCaption = (value: string, members: Member[]) => {
  if (isUninformedMember(value)) return "Não informado";
  const member = resolveMember(value, members);
  return member ? member.id + " — " + member.name : value;
};
