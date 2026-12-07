import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { summarize, validateReportData } from "../shared/reports.ts";
export async function verifyReports({ request, create, admin, master, state }) {
  const sql = (command) => {
    const r = spawnSync(
      process.execPath,
      [
        resolve("node_modules/wrangler/bin/wrangler.js"),
        "d1",
        "execute",
        "DB",
        "--local",
        "--persist-to",
        state,
        "--json",
        "--command",
        command,
      ],
      {
        encoding: "utf8",
        env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
      },
    );
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return JSON.parse(r.stdout)[0].results;
  };
  const account = await create("/accounts", {
      name: "Banco relatórios",
      type: "bank",
    }),
    box = await create("/boxes", { name: "Ministério relatórios" }),
    other = await create("/boxes", { name: "Outro ministério relatórios" }),
    category = await create("/categories", {
      name: "Categoria relatórios",
      movement_type: "both",
    });
  const operation = (type, amount, boxId = box.id) => ({
    type,
    account_id: account.id,
    box_id: boxId,
    category_id: category.id,
    amount_cents: amount,
    movement_date: "2030-01-10",
    description: "Relatório sintético",
    payment_method: "pix",
  });
  await create("/operations", operation("income", 10001));
  await create("/operations", operation("expense", 1));
  await create("/operations", operation("income", 200, other.id));
  const owner = (await request("/me", { cookie: admin })).data.id;
  // This fixture is only inserted into the isolated test database.
  sql(
    `WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<501), base AS (SELECT MAX(number) AS number FROM operations) INSERT INTO operations(id,number,type,movement_date,description,status,account_id,box_id,category_id,amount_cents,created_by,created_at) SELECT 'report-fixture-'||x,base.number+x,'income','2030-01-10','Fixture 501','effective','${account.id}','${box.id}','${category.id}',1,'${owner}','2030-01-10' FROM n CROSS JOIN base;`,
  );
  sql(
    `UPDATE operations SET member_number='R001',member_name='Pessoa sintética',description='Membro R001 — Pessoa sintética' WHERE id='report-fixture-1';`,
  );
  const period = "from=2030-01-01&to=2030-01-31";
  const get = async (q = "", cookie = admin) =>
    (await request("/reports?" + period + q, { cookie })).data;
  const report = validateReportData(await get());
  assert.equal(report.rows.length, 504);
  assert.deepEqual(summarize(report.rows), {
    income: 10702,
    expense: 1,
    opening: 0,
    net: 10701,
    count: 504,
  });
  assert.equal((await get("&type=expense")).rows.length, 1);
  assert.equal((await get("&type=expense")).position, null);
  assert.deepEqual((await get("&account_id=" + account.id)).position, {
    initial: 0,
    final: 10200,
  });
  assert.equal((await get("&box_id=" + other.id)).rows.length, 1);
  assert.equal((await get("&group=ministry&key=" + box.id)).rows.length, 503);
  assert.equal((await get("&member=R001")).rows.length, 1);
  assert.equal((await get("&worship_only=1")).rows.length, 0);
  for (const query of [
    "from=2030-02-01&to=2030-01-01",
    "from=wrong&to=2030-01-31",
    period + "&type=bad",
    period + "&group=invalid&key=x",
    period + "&group=member",
  ])
    await request("/reports?" + query, { cookie: admin, expected: 400 });
  const profile = await create("/profiles", {
    name: "Leitor relatórios",
    permissions: ["movements.view"],
  });
  const user = await create("/users", {
    name: "Pessoa relatórios",
    login: "reports-reader",
    password: "Synthetic!Report1",
    profile_id: profile.id,
    box_ids: [box.id],
  });
  let cookie = (
    await request("/login", {
      method: "POST",
      body: { login: "reports-reader", password: "Synthetic!Report1" },
    })
  ).cookie;
  await request("/password", {
    method: "POST",
    cookie,
    body: {
      current_password: "Synthetic!Report1",
      password: "Synthetic!Report2",
    },
  });
  cookie = (
    await request("/login", {
      method: "POST",
      body: { login: "reports-reader", password: "Synthetic!Report2" },
    })
  ).cookie;
  const scoped = validateReportData(await get("", cookie));
  assert.equal(scoped.rows.length, 503);
  assert(
    scoped.rows.every(
      (r) =>
        r.box_id === box.id &&
        r.member_id === null &&
        r.member_number === null &&
        r.member_name === null,
    ),
  );
  assert(!JSON.stringify(scoped).includes("Pessoa sintética"));
  assert(!JSON.stringify(scoped).includes("R001"));
  assert.deepEqual(scoped.options.members, []);
  assert(scoped.options.ministries.every((x) => x.id === box.id));
  await request("/reports?" + period + "&box_id=" + other.id, {
    cookie,
    expected: 403,
  });
  await request("/reports?" + period + "&member=R001", {
    cookie,
    expected: 403,
  });
  await request("/reports?" + period + "&group=member&key=R001", {
    cookie,
    expected: 403,
  });
  const exportReport = async (
    format,
    snapshot = report.snapshot,
    expected = 200,
    c = admin,
  ) =>
    request("/reports/export?" + period, {
      method: "POST",
      cookie: c,
      body: { format, snapshot },
      expected,
    });
  for (const f of ["csv", "pdf", "xlsx"])
    assert.equal((await exportReport(f)).data.snapshot, report.snapshot);
  assert.equal(
    sql(
      "SELECT COUNT(*) AS n FROM audit WHERE entity='report' AND action='export'",
    )[0].n,
    3,
  );
  await exportReport("bad", report.snapshot, 400);
  await exportReport("csv", "stale", 409);
  await exportReport("csv", scoped.snapshot, 200, cookie);
  sql(
    "UPDATE operations SET description='Fixture alterada' WHERE id='report-fixture-2'",
  );
  await exportReport("csv", report.snapshot, 409);
  await request("/reports?" + period, { expected: 401 });
  await request("/profiles/" + profile.id, {
    method: "PATCH",
    cookie: admin,
    body: { name: "Leitor relatórios", permissions: [] },
  });
  await request("/reports?" + period, { cookie, expected: 403 });
  await exportReport("csv", scoped.snapshot, 403, cookie);
  const masterReport = await get("", master);
  assert.equal(masterReport.rows.length, 504);
  // Hard limit is explicit; no plausible-looking partial totals may escape.
  sql(
    `WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<10001), base AS (SELECT MAX(number) AS number FROM operations) INSERT INTO operations(id,number,type,movement_date,description,status,account_id,box_id,category_id,amount_cents,created_by,created_at) SELECT 'report-limit-'||x,base.number+x,'income','2030-02-01','Fixture limite','effective','${account.id}','${box.id}','${category.id}',1,'${owner}','2030-02-01' FROM n CROSS JOIN base;`,
  );
  await request("/reports?from=2030-02-01&to=2030-02-28", {
    cookie: admin,
    expected: 400,
  });
  return 18;
}
