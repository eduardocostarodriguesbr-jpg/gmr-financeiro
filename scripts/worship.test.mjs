import { test } from "node:test";
import assert from "node:assert/strict";
import {
  importContributions,
  parseDelimited,
  validateContributions,
  contributionDescription,
  contributionDate,
  blankContribution,
  WORSHIP_CSV_HEADER,
} from "../shared/worship.ts";
const options = {
  members: [{id:"10",name:"Pessoa 10",active:1,version:0},{id:"0010",name:"Pessoa 0010",active:1,version:0}],
  accounts: [
    { id: "bank", name: "Banco", active: 1, type: "bank" },
    { id: "cash", name: "Espécie", active: 1, type: "cash" },
  ],
  ministries: [
    { id: "g", name: "Igreja", active: 1 },
    { id: "j", name: "Jovens", active: 1 },
  ],
  categories: [
    {
      id: "d",
      name: "Dízimo",
      active: 1,
      movement_type: "income",
      all_boxes: 1,
      box_ids: [],
    },
    {
      id: "e",
      name: "Zelador",
      active: 1,
      movement_type: "expense",
      all_boxes: 0,
      box_ids: ["g"],
    },
    {
      id: "r",
      name: "Restrita",
      active: 1,
      movement_type: "both",
      all_boxes: 0,
      box_ids: ["g"],
    },
  ],
  subcategories: [{ id: "s", name: "Principal", active: 1, category_id: "d" }],
};
const row = (extra = {}) => ({
  ...blankContribution("02/12/2026"),
  ministry: "Igreja",
  category: "Dízimo",
  value: "50,00",
  method: "pix",
  ...extra,
});
const validate = (rows) => validateContributions(rows, options, "bank", "cash");
test("manual, CSV e colagem normalizam para as mesmas entradas e preservam membro como texto", () => {
  const expected = [row({ member: "0010", details: "Oferta especial" })];
  const csv =
    "\ufeff" +
    WORSHIP_CSV_HEADER +
    "\r\n02/12/2026;Igreja;Dízimo;;50,00;pix;0010;Oferta especial\r\n";
  const pasted =
    "02/12/2026\tIgreja\tDízimo\t\t50,00\tpix\t0010\tOferta especial";
  assert.deepEqual(
    validate(importContributions(csv, "csv")),
    validate(expected),
  );
  assert.deepEqual(
    validate(importContributions(pasted, "clipboard")),
    validate(expected),
  );
  assert.equal(validate(expected)[0].entry.member_number, "0010");
  assert.equal(
    validate(expected)[0].entry.description,
    "Oferta especial - Membro 0010 — Pessoa 0010",
  );
});
test("CSV lida com aspas, ponto e vírgula, quebras e cabeçalhos reordenados", () => {
  const csv =
    WORSHIP_CSV_HEADER +
    '\n02/12/2026;Igreja;Dízimo;;1.234,56;dinheiro;;"Texto; com ""aspas""\ne quebra"';
  const rows = importContributions(csv, "csv");
  assert.equal(rows[0].details, 'Texto; com "aspas"\ne quebra');
  assert.equal(validate(rows)[0].entry.amount_cents, 123456);
  const reversed =
    WORSHIP_CSV_HEADER.split(";").reverse().join(";") +
    "\nObservação;10;PIX;20,00;;Dízimo;Igreja;02/12/2026";
  assert.equal(importContributions(reversed, "csv")[0].member, "10");
  assert.equal(
    validate(importContributions(reversed, "csv"))[0].entry.amount_cents,
    2000,
  );
});
test("datas são validadas sem aceitar dias inexistentes", () => {
  assert.equal(contributionDate("29/02/2028"), "2028-02-29");
  for (const d of [
    "29/02/2026",
    "31/04/2026",
    "2026-02-30",
    "2/12/2026",
    "31/13/2026",
  ])
    assert.equal(contributionDate(d), null, d);
  assert.equal(contributionDate("2026-12-02"), "2026-12-02");
});
test("valores inválidos, ambíguos, não positivos ou acima do limite são recusados", () => {
  for (const value of [
    "0,00",
    "-1,00",
    "20.00",
    "1e3",
    "1,234",
    "1000000001,00",
    "Infinity",
    "",
  ])
    assert(validate([row({ value })])[0].errors.value, value);
  for (const value of ["0,01", "1.234,56", "1000000000,00"])
    assert(validate([row({ value })])[0].entry, value);
});
test("categoria, ministério, subcategoria, forma e conta são validados juntos", () => {
  assert(validate([row({ category: "Zelador" })])[0].errors.category);
  assert(
    validate([row({ category: "Restrita", ministry: "Jovens" })])[0].errors
      .category,
  );
  assert(validate([row({ subcategory: "missing" })])[0].errors.subcategory);
  assert(validate([row({ ministry: "Outro" })])[0].errors.ministry);
  assert(validate([row({ method: "cartão" })])[0].errors.method);
  assert(
    validateContributions([row()], options, "cash", "bank")[0].errors.method,
  );
  assert(
    validateContributions(
      [row({ method: "dinheiro" })],
      options,
      "bank",
      "bank",
    )[0].errors.method,
  );
  assert(validate([row({ subcategory: "Principal" })])[0].entry);
});
test("membro é opcional com até quatro caracteres e detalhes compostos sem duplicação", () => {
  assert.equal(
    validate([row({ member: "10" })])[0].entry.description,
    "Membro 10 — Pessoa 10",
  );
  assert(validate([row({ member: "12345" })])[0].errors.member);
  assert(validate([row({ member: 10 })])[0].errors.member);
  assert.equal(validate([row({ member: "" })])[0].entry.member_number, null);
  assert.equal(
    validate([row({ details: "", member: "", subcategory: "Principal" })])[0]
      .entry.description,
    "Dízimo / Principal",
  );
  assert.equal(
    contributionDescription("Observação", "10", "Dízimo"),
    "Observação - Membro 10",
  );
});
test("importação recusa dados malformados, cabeçalho e limites incorretos sem truncar", () => {
  for (const data of [
    "data;valor\n02/12/2026;10,00",
    WORSHIP_CSV_HEADER + "\n02/12/2026;Igreja",
    WORSHIP_CSV_HEADER + '\n"não fechado',
  ])
    assert.throws(() => importContributions(data, "csv"));
  assert.throws(() => parseDelimited('a;"b"x', ";"));
  assert.throws(() => validate(Array.from({ length: 101 }, () => row())));
  assert.equal(validate(Array.from({ length: 100 }, () => row())).length, 100);
  assert.throws(() =>
    importContributions(
      WORSHIP_CSV_HEADER +
        "\n" +
        Array.from(
          { length: 101 },
          () => "02/12/2026;Igreja;Dízimo;;1,00;pix;;",
        ).join("\n"),
      "csv",
    ),
  );
  assert.throws(() => validate([]));
});
test("subcategorias de mesmo nome são resolvidas somente dentro da categoria escolhida", () => {
  const o = {
    ...options,
    subcategories: [
      ...options.subcategories,
      { id: "another", name: "Principal", active: 1, category_id: "r" },
    ],
  };
  assert.equal(
    validateContributions(
      [row({ subcategory: "Principal" })],
      o,
      "bank",
      "cash",
    )[0].entry.subcategory_id,
    "s",
  );
});
