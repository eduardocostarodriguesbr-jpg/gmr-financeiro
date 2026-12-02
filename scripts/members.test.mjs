import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeMember,
  resolveMember,
  memberCaption,
} from "../shared/memberData.ts";
import { parseMembersCsv, validateMemberImport } from "../shared/members.ts";
import { validateContributions, blankContribution } from "../shared/worship.ts";
const current = [
  { id: "0010", name: "Ana de Teste", active: 1, version: 0 },
  { id: "25", name: "Pessoa Inativa", active: 0, version: 2 },
];
test("membros exigem ID como texto preservando zeros e nome básico", () => {
  assert.deepEqual(normalizeMember({ id: "0010", name: "  Ana de Teste  " }), {
    id: "0010",
    name: "Ana de Teste",
  });
  for (const row of [
    { id: 10, name: "Pessoa" },
    { id: "", name: "Pessoa" },
    { id: "12345", name: "Pessoa" },
    { id: "10", name: "" },
    { id: "10", name: "a".repeat(121) },
    { id: "10", name: "a\nb" },
  ])
    assert.throws(() => normalizeMember(row));
});
test("combo resolve ID ou ID-nome e apresenta Não informado sem criar membro", () => {
  assert.equal(resolveMember("0010", current).name, "Ana de Teste");
  assert.equal(resolveMember("0010 — Ana de Teste", current).id, "0010");
  assert.equal(resolveMember("0010 - Ana de Teste", current).id, "0010");
  assert.equal(resolveMember("25", current), undefined);
  assert.equal(memberCaption("", current), "Não informado");
  assert.equal(memberCaption("0010", current), "0010 — Ana de Teste");
});
test("CSV de membros aceita UTF-8/BOM, aspas e cabeçalho reordenado", () => {
  assert.deepEqual(
    parseMembersCsv('\ufeffnome;id\r\n"Ana; de Teste";0010\r\n'),
    [{ id: "0010", name: "Ana; de Teste" }],
  );
  for (const csv of [
    "id;nome\n10",
    "nome;nome\nAna;Ana",
    "id;nome\n",
    'id;nome\n"não fechado',
  ])
    assert.throws(() => parseMembersCsv(csv));
});
test("importação não duplica IDs nem atualiza nomes sem escolha explícita", () => {
  const rows = [
    { id: "0010", name: "Ana de Teste" },
    { id: "30", name: "Bia de Teste" },
  ];
  assert.deepEqual(
    validateMemberImport(rows, current, false).map((c) => c.action),
    ["skip", "create"],
  );
  const renamed = [{ id: "0010", name: "Ana Alterada" }];
  assert(validateMemberImport(renamed, current, false)[0].errors.length);
  assert.equal(
    validateMemberImport(renamed, current, true)[0].errors.length,
    0,
  );
  assert(
    validateMemberImport(
      [{ id: "25", name: "Pessoa Inativa" }],
      current,
      true,
    )[0].errors.length,
  );
  assert(
    validateMemberImport(
      [
        { id: "30", name: "A" },
        { id: "30", name: "B" },
      ],
      current,
      true,
    )[1].errors.length,
  );
});
test("importação tem limite de 500, sem truncar arquivo ou validar lote vazio", () => {
  assert.equal(
    parseMembersCsv(
      "id;nome\n" +
        Array.from(
          { length: 500 },
          (_, i) => `X${String(i).padStart(3, "0")};Pessoa ${i}`,
        ).join("\n"),
    ).length,
    500,
  );
  assert.throws(() =>
    parseMembersCsv(
      "id;nome\n" +
        Array.from(
          { length: 501 },
          (_, i) => `X${String(i).padStart(3, "0")};Pessoa ${i}`,
        ).join("\n"),
    ),
  );
  assert.throws(() => validateMemberImport([], current, false));
});
test("lançamento exige membro ativo ou Não informado e guarda o nome como snapshot", () => {
  const options = {
    members: current,
    accounts: [{ id: "b", name: "Banco", active: 1, type: "bank" }],
    ministries: [{ id: "m", name: "Ministério", active: 1 }],
    categories: [
      {
        id: "c",
        name: "Oferta",
        active: 1,
        movement_type: "income",
        all_boxes: 1,
      },
    ],
    subcategories: [],
  };
  const row = {
    ...blankContribution("02/12/2026"),
    ministry: "m",
    category: "c",
    value: "10,00",
    method: "pix",
    member: "0010",
  };
  const check = validateContributions([row], options, "b", "")[0];
  assert.equal(check.entry.member_name, "Ana de Teste");
  assert.equal(check.entry.member_id, "0010");
  assert.equal(check.entry.description, "Membro 0010 — Ana de Teste");
  for (const member of ["", "Não informado"]) {
    const entry = validateContributions(
      [{ ...row, member }],
      options,
      "b",
      "",
    )[0].entry;
    assert.equal(entry.member_id, null);
    assert.equal(entry.member_name, null);
    assert.equal(entry.description, "Oferta");
  }
  for (const member of ["9999", "25", "Nome solto"])
    assert(
      validateContributions([{ ...row, member }], options, "b", "")[0].errors
        .member,
    );
});
