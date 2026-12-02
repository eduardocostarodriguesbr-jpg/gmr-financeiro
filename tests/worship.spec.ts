import { test, expect, Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
  validateContributions,
  WORSHIP_CSV_HEADER,
  type WorshipOptions,
} from "../shared/worship";
const options: WorshipOptions = {
  members: [
    { id: "10", name: "Pessoa 10", active: 1, version: 0 },
    { id: "0010", name: "Pessoa 0010", active: 1, version: 0 },
    { id: "2", name: "Pessoa 2", active: 1, version: 0 },
  ],
  accounts: [
    { id: "bank", name: "Banco do culto", active: 1, type: "bank" },
    { id: "cash", name: "Dinheiro do culto", active: 1, type: "cash" },
  ],
  ministries: [
    { id: "g", name: "Administração Geral", active: 1 },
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
      name: "Zeladoria",
      active: 1,
      movement_type: "expense",
      all_boxes: 1,
      box_ids: [],
    },
  ],
  subcategories: [{ id: "s", name: "Principal", active: 1, category_id: "d" }],
};
async function setup(
  page: Page,
  { loseResponse = false, scoped = false, canCreate = true } = {},
) {
  const commits: any[] = [],
    batches = new Map<string, any>();
  let fail = loseResponse;
  page.on("dialog", (dialog) => dialog.accept());
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname.slice(4);
    const body =
      route.request().method() === "POST"
        ? route.request().postDataJSON()
        : undefined;
    if (path === "/worship/options")
      return route.fulfill({
        json: scoped
          ? { ...options, ministries: [options.ministries[1]] }
          : options,
      });
    if (path === "/worship/preview") {
      const checks = validateContributions(
          body.rows,
          scoped
            ? { ...options, ministries: [options.ministries[1]] }
            : options,
          body.bank_account_id,
          body.cash_account_id,
        ),
        entries = checks.flatMap((c) => (c.entry ? [c.entry] : []));
      const totals = { count: entries.length, pix: 0, cash: 0, total: 0 };
      for (const e of entries) {
        totals[e.payment_method] += e.amount_cents;
        totals.total += e.amount_cents;
      }
      return route.fulfill({
        json: {
          valid: entries.length === checks.length,
          checks,
          totals,
          warnings: [],
          preview_token: "preview-token",
        },
      });
    }
    if (path === "/worship/commit") {
      commits.push(body);
      expect(body.preview_token).toBe("preview-token");
      const exists = batches.get(body.idempotency_key);
      if (exists) return route.fulfill({ json: { ...exists, replayed: true } });
      const entries = validateContributions(
        body.rows,
        options,
        body.bank_account_id,
        body.cash_account_id,
      ).map((c) => c.entry!);
      const totals = { count: entries.length, pix: 0, cash: 0, total: 0 };
      for (const e of entries) {
        totals[e.payment_method] += e.amount_cents;
        totals.total += e.amount_cents;
      }
      const result = {
        batch_id: body.idempotency_key,
        count: entries.length,
        totals,
      };
      batches.set(body.idempotency_key, result);
      if (fail) {
        fail = false;
        return route.abort("failed");
      }
      return route.fulfill({ status: 201, json: result });
    }
    if (path === "/me")
      return route.fulfill({
        json: {
          id: "u",
          name: "Conferente fictício",
          login: "conferente",
          must_change: false,
          is_master: false,
          permissions: canCreate
            ? ["movements.view", "movements.create"]
            : ["movements.view"],
          box_ids: scoped ? ["j"] : null,
        },
      });
    const fixtures: any = {
      "/institution": { name: "Igreja de teste", logo: "" },
      "/operations": [],
      "/balances": { accounts: [], boxes: [], positions: [] },
    };
    return route.fulfill({ json: fixtures[path] ?? [] });
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Movimentações", exact: true }),
  ).toBeVisible();
  if (canCreate) {
    if ((page.viewportSize()?.width ?? 1280) <= 700)
      await page
        .getByRole("button", { name: "Abrir menu", exact: true })
        .click();
    await page
      .locator("aside")
      .getByRole("button", { name: "Lançamentos do Culto", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Adicionar linha", exact: true }),
    ).toBeEnabled();
  }
  return { commits, batches };
}
async function account(page: Page) {
  await page.getByLabel("Conta bancária para PIX").selectOption("bank");
  await page.getByLabel("Conta de espécie para dinheiro").selectOption("cash");
}
async function row(page: Page, line = 1, method = "pix") {
  await page
    .getByLabel(`Linha ${line}: Ministério`, { exact: true })
    .selectOption("g");
  await page
    .getByLabel(`Linha ${line}: Categoria`, { exact: true })
    .selectOption("d");
  await page
    .getByLabel(`Linha ${line}: Valor (R$)`, { exact: true })
    .fill(line === 1 ? "50,00" : "10,00");
  await page
    .getByLabel(`Linha ${line}: Forma`, { exact: true })
    .selectOption(method);
}
test("digitação em tabela, TAB, prévia e confirmação explícita", async ({
  page,
}, info) => {
  const { commits } = await setup(page);
  await account(page);
  await row(page);
  const date = page.getByLabel("Linha 1: Data", { exact: true });
  await expect(date).toHaveValue(/^\d{2}\/\d{2}\/\d{4}$/);
  await date.focus();
  await page.keyboard.press("Tab");
  await expect(
    page.getByLabel("Linha 1: Ministério", { exact: true }),
  ).toBeFocused();
  await page
    .getByLabel("Linha 1: Membro (ID — nome)", { exact: true })
    .fill("0010");
  await page
    .getByLabel("Linha 1: Detalhes", { exact: true })
    .fill("Oferta especial");
  await page
    .getByRole("button", { name: "Adicionar linha", exact: true })
    .click();
  await row(page, 2, "cash");
  expect(commits).toHaveLength(0);
  await page.getByRole("button", { name: "Validar e revisar prévia" }).click();
  await expect(
    page.getByRole("region", { name: "Prévia dos lançamentos" }),
  ).toContainText("R$ 60,00");
  await expect(
    page.getByText("Oferta especial - Membro 0010 — Pessoa 0010", {
      exact: true,
    }),
  ).toBeVisible();
  expect(commits).toHaveLength(0);
  await page.locator(".worship-grid").evaluate((el) => (el.scrollLeft = 0));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    animations: "disabled",
    path: info.outputPath("previa-culto.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", {
      name: "Confirmar e registrar 2 entradas",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", { name: "Lote confirmado" }),
  ).toBeVisible();
  expect(commits).toHaveLength(1);
  expect(commits[0].rows[0].member).toBe("0010");
});
test("CSV identifica linha e campo inválidos, permite corrigir e excluir antes de gravar", async ({
  page,
}) => {
  const { commits } = await setup(page);
  await account(page);
  const csv =
    WORSHIP_CSV_HEADER +
    "\n02/12/2026;Administração Geral;Dízimo;;50,00;pix;10;Oferta\n02/12/2026;Jovens;Dízimo;;10,00;dinheiro;12345;Destinação";
  await page.getByLabel("Arquivo CSV do culto").setInputFiles({
    name: "culto.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.getByRole("button", { name: "Validar e revisar prévia" }).click();
  await expect(
    page.getByLabel("Linha 2: Membro (ID — nome)", { exact: true }),
  ).toHaveAttribute("aria-invalid", "true");
  await expect(
    page.getByRole("button", { name: /Confirmar e registrar/ }),
  ).toHaveCount(0);
  expect(commits).toHaveLength(0);
  await page
    .getByLabel("Linha 2: Membro (ID — nome)", { exact: true })
    .fill("2");
  await page
    .getByRole("button", { name: "Excluir linha 1", exact: true })
    .click();
  await page.getByRole("button", { name: "Validar e revisar prévia" }).click();
  await expect(
    page.getByRole("button", { name: "Confirmar e registrar 1 entrada" }),
  ).toBeEnabled();
  expect(commits).toHaveLength(0);
});
test("colagem de várias linhas do Excel usa as mesmas validações", async ({
  page,
}) => {
  await setup(page);
  await account(page);
  await page.getByLabel("Linha 1: Data", { exact: true }).evaluate((el) => {
    const data = new DataTransfer();
    data.setData(
      "text/plain",
      "02/12/2026\tAdministração Geral\tDízimo\tPrincipal\t50,00\tpix\t10\tDízimo\n02/12/2026\tJovens\tDízimo\t\t10,00\tdinheiro\t\tDestinação",
    );
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(
    page.getByLabel("Linha 2: Valor (R$)", { exact: true }),
  ).toHaveValue("10,00");
  await page.getByRole("button", { name: "Validar e revisar prévia" }).click();
  await expect(
    page.getByRole("button", { name: "Confirmar e registrar 2 entradas" }),
  ).toBeVisible();
});
test("resposta perdida e atualização da página reenviam a mesma chave sem duplicar", async ({
  page,
}) => {
  const { commits, batches } = await setup(page, { loseResponse: true });
  await account(page);
  await row(page);
  await page.getByRole("button", { name: "Validar e revisar prévia" }).click();
  await page
    .getByRole("button", { name: "Confirmar e registrar 1 entrada" })
    .click();
  await expect(
    page.getByRole("button", { name: "Reenviar a mesma confirmação" }),
  ).toBeEnabled();
  await expect(
    page.getByLabel("Linha 1: Valor (R$)", { exact: true }),
  ).toBeDisabled();
  await page.reload();
  await page
    .locator("aside")
    .getByRole("button", { name: "Lançamentos do Culto", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Reenviar a mesma confirmação" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Lote confirmado" }),
  ).toBeVisible();
  expect(commits).toHaveLength(2);
  expect(commits[1]).toEqual(commits[0]);
  expect(batches.size).toBe(1);
  await expect(
    page.getByText(
      "A confirmação anterior foi recuperada. Nenhuma entrada foi duplicada.",
    ),
  ).toBeVisible();
});
test("modelo CSV, arquivo inválido e prévia invalidada após edição", async ({
  page,
}) => {
  await setup(page);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar modelo CSV" }).click();
  const artifact = await download;
  expect(artifact.suggestedFilename()).toBe("modelo-lancamentos-culto.csv");
  expect(
    (await readFile((await artifact.path())!, "utf8"))
      .replace(/^\uFEFF/, "")
      .trim(),
  ).toBe(WORSHIP_CSV_HEADER);
  await page.getByLabel("Arquivo CSV do culto").setInputFiles({
    name: "invalid.csv",
    mimeType: "text/csv",
    buffer: Buffer.from([255]),
  });
  await expect(page.getByRole("alert")).toContainText("UTF-8");
  await account(page);
  await row(page);
  await page.getByRole("button", { name: "Validar e revisar prévia" }).click();
  await expect(
    page.getByRole("button", { name: "Confirmar e registrar 1 entrada" }),
  ).toBeVisible();
  await page.getByLabel("Linha 1: Valor (R$)", { exact: true }).fill("60,00");
  await expect(
    page.getByRole("button", { name: "Confirmar e registrar 1 entrada" }),
  ).toHaveCount(0);
});
test("usuário restrito só seleciona ministério autorizado e categoria de entrada", async ({
  page,
}) => {
  await setup(page, { scoped: true });
  const select = page.getByLabel("Linha 1: Ministério", { exact: true });
  await expect(select.locator("option")).not.toContainText([
    "Administração Geral",
  ]);
  await select.selectOption("j");
  await expect(
    page.getByLabel("Linha 1: Categoria", { exact: true }).locator("option"),
  ).not.toContainText(["Zeladoria"]);
});
test("perfil sem inclusão não recebe o menu do culto", async ({ page }) => {
  await setup(page, { canCreate: false });
  await expect(
    page
      .locator("aside")
      .getByRole("button", { name: "Lançamentos do Culto", exact: true }),
  ).toHaveCount(0);
});
test("tabela no celular rola horizontalmente sem alargar a página", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await setup(page);
  await expect(
    page.getByRole("heading", { name: "Lançamentos do Culto", exact: true }),
  ).toBeVisible();
  const table = page.locator(".worship-grid");
  expect(
    await table.evaluate((el) => el.scrollWidth > el.clientWidth),
  ).toBeTruthy();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await table.scrollIntoViewIfNeeded();
  await table.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  await expect(
    page.getByRole("button", { name: "Excluir linha 1", exact: true }),
  ).toBeInViewport();
  await expect
    .poll(async () =>
      Math.round((await page.locator("aside").boundingBox())!.x),
    )
    .toBe(-250);
  await page.screenshot({
    animations: "disabled",
    path: info.outputPath("culto-celular.png"),
    fullPage: true,
  });
});

test("combo de membro mostra ID e nome, aceita busca e Não informado", async ({
  page,
}, info) => {
  const { commits } = await setup(page);
  await account(page);
  await row(page);
  const combo = page.getByRole("combobox", {
    name: "Linha 1: Membro (ID — nome)",
    exact: true,
  });
  await expect(combo).toHaveValue("Não informado");
  await combo.fill("0010 — Pessoa 0010");
  await page.getByLabel("Linha 1: Valor (R$)", { exact: true }).focus();
  await expect(combo).toHaveValue("0010 — Pessoa 0010");
  await page.getByRole("button", { name: "Validar e revisar prévia" }).click();
  await expect(
    page.getByText("Membro 0010 — Pessoa 0010", { exact: true }),
  ).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: info.outputPath("combo-membro.png"),
    fullPage: true,
  });
  await combo.fill("");
  await page.getByLabel("Linha 1: Valor (R$)", { exact: true }).focus();
  await expect(combo).toHaveValue("Não informado");
  await page.getByRole("button", { name: "Validar e revisar prévia" }).click();
  await expect(
    page.getByText("Membro 0010 — Pessoa 0010", { exact: true }),
  ).toHaveCount(0);
  expect(commits).toHaveLength(0);
});
test("ID de membro inexistente não vira Não informado silenciosamente", async ({
  page,
}) => {
  await setup(page);
  await account(page);
  await row(page);
  await page
    .getByLabel("Linha 1: Membro (ID — nome)", { exact: true })
    .fill("9999");
  await page.getByRole("button", { name: "Validar e revisar prévia" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Membro não cadastrado ou inativo",
  );
  await expect(
    page.getByRole("button", { name: "Confirmar e registrar 1 entrada" }),
  ).toHaveCount(0);
});
