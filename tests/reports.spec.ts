import { test, expect, Page } from "@playwright/test";
import { readFile, mkdir } from "node:fs/promises";
import {
  filterReport,
  summarize,
  groupIdentity,
  type ReportFilters,
  type ReportRow,
} from "../shared/reports";
const day = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
const base: ReportRow = {
  id: "1",
  number: 1,
  type: "income",
  movement_date: day,
  description: "Oferta sintética",
  amount_cents: 10001,
  account_id: "a",
  account_name: "Banco teste",
  box_id: "b",
  box_name: "Igreja teste",
  category_id: "c",
  category_name: "Ofertas",
  payment_method: "pix",
  source_batch_id: "batch-test",
  member_id: "001",
  member_number: "001",
  member_name: "Ana de Teste",
};
const rows: ReportRow[] = [
  base,
  {
    ...base,
    id: "2",
    number: 2,
    type: "expense",
    amount_cents: 1,
    description: "Despesa sintética",
    source_batch_id: null,
    member_id: null,
    member_number: null,
    member_name: null,
  },
  {
    ...base,
    id: "3",
    number: 3,
    box_id: "b2",
    box_name: "Infantil teste",
    amount_cents: 200,
    member_id: null,
    member_number: null,
    member_name: null,
  },
];
async function setup(
  page: Page,
  {
    members = true,
    delay = false,
    malformed = false,
    conflict = false,
    master = false,
  } = {},
) {
  const exports: any[] = [];
  await page.route("**/api/**", async (route) => {
    const u = new URL(route.request().url()),
      p = u.pathname;
    if (p === "/api/me")
      return route.fulfill({
        json: {
          id: "test",
          name: "Pessoa de Teste",
          login: "teste",
          is_master: master,
          must_change: false,
          permissions: ["movements.view", ...(members ? ["members.view"] : [])],
        },
      });
    if (p === "/api/institution")
      return route.fulfill({ json: { name: "Igreja sintética", logo: "" } });
    if (p === "/api/operations") return route.fulfill({ json: [] });
    if (p === "/api/users") return route.fulfill({ json: [] });
    if (p === "/api/reports" || p === "/api/reports/export") {
      const f = Object.fromEntries(
        [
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
        ].map((k) => [k, u.searchParams.get(k) || ""]),
      ) as ReportFilters;
      if (delay && f.box_id === "b")
        await new Promise((r) => setTimeout(r, 500));
      if (p.endsWith("export")) {
        exports.push(route.request().postDataJSON());
        if (conflict)
          return route.fulfill({
            status: 409,
            json: {
              error:
                "Os dados foram atualizados. Atualize o painel antes de exportar.",
            },
          });
      }
      const data = {
        position:
          !f.type &&
          !f.category_id &&
          !f.payment_method &&
          !f.member &&
          !f.worship_only &&
          !f.group
            ? {
                initial: 5000,
                final: 5000 + summarize(filterReport(rows, f)).net,
              }
            : null,
        rows: filterReport(rows, f).map((r) =>
          members
            ? r
            : { ...r, member_id: null, member_number: null, member_name: null },
        ),
        options: {
          accounts: [{ id: "a", name: "Banco teste" }],
          ministries: [
            { id: "b", name: "Igreja teste" },
            { id: "b2", name: "Infantil teste" },
          ],
          categories: [{ id: "c", name: "Ofertas" }],
          members: members ? [{ id: "001", name: "001 - Ana de Teste" }] : [],
        },
        member_access: members,
        snapshot: "snapshot-test",
        generated_at: "2026-12-07T12:00:00Z",
        filters: f,
      };
      return route.fulfill({ json: malformed ? { rows: [{}] } : data });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/");
  if ((page.viewportSize()?.width || 1280) < 700)
    await page.getByRole("button", { name: "Abrir menu", exact: true }).click();
  await page
    .locator("aside")
    .getByRole("button", { name: "Relatórios", exact: true })
    .click();
  return exports;
}
test("painéis filtram e detalham o mesmo resultado", async ({ page }) => {
  await setup(page);
  await page.screenshot({
    path: "test-results/report-dashboard.png",
    fullPage: true,
  });
  await expect(
    page.getByText("3 lançamentos", { exact: false }).first(),
  ).toBeVisible();
  await page.getByLabel("Ministério", { exact: true }).selectOption("b2");
  await expect(
    page.getByText("1 lançamentos", { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByText("Oferta sintética", { exact: true })).toHaveCount(
    1,
  );
  await page
    .getByRole("button", { name: "Ministérios", exact: true })
    .last()
    .click();
  await page
    .getByRole("button", { name: "Detalhar Infantil teste", exact: true })
    .press("Enter");
  await expect(
    page.getByRole("button", { name: "Remover detalhamento" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Remover detalhamento" }).click();
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await page.getByRole("button", { name: "Cultos", exact: true }).click();
  await expect(
    page.getByText("2 lançamentos", { exact: false }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Por forma de recebimento" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Membros", exact: true })
    .last()
    .click();
  await page.getByLabel("Membro", { exact: true }).selectOption("__none");
  await expect(
    page.getByText("1 lançamentos", { exact: false }).first(),
  ).toBeVisible();
  await expect(
    page.locator("tbody").getByText("Ana de Teste", { exact: false }),
  ).toHaveCount(0);
});
test("downloads PDF, Excel e CSV válidos usam o recorte e registram exportação", async ({
  page,
}) => {
  const exports = await setup(page);
  await page
    .getByLabel("Observações da prestação de contas")
    .fill("Observação sintética para conferência do relatório.");
  await expect(
    page.getByRole("button", { name: "CSV", exact: true }),
  ).toBeEnabled();
  await page.getByLabel("Ministério", { exact: true }).selectOption("b2");
  await expect(
    page.getByText("1 lançamentos", { exact: false }).first(),
  ).toBeVisible();
  for (const [button, ext] of [
    ["CSV", "csv"],
    ["Excel", "xlsx"],
    ["PDF", "pdf"],
  ]) {
    const waiting = page.waitForEvent("download");
    await page.getByRole("button", { name: button, exact: true }).click();
    const d = await waiting;
    await mkdir("test-results/report-exports", { recursive: true });
    const path = `test-results/report-exports/relatorio.${ext}`;
    await d.saveAs(path);
    const bytes = await readFile(path);
    if (ext === "csv") {
      const csv = bytes.toString("utf8");
      expect(csv).toContain("Infantil teste");
      expect(csv).not.toContain("Igreja teste");
      expect(csv).toContain('"2,00"');
    } else
      expect(bytes.subarray(0, ext === "pdf" ? 4 : 2).toString()).toBe(
        ext === "pdf" ? "%PDF" : "PK",
      );
    await expect(
      page.getByRole("button", { name: "CSV", exact: true }),
    ).toBeEnabled();
  }
  expect(exports.map((x) => x.format)).toEqual(["csv", "xlsx", "pdf"]);
  expect(exports.every((x) => x.snapshot === "snapshot-test")).toBeTruthy();
});
test("resposta antiga não substitui o último filtro", async ({ page }) => {
  await setup(page, { delay: true });
  await expect(
    page.getByRole("button", { name: "CSV", exact: true }),
  ).toBeEnabled();
  await page.getByLabel("Ministério", { exact: true }).selectOption("b");
  await page.getByLabel("Ministério", { exact: true }).selectOption("b2");
  await expect(
    page.getByText("1 lançamentos", { exact: false }).first(),
  ).toBeVisible();
  await page.waitForTimeout(600);
  await expect(
    page.getByText("1 lançamentos", { exact: false }).first(),
  ).toBeVisible();
});
test("sem acesso a membros e resposta inválida não exibem contribuintes ou zeros", async ({
  page,
}) => {
  await setup(page, { members: false });
  await expect(
    page.getByRole("button", { name: "CSV", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Membros", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("columnheader", { name: "Membro", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("Ana de Teste", { exact: false })).toHaveCount(0);
});
test("contrato inválido mostra erro e bloqueia exportações", async ({
  page,
}) => {
  await setup(page, { malformed: true });
  await expect(page.getByRole("alert")).toContainText("Resposta incompatível");
  await expect(
    page.getByRole("button", { name: "CSV", exact: true }),
  ).toBeDisabled();
});
test("alteração concorrente exige atualização antes do download", async ({
  page,
}) => {
  await setup(page, { conflict: true });
  await expect(
    page.getByRole("button", { name: "CSV", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "CSV", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Os dados foram atualizados",
  );
});
test("painel funciona em tela estreita e navegação repetida", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await setup(page);
  await expect(
    page.getByRole("button", { name: "CSV", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".report-pagination")).toBeVisible();
  await expect
    .poll(async () => {
      const b = await page.locator("aside").boundingBox();
      return b!.x + b!.width;
    })
    .toBeLessThanOrEqual(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/report-mobile.png",
    fullPage: true,
  });
});
test("Master navega entre relatórios e movimentações sem misturar dados", async ({
  page,
}) => {
  await setup(page, { master: true });
  for (let i = 0; i < 3; i++) {
    await expect(
      page.getByRole("button", { name: "CSV", exact: true }),
    ).toBeEnabled();
    await page
      .locator("aside")
      .getByRole("button", { name: "Movimentações", exact: true })
      .click();
    await page
      .locator("aside")
      .getByRole("button", { name: "Relatórios", exact: true })
      .click();
  }
  await expect(
    page.getByText("3 lançamentos", { exact: false }).first(),
  ).toBeVisible();
});
test("resultado vazio e intervalo inválido têm estados claros", async ({
  page,
}) => {
  await setup(page);
  await expect(
    page.getByRole("button", { name: "CSV", exact: true }),
  ).toBeEnabled();
  await page.getByLabel("Ministério", { exact: true }).selectOption("b2");
  await expect(
    page.getByRole("button", { name: "CSV", exact: true }),
  ).toBeEnabled();
  await page.getByLabel("Tipo", { exact: true }).selectOption("expense");
  await expect(
    page.getByText(
      "Nenhum lançamento encontrado para os filtros selecionados.",
    ),
  ).toBeVisible();
  await page.getByLabel("Data inicial").fill("2099-01-01");
  await expect(page.getByRole("alert")).toContainText(
    "Informe um período válido",
  );
  await expect(
    page.getByRole("button", { name: "CSV", exact: true }),
  ).toBeDisabled();
});
test("alternância de linhas, rosca e barras mantém valores e permite detalhe por teclado", async ({
  page,
}) => {
  await setup(page);
  await expect(
    page.getByRole("button", { name: "CSV", exact: true }),
  ).toBeEnabled();
  await expect(page.locator("svg.financial-chart polyline")).toHaveCount(3);
  await page.getByLabel("Tipo de gráfico").selectOption("donut");
  await expect(
    page.getByRole("heading", { name: "Distribuição financeira" }),
  ).toBeVisible();
  await expect(page.locator("svg.financial-chart")).toContainText("100,0%");
  await page.screenshot({
    path: "test-results/report-donut.png",
    fullPage: true,
  });
  await page.getByLabel("Valores do gráfico").selectOption("expense");
  await expect(page.locator("svg.financial-chart")).toContainText("0,01");
  await page.getByLabel("Tipo de gráfico").selectOption("bar");
  await expect(
    page.getByRole("heading", { name: "Comparação entre grupos" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/report-bars.png",
    fullPage: true,
  });
  await page.getByLabel("Tipo de gráfico").selectOption("line");
  const points = page.locator('svg.financial-chart [role="button"]');
  await points.first().press("Enter");
  await expect(
    page.getByRole("button", { name: "Remover detalhamento" }),
  ).toBeVisible();
});
