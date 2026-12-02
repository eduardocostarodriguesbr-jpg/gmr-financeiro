import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
export async function verifyWorship({
  request,
  create,
  admin,
  master,
  base,
  state,
}) {
  const seedRows = [
    ...Array.from({ length: 100 }, (_, i) => String(i)),
    "0010",
    "A",
    "OK",
    "FAIL",
    "M",
  ].map((id) => ({ id, name: "Pessoa " + id }));
  const seedBody = { rows: seedRows };
  const seedPreview = (
    await request("/members/import/preview", {
      method: "POST",
      cookie: admin,
      body: seedBody,
    })
  ).data;
  await request("/members/import/commit", {
    method: "POST",
    cookie: admin,
    body: {
      ...seedBody,
      preview_token: seedPreview.preview_token,
      idempotency_key: randomUUID(),
    },
    expected: 201,
  });
  const bank = await create("/accounts", { name: "Banco culto", type: "bank" }),
    cash = await create("/accounts", { name: "Espécie culto", type: "cash" });
  const ministry = await create("/boxes", { name: "Igreja culto" }),
    other = await create("/boxes", { name: "Jovens culto" });
  const category = await create("/categories", {
    name: "Dízimo culto",
    movement_type: "income",
    box_ids: [ministry.id, other.id],
  });
  const expense = await create("/categories", {
    name: "Despesa culto",
    movement_type: "expense",
  });
  const restricted = await create("/categories", {
    name: "Restrita culto",
    movement_type: "income",
    box_ids: [ministry.id],
  });
  const sub = await create("/subcategories", {
    name: "Principal culto",
    category_id: category.id,
  });
  const row = (extra = {}) => ({
    date: "02/12/2026",
    ministry: ministry.id,
    category: category.id,
    subcategory: "",
    value: "50,00",
    method: "pix",
    member: "10",
    details: "Dízimo",
    ...extra,
  });
  const body = (rows) => ({
    bank_account_id: bank.id,
    cash_account_id: cash.id,
    rows,
  });
  const preview = async (payload, cookie = admin) =>
    (
      await request("/worship/preview", {
        method: "POST",
        cookie,
        body: payload,
      })
    ).data;
  const confirm = async (
    payload,
    token,
    key = randomUUID(),
    expected = 201,
    cookie = admin,
  ) =>
    request("/worship/commit", {
      method: "POST",
      cookie,
      body: { ...payload, preview_token: token, idempotency_key: key },
      expected,
    });
  const balances = async () =>
    (await request("/balances", { cookie: admin })).data;
  const list = async (cookie = admin) =>
    (await request("/operations", { cookie })).data;
  let rawChecks = 0;
  function sql(command) {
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
  }
  const counts = () =>
    sql(
      "SELECT (SELECT COUNT(*) FROM operations) AS operations,(SELECT COUNT(*) FROM postings) AS postings,(SELECT COUNT(*) FROM worship_batches) AS batches,(SELECT COUNT(*) FROM audit) AS audits",
    )[0];
  await request("/worship/options", { expected: 401 });
  const options = (await request("/worship/options", { cookie: admin })).data;
  assert(options.accounts.some((a) => a.id === bank.id));
  const payload = body([
    row({ member: "0010", subcategory: sub.id }),
    row({
      ministry: other.id,
      value: "10,29",
      method: "cash",
      member: "",
      details: "",
    }),
  ]);
  const before = counts(),
    p = await preview(payload);
  assert.equal(p.valid, true);
  assert.equal(p.totals.total, 6029);
  assert.deepEqual(counts(), before);
  assert.equal(
    p.checks[0].entry.description,
    "Dízimo - Membro 0010 — Pessoa 0010",
  );
  assert.equal(p.checks[1].entry.description, "Dízimo culto");
  await confirm(payload, "missing", randomUUID(), 409);
  assert.deepEqual(counts(), before);
  await confirm(
    { ...payload, rows: [row({ value: "51,00" })] },
    p.preview_token,
    randomUUID(),
    409,
  );
  assert.deepEqual(counts(), before);
  const key = randomUUID();
  const first = (await confirm(payload, p.preview_token, key)).data;
  const replay = (await confirm(payload, p.preview_token, key, 200)).data;
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.operation_ids, first.operation_ids);
  const after = counts();
  assert.equal(after.operations, before.operations + 2);
  assert.equal(after.postings, before.postings + 2);
  assert.equal(after.audits, before.audits + 2);
  assert.equal(after.batches, before.batches + 1);
  let entries = (await list()).filter((o) => o.source_batch_id === key);
  assert.equal(entries.length, 2);
  const numbered = entries.map((o) => o.number).sort((a, b) => a - b);
  assert.equal(numbered[1], numbered[0] + 1);
  const member = entries.find((o) => o.member_number === "0010");
  assert.equal(member.payment_method, "pix");
  assert.equal(member.contribution_details, "Dízimo");
  assert(
    entries.some(
      (o) => o.payment_method === "cash" && o.member_number === null,
    ),
  );
  let bal = await balances();
  assert.equal(bal.accounts.find((a) => a.id === bank.id).balance_cents, 5000);
  assert.equal(bal.accounts.find((a) => a.id === cash.id).balance_cents, 1029);
  await confirm(
    { ...payload, rows: [row({ value: "60,00" })] },
    p.preview_token,
    key,
    409,
  );
  assert.deepEqual(counts(), after);
  // Existing simple editing preserves member identity and receipt method, rebuilding details once.
  await request("/operations/" + member.id, {
    method: "PATCH",
    cookie: admin,
    body: {
      version: member.version,
      movement_date: member.movement_date,
      description: "Corrigido",
      category_id: category.id,
      subcategory_id: sub.id,
      amount_cents: member.amount_cents,
      reason: "Conferência",
    },
  });
  let updated = (await list()).find((o) => o.id === member.id);
  assert.equal(updated.description, "Corrigido - Membro 0010 — Pessoa 0010");
  assert.equal(updated.payment_method, "pix");
  assert.equal(updated.member_number, "0010");
  assert.equal(updated.contribution_details, "Corrigido");
  await request("/operations/" + member.id, {
    method: "PATCH",
    cookie: admin,
    body: {
      version: updated.version,
      movement_date: member.movement_date,
      description: "Corrigido",
      category_id: category.id,
      subcategory_id: sub.id,
      amount_cents: member.amount_cents,
      reason: "Nova conferência",
    },
  });
  assert.equal(
    (await list()).find((o) => o.id === member.id).description,
    "Corrigido - Membro 0010 — Pessoa 0010",
  );
  for (const extra of [
    { date: "31/02/2026" },
    { value: "0,00" },
    { value: "-1,00" },
    { value: "20.00" },
    { member: "12345" },
    { member: 10 },
    { method: "credit" },
    { ministry: "missing" },
    { category: expense.id },
    { category: restricted.id, ministry: other.id },
    { subcategory: "missing" },
  ]) {
    const invalid = body([row(), row(extra)]);
    const checked = await preview(invalid);
    assert.equal(checked.valid, false, JSON.stringify(extra));
    assert(Object.keys(checked.checks[1].errors).length > 0);
    const c = counts();
    await confirm(invalid, checked.preview_token, randomUUID(), 422);
    assert.deepEqual(counts(), c);
  }
  await request("/worship/preview", {
    method: "POST",
    cookie: admin,
    body: {
      ...body([row({ method: "cash" })]),
      bank_account_id: { invalid: true },
    },
    expected: 400,
  });
  await request("/worship/preview", {
    method: "POST",
    cookie: admin,
    body: { ...body([row()]), cash_account_id: 10 },
    expected: 400,
  });
  const wrongAccount = { ...body([row()]), bank_account_id: cash.id };
  assert.equal((await preview(wrongAccount)).valid, false);
  await request("/worship/preview", {
    method: "POST",
    cookie: admin,
    body: body([]),
    expected: 400,
  });
  await request("/worship/preview", {
    method: "POST",
    cookie: admin,
    body: body(Array.from({ length: 101 }, () => row())),
    expected: 400,
  });
  // Two simultaneous confirmations, same key: one transaction and one replay.
  const simultaneous = body([row({ value: "1,00", member: "A" })]),
    sp = await preview(simultaneous),
    sk = randomUUID(),
    c0 = counts();
  const headers = {
    Cookie: admin,
    "Content-Type": "application/json",
    "X-GMR-Request": "1",
  };
  const parallel = await Promise.all(
    [1, 2].map(() =>
      fetch(base + "/worship/commit", {
        method: "POST",
        headers,
        body: JSON.stringify({
          ...simultaneous,
          preview_token: sp.preview_token,
          idempotency_key: sk,
        }),
      }),
    ),
  );
  rawChecks += 2;
  assert.deepEqual(parallel.map((r) => r.status).sort(), [200, 201]);
  const bodies = await Promise.all(parallel.map((r) => r.json()));
  assert.deepEqual(bodies[0].operation_ids, bodies[1].operation_ids);
  assert.equal(counts().operations, c0.operations + 1);
  // Maximum batch is inserted with bounded SQL statements, not a request/query per contribution.
  const big = body(
      Array.from({ length: 100 }, (_, i) =>
        row({
          value: "0,01",
          method: i % 2 ? "cash" : "pix",
          member: String(i),
          details: "",
        }),
      ),
    ),
    bp = await preview(big);
  assert.equal(bp.valid, true);
  const b0 = counts();
  const br = (await confirm(big, bp.preview_token)).data;
  assert.equal(br.count, 100);
  assert.equal(counts().operations, b0.operations + 100);
  const bigRows = (await list()).filter(
    (o) => o.source_batch_id === br.batch_id,
  );
  assert.equal(bigRows.length, 100);
  assert.equal(new Set(bigRows.map((o) => o.number)).size, 100);
  assert.equal(
    Math.max(...bigRows.map((o) => o.number)) -
      Math.min(...bigRows.map((o) => o.number)),
    99,
  );
  // Rules changed between preview and confirmation: no partial import.
  const changing = body([row()]),
    cp = await preview(changing),
    cb = counts();
  await request("/categories/" + category.id, {
    method: "PATCH",
    cookie: admin,
    body: { movement_type: "expense" },
  });
  await confirm(changing, cp.preview_token, randomUUID(), 422);
  assert.equal(counts().operations, cb.operations);
  await request("/categories/" + category.id, {
    method: "PATCH",
    cookie: admin,
    body: { movement_type: "income" },
  });
  // Enforced permissions and ministry restrictions are server-side for manual, paste and CSV alike.
  const profile = await create("/profiles", {
    name: "Culto restrito",
    permissions: ["movements.create", "movements.view", "dashboard.view"],
  });
  const user = await create("/users", {
    name: "Conferente culto",
    login: "culto-scoped",
    profile_id: profile.id,
    password: "Ficticia!Temporaria123",
    box_ids: [other.id],
  });
  let sc = (
    await request("/login", {
      method: "POST",
      body: { login: "culto-scoped", password: "Ficticia!Temporaria123" },
    })
  ).cookie;
  await request("/password", {
    method: "POST",
    cookie: sc,
    body: {
      current_password: "Ficticia!Temporaria123",
      password: "Ficticia!Definitiva123",
    },
  });
  sc = (
    await request("/login", {
      method: "POST",
      body: { login: "culto-scoped", password: "Ficticia!Definitiva123" },
    })
  ).cookie;
  const scopedOptions = (await request("/worship/options", { cookie: sc }))
    .data;
  assert.deepEqual(
    scopedOptions.ministries.map((m) => m.id),
    [other.id],
  );
  assert(!scopedOptions.categories.some((c) => c.id === restricted.id));
  assert(scopedOptions.accounts.every((a) => a.balance_cents === undefined));
  const denied = await preview(body([row()]), sc);
  assert.equal(denied.valid, false);
  const allowed = body([row({ ministry: other.id })]),
    ap = await preview(allowed, sc);
  assert.equal(ap.valid, true);
  await confirm(allowed, ap.preview_token, randomUUID(), 201, sc);
  await confirm(payload, p.preview_token, key, 409, sc);
  const viewerProfile = await create("/profiles", {
    name: "Culto leitura",
    permissions: ["movements.view"],
  });
  await create("/users", {
    name: "Leitor culto",
    login: "culto-viewer",
    profile_id: viewerProfile.id,
    password: "Ficticia!Temporaria123",
  });
  let vc = (
    await request("/login", {
      method: "POST",
      body: { login: "culto-viewer", password: "Ficticia!Temporaria123" },
    })
  ).cookie;
  await request("/password", {
    method: "POST",
    cookie: vc,
    body: {
      current_password: "Ficticia!Temporaria123",
      password: "Ficticia!Definitiva123",
    },
  });
  vc = (
    await request("/login", {
      method: "POST",
      body: { login: "culto-viewer", password: "Ficticia!Definitiva123" },
    })
  ).cookie;
  await request("/worship/options", { cookie: vc, expected: 403 });
  await request("/worship/preview", {
    method: "POST",
    cookie: vc,
    body: payload,
    expected: 403,
  });
  await confirm(payload, p.preview_token, randomUUID(), 403, vc);
  const csrf = await fetch(base + "/worship/commit", {
    method: "POST",
    headers: { Cookie: admin, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  assert.equal(csrf.status, 403);
  rawChecks++;
  const origin = await fetch(base + "/worship/commit", {
    method: "POST",
    headers: { ...headers, Origin: "https://invalid.example" },
    body: JSON.stringify(payload),
  });
  assert.equal(origin.status, 403);
  rawChecks++;
  // Inject a failure in the second posting in LOCAL D1 only. Batch, operations, balances and audit all roll back.
  const failurePayload = body([row({ member: "OK" }), row({ member: "FAIL" })]),
    fp = await preview(failurePayload),
    fk = randomUUID();
  sql(
    "CREATE TRIGGER worship_test_failure BEFORE INSERT ON postings WHEN EXISTS(SELECT 1 FROM operations WHERE id=NEW.operation_id AND member_number='FAIL') BEGIN SELECT RAISE(ABORT,'TEST_BATCH_FAILURE'); END;",
  );
  const f0 = counts(),
    fb = await balances();
  try {
    await confirm(failurePayload, fp.preview_token, fk, 500);
    assert.deepEqual(counts(), f0);
    assert.deepEqual(await balances(), fb);
  } finally {
    sql("DROP TRIGGER worship_test_failure");
  }
  const recovered = (await confirm(failurePayload, fp.preview_token, fk)).data;
  assert.equal(recovered.count, 2);
  await confirm(failurePayload, fp.preview_token, fk, 200);
  // Existing negative-balance confirmation is still required, even for a positive receipt.
  const negativeBank = await create("/accounts", {
    name: "Banco negativo culto",
    type: "bank",
  });
  await create("/operations", {
    type: "expense",
    account_id: negativeBank.id,
    box_id: ministry.id,
    category_id: expense.id,
    amount_cents: 1000,
    movement_date: "2026-12-02",
    description: "Despesa fictícia",
    payment_method: "pix",
    confirm_negative: true,
  });
  const negativePayload = {
    ...body([row({ value: "1,00" })]),
    bank_account_id: negativeBank.id,
  };
  const negativePreview = await preview(negativePayload);
  assert.equal(negativePreview.warnings.length, 1);
  const n0 = counts();
  await confirm(
    negativePayload,
    negativePreview.preview_token,
    randomUUID(),
    409,
  );
  assert.deepEqual(counts(), n0);
  await confirm(
    { ...negativePayload, confirm_negative: true },
    negativePreview.preview_token,
  );
  // Preview uses the current session and all business rules. Another session cannot forge it.
  const otherSession = (
    await request("/login", {
      method: "POST",
      body: { login: "culto-scoped", password: "Ficticia!Definitiva123" },
    })
  ).cookie;
  await confirm(allowed, ap.preview_token, randomUUID(), 409, otherSession);
  const audits = (
    await request(
      "/audit?user_id=" +
        (await request("/me", { cookie: admin })).data.id +
        "&action=create",
      { cookie: admin },
    )
  ).data;
  assert(
    audits.some((a) => {
      const d = JSON.parse(a.after_json);
      return d.source_batch_id && d.member_number !== undefined;
    }),
  );
  const masterPayload = body([row({ member: "M" })]),
    mp = await preview(masterPayload, master);
  const masterResult = (
    await confirm(masterPayload, mp.preview_token, randomUUID(), 201, master)
  ).data;
  assert(
    !(await request("/audit", { cookie: admin })).data.some((a) =>
      masterResult.operation_ids.includes(a.record_id),
    ),
  );
  assert.deepEqual(sql("PRAGMA foreign_key_check"), []);
  const invalid = sql(
    "SELECT o.id FROM operations o JOIN postings p ON p.operation_id=o.id WHERE o.status='effective' GROUP BY o.id HAVING SUM(p.amount_cents)<>CASE WHEN o.type='expense' THEN -o.amount_cents ELSE o.amount_cents END",
  );
  assert.deepEqual(invalid, []);
  return rawChecks;
}
