import { test, expect } from "@playwright/test";
import { MINISTRY_READER } from "../shared/access";
test("cadastro do perfil restrito exige ministérios específicos e oculta caixa geral", async ({
  page,
}) => {
  const writes: any[] = [];
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname.slice(4),
      method = route.request().method();
    if (path === "/me")
      return route.fulfill({
        json: {
          id: "admin",
          name: "Administrador de teste",
          login: "admin",
          is_master: false,
          must_change: false,
          permissions: [
            "users.view",
            "users.manage",
            "users.approve",
            "profiles.manage",
            "profiles.view",
            "boxes.view",
          ],
        },
      });
    if (path === "/institution")
      return route.fulfill({
        json: { name: "Instituição de teste", logo: "" },
      });
    if (path === "/approval-profiles")
      return route.fulfill({
        json: [
          {
            id: MINISTRY_READER,
            name: "Membro de Ministério",
            ministry_only: true,
          },
        ],
      });
    if (path === "/boxes")
      return route.fulfill({
        json: [
          { id: "general", name: "Caixa geral", is_general: 1, active: 1 },
          { id: "young", name: "Jovens", is_general: 0, active: 1 },
        ],
      });
    if (path === "/users" && method === "POST") {
      const body = route.request().postDataJSON();
      writes.push(body);
      if (!body.box_ids?.length)
        return route.fulfill({
          status: 400,
          json: {
            error:
              "Membro de Ministério exige ao menos um ministério específico.",
          },
        });
      return route.fulfill({ status: 201, json: { id: "new" } });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Novo usuário", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('[name="name"]').fill("Usuário sintético");
  await dialog.locator('[name="login"]').fill("sintetico");
  await dialog.locator('[name="password"]').fill("Synthetic!Read1");
  await dialog
    .locator('select[name="profile_id"]')
    .selectOption(MINISTRY_READER);
  await expect(
    dialog.getByRole("radio", { name: "Todos os ministérios", exact: true }),
  ).toHaveCount(0);
  await expect(
    dialog.getByRole("checkbox", { name: "Caixa geral", exact: true }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Salvar usuário" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "ao menos um ministério",
  );
  await dialog.getByRole("checkbox", { name: "Jovens", exact: true }).check();
  await dialog.getByRole("button", { name: "Salvar usuário" }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes.at(-1).box_ids).toEqual(["young"]);
});
