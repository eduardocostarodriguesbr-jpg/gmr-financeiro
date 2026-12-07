import assert from "node:assert/strict";
import {
  MINISTRY_READER,
  MINISTRY_READ_PERMISSIONS,
} from "../shared/access.ts";
export async function verifyMinistryReader({ request, create, admin }) {
  const a = await create("/accounts", {
      name: "Banco acesso restrito",
      type: "bank",
    }),
    hidden = await create("/accounts", {
      name: "Banco invisível",
      type: "bank",
    });
  const b = await create("/boxes", { name: "Jovens acesso" }),
    other = await create("/boxes", { name: "Senhoras acesso" }),
    general = await create("/boxes", {
      name: "Geral configurável",
      is_general: true,
    });
  const c = await create("/categories", {
    name: "Contribuição acesso",
    movement_type: "both",
  });
  for (const [box, account, amount] of [
    [b, a, 10000],
    [other, hidden, 30000],
    [general, hidden, 50000],
  ])
    await create("/operations", {
      type: "income",
      account_id: account.id,
      box_id: box.id,
      category_id: c.id,
      amount_cents: amount,
      movement_date: "2031-01-15",
      description: "Receita de teste",
    });
  const userBody = {
    name: "Consulta de teste",
    login: "ministry-reader-test",
    password: "Synthetic!Read1",
    profile_id: MINISTRY_READER,
  };
  for (const ids of [null, [], [general.id]])
    await request("/users", {
      method: "POST",
      cookie: admin,
      body: { ...userBody, box_ids: ids },
      expected: 400,
    });
  const user = await create("/users", { ...userBody, box_ids: [b.id] });
  let cookie = (
    await request("/login", {
      method: "POST",
      body: { login: userBody.login, password: userBody.password },
    })
  ).cookie;
  await request("/password", {
    method: "POST",
    cookie,
    body: { current_password: userBody.password, password: "Synthetic!Read2" },
  });
  const login = async () =>
    (
      await request("/login", {
        method: "POST",
        body: { login: userBody.login, password: "Synthetic!Read2" },
      })
    ).cookie;
  cookie = await login();
  const me = (await request("/me", { cookie })).data;
  assert.deepEqual(me.box_ids, [b.id]);
  assert(me.permissions.every((p) => MINISTRY_READ_PERMISSIONS.includes(p)));
  const balances = (await request("/balances", { cookie })).data;
  assert.deepEqual(
    balances.boxes.map((x) => x.id),
    [b.id],
  );
  assert.deepEqual(
    balances.accounts.map((x) => x.id),
    [a.id],
  );
  assert.equal(balances.accounts[0].balance_cents, 10000);
  assert(!JSON.stringify(balances).includes("Banco invisível"));
  const period = "from=2031-01-01&to=2031-01-31";
  const report = (await request("/reports?" + period, { cookie })).data;
  assert.equal(report.rows.length, 1);
  assert.deepEqual(report.position, { initial: 0, final: 10000 });
  assert.equal(report.member_access, false);
  for (const format of ["pdf", "xlsx", "csv"])
    await request("/reports/export?" + period, {
      method: "POST",
      cookie,
      body: { format, snapshot: report.snapshot },
    });
  await request("/reports?" + period + "&box_id=" + other.id, {
    cookie,
    expected: 403,
  });
  const operations = (
    await request("/operations?" + period + "&box_id=" + other.id, { cookie })
  ).data;
  assert.equal(operations.length, 0);
  for (const [path, method] of [
    ["/users", "GET"],
    ["/profiles", "GET"],
    ["/members", "GET"],
    ["/accounts", "GET"],
    ["/audit", "GET"],
    ["/worship/options", "GET"],
    ["/operations", "POST"],
    ["/operations/no-such-id", "PATCH"],
  ])
    await request(path, {
      cookie,
      method,
      body: method === "GET" ? undefined : { type: "income" },
      expected: 403,
    });
  await request("/profiles/" + MINISTRY_READER, {
    method: "PATCH",
    cookie: admin,
    body: {
      name: "Membro de Ministério",
      permissions: [...MINISTRY_READ_PERMISSIONS, "movements.edit"],
    },
    expected: 400,
  });
  // Approval must not accidentally give the restricted profile unrestricted data.
  await request("/register", {
    method: "POST",
    body: {
      name: "Solicitante sintético",
      login: "ministry-approval-test",
      password: "Synthetic!Approval1",
      requested_role: "member",
    },
    expected: 202,
  });
  const pending = (await request("/users", { cookie: admin })).data.find(
    (x) => x.login === "ministry-approval-test",
  );
  await request("/users/" + pending.id + "/approve", {
    method: "POST",
    cookie: admin,
    body: { profile_id: MINISTRY_READER },
    expected: 400,
  });
  await request("/users/" + pending.id + "/approve", {
    method: "POST",
    cookie: admin,
    body: { profile_id: MINISTRY_READER, box_ids: [b.id] },
  });
  // Changes invalidate the session, including removing a previously visible ministry.
  await request("/users/" + user.id, {
    method: "PATCH",
    cookie: admin,
    body: { box_ids: [other.id] },
  });
  await request("/me", { cookie, expected: 401 });
  cookie = await login();
  const changed = (await request("/reports?" + period, { cookie })).data;
  assert.equal(changed.rows[0].box_id, other.id);
  assert.equal(changed.position.final, 30000);
  await request("/boxes/" + other.id, {
    method: "PATCH",
    cookie: admin,
    body: { is_general: true },
  });
  const locked = (await request("/reports?" + period, { cookie })).data;
  assert.equal(locked.rows.length, 0);
  assert.equal(locked.position.final, 0);
  assert.deepEqual(locked.options.ministries, []);
  return 14;
}
