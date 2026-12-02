import { test, expect, Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { normalizeMember, type Member } from "../shared/memberData";
import { validateMemberImport, MEMBER_CSV_HEADER } from "../shared/members";
async function setup(
  page: Page,
  { readOnly = false, loseResponse = false } = {},
) {
  const members: Member[] = [
      { id: "10", name: "Ana de Teste", active: 1, version: 0 },
    ],
    requests: any[] = [];
  let fail = loseResponse;
  const imports = new Map<string, any>();
  page.on("dialog", (dialog) => dialog.accept());
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname.slice(4),
      method = route.request().method(),
      body = method === "GET" ? null : route.request().postDataJSON();
    if (path === "/me")
      return route.fulfill({
        json: {
          id: "u",
          name: "Administrador de Teste",
          login: "teste",
          must_change: false,
          is_master: false,
          permissions: readOnly
            ? ["members.view"]
            : ["members.view", "members.manage"],
        },
      });
    if (path === "/institution")
      return route.fulfill({ json: { name: "Igreja de teste", logo: "" } });
    if (path === "/members" && method === "GET")
      return route.fulfill({ json: members });
    requests.push({ path, method, body });
    if (path === "/members" && method === "POST") {
      const data = normalizeMember(body);
      if (members.some((m) => m.id === data.id))
        return route.fulfill({
          status: 409,
          json: { error: "Já existe um membro com este ID." },
        });
      members.push({ ...data, active: 1, version: 0 });
      return route.fulfill({ status: 201, json: members.at(-1) });
    }
    if (method === "PATCH") {
      const id = decodeURIComponent(path.split("/")[2]),
        member = members.find((m) => m.id === id)!;
      member.name = body.name ?? member.name;
      member.active =
        body.active === undefined ? member.active : body.active ? 1 : 0;
      member.version++;
      return route.fulfill({ json: member });
    }
    if (path === "/members/import/preview") {
      const checks = validateMemberImport(
        body.rows,
        members,
        body.allow_updates === true,
      );
      return route.fulfill({
        json: {
          valid: checks.every((c) => !c.errors.length),
          checks,
          totals: {
            create: checks.filter((c) => c.action === "create").length,
            update: checks.filter((c) => c.action === "update").length,
            skip: checks.filter((c) => c.action === "skip").length,
          },
          preview_token: "member-preview",
        },
      });
    }
    if (path === "/members/import/commit") {
      const prior = imports.get(body.idempotency_key);
      if (prior) return route.fulfill({ json: { ...prior, replayed: true } });
      const checks = validateMemberImport(
        body.rows,
        members,
        body.allow_updates === true,
      );
      expect(checks.every((c) => !c.errors.length)).toBeTruthy();
      expect(body.preview_token).toBe("member-preview");
      for (const c of checks) {
        if (c.action === "create")
          members.push({ id: c.id, name: c.name, active: 1, version: 0 });
        if (c.action === "update") {
          const m = members.find((m) => m.id === c.id)!;
          m.name = c.name;
          m.version++;
        }
      }
      const result = {
        import_id: body.idempotency_key,
        totals: {
          create: checks.filter((c) => c.action === "create").length,
          update: checks.filter((c) => c.action === "update").length,
          skip: checks.filter((c) => c.action === "skip").length,
        },
      };
      imports.set(body.idempotency_key, result);
      if (fail) {
        fail = false;
        return route.abort("failed");
      }
      return route.fulfill({ status: 201, json: result });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Cadastro de membros", exact: true }),
  ).toBeVisible();
  return { members, requests, imports };
}
test("cadastro manual, edição de nome e inativação preservam o ID", async ({
  page,
}, info) => {
  const { members } = await setup(page);
  await page.getByRole("button", { name: "Novo membro", exact: true }).click();
  await page.getByLabel("ID do membro", { exact: true }).fill("0010");
  await page.getByLabel("Nome do membro", { exact: true }).fill("Bia de Teste");
  await page
    .getByRole("button", { name: "Salvar membro", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Membro salvo");
  expect(members.some((m) => m.id === "0010")).toBeTruthy();
  await page
    .getByRole("button", { name: "Editar membro 0010", exact: true })
    .click();
  await expect(
    page.getByLabel("ID do membro", { exact: true }),
  ).toHaveAttribute("readonly", "");
  await page
    .getByLabel("Nome do membro", { exact: true })
    .fill("Bia Atualizada");
  await page
    .getByRole("button", { name: "Salvar membro", exact: true })
    .click();
  await expect(
    page.getByRole("cell", { name: "Bia Atualizada", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Inativar membro 0010", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Reativar membro 0010", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("cadastro-membros.png"),
    fullPage: true,
  });
});
test("upload tem modelo, prévia e atualização de nomes somente por escolha explícita", async ({
  page,
}, info) => {
  const { members, requests } = await setup(page);
  const downloaded = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Baixar modelo de membros", exact: true })
    .click();
  const file = await downloaded;
  expect(
    (await readFile((await file.path())!, "utf8"))
      .replace(/^\uFEFF/, "")
      .trim(),
  ).toBe(MEMBER_CSV_HEADER);
  await page
    .getByLabel("Arquivo CSV de membros")
    .setInputFiles({
      name: "membros.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("id;nome\n10;Ana Alterada\n25;Cris de Teste"),
    });
  await page
    .getByRole("button", { name: "Validar importação de membros", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Nenhum membro foi salvo",
  );
  expect(members.length).toBe(1);
  await page
    .getByRole("checkbox", {
      name: "Permitir atualizar nomes de IDs existentes",
    })
    .check();
  await page
    .getByRole("button", { name: "Validar importação de membros", exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Confirmar importação de membros",
      exact: true,
    }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("importacao-membros.png"),
    fullPage: true,
  });
  expect(
    requests.filter((r) => r.path === "/members/import/commit"),
  ).toHaveLength(0);
  await page
    .getByRole("button", {
      name: "Confirmar importação de membros",
      exact: true,
    })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Importação concluída: 1 adicionados, 1 nomes atualizados",
  );
  expect(members.find((m) => m.id === "10")!.name).toBe("Ana Alterada");
});
test("resposta perdida reenvia a mesma importação sem duplicar membros", async ({
  page,
}) => {
  const { members, requests, imports } = await setup(page, {
    loseResponse: true,
  });
  await page
    .getByLabel("Arquivo CSV de membros")
    .setInputFiles({
      name: "membros.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("id;nome\n25;Cris de Teste"),
    });
  await page
    .getByRole("button", { name: "Validar importação de membros" })
    .click();
  await page
    .getByRole("button", { name: "Confirmar importação de membros" })
    .click();
  await page
    .getByRole("button", { name: "Reenviar importação de membros" })
    .click();
  await expect(page.getByRole("status")).toContainText("Importação concluída");
  const sent = requests.filter((r) => r.path === "/members/import/commit");
  expect(sent).toHaveLength(2);
  expect(sent[0].body).toEqual(sent[1].body);
  expect(members.filter((m) => m.id === "25")).toHaveLength(1);
  expect(imports.size).toBe(1);
});
test("perfil de consulta não recebe ações de gerenciamento", async ({
  page,
}) => {
  await setup(page, { readOnly: true });
  await expect(
    page.getByRole("button", { name: "Novo membro", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Importar membros CSV", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Editar membro 10", exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Buscar por ID ou nome").fill("Ana");
  await expect(
    page.getByRole("cell", { name: "Ana de Teste", exact: true }),
  ).toBeVisible();
});
test("arquivo inválido mostra erro e não grava cadastro", async ({ page }) => {
  const { requests } = await setup(page);
  await page
    .getByLabel("Arquivo CSV de membros")
    .setInputFiles({
      name: "bad.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("id;nome\n10"),
    });
  await expect(page.getByRole("alert")).toContainText("2 colunas");
  expect(
    requests.filter((r) => r.path === "/members/import/commit"),
  ).toHaveLength(0);
});
